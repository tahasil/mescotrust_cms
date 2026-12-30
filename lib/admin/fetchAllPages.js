/**
 * Loads a whole admin list, 100 records at a time. The list APIs send 50 when
 * no page is asked for, so a screen that filters in the browser has to ask for
 * every page or its older records can't be reached at all.
 */
export async function fetchAllPages(url, init) {
  const items = [];
  for (let page = 1, totalPages = 1; page <= totalPages; page += 1) {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}limit=100&page=${page}`, { cache: "no-store", ...init });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Couldn't load the list");
    }
    const data = await res.json();
    if (Array.isArray(data)) return data;
    items.push(...(data.items || []));
    totalPages = data.totalPages || 1;
  }
  // A record added while loading moves the pages along by one: keep each once.
  return [...new Map(items.map((item) => [String(item._id), item])).values()];
}
