const mongoose = require("mongoose");

/**
 * A donor's own contact details, edited on /my-donations after the email
 * code sign-in (BRD 10a profile management). One per email. Used to prefill
 * the next donation; past donations keep their own copy of the details.
 * No PAN and no newsletter flag here (see lib/donations/donorProfile.js).
 */
const donorProfileSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, default: "", trim: true },
    mobile: { type: String, default: "", trim: true, index: true },
    address: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    country: { type: String, default: "India", trim: true },
    pincode: { type: String, default: "", trim: true },
  },
  { timestamps: true, collection: "donor_profiles" },
);

module.exports =
  (mongoose.models && mongoose.models.DonorProfile) || mongoose.model("DonorProfile", donorProfileSchema);
