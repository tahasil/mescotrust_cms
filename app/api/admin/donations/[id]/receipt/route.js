import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import { createRateLimiter } from "@/lib/rateLimit";
import { ensureReceiptNumber, receiptPdfResponse, renderReceipt, sendReceiptEmail } from "@/lib/donations/receipts";

export const dynamic = "force-dynamic";

// GET → submissions.view, PUT → submissions.edit (lib/rbac/catalog.js
// methodAction). A POST would need submissions.create, which this module
// doesn't have.

const checkResendLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });

async function loadSuccessfulDonation(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return { error: NextResponse.json({ error: "Invalid ID" }, { status: 400 }) };
  await connectDB();
  const donation = await DonateNowSubmission.findOne({ _id: id, isDeleted: { $ne: true } }).lean();
  if (!donation) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (donation.status !== "success") {
    return {
      error: NextResponse.json({ error: "Receipts are only available for successful donations." }, { status: 409 }),
    };
  }
  return { donation };
}

/** GET /api/admin/donations/[id]/receipt → the PDF receipt. */
export async function GET(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  try {
    const { donation, error } = await loadSuccessfulDonation(params.id);
    if (error) return error;
    return receiptPdfResponse(await renderReceipt(donation));
  } catch (err) {
    console.error("[admin receipt] pdf failed:", err?.message || err);
    return NextResponse.json({ error: "Couldn't make the receipt" }, { status: 500 });
  }
}

/** PUT { action: "resend" } → emails the receipt to the donor again. */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (body?.action !== "resend") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  if (!checkResendLimit(String(params.id))) {
    return NextResponse.json({ error: "This receipt was sent a few times just now. Try again in 10 minutes." }, { status: 429 });
  }

  try {
    const { donation, error } = await loadSuccessfulDonation(params.id);
    if (error) return error;
    if (!donation.donor?.email) {
      return NextResponse.json({ error: "This donation has no email address to send to." }, { status: 409 });
    }
    const result = await sendReceiptEmail(await ensureReceiptNumber(donation), { by: session.email || "admin", adminCopy: false });
    const updated = await DonateNowSubmission.findById(donation._id).select("receiptEmail receiptNumber").lean();
    if (!result.delivered) {
      return NextResponse.json(
        { error: `The receipt wasn't sent: ${result.error}`, receiptEmail: updated?.receiptEmail },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, message: `Receipt sent to ${donation.donor.email}`, receiptEmail: updated?.receiptEmail });
  } catch (err) {
    console.error("[admin receipt] resend failed:", err?.message || err);
    return NextResponse.json({ error: "Couldn't send the receipt" }, { status: 500 });
  }
}
