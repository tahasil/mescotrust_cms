import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import { createRateLimiter } from "@/lib/rateLimit";
import { getHistoryFilter } from "@/lib/donations/donorHistoryAuth";
import { getHistorySession, historyUnavailable, jsonNoStore, signedOutResponse } from "@/lib/donations/donorHistoryServer";
import { receiptPdfResponse, renderReceipt } from "@/lib/donations/receipts";

export const dynamic = "force-dynamic";

const checkDownloadLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

/**
 * GET /api/public/donor-history/receipt/pdf?orderId=
 * PDF receipt for one of the signed-in donor's own successful donations.
 */
export async function GET(req) {
  const { key, session } = getHistorySession(req);
  if (!key) return historyUnavailable("NEXTAUTH_SECRET is not set");
  if (!session) return signedOutResponse(req);

  const orderId = String(req.nextUrl.searchParams.get("orderId") || "").trim();
  if (!orderId || orderId.length > 100) {
    return jsonNoStore({ error: "Missing donation reference." }, { status: 400 });
  }
  if (!checkDownloadLimit(session.email)) {
    return jsonNoStore({ error: "Too many downloads. Please try again in a few minutes." }, { status: 429 });
  }

  try {
    await connectDB();
    // Scoped to the session email: a donor can only download their own receipts.
    const donation = await DonateNowSubmission.findOne({ ...getHistoryFilter(session.email), orderId }).lean();
    if (!donation) return jsonNoStore({ error: "We couldn't find that donation." }, { status: 404 });
    return receiptPdfResponse(await renderReceipt(donation));
  } catch (err) {
    console.error("[donor-history] receipt pdf failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't make the receipt right now. Please try again later." }, { status: 500 });
  }
}
