/**
 * For every link field in the admin. "!!!!" typed into the header ribbon went live on every page.
 * Menu headings that lead nowhere are stored as javascript:void(0); that stays allowed.
 */
export const LINK_ERROR = "Enter a page on this website starting with /, or a full address starting with https://.";

export function isLink(value) {
  const text = String(value ?? "").trim();
  return !text || /^(https?:\/\/[^\s/]+\.[^\s]+|[/#?]\S*|(mailto|tel):\S+|javascript:void\(0\);?)$/i.test(text);
}

export const linkRule = {
  validator: (_, value) => (isLink(value) ? Promise.resolve() : Promise.reject(new Error(LINK_ERROR))),
};
