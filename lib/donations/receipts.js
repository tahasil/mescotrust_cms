/**
 * Donation receipts (BRD Donate: receipt download, e-receipt and receipt
 * tracking). Server only.
 *
 * - Receipt numbers ("202600123": calendar year + 5-digit count) are given
 *   once, when a donation first succeeds, in the year of its completion date
 *   (India time). Donations from before this feature get numbers only from
 *   scripts/backfill-receipt-numbers.js, so the sequence stays in date order.
 * - The first receipt email is claimed atomically, so two payment callbacks
 *   for the same order can't both email the donor. A claim older than ten
 *   minutes counts as abandoned (crash) and can be taken again.
 * - Every send records its outcome on the donation (receiptEmail.*). "sent"
 *   means the mail provider accepted it, not just that we tried.
 */
import mongoose from "mongoose";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import ReceiptCounter from "@/models/ReceiptCounter";
import { sendDonationReceiptSafely } from "@/lib/donationReceipt";
import { loadReceiptOrg } from "./receiptOrg";
import { buildReceiptPdf, receiptFileName } from "./receiptPdf";
import { formatReceiptNumber, receiptYearOf } from "./receiptNumbers";

const EMAIL_CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
const NUMBER_CLAIM_TIMEOUT_MS = 2 * 60 * 1000;

function toObjectId(id) {
  return typeof id === "string" ? new mongoose.Types.ObjectId(id) : id;
}

/**
 * Gives a successful donation its receipt number if it has none. Only the
 * payment callbacks (new donations) and the backfill script call this.
 */
export async function assignReceiptNumber(donationId) {
  const _id = toObjectId(donationId);
  const doc = await DonateNowSubmission.findById(_id).select("receiptNumber status completedAt createdAt").lean();
  if (!doc || doc.status !== "success") return null;
  if (doc.receiptNumber) return doc.receiptNumber;

  // Only the caller that claims the donation takes a number, so concurrent
  // callbacks can't burn two numbers for one donation. A claim older than two
  // minutes (crash) can be taken again.
  const staleBefore = new Date(Date.now() - NUMBER_CLAIM_TIMEOUT_MS);
  const claimed = await DonateNowSubmission.findOneAndUpdate(
    {
      _id,
      receiptNumber: { $exists: false },
      $or: [{ receiptNumberClaimedAt: { $exists: false } }, { receiptNumberClaimedAt: null }, { receiptNumberClaimedAt: { $lt: staleBefore } }],
    },
    { $set: { receiptNumberClaimedAt: new Date() } },
    { new: true, projection: { _id: 1 } },
  ).lean();
  if (!claimed) {
    const current = await DonateNowSubmission.findById(_id).select("receiptNumber").lean();
    return current?.receiptNumber || null;
  }

  const year = receiptYearOf(doc.completedAt || doc.createdAt || new Date());
  const counter = await ReceiptCounter.findOneAndUpdate(
    { _id: year },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  ).lean();
  const receiptNumber = formatReceiptNumber(year, counter.seq);
  const result = await DonateNowSubmission.updateOne(
    { _id, receiptNumber: { $exists: false } },
    { $set: { receiptNumber, receiptIssuedAt: new Date() } },
  );
  if (result.modifiedCount === 1) return receiptNumber;
  // Someone else numbered it between our read and write; theirs stands.
  const again = await DonateNowSubmission.findById(_id).select("receiptNumber").lean();
  return again?.receiptNumber || null;
}

/**
 * Sends the receipt email and records the outcome. Never throws.
 *
 * `status` answers "has the donor been sent a receipt": once a send is
 * delivered it stays "sent", and a later failed resend only records its error
 * (`lastError`, `lastFailedAt`). `lastSentAt` is the last delivered send.
 */
