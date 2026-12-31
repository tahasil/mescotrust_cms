/**
 * Public blog list, shared by GET /api/public/blogs and the server render of
 * the Blog Listing section, so both always return the same posts.
 *
 * Params (strings, like the query string): page, limit, category (id), search,
 * locale, fields=sidebar|archive
 */
import Blog from "@/models/Blog";
import BlogCategory from "@/models/BlogCategory";
import ThemeConfig from "@/models/ThemeConfig";
import { PUBLIC_BLOG_SELECT } from "@/lib/blogs/publicBlogFields";

/** Reads params from a URLSearchParams or a plain object. */
function readParam(params, key) {
  if (!params) return null;
  if (typeof params.get === "function") return params.get(key);
  const value = params[key];
  return value == null ? null : String(value);
}

export async function queryPublicBlogs(params) {
  const page = Math.max(1, parseInt(readParam(params, "page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(readParam(params, "limit") || "20", 10)));
  const category = readParam(params, "category") || null;
  const search = readParam(params, "search")?.trim() || null;
  const fieldsMode = (readParam(params, "fields") || "").toLowerCase();
  const locale = readParam(params, "locale") || null;

  const filter = { status: "published" };
  if (category) filter["category"] = category;
  if (locale) filter.locale = locale;
  if (search) {
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { title: new RegExp(safe, "i") },
      { excerpt: new RegExp(safe, "i") },
      { slug: new RegExp(safe, "i") },
    ];
  }

  const select =
    fieldsMode === "sidebar"
      ? "_id slug title featuredImage featuredImageMobile featuredImageDesktop publishedAt"
      : fieldsMode === "archive"
        ? "_id publishedAt"
        : null;
  const includeTotal = fieldsMode !== "sidebar" && fieldsMode !== "archive";

  const findQuery = Blog.find(filter)
    .sort({ publishedAt: -1, updatedAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  findQuery.select(select || PUBLIC_BLOG_SELECT);
  if (!select) findQuery.populate("category");

  const blogsPromise = findQuery.lean();
  const totalPromise = includeTotal ? Blog.countDocuments(filter) : Promise.resolve(null);
  const [blogs, total] = await Promise.all([blogsPromise, totalPromise]);

  return {
    items: blogs,
    total: total ?? blogs.length,
    page,
    limit,
    totalPages: includeTotal ? Math.ceil(total / limit) : 1,
  };
}

export function listBlogCategories() {
  return BlogCategory.find().sort({ order: 1, name: 1 }).lean();
}

/** The "comments on blog posts" switch, on unless it was switched off. */
async function areBlogCommentsEnabled() {
  const theme = await ThemeConfig.findOne({
    $or: [{ themeKey: "default" }, { themeKey: { $exists: false } }],
  })
    .sort({ updatedAt: -1 })
    .select("blogCommentsEnabled")
    .lean();
  return theme?.blogCommentsEnabled !== false;
}

/** Everything a Blog Listing section shows first. The cards never use `content`. */
export async function loadBlogListing(query) {
  const [list, categories, commentsEnabled] = await Promise.all([
    queryPublicBlogs(query),
    listBlogCategories(),
    areBlogCommentsEnabled(),
  ]);
  return {
    items: list.items.map(({ content: _content, ...post }) => post),
    total: list.total,
    totalPages: list.totalPages,
    categories,
    commentsEnabled,
  };
}
