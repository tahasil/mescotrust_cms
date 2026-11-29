const mongoose = require("mongoose");

/**
 * One-time sign-in codes for the alumni portal (UAT3 T3-14).
 *
 * One document per code sent. The plain code is never stored: `codeHash` is an
 * HMAC bound to `challengeId` (see lib/alumni/alumniAuth.js).
 *
 * `expiresAt` is when the code stops working (10 minutes). `purgeAt` is when
 * MongoDB deletes the row (1 hour), kept longer so the per-email hourly send
 * cap can still be counted after the code itself has expired.
 */
const alumniOtpSchema = new mongoose.Schema(
  {
    challengeId: { type: String, required: true, unique: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    consumedAt: { type: Date, default: null },
    invalidatedAt: { type: Date, default: null },
    purgeAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    collection: "alumni_otps",
  },
);

alumniOtpSchema.index({ email: 1, createdAt: -1 });
alumniOtpSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
  (mongoose.models && mongoose.models.AlumniOtp) ||
  mongoose.model("AlumniOtp", alumniOtpSchema);
