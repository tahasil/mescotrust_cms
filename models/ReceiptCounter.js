const mongoose = require("mongoose");

/**
 * Receipt number sequence, one document per calendar year (India time): `_id`
 * is the year ("2026") and `seq` the last number used. Counters named like
 * "2026-27" are from the earlier financial-year numbering and are no longer used. Incremented with $inc and
 * upsert, so concurrent payments never share a number.
 */
const receiptCounterSchema = new mongoose.Schema(
  {
    _id: { type: String },
    seq: { type: Number, default: 0 },
  },
  { collection: "receipt_counters", versionKey: false, timestamps: true },
);

module.exports =
  (mongoose.models && mongoose.models.ReceiptCounter) || mongoose.model("ReceiptCounter", receiptCounterSchema);
