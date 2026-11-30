import { readFile } from "fs/promises";
import path from "path";
import DonationReceiptSettings from "@/models/DonationReceiptSettings";
import ThemeConfig from "@/models/ThemeConfig";
import Appearance from "@/models/Appearance";
import { jpegInfo } from "@/lib/pdf/simplePdf";

// MESCO's logo for the PDF receipt and the receipt email: a fixed JPEG on a
// white background (PDF can embed a JPEG as it is). Made from the logo in
// public/images/logo.svg; replace this file if the logo changes.
export const RECEIPT_LOGO_PATH = path.join("public", "images", "receipt-logo.jpg");
let logoPromise = null;

/** The receipt logo as a JPEG Buffer, or null if the file is missing or unusable. */
export function loadReceiptLogo() {
  if (!logoPromise) {
    logoPromise = readFile(path.join(process.cwd(), RECEIPT_LOGO_PATH))
      .then((data) => (jpegInfo(data) ? data : null))
      .catch((err) => {
        console.error("[Receipt] Logo not loaded:", err?.message || err);
        logoPromise = null; // try again next time
        return null;
      });
  }
  return logoPromise;
}

/**
 * MESCO's name, address and contact as printed on receipts, plus the admin's
 * receipt wording. One lookup for the receipt email and the PDF, so both show
 * the same contact details (the Appearance footer first, then the theme).
 */
export async function loadReceiptOrg() {
  const [footer, theme, settings, logo] = await Promise.all([
    Appearance.findOne({ moduleKey: "footer" }).select("defaultProps").lean().catch(() => null),
    ThemeConfig.findOne({}).select("siteTitle footerAddress footerEmail footerPhone").lean().catch(() => null),
    DonationReceiptSettings.findOne({ key: "default" }).lean().catch(() => null),
    loadReceiptLogo(),
  ]);
  const props = footer?.defaultProps || {};
  return {
    name: theme?.siteTitle || "MESCO Trust",
    address: props.footerAddress || theme?.footerAddress || "",
    email: props.footerEmail || theme?.footerEmail || "",
    phone: props.footerPhone || theme?.footerPhone || "",
    footerText: settings?.receiptFooterText || "",
    logo,
    // Admin > System > Receipts wording (BRD-22), or null for the built-in text.
    emailSettings: settings || null,
  };
}
