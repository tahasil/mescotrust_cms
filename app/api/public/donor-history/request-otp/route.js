import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { isEmailConfigured } from "@/lib/email";
import { CODE_PURPOSES, issueEmailCode } from "@/lib/donations/emailCodes";
import {
  buildMobileMatch,
  getHistoryKey,
  isValidEmail,
  normalizeEmail,
  parseIdentifier,
} from "@/lib/donations/donorHistoryAuth";
import {
  emailDonorCode,
  historyUnavailable,
  jsonNoStore,
  readJsonBody,
} from "@/lib/donations/donorHistoryServer";

export const dynamic = "force-dynamic";

// Each request tells the donor whether the email/mobile has donations, so
// the per-IP limit is what slows down anyone trying a list of addresses.
const checkIpRateLimit = createRateLimiter({ windowMs: 60_000, max: 10 });

function identifierLabel(identifier) {
  return identifier.type === "email" ? "email address" : "mobile number";
}

/**
 * Finds the email a code should go to.
 *   found        -> a successful, non-deleted donation matches
 *   no-completed -> only pending/failed/cancelled donations match
 *   not-found    -> nothing matches
 */
async function resolveRecipient(identifier) {
  const match =
    identifier.type === "email"
      ? { "donor.email": identifier.email }
      : buildMobileMatch(identifier.variants);

  // A mobile can appear on donations made with different emails. The code
  // goes to the email on the most recent successful one, and the history the
  // donor sees is for that email only.
  const latest = await DonateNowSubmission.findOne({
    ...match,
    status: "success",
    isDeleted: { $ne: true },
  })
    .sort({ completedAt: -1, createdAt: -1 })
    .select({ "donor.email": 1 })
    .lean();

  const email = normalizeEmail(
    identifier.type === "email" ? identifier.email : latest?.donor?.email,
  );
  if (latest && isValidEmail(email)) return { status: "found", email };

  const anyAttempt = await DonateNowSubmission.exists({ ...match, isDeleted: { $ne: true } });
  return { status: anyAttempt ? "no-completed" : "not-found", email: "" };
}

export async function POST(req) {
  if (!checkIpRateLimit(getClientIp(req))) {
    return jsonNoStore(
      { error: "Too many requests. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  const key = getHistoryKey();
  if (!key) return historyUnavailable("NEXTAUTH_SECRET is not set");
  if (!isEmailConfigured()) return historyUnavailable("no mail provider configured");

  const body = await readJsonBody(req);
  const identifier = parseIdentifier(body?.identifier);
  if (!identifier) {
    return jsonNoStore(
      { error: "Enter a valid email address or mobile number." },
      { status: 400 },
    );
  }

  try {
    await connectDB();
    const recipient = await resolveRecipient(identifier);
    const label = identifierLabel(identifier);

    // "Not found" is an ordinary answer, not a failure, so it's a 200 with
    // `ok: false` rather than an HTTP error in the visitor's console.
    if (recipient.status === "not-found") {
      return jsonNoStore({
        ok: false,
        found: false,
        message: `We couldn't find any donations for this ${label}. Please check it's the one you used when donating.`,
      });
    }
    if (recipient.status === "no-completed") {
      return jsonNoStore({
        ok: false,
        found: true,
        completed: false,
        message: `We found donation attempts for this ${label}, but none were completed, so there's no donation history to show yet.`,
      });
    }

    const { status, body: result } = await issueEmailCode({
      email: recipient.email,
      purpose: CODE_PURPOSES.history,
      key,
      send: (message) => emailDonorCode({ ...message, purpose: CODE_PURPOSES.history }),
    });
    return jsonNoStore(result, { status });
  } catch (err) {
    console.error("[donor-history] request-otp failed:", err?.message || err);
    return jsonNoStore(
      { error: "We couldn't send a code right now. Please try again." },
      { status: 500 },
    );
  }
}
