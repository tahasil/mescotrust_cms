const mongoose = require("mongoose");

const donorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    mobile: { type: String, required: true, trim: true },
    pan: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    country: { type: String, default: "", trim: true },
    pincode: { type: String, default: "", trim: true },
  },
  { _id: false },
);

/**
 * Persisted gateway reconciliation data.
 *
 * Deliberately NOT stored (removed 2026-10): trackingId, paymentId,
 * orderStatus (Gateway Status) and verificationStatus. These were gateway
 * echoes that duplicated information already captured by transactionId,
 * statusCode/statusMsg/failureMessage and the donation `status` itself, and
 * they carried raw gateway identifiers that must not be retained.
 * `verificationMessage` is kept as the audit trail of *why* verification
 * failed, without the coarse status enum.
 */
const paymentSchema = new mongoose.Schema(
  {
    gateway: { type: String, default: "CCAvenue" },
    // Gateway-side order reference (CCAvenue reuses our orderId; Razorpay
    // issues its own order id that callbacks are matched on).
    gatewayOrderId: { type: String, default: "", trim: true },
    transactionId: { type: String, default: "" },
    bankRefNo: { type: String, default: "" },
    paymentMode: { type: String, default: "" },
    cardName: { type: String, default: "" },
    amount: { type: Number, default: null },
    currency: { type: String, default: "" },
    statusCode: { type: String, default: "" },
    statusMsg: { type: String, default: "" },
    failureMessage: { type: String, default: "" },
    responseCode: { type: String, default: "" },
    verificationMessage: { type: String, default: "" },
    responseHash: { type: String, default: "" },
    callbackReceivedAt: { type: Date, default: null },
  },
  { _id: false },
);

const lookupSchema = new mongoose.Schema(
  {
    query: { type: String, default: "", trim: true },
    method: {
      type: String,
      enum: ["email", "mobile", "none"],
      default: "none",
    },
    matched: { type: Boolean, default: false },
    matchedSubmissionId: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const schemeEntrySchema = new mongoose.Schema(
  {
    schemeId: { type: String, default: "", trim: true },
    schemeName: { type: String, default: "", trim: true },
    // Zakat, Non-Zakat, Interest Money or Other: one payment can cover several
    // types. Empty on donations from before this, which have one type in
    // donationCategory.
    category: { type: String, default: "", trim: true },
    amount: { type: Number, default: 0 },
    quantity: { type: Number, default: 1 },
    subtotal: { type: Number, default: 0 },
  },
  { _id: false },
);

/** Last receipt email attempt (BRD Donate: receipt tracking). */
const receiptEmailSchema = new mongoose.Schema(
  {
    // "untracked": a donation from before receipt emails were tracked (set by
    // scripts/backfill-receipt-numbers.js); it was emailed by the old sender
    // if email was working then, but no record was kept.
    status: { type: String, enum: ["not_sent", "sent", "failed", "untracked"], default: "not_sent" },
    // First and last delivered send. A failed resend doesn't change these.
    firstSentAt: { type: Date, default: null },
    lastSentAt: { type: Date, default: null },
    lastFailedAt: { type: Date, default: null },
    lastError: { type: String, default: "", trim: true },
    sendCount: { type: Number, default: 0 },
    // "system" (after payment), "donor" (donation history) or the admin's email.
    lastSentBy: { type: String, default: "", trim: true },
    // Set by whoever sends the first receipt, so two payment callbacks can't
    // both email the donor. Expires after a few minutes (see lib/donations/receipts.js).
    claimedAt: { type: Date, default: null },
  },
  { _id: false },
);

const donateNowSubmissionSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true, trim: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR", trim: true },
    purpose: { type: String, default: "", trim: true },
    schemes: { type: [schemeEntrySchema], default: [] },
    donationCategory: { type: String, default: "", trim: true },
    zakat: { type: String, default: "No", trim: true },
    interestMoney: { type: String, default: "No", trim: true },
    studentsCount: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    donor: { type: donorSchema, required: true },
    additionalFields: { type: Object, default: {} },
    termsAccepted: { type: Boolean, default: false },
    /**
     * Snapshot of the purpose rule set active at submit time. The purpose
     * object is sanitized server-side to drop its `id` (Purpose ID) before
     * persistence — see sanitizePurposeRuleSnapshot in app/api/payment/initiate.
     */
    purposeRuleSnapshot: { type: Object, default: {} },
    paymentSettingsSnapshot: { type: Object, default: {} },
    lookup: { type: lookupSchema, default: () => ({}) },
    donorType: {
      type: String,
      enum: ["new", "existing"],
      default: "new",
      index: true,
    },
    source: { type: String, default: "DonateNow", trim: true },
    pagePath: { type: String, default: "", trim: true },
    payment: { type: paymentSchema, default: () => ({}) },
    initiatedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "success", "failed", "cancelled", "aborted"],
      default: "pending",
      index: true,
    },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String, default: "", trim: true },
    // e.g. "202600123" (year + 5-digit count). No default on purpose: the unique index is
    // sparse, so donations without a number must not have the field at all.
    receiptNumber: { type: String, trim: true },
    receiptIssuedAt: { type: Date },
    // Set by whoever numbers the receipt, so two callbacks arriving together
    // don't both take a number from the counter (which would leave a gap).
    receiptNumberClaimedAt: { type: Date },
    receiptEmail: { type: receiptEmailSchema, default: () => ({}) },
  },
  {
    timestamps: true,
    collection: "donate_now_submissions",
  },
);

donateNowSubmissionSchema.index({ status: 1, createdAt: -1 });
donateNowSubmissionSchema.index({ isDeleted: 1, createdAt: -1 });
donateNowSubmissionSchema.index({ "donor.email": 1 });
donateNowSubmissionSchema.index({ "donor.mobile": 1 });
donateNowSubmissionSchema.index({ "payment.gatewayOrderId": 1 });
donateNowSubmissionSchema.index({ receiptNumber: 1 }, { unique: true, sparse: true });

if (
  mongoose.models &&
  mongoose.models.DonateNowSubmission &&
  (!mongoose.models.DonateNowSubmission.schema?.paths?.schemes ||
    !mongoose.models.DonateNowSubmission.schema?.paths?.donationCategory ||
    !mongoose.models.DonateNowSubmission.schema?.path?.("schemes.category") ||
    !mongoose.models.DonateNowSubmission.schema?.paths?.receiptNumber ||
    !mongoose.models.DonateNowSubmission.schema?.path?.("receiptEmail.firstSentAt"))
) {
  delete mongoose.models.DonateNowSubmission;
}

module.exports =
  (mongoose.models && mongoose.models.DonateNowSubmission) ||
  mongoose.model("DonateNowSubmission", donateNowSubmissionSchema);
