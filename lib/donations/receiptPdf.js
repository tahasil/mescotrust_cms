/**
 * The downloadable donation receipt (BRD Donate: e-receipt / receipt
 * download). Pure: takes a donation and the organisation's details, returns a
 * PDF Buffer. Used by the donor history page, the post-payment download and
 * the admin donations screen, so all three print the same document.
 */
import { PdfPage, buildPdf, jpegInfo, textWidth, wrapLines } from "../pdf/simplePdf.js";
import { humanizePaymentMode } from "./paymentMode.js";
import { categoryBreakdown, hasMixedCategories, lineCategory } from "./categoryBreakdown.js";

const INK = [0.13, 0.12, 0.19];
const MUTED = [0.42, 0.41, 0.46];
const BRAND = [0.75, 0.17, 0.16];
const RULE = [0.86, 0.85, 0.82];
const BAND = [0.95, 0.95, 0.94];
const BOX = [0.973, 0.976, 0.984];
const BOX_EDGE = [0.88, 0.89, 0.91];
const TIME_ZONE = "Asia/Kolkata";

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function belowThousand(n) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/** 125000 → "One Lakh Twenty Five Thousand" (Indian numbering). */
export function amountInWords(amount) {
  let n = Math.floor(Math.abs(Number(amount) || 0));
  if (n === 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${amountInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(" ");
}

function formatRupees(amount) {
  const value = Number(amount) || 0;
  return `Rs. ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value, withTime = false) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
  }).format(date).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

function addressLine(donor = {}) {
  return [donor.address, donor.city, donor.state, donor.pincode, donor.country]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");
}

/** Lines describing what was given: schemes with quantities, or the purpose. */
export function receiptItems(donation) {
  const schemes = Array.isArray(donation?.schemes) ? donation.schemes : [];
  // A donation split across types names the type on each line.
  const mixed = hasMixedCategories(donation);
  const items = schemes
    .filter((scheme) => scheme && (scheme.schemeName || scheme.schemeId))
    .map((scheme) => {
      const quantity = Number(scheme.quantity) || 1;
      const subtotal = Number(scheme.subtotal) || (Number(scheme.amount) || 0) * quantity;
      const type = mixed ? lineCategory(scheme, donation) : "";
      return {
        label: `${scheme.schemeName || scheme.schemeId}${quantity > 1 ? ` x ${quantity}` : ""}${
          type ? ` (${type})` : ""
        }`,
        amount: subtotal,
      };
    });
  if (items.length) return items;
  return [{ label: donation?.purpose || "General donation", amount: Number(donation?.amount) || 0 }];
}

/**
 * @param {object} donation  DonateNowSubmission (plain object), status success
 * @param {object} org       { name, address, email, phone, footerText, logo }
 *                            `logo` is a JPEG Buffer (lib/donations/receiptOrg.js
 *                            loads MESCO's); without it the name heads the page.
 */
export function buildReceiptPdf(donation, org = {}) {
  const left = 48;
  const right = 547;
  const width = right - left;
  const center = left + width / 2;
  const top = 770;
  const floor = 48;
  const orgName = org.name || "MESCO Trust";
  const label = (target, text, x, yPos, align = "left") =>
    target.text(text.toUpperCase(), x, yPos, { size: 7.5, bold: true, color: MUTED, spacing: 0.7, align });

  const pages = [];
  let page;
  let y;
  const newPage = () => {
    page = new PdfPage(595, 842);
    pages.push(page);
    page.rect(left, 798, width, 4.5, BRAND);
    y = top;
    if (pages.length > 1) {
      page.text(`${orgName}  |  Donation receipt ${donation.receiptNumber || donation.orderId || ""} (continued)`, left, y, {
        size: 9,
        color: MUTED,
      });
      y -= 28;
    }
  };
  /** Starts a new page when the next `height` points wouldn't fit. */
  const room = (height) => {
    if (y - height < floor) newPage();
  };

  // Header: logo (or the name) on the left, the title on the right.
  newPage();
  const logo = jpegInfo(org.logo) ? org.logo : null;
  if (logo) {
    const info = jpegInfo(logo);
    const logoHeight = 52;
    const logoWidth = Math.min(170, (logoHeight * info.width) / info.height);
    page.image("Logo", left, y - 42, logoWidth, (logoWidth * info.height) / info.width);
  } else {
    page.text(orgName, left, y - 18, { size: 20, bold: true, color: INK });
  }
  page.text("DONATION RECEIPT", right, y - 16, { size: 18, bold: true, color: BRAND, align: "right" });
  page.text("Thank you for your generosity", right, y - 32, { size: 9, color: MUTED, align: "right" });
  y -= logo ? 68 : 46;
  if (logo) {
    page.text(orgName, left, y, { size: 12, bold: true, color: INK });
    y -= 16;
  }
  for (const line of wrapLines(org.address || "", width, 9)) {
    page.text(line, left, y, { size: 9, color: MUTED });
    y -= 12.5;
  }
  const contact = [org.email, org.phone].filter(Boolean).join("  |  ");
  if (contact) {
    page.text(contact, left, y, { size: 9, color: MUTED });
    y -= 12.5;
  }
  y -= 6;
  page.line(left, y, right, y, BRAND, 1.2);
  y -= 26;

  // Receipt facts, two columns, values in bold.
  const facts = [
    ["Receipt number", donation.receiptNumber || "", "Not issued"],
    ["Receipt date", formatDate(donation.receiptIssuedAt || donation.completedAt || donation.createdAt), "-"],
    ["Order ID", donation.orderId || "", "-"],
    ["Donation date & time", formatDate(donation.completedAt || donation.createdAt, true), "-"],
  ];
  facts.forEach(([name, value, empty], index) => {
    const x = index % 2 === 0 ? left : center;
    const rowY = y - Math.floor(index / 2) * 39;
    label(page, name, x, rowY);
    page.text(value || empty, x, rowY - 16, { size: 11, bold: true, color: value ? INK : MUTED });
  });
  y -= 39 + 30;
  page.line(left, y, right, y, RULE);
  y -= 22;

  // Donor
  const donor = donation.donor || {};
  const panAndAddress = [donor.pan ? `PAN: ${String(donor.pan).toUpperCase()}` : "", addressLine(donor)]
    .filter(Boolean)
    .join("  |  ");
  const donorLines = [
    [donor.email, donor.mobile].filter(Boolean).join("  |  "),
    // Wrapped only when too long (wrapping turns the wide "  |  " into " | ").
    ...(textWidth(panAndAddress, 10) <= width ? [panAndAddress] : wrapLines(panAndAddress, width, 10)),
  ].filter(Boolean);
  room(44 + donorLines.length * 15);
  label(page, "Received with thanks from", left, y);
  y -= 21;
  page.text(donor.name || "-", left, y, { size: 15.5, bold: true, color: INK });
  y -= 19;
  for (const line of donorLines) {
    page.text(line, left, y, { size: 10, color: INK });
    y -= 15;
  }
  y -= 6;
  page.line(left, y, right, y, RULE);
  y -= 24;

  // Items
  const itemHeader = () => {
    page.rect(left, y - 9, width, 26, BAND);
    label(page, "Donation", left + 10, y);
    label(page, "Amount", right - 10, y, "right");
    y -= 30;
  };
  room(30 + 30);
  itemHeader();
  for (const item of receiptItems(donation)) {
    const lines = wrapLines(item.label, width - 150, 10.5);
    const height = (lines.length - 1) * 14 + 28;
    if (y - height < floor) {
      newPage();
      itemHeader();
    }
    lines.forEach((line, index) => {
      page.text(line, left + 10, y - index * 14, { size: 10.5, color: INK });
    });
    page.text(formatRupees(item.amount), right - 10, y, { size: 10.5, color: INK, align: "right" });
    const bottom = y - (lines.length - 1) * 14 - 12;
    page.line(left, bottom, right, bottom, RULE);
    y = bottom - 22;
  }
  room(48);
  y -= 2;
  page.text("Total received", left + 10, y, { size: 12, bold: true, color: INK });
  page.text(formatRupees(donation.amount), right - 10, y, { size: 14, bold: true, color: BRAND, align: "right" });
  y -= 21;
  page.text(`Rupees ${amountInWords(donation.amount)} only`, left + 10, y, { size: 9, italic: true, color: MUTED });
  y -= 22;

  // Payment details in a rounded box, three to a row.
  const payment = donation.payment || {};
  const details = [
    ["Payment mode", humanizePaymentMode(payment.paymentMode) || humanizePaymentMode(payment.gateway)],
    ["Transaction ID", payment.transactionId || ""],
    ["Bank reference", payment.bankRefNo || ""],
    ["Donation category", donation.donationCategory || ""],
    // Each type's total when the donation is split across types.
    ...(hasMixedCategories(donation)
      ? categoryBreakdown(donation).map((group) => [`${group.category} total`, formatRupees(group.total)])
      : []),
  ].filter(([, value]) => value);
  if (details.length) {
    const rows = Math.ceil(details.length / 3);
    const boxHeight = rows * 36 + 18;
    room(boxHeight + 4);
    const boxTop = y;
    page.roundRect(left, boxTop - boxHeight, width, boxHeight, 6, { fill: BOX, stroke: BOX_EDGE });
    const column = (width - 36) / 3;
    details.forEach(([name, value], index) => {
      const x = left + 18 + (index % 3) * column;
      const rowY = boxTop - 21 - Math.floor(index / 3) * 36;
      label(page, name, x, rowY);
      page.text(wrapLines(value, column - 10, 10.5, true)[0] || value, x, rowY - 15, { size: 10.5, bold: true, color: INK });
    });
    y = boxTop - boxHeight - 30;
  }

  // Closing: MESCO's registration / 80G text (Admin > System > Receipts), then thanks.
  const footerLines = wrapLines(org.footerText || "", width, 8.5);
  room(56 + footerLines.length * 11.5);
  page.line(left, y, right, y, RULE);
  y -= 20;
  for (const line of footerLines) {
    if (line) page.text(line, center, y, { size: 8.5, color: INK, align: "center" });
    y -= 11.5;
  }
  if (footerLines.length) y -= 6;
  page.text(`Thank you for supporting ${orgName}.`, center, y, { size: 11, bold: true, color: BRAND, align: "center" });
  y -= 15;
  page.text("This is a computer-generated receipt and does not need a signature.", center, y, {
    size: 8,
    color: MUTED,
    align: "center",
  });

  return buildPdf(pages, {
    title: `Donation receipt ${donation.receiptNumber || donation.orderId || ""}`.trim(),
    images: logo ? { Logo: logo } : {},
  });
}

/** File name for the download, e.g. "MESCO-receipt-202600123.pdf". */
export function receiptFileName(donation) {
  const ref = String(donation?.receiptNumber || donation?.orderId || "donation")
    .replace(/^MESCO\//, "")
    .replace(/[^A-Za-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `MESCO-receipt-${ref}.pdf`;
}
