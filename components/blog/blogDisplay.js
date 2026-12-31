function toText(value) {
  return String(value || "").trim();
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const INDIA = 5.5 * 60 * 60 * 1000;

/** The day a post went online, in India: a post published there before 05:30 had the day before on it. */
export function getPostDay(value) {
  const date = new Date(value || NaN);
  if (Number.isNaN(date.getTime())) return null;
  const india = new Date(date.getTime() + INDIA);
  return { day: india.getUTCDate(), month: india.getUTCMonth(), monthName: MONTHS[india.getUTCMonth()], year: india.getUTCFullYear() };
}

export function formatPostDate(value) {
  const post = getPostDay(value);
  return post ? `${post.monthName} ${post.day}, ${post.year}` : "";
}

export function getBlogImageSources(post) {
  const desktop =
    toText(post?.featuredImageDesktop) ||
    toText(post?.featuredImage) ||
    toText(post?.featuredImageMobile);
  const mobile = toText(post?.featuredImageMobile) || desktop;
  return { desktop, mobile };
}
