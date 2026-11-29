import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { formatDateTime } from "@/lib/formatDate";
import {
  createExportResponse,
  normalizeDateRange,
  normalizeText,
  parseDate,
  parseRequestedColumns,
} from "@/lib/adminExportService";
import { PROFILE_STATUS_LABELS, exportCell } from "@/lib/alumni/alumniRules";
import { buildAdminProfileFilter } from "@/lib/alumni/alumniAdmin";

export const dynamic = "force-dynamic";

// Every value is passed through exportCell: members type these fields
// themselves, and a cell starting with "=" would run as a formula in Excel.
const column = (key, label, accessor) => ({ key, label, accessor: (item) => exportCell(accessor(item)) });

const ALUMNI_EXPORT_COLUMNS = [
  column("fullName", "Name", (item) => item.fullName || ""),
  column("email", "Email", (item) => item.email || ""),
  column("phone", "Phone", (item) => item.phone || ""),
  column("institution", "Institution / programme", (item) => item.institution || ""),
  column("batchYear", "Batch (year finished)", (item) => item.batchYear || ""),
  column("course", "Course", (item) => item.course || ""),
  column("country", "Country", (item) => item.country || ""),
  column("city", "City", (item) => item.city || ""),
  column("profession", "Profession", (item) => item.profession || ""),
  column("jobTitle", "Job title", (item) => item.jobTitle || ""),
  column("organisation", "Organisation", (item) => item.organisation || ""),
  column("linkedinUrl", "LinkedIn", (item) => item.linkedinUrl || ""),
  column("status", "Status", (item) => PROFILE_STATUS_LABELS[item.status] || item.status || ""),
  column("showInDirectory", "Listed in directory", (item) => (item.showInDirectory === false ? "No" : "Yes")),
  column("featured", "Featured", (item) => (item.featured ? "Yes" : "No")),
  column("submittedAt", "Joined", (item) => formatDateTime(item.submittedAt || item.createdAt)),
  column("reviewedAt", "Reviewed", (item) => (item.reviewedAt ? formatDateTime(item.reviewedAt) : "")),
];

export async function POST(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const body = await req.json().catch(() => ({}));
    const mode = normalizeText(body?.type, "csv_filtered").toLowerCase();
    const format = mode === "xlsx_all" || mode === "custom" ? "xlsx" : normalizeText(body?.format, "csv").toLowerCase();
    const columns = mode === "custom" ? parseRequestedColumns(body?.columns, ALUMNI_EXPORT_COLUMNS) : ALUMNI_EXPORT_COLUMNS;
    const filter = mode === "csv_filtered" ? buildAdminProfileFilter(body?.filters || {}) : {};
    if (mode === "custom") {
      // Custom export's date range is "joined between".
      const { dateFrom, dateTo } = normalizeDateRange(parseDate(body?.dateFrom), parseDate(body?.dateTo, { endOfDay: true }));
      if (dateFrom || dateTo) {
        filter.createdAt = {};
        if (dateFrom) filter.createdAt.$gte = dateFrom;
        if (dateTo) filter.createdAt.$lte = dateTo;
      }
    }

    await connectDB();
    const records = await AlumniProfile.find(filter).sort({ fullName: 1 }).lean();
    return await createExportResponse({
      records,
      columns,
      format,
      mode,
      filenamePrefix: "alumni-members",
      sheetName: "Alumni Members",
    });
  } catch (err) {
    console.error("[admin/alumni] export failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to export alumni members" }, { status: 500 });
  }
}
