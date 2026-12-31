/**
 * What a Blog Listing section asks for when it opens: page 1, no search, no
 * category. Shared by the section and lib/serverBlockData.js. Pure.
 */
export function blogListingPageSize(props) {
  return Math.max(1, Math.min(50, Number(props?.blogListingPageSize) || 6));
}

export function blogListingQuery(props) {
  return { page: "1", limit: String(blogListingPageSize(props)) };
}
