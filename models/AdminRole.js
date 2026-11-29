const mongoose = require("mongoose");

const adminRoleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    priority: { type: Number, required: true, default: 100 },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    catalogVersion: { type: String, default: "", trim: true },
    // One-time permission grants already applied (ADDITIVE_PERMISSION_GRANTS in lib/rbac/catalog.js).
    appliedPermissionGrants: [{ type: String, trim: true }],
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String, default: "", trim: true },
  },
  { timestamps: true },
);

adminRoleSchema.index({ priority: -1 });

module.exports =
  (mongoose.models && mongoose.models.AdminRole) ||
  mongoose.model("AdminRole", adminRoleSchema);
