const mongoose = require("mongoose");

// Wording of the donation receipt email (UAT BRD-22). A single document,
// keyed "default". Empty fields mean "use the built-in wording" from
// lib/emailTemplates/donationReceipt.js. The sender address is not stored here:
// it stays in the server environment (lib/mailTransport.js).
const donationReceiptSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    subject: { type: String, default: "", maxlength: 200 },
    openingText: { type: String, default: "", maxlength: 2000 },
    closingText: { type: String, default: "", maxlength: 2000 },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true, collection: "donation_receipt_settings" },
);

module.exports =
  (mongoose.models && mongoose.models.DonationReceiptSettings) ||
  mongoose.model("DonationReceiptSettings", donationReceiptSettingsSchema);
