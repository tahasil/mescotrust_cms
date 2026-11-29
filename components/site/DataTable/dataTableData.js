/**
 * DataTable: defaults and normalisers shared by the public component and its
 * EditForm. Pure module (no React, no browser APIs).
 *
 * Stored shape:
 *   dataTableColumns: [{ id, label, type: "text" | "number" }]
 *   dataTableRows:    [{ cells: { [columnId]: string }, emphasis: boolean }]
 * Cells are keyed by column id so reordering or deleting a column in the
 * editor never shifts values into the wrong column.
 */

export const DATA_TABLE_PREFIX = "dataTable";
export const DATA_TABLE_MAX_COLUMNS = 12;
export const DATA_TABLE_MAX_ROWS = 200;

export const DATA_TABLE_COLUMN_TYPE_OPTIONS = [
  { label: "Text (left aligned)", value: "text" },
  { label: "Number (right aligned)", value: "number" },
];

export const DATA_TABLE_MOBILE_LAYOUT_OPTIONS = [
  { label: "Scroll sideways (first column stays visible)", value: "scroll" },
  { label: "Stack each row as a card", value: "cards" },
];

export function newColumnId() {
  return `col${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const EXAMPLE_COLUMNS = [
  { id: "year", label: "Year", type: "text" },
  { id: "students", label: "Students supported", type: "number" },
  { id: "amount", label: "Amount (₹)", type: "number" },
];

export const DATA_TABLE_DEFAULT_PROPS = {
  dataTableSubTitle: "At a glance",
  dataTableMainTitle: "Scholarships *awarded*",
  dataTableTitleEnabled: true,
  dataTableSubTitleEnabled: true,
  dataTableIntro: "",
  dataTableSourceNote: "Example data. Edit this table in the admin panel.",
  dataTableHeaderHighlight: true,
  dataTableStriped: true,
  dataTableStickyFirstColumn: true,
  dataTableFirstColumnIsHeader: true,
  dataTableFormatNumbers: true,
  dataTableMobileLayout: "scroll",
  dataTableSubTitleColorKey: "",
  dataTableMainTitleColorKey: "",
  dataTableTextColorKey: "",
  dataTableHeaderBgColorKey: "",
  dataTableHeaderTextColorKey: "",
  dataTableStripeBgColorKey: "",
  dataTableBorderColorKey: "",
  dataTableCardBgColorKey: "",
  dataTableColumns: EXAMPLE_COLUMNS,
  dataTableRows: [
    { cells: { year: "2022-23", students: "1180", amount: "16450000" }, emphasis: false },
    { cells: { year: "2023-24", students: "1240", amount: "18500000" }, emphasis: false },
    { cells: { year: "2024-25", students: "1315", amount: "20120000" }, emphasis: false },
    { cells: { year: "Total", students: "3735", amount: "55070000" }, emphasis: true },
  ],
};

function cleanString(value, max = 300) {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function toBool(value, fallback) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export function normalizeDataTableColumns(columns) {
  const list = Array.isArray(columns) ? columns.slice(0, DATA_TABLE_MAX_COLUMNS) : [];
  const seen = new Set();
  return list.map((column, index) => {
    const input = column && typeof column === "object" ? column : {};
    let id = cleanString(input.id, 40).replace(/[^a-zA-Z0-9_-]/g, "");
    if (!id || seen.has(id)) id = `c${index + 1}${id ? `_${index}` : ""}`;
    seen.add(id);
    return {
      id,
      label: cleanString(input.label, 80),
      type: input.type === "number" ? "number" : "text",
    };
  });
}

export function normalizeDataTableRows(rows, columns) {
  const list = Array.isArray(rows) ? rows.slice(0, DATA_TABLE_MAX_ROWS) : [];
  return list.map((row) => {
    const input = row && typeof row === "object" ? row : {};
    const sourceCells = input.cells && typeof input.cells === "object" ? input.cells : {};
    const cells = {};
    // Keep only cells for columns that still exist.
    columns.forEach((column) => {
      cells[column.id] = cleanString(sourceCells[column.id], 400);
    });
    return { cells, emphasis: toBool(input.emphasis, false) };
  });
}

export function normalizeDataTableProps(props) {
  const input = props && typeof props === "object" ? props : {};
  const d = DATA_TABLE_DEFAULT_PROPS;
  const hasColumns = Array.isArray(input.dataTableColumns);
  const columns = normalizeDataTableColumns(hasColumns ? input.dataTableColumns : d.dataTableColumns);
  const rows = normalizeDataTableRows(
    hasColumns || Array.isArray(input.dataTableRows) ? input.dataTableRows : d.dataTableRows,
    columns,
  );
  const str = (key, max) => (input[key] != null ? cleanString(input[key], max) : d[key]);
  return {
    dataTableSubTitle: str("dataTableSubTitle", 120),
    dataTableMainTitle: str("dataTableMainTitle", 160),
    dataTableTitleEnabled: toBool(input.dataTableTitleEnabled, true),
    dataTableSubTitleEnabled: toBool(input.dataTableSubTitleEnabled, true),
    dataTableIntro: input.dataTableIntro != null ? cleanString(input.dataTableIntro, 800) : "",
    dataTableSourceNote: str("dataTableSourceNote", 300),
    dataTableHeaderHighlight: toBool(input.dataTableHeaderHighlight, true),
    dataTableStriped: toBool(input.dataTableStriped, true),
    dataTableStickyFirstColumn: toBool(input.dataTableStickyFirstColumn, true),
    dataTableFirstColumnIsHeader: toBool(input.dataTableFirstColumnIsHeader, true),
    dataTableFormatNumbers: toBool(input.dataTableFormatNumbers, true),
    dataTableMobileLayout: input.dataTableMobileLayout === "cards" ? "cards" : "scroll",
    dataTableSubTitleColorKey: cleanString(input.dataTableSubTitleColorKey, 80),
    dataTableMainTitleColorKey: cleanString(input.dataTableMainTitleColorKey, 80),
    dataTableTextColorKey: cleanString(input.dataTableTextColorKey, 80),
    dataTableHeaderBgColorKey: cleanString(input.dataTableHeaderBgColorKey, 80),
    dataTableHeaderTextColorKey: cleanString(input.dataTableHeaderTextColorKey, 80),
    dataTableStripeBgColorKey: cleanString(input.dataTableStripeBgColorKey, 80),
    dataTableBorderColorKey: cleanString(input.dataTableBorderColorKey, 80),
    dataTableCardBgColorKey: cleanString(input.dataTableCardBgColorKey, 80),
    dataTableColumns: columns,
    dataTableRows: rows,
  };
}

/**
 * Plain numbers typed into a Number column ("16450000") are shown with Indian
 * grouping ("1,64,50,000"). Anything else ("₹4.17 Cr", "1,200", "n/a") is
 * shown exactly as typed.
 */
export function formatDataTableCell(value, column, formatNumbers) {
  const text = String(value ?? "");
  if (!formatNumbers || column.type !== "number") return text;
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text;
  const n = Number(text);
  if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER) return text;
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
