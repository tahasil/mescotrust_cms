import { loadReceiptOrg } from "@/lib/donations/receiptOrg";
import { sendDonationReceipt } from "@/lib/email";

/**
 * Send the donor receipt for a successful donation. Never throws — a mail
 * failure must not change the payment outcome shown to the donor.
 *
 * The status guard below is the single source of truth for "receipts go out on
 * success only". Both gateway callbacks already call this inside their own
 * success branch, so this is defence in depth: a future caller that forgets
 * that check still cannot mail a donor for a failed or pending payment.
 */
export async function sendDonationReceiptSafely(donation, { adminCopy = true } = {}) {
  const status = String(donation?.status || "").trim().toLowerCase();
  if (status !== "success") {
    console.log(`[DonationReceipt] Donation status is "${status || "unknown"}"; skipping receipt`);
    return { skipped: true };
  }

  try {
    // Same name and contact as the PDF receipt.
    const org = await loadReceiptOrg();
    // The logo goes inside the email as an inline attachment (remote images
    // are blocked by most mail apps); without it the header is text.
    const orgInfo = {
      siteTitle: org.name,
      footerEmail: org.email,
      receiptEmail: org.emailSettings,
      logo: org.logo || null,
    };
    return await sendDonationReceipt(
      typeof donation?.toObject === "function" ? donation.toObject() : donation,
      orgInfo,
      { adminCopy },
    );
  } catch (mailErr) {
    console.error("[PaymentCallback] Receipt email failed:", mailErr?.message || mailErr);
    return { error: mailErr?.message || String(mailErr) };
  }
}
