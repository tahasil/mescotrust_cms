import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import DonorProfile from "@/models/DonorProfile";
import Subscriber from "@/models/Subscriber";
import { createRateLimiter } from "@/lib/rateLimit";
import { getHistoryFilter } from "@/lib/donations/donorHistoryAuth";
import { normalizeProfileInput, profileView } from "@/lib/donations/donorProfile";
import {
  getHistorySession,
  historyUnavailable,
  jsonNoStore,
  readJsonBody,
  signedOutResponse,
} from "@/lib/donations/donorHistoryServer";

export const dynamic = "force-dynamic";

const checkSaveLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });

async function readProfile(email) {
  const [profile, latest, subscriber] = await Promise.all([
    DonorProfile.findOne({ email }).lean(),
    DonateNowSubmission.findOne(getHistoryFilter(email)).sort({ completedAt: -1, createdAt: -1 }).select("donor completedAt createdAt").lean(),
    Subscriber.findOne({ email }).select("status").lean(),
  ]);
  return {
    email,
    details: profileView(profile, latest?.donor, latest?.completedAt || latest?.createdAt),
    newsletter: subscriber?.status === "active",
    updatedAt: profile?.updatedAt || null,
  };
}

/** GET: the signed-in donor's contact details and newsletter choice. */
export async function GET(req) {
  const { key, session } = getHistorySession(req);
  if (!key) return historyUnavailable("NEXTAUTH_SECRET is not set");
  if (!session) return signedOutResponse(req);
  try {
    await connectDB();
    return jsonNoStore(await readProfile(session.email));
  } catch (err) {
    console.error("[donor-history] profile read failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't load your details. Please try again." }, { status: 500 });
  }
}

/**
 * PUT { name, mobile, address, city, state, country, pincode, newsletter }
 * Saves the details used for the donor's next donation. Past donations and
 * receipts are not changed.
 */
export async function PUT(req) {
  const { key, session } = getHistorySession(req);
  if (!key) return historyUnavailable("NEXTAUTH_SECRET is not set");
  if (!session) return signedOutResponse(req);
  if (!checkSaveLimit(session.email)) {
    return jsonNoStore({ error: "Too many changes. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await readJsonBody(req);
  const { values, errors } = normalizeProfileInput(body);
  if (Object.keys(errors).length) {
    return jsonNoStore({ error: "Please check the highlighted details.", fields: errors }, { status: 400 });
  }

  try {
    await connectDB();
    await DonorProfile.findOneAndUpdate(
      { email: session.email },
      { $set: values, $setOnInsert: { email: session.email } },
      { upsert: true, runValidators: true },
    );
    if (typeof body.newsletter === "boolean") {
      const existing = await Subscriber.findOne({ email: session.email }).select("status").lean();
      if (body.newsletter) {
        await Subscriber.updateOne(
          { email: session.email },
          { $set: { status: "active" }, $setOnInsert: { email: session.email, source: "donor-profile" } },
          { upsert: true },
        );
      } else if (existing) {
        await Subscriber.updateOne({ email: session.email }, { $set: { status: "unsubscribed" } });
      }
    }
    return jsonNoStore({ ok: true, message: "Your details are saved.", ...(await readProfile(session.email)) });
  } catch (err) {
    console.error("[donor-history] profile save failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't save your details. Please try again." }, { status: 500 });
  }
}
