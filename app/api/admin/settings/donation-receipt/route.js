import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import DonationReceiptSettings from "@/models/DonationReceiptSettings";
import {
  DONATION_RECEIPT_EMAIL_DEFAULTS,
  DONATION_RECEIPT_EMAIL_LIMITS,
  normalizeReceiptEmailSettings,
} from "@/lib/emailTemplates/donationReceipt";

export const dynamic = "force-dynamic";

// Donation receipt email wording (UAT BRD-22), edited on Admin > Donations.
// Lives under /api/admin/settings so the RBAC catalog maps it to
// settings.settings_access for every method: Super Admin and Admin by
// default, not Editors. No catalog change needed.

function toResponse(doc) {
  const saved = normalizeReceiptEmailSettings(doc || {});
  return {
    ...saved,
    defaults: DONATION_RECEIPT_EMAIL_DEFAULTS,
    limits: DONATION_RECEIPT_EMAIL_LIMITS,
    updatedAt: doc?.updatedAt || null,
    updatedBy: doc?.updatedBy || "",
  };
}

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    await connectDB();
    const doc = await DonationReceiptSettings.findOne({ key: "default" }).lean();
    return NextResponse.json(toResponse(doc), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Failed to load receipt settings" }, { status: 500 });
  }
}

export async function PUT(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  for (const field of ["subject", "openingText", "closingText", "receiptFooterText"]) {
    const value = body?.[field];
    if (value != null && typeof value !== "string") {
      return NextResponse.json({ error: `${field} must be text` }, { status: 400 });
    }
    if (typeof value === "string" && value.trim().length > DONATION_RECEIPT_EMAIL_LIMITS[field]) {
      return NextResponse.json(
        { error: `${field} can be at most ${DONATION_RECEIPT_EMAIL_LIMITS[field]} characters` },
        { status: 400 },
      );
    }
  }

  try {
    await connectDB();
    const values = normalizeReceiptEmailSettings(body);
    const doc = await DonationReceiptSettings.findOneAndUpdate(
      { key: "default" },
      { $set: { ...values, updatedBy: session.email || session.id || "" } },
      { new: true, upsert: true, runValidators: true },
    ).lean();
    return NextResponse.json(toResponse(doc));
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Failed to save receipt settings" }, { status: 500 });
  }
}
