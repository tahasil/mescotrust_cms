import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import Form from "@/models/Form";
import FormSubmission from "@/models/FormSubmission";
import { canAccessFormBuilder } from "@/lib/forms/access";
import { createExportResponse, parseRequestedColumns } from "@/lib/adminExportService";
import {
  buildSubmissionExportColumns,
  buildSubmissionFilter,
  getOrderedFormQuestions,
  getSubmissionSortOrder,
  normalizeDateRange,
  normalizeText,
  parseBooleanFilter,
  parseDate,
  parseSubmissionSort,
} from "@/lib/forms/submissionUtils";

function parseFilters(input) {
  const source = input && typeof input === "object" ? input : {};
  const search = normalizeText(source.search);
  const isRead = parseBooleanFilter(source.isRead || "all");
  const sort = parseSubmissionSort(source.sort);
  const parsedFrom = parseDate(source.dateFrom);
  const parsedTo = parseDate(source.dateTo, { endOfDay: true });
  const { dateFrom, dateTo } = normalizeDateRange(parsedFrom, parsedTo);
  return { search, isRead, sort, dateFrom, dateTo };
}

function parseCustomDateRange(input) {
  const source = input && typeof input === "object" ? input : {};
  const parsedFrom = parseDate(source.dateFrom);
  const parsedTo = parseDate(source.dateTo, { endOfDay: true });
  return normalizeDateRange(parsedFrom, parsedTo);
}

function resolveMode(rawType) {
  const normalized = normalizeText(rawType).toLowerCase();
  if (normalized === "xlsx_all") return "xlsx_all";
  if (normalized === "custom") return "custom";
  return "csv_filtered";
}

function resolveFormat(mode, rawFormat) {
  if (mode === "xlsx_all") return "xlsx";
  const normalized = normalizeText(rawFormat).toLowerCase();
  if (normalized === "xlsx") return "xlsx";
  return "csv";
}

export async function POST(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!canAccessFormBuilder(session)) {
    return NextResponse.json({ error: "Forbidden: insufficient role" }, { status: 403 });
  }

  try {
    await connectDB();

    const formId = normalizeText(params?.formId);
    if (!formId) {
      return NextResponse.json({ error: "formId is required" }, { status: 400 });
    }

    const form = await Form.findOne(
      { formId },
      {
        _id: 1,
        formId: 1,
        name: 1,
        "formSchema.questions.fieldKey": 1,
        "formSchema.questions.fieldName": 1,
        "formSchema.questions.label": 1,
        "formSchema.questions.type": 1,
        "formSchema.questions.order": 1,
        "formSchema.questions.options": 1,
      },
    ).lean();
    if (!form) {
      return NextResponse.json({ error: "Form not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const mode = resolveMode(body?.type);
    const format = resolveFormat(mode, body?.format);

    const questions = getOrderedFormQuestions(form.formSchema);
    const allColumns = buildSubmissionExportColumns(questions);
    const selectedColumns =
      mode === "custom" ? parseRequestedColumns(body?.columns, allColumns) : allColumns;

    let search = "";
    let isRead = null;
    let sort = "createdAt_desc";
    let dateFrom = null;
    let dateTo = null;

    if (mode === "csv_filtered") {
      const parsed = parseFilters(body?.filters);
      search = parsed.search;
      isRead = parsed.isRead;
      sort = parsed.sort;
      dateFrom = parsed.dateFrom;
      dateTo = parsed.dateTo;
    } else if (mode === "custom") {
      const parsed = parseCustomDateRange(body);
      dateFrom = parsed.dateFrom;
      dateTo = parsed.dateTo;
      sort = parseSubmissionSort(body?.sort);
    }

    const filter = buildSubmissionFilter({ formId, isRead, search, dateFrom, dateTo });
    const sortOrder = getSubmissionSortOrder(sort);

    const projection = {
      _id: 1,
      formId: 1,
      isRead: 1,
      createdAt: 1,
      source: 1,
      pagePath: 1,
      payloadByFieldNameSnapshot: 1,
      payloadByFieldKey: 1,
    };

    const submissions = await FormSubmission.find(filter, projection).sort({ createdAt: sortOrder }).lean();

    return await createExportResponse({
      records: submissions,
      columns: selectedColumns,
      format,
      mode,
      filenamePrefix: form.formId,
      sheetName: form.name || form.formId,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to export submissions" },
      { status: 500 },
    );
  }
}
