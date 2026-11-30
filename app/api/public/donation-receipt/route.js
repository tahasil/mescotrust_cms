import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { RECEIPT_COOKIE, getReceiptKey, readReceiptToken } from "@/lib/donations/receiptToken";
import { receiptPdfResponse, renderReceipt } from "@/lib/donations/receipts";

export const dynamic = "force-dynamic";

const checkLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

const noStore = (body, status) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/public/donation-receipt?order=<orderId>
 * The receipt straight after payment. Only works in the browser that just
 * paid: the payment callback set a 30-minute httpOnly cookie for this order.
 * Later the donor uses /my-donations (email code) instead.
 */
export async function GET(req) {
  if (!checkLimit(getClientIp(req))) return noStore({ error: "Too many requests. Please try again shortly." }, 429);
  const key = getReceiptKey();
  if (!key) return noStore({ error: "Receipts are temporarily unavailable." }, 503);

  const orderId = String(req.nextUrl.searchParams.get("order") || "").trim();
  const allowed = readReceiptToken(req.cookies.get(RECEIPT_COOKIE)?.value || "", key);
  if (!orderId || !allowed || allowed !== orderId) {
    return noStore(
      { error: "This download link has expired. You can get your receipt any time from My donations." },
      403,
    );
  }

  try {
    await connectDB();
    const donation = await DonateNowSubmission.findOne({ orderId, status: "success", isDeleted: { $ne: true } }).lean();
    if (!donation) return noStore({ error: "We couldn't find that donation." }, 404);
    return receiptPdfResponse(await renderReceipt(donation));
  } catch (err) {
    console.error("[donation-receipt] failed:", err?.message || err);
    return noStore({ error: "We couldn't make the receipt right now. Please try again later." }, 500);
  }
}
