/**
 * Department contacts (BRD-9 / BRD-10).
 *
 * The list is kept once, on the Contact Us page's Contact Us section. Any other
 * page (the Volunteer page, for its SPOC) adds a Contact Us section set to
 * "Department contacts only"; by default it shows the Contact Us page's list,
 * filtered to the departments it names, loaded on the server by
 * lib/serverBlockData.js through lib/contacts/departmentContactsServer.js.
 * Everything here is pure and safe in client components.
 */

export const CONTACT_LAYOUT_FORM = "form";
export const CONTACT_LAYOUT_DEPARTMENTS = "departments";
export const DEPT_SOURCE_CONTACT_PAGE = "contact-page";
export const DEPT_SOURCE_OWN = "own";
export const DEFAULT_CONTACT_PAGE_PATH = "/get-involved/contact-us";

const text = (value) => (value == null ? "" : String(value)).trim();

/** Saved department rows (array or JSON string) without unpublished ones. */
export function normalizeDepartments(raw) {
  let list = raw;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter((dept) => dept && typeof dept === "object" && dept.active !== false && text(dept.name));
}

/** Department names from the "Only these departments" field, lower-cased. */
export function parseDepartmentFilter(value) {
  const list = Array.isArray(value) ? value : text(value).split(/[,\n]/);
  return list.map((name) => text(name).toLowerCase()).filter(Boolean);
}

/** Keep only the named departments, in the order the list has them. */
export function filterDepartments(departments, filterValue) {
  const names = parseDepartmentFilter(filterValue);
  if (names.length === 0) return departments;
  return departments.filter((dept) => names.includes(text(dept.name).toLowerCase()));
}

export function isDepartmentsOnlyBlock(props) {
  return text(props?.contactUsLayout) === CONTACT_LAYOUT_DEPARTMENTS;
}

export function usesSharedDepartments(props) {
  return isDepartmentsOnlyBlock(props) && text(props?.contactUsDeptSource) !== DEPT_SOURCE_OWN;
}