export async function sendReceiptEmail(donation, { by = "system", adminCopy = false } = {}) {
  const result = await sendDonationReceiptSafely(donation, { adminCopy });
  const delivered = Boolean(result?.sent && result?.delivered === true);
  const attempted = !result?.skipped;
  const lastError = delivered
    ? ""
    : result?.error
      ? String(result.error).slice(0, 300)
      : result?.skipped
        ? "No donor email or the donation isn't successful"
        : result?.noProvider
          ? "No email provider is set up on the server"
          : "Not sent";
  const now = new Date();
  const _id = donation._id;
  try {
    const set = {
      "receiptEmail.lastError": lastError,
      "receiptEmail.lastSentBy": String(by || "").slice(0, 200),
    };
    // Only the first send holds the claim (see issueReceiptForDonation).
    if (by === "system") set["receiptEmail.claimedAt"] = null;
    if (delivered) {
      set["receiptEmail.status"] = "sent";
      set["receiptEmail.lastSentAt"] = now;
    } else {
      set["receiptEmail.lastFailedAt"] = now;
    }
    await DonateNowSubmission.updateOne(
      { _id },
      { $set: set, ...(attempted ? { $inc: { "receiptEmail.sendCount": 1 } } : {}) },
    );
    if (delivered) {
      await DonateNowSubmission.updateOne(
        { _id, $or: [{ "receiptEmail.firstSentAt": null }, { "receiptEmail.firstSentAt": { $exists: false } }] },
        { $set: { "receiptEmail.firstSentAt": now } },
      );
    } else {
      await DonateNowSubmission.updateOne(
        { _id, "receiptEmail.status": { $ne: "sent" } },
        { $set: { "receiptEmail.status": "failed" } },
      );
    }
  } catch (err) {
    console.error("[receipts] could not record the send:", err?.message || err);
  }
  return { delivered, error: delivered ? "" : lastError };
}

/**
 * Called by both payment callbacks once a donation becomes successful:
 * numbers it, then sends the first receipt (with the admin copy) unless
 * another callback already did. Never throws.
 */
export async function issueReceiptForDonation(donationId) {
  try {
    const _id = toObjectId(donationId);
    let numbered = null;
    try {
      numbered = await assignReceiptNumber(_id);
    } catch (err) {
      console.error("[receipts] numbering failed:", err?.message || err);
    }
    if (!numbered) {
      // Another callback is numbering it right now: leave the email to that
      // one, so the donor's receipt doesn't go out without its number.
      const current = await DonateNowSubmission.findById(_id).select("receiptNumber receiptNumberClaimedAt").lean();
      const claimFresh =
        current?.receiptNumberClaimedAt &&
        new Date(current.receiptNumberClaimedAt).getTime() > Date.now() - NUMBER_CLAIM_TIMEOUT_MS;
      if (!current?.receiptNumber && claimFresh) return { skipped: true };
    }
    const staleBefore = new Date(Date.now() - EMAIL_CLAIM_TIMEOUT_MS);
    const claimed = await DonateNowSubmission.findOneAndUpdate(
      {
        _id,
        status: "success",
        "receiptEmail.status": { $ne: "sent" },
        $or: [{ "receiptEmail.claimedAt": null }, { "receiptEmail.claimedAt": { $lt: staleBefore } }],
      },
      { $set: { "receiptEmail.claimedAt": new Date() } },
      { new: true },
    ).lean();
    if (!claimed) return { skipped: true };
    return await sendReceiptEmail(claimed, { by: "system", adminCopy: true });
  } catch (err) {
    console.error("[receipts] issue failed:", err?.message || err);
    return { error: err?.message || String(err) };
  }
}

/**
 * A donation made after receipts were introduced whose numbering failed
 * part-way (it holds a number claim but no number) gets its number now.
 * Older donations never carry a claim, so they still wait for the backfill
 * script and the sequence stays in date order. Returns the donation, updated.
 */
export async function ensureReceiptNumber(donation) {
  if (!donation?._id || donation.receiptNumber || donation.status !== "success") return donation;
  try {
    const claim = await DonateNowSubmission.findById(donation._id).select("receiptNumberClaimedAt").lean();
    if (!claim?.receiptNumberClaimedAt) return donation;
    const receiptNumber = await assignReceiptNumber(donation._id);
    if (!receiptNumber) return donation;
    const fresh = await DonateNowSubmission.findById(donation._id).select("receiptNumber receiptIssuedAt").lean();
    return { ...donation, receiptNumber, receiptIssuedAt: fresh?.receiptIssuedAt || new Date() };
  } catch (err) {
    console.error("[receipts] late numbering failed:", err?.message || err);
    return donation;
  }
}

/** `{ buffer, fileName }` for a successful donation (plain object). */
export async function renderReceipt(donation) {
  const [org, numbered] = await Promise.all([loadReceiptOrg(), ensureReceiptNumber(donation)]);
  return { buffer: buildReceiptPdf(numbered, org), fileName: receiptFileName(numbered) };
}

/** HTTP response with the PDF as a download. */
export function receiptPdfResponse({ buffer, fileName }) {
  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Length": String(buffer.length),
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
