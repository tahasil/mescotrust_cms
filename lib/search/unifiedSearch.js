const { connectDB } = require("../db");
const Page = require("../../models/Page");
const Blog = require("../../models/Blog");
const BlogCategory = require("../../models/BlogCategory");
const Event = require("../../models/Event");
const PdfSearchIndex = require("../../models/PdfSearchIndex");
const { extractSnippet } = require("../pdf/extractor");
const { reportCards, reportYear } = require("../pdf/reportCards");
const { withoutHiddenBlocks } = require("../visibleBlocks");
const { queryMatcher, searchWords, wordRegex } = require("./searchWords");

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Recursively collects all searchable strings from a page layout block's props.
 */
// Prop keys that hold settings, links or media rather than words on the page.
const NON_TEXT_KEY = /(color|bg|class|padding|margin|target|image|img|icon|url|link|href|src|video|align|width|height|size|font|style|mode|variant|position|type|key|slug|shortcode|placeholder|order|fields?$|enabled|visible|config$|validation|currency|error|success(title|message|text)|overlay|ease$|start$|end$)/i;

// Template pages that /blog, /events and their detail pages are built from.
const TEMPLATE_PAGE_SLUGS = new Set(["blogs", "blog-details", "event-list", "event-deatils"]);

/** True for strings that are settings or paths, not readable text. */
function isNonTextValue(value) {
  const v = value.trim();
  if (/^(\/|https?:|mailto:|tel:|#|data:)/i.test(v)) return true;
  if (/\?size=|\.(webp|jpe?g|png|svg|gif|pdf|mp4)(\?|$)/i.test(v)) return true;
  // Sample headings a section arrives with. The pages don't show them.
  if (/^((section|main) title|sub ?title)( \d+)?$|lorem ipsum/i.test(v)) return true;
  // Single lower-case tokens are option values ("left", "none", "pan").
  if (/^[a-z0-9_-]+$/.test(v)) return true;
  return false;
}

/** Plain readable text: no HTML, no *highlight* markers, no letter-spaced words. */
function cleanSearchText(value) {
  return stripHtml(value)
    .replace(/\*([^*]*)\*/g, "$1")
    .replace(/\*/g, "")
    .replace(/\b(?:[A-Za-z] ){2,}[A-Za-z]\b/g, (m) => m.replace(/ /g, ""))
    // Superscript ordinals a PDF splits off ("1 st April" -> "st") stand alone.
    .replace(/(^|\s)(?:st|nd|rd|th)(?=\s|$)/gi, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// The same notice is listed in two places, once with a long dash and once with
// a short one, so titles are compared by their letters and numbers only.
const titleKey = (title) =>
  String(title || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// PDF text often splits the first letters of a word off ("E ducation", "Hi gh").
// They're joined only when the whole word is also written properly in one of the reports.
const wordsOf = (text) =>
  new Set((String(text || "").match(/\p{L}{2,}/gu) || []).map((word) => word.toLowerCase()));

function joinSplitWords(text, words = wordsOf(text)) {
  return text.replace(/(^|[^\p{L}])(\p{Lu}\p{Ll}?) (\p{Ll}{2,})/gu, (all, before, start, rest) => {
    if (!words.has((start + rest).toLowerCase())) return all;
    // "A long" and "I deal" are two words, "A cademic" isn't.
    if (/^[AI]$/.test(start) && words.has(rest)) return all;
    return `${before}${start}${rest}`;
  });
}

function extractStringsFromProps(obj, strings = []) {
  if (!obj) return strings;
  if (typeof obj === "string") {
    if (isNonTextValue(obj)) return strings;
    const clean = cleanSearchText(obj);
    if (clean.length > 1) strings.push(clean);
    return strings;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      extractStringsFromProps(item, strings);
    }
    return strings;
  }
  if (typeof obj === "object") {
    for (const [key, value] of Object.entries(obj)) {
      // Skip settings, media, links and id fields
      if (NON_TEXT_KEY.test(key) || key === "_id" || key === "id") {
        continue;
      }
      // Text whose own switch is off isn't on the page.
      if (obj[`${key}Enabled`] === false || obj[`${key}Visible`] === false) {
        continue;
      }
      extractStringsFromProps(value, strings);
    }
  }
  return strings;
}

/**
 * Calculates a search relevance score.
 */
function computeScore({
  title = "",
  content = "",
  tags = [],
  exactQuery = "",
  tokens = [],
}) {
  let score = 0;
  const titleLower = title.toLowerCase();
  const queryLower = exactQuery.toLowerCase();

  // Exact title match
  if (titleLower === queryLower) {
    score += 100;
  } else if (titleLower.startsWith(queryLower)) {
    score += 85;
  } else if (titleLower.includes(queryLower)) {
    score += 70;
  }

  // Token matches in title
  let tokenTitleMatches = 0;
  for (const token of tokens) {
    if (titleLower.includes(token)) tokenTitleMatches++;
  }
  if (tokenTitleMatches === tokens.length && tokens.length > 1) {
    score += 60;
  } else if (tokenTitleMatches > 0) {
    score += tokenTitleMatches * 15;
  }

  // Tag matches
  for (const tag of tags) {
    const tLower = String(tag).toLowerCase();
    if (tLower === queryLower) score += 50;
    else if (tLower.includes(queryLower)) score += 30;
  }

  // Content matches
  const contentLower = content.toLowerCase();
  if (contentLower.includes(queryLower)) {
    score += 40;
  } else {
    let tokenContentMatches = 0;
    for (const token of tokens) {
      if (contentLower.includes(token)) tokenContentMatches++;
    }
    score += tokenContentMatches * 10;
  }

  // How much the text is about it: a page that says "dialysis" twenty times comes before one that
  // says it once.
  const about = tokens.map((token) =>
    Math.min(40, 8 * Math.log2(1 + (content.match(wordRegex(token, "giu")) || []).length)),
  );
  if (about.length) score += Math.round(about.reduce((sum, part) => sum + part, 0) / about.length);

  return score;
}

/**
 * Search Pages
 */
async function searchPages({ query, tokens, regex }) {
  const pages = await Page.find({ status: "published" }).lean();
  const results = [];

  for (const page of pages) {
    if (TEMPLATE_PAGE_SLUGS.has(page.slug)) continue;
    const title = page.title || "";
    const metaDesc = page.meta?.metaDescription || "";
    const metaKeywords = page.meta?.metaKeywords || "";

    // Extract all text content from page blocks
    const blockStrings = [];
    let firstImage = String(page.meta?.metaImage || "").trim();
    // Blocks hidden in the Page Builder aren't on the page, so they aren't searched.
    if (Array.isArray(page.layout)) {
      for (const block of withoutHiddenBlocks(page.layout)) {
        if (!block || !block.props) continue;
        extractStringsFromProps(block.props, blockStrings);
        if (!firstImage) {
          // Never a banner's background: those are faded on purpose and look like an empty box here.
          const img = block.props.imageDesktop || block.props.image || block.props.featuredImage;
          if (img && typeof img === "string" && !img.endsWith(".pdf")) {
            firstImage = img;
          }
        }
      }
    }

    const fullContent = [metaDesc, metaKeywords, ...blockStrings].join(" ");
    const matchesTitle = regex.test(title);
    const matchesContent = regex.test(fullContent) || regex.test(`${title} ${fullContent}`);

    if (matchesTitle || matchesContent) {
      const score = computeScore({
        title,
        content: fullContent,
        exactQuery: query,
        tokens,
      });

      // Best excerpt
      let excerpt = "";
      if (matchesContent) {
        excerpt = extractSnippet(fullContent, query, 170);
      } else if (metaDesc) {
        excerpt = metaDesc.slice(0, 170);
      } else if (blockStrings.length > 0) {
        excerpt = blockStrings[0].slice(0, 170);
      }

      results.push({
        id: `page-${page._id}`,
        type: "page",
        typeLabel: "Page",
        title,
        slug: page.slug,
        url: page.slug === "home" ? "/" : `/${page.slug}`,
        excerpt: excerpt || title,
        image: firstImage,
        relevanceScore: score,
      });
    }
  }

  return results;
}

/**
 * Search Events
 */
async function searchEvents({ query, tokens, regex }) {
  const events = await Event.find({ status: "published" }).lean();
  const results = [];

  for (const ev of events) {
    const title = ev.title || "";
    const desc = stripHtml(ev.description || "");
    const content = stripHtml(ev.content || "");
    const tags = Array.isArray(ev.tags) ? ev.tags : [];
    const fullContent = `${desc} ${content} ${ev.location || ""}`;

    const matchesTitle = regex.test(title);
    const matchesContent = regex.test(fullContent);
    const matchesTags = tags.some((t) => regex.test(t));

    if (matchesTitle || matchesContent || matchesTags) {
      const score = computeScore({
        title,
        content: fullContent,
        tags,
        exactQuery: query,
        tokens,
      });

      const excerpt = matchesContent
        ? extractSnippet(fullContent, query, 170)
        : desc || content.slice(0, 170);

      const image = ev.featuredImageDesktop || ev.featuredImageMobile || "";

      results.push({
        id: `event-${ev._id}`,
        type: "event",
        typeLabel: "Event",
        title,
        slug: ev.slug,
        url: `/events/${ev.slug}`,
        excerpt: excerpt || title,
        image,
        date: ev.startDate,
        relevanceScore: score,
      });
    }
  }

  return results;
}

/**
 * Search Blogs
 */
async function searchBlogs({ query, tokens, regex }) {
  const blogs = await Blog.find({ status: "published" })
    .populate("category")
    .lean();
  const results = [];

  for (const b of blogs) {
    const title = b.title || "";
    const excerptRaw = stripHtml(b.excerpt || "");
    const content = stripHtml(b.content || "");
    const categoryName = b.category?.name || "";
    const tags = Array.isArray(b.tags) ? b.tags : [];
    const fullContent = `${excerptRaw} ${content} ${categoryName}`;

    const matchesTitle = regex.test(title);
    const matchesContent = regex.test(fullContent);
    const matchesTags = tags.some((t) => regex.test(t)) || regex.test(categoryName);

    if (matchesTitle || matchesContent || matchesTags) {
      const score = computeScore({
        title,
        content: fullContent,
        tags: [...tags, categoryName],
        exactQuery: query,
        tokens,
      });

      const excerpt = matchesContent
        ? extractSnippet(fullContent, query, 170)
        : excerptRaw || content.slice(0, 170);

      const image = b.featuredImage || b.featuredImageMobile || "";

      results.push({
        id: `blog-${b._id}`,
        type: "blog",
        typeLabel: "Blog",
        title,
        slug: b.slug,
        url: `/blog/${b.slug}`,
        excerpt: excerpt || title,
        image,
        date: b.publishedAt || b.createdAt,
        category: categoryName,
        relevanceScore: score,
      });
    }
  }

  return results;
}

/**
 * Search News (LatestNews items, InMedia clippings, Notices items, news blogs)
 */
async function searchNews({ query, tokens, regex }) {
  const results = [];
  const seenKeys = new Set();

  // 1. Scan published pages for LatestNews, InMedia, and Notices components
  const newsPages = await Page.find({
    status: "published",
    $or: [
      { "layout.baseComponent": "LatestNews" },
      { "layout.baseComponent": "InMedia" },
      { "layout.baseComponent": "Notices" },
    ],
  }).lean();

  for (const page of newsPages) {
    for (const block of withoutHiddenBlocks(page.layout)) {
      const props = block.props || {};

      // A) LatestNews block
      if (block.baseComponent === "LatestNews") {
        const items = Array.isArray(props.latestEvents1Items)
          ? props.latestEvents1Items
          : [];
        for (const it of items) {
          const title = String(it.title || "").trim();
          const date = it.date || "";
          if (!title || seenKeys.has(titleKey(title))) continue;

          if (regex.test(title) || regex.test(date)) {
            seenKeys.add(titleKey(title));
            const score = computeScore({
              title,
              content: date,
              exactQuery: query,
              tokens,
            });

            results.push({
              id: `news-ln-${title.slice(0, 20)}`,
              type: "news",
              typeLabel: "News",
              title,
              url: it.buttonLink || `/${page.slug}`,
              excerpt: it.date ? `Latest News · ${it.date}` : "Latest News announcement",
              date: it.date,
              target: it.target || "_self",
              sourcePage: page.title,
              relevanceScore: score + 10,
            });
          }
        }
      }

      // B) InMedia block (Press Clippings / In the News)
      if (block.baseComponent === "InMedia") {
        const items = Array.isArray(props.inMediaItems) ? props.inMediaItems : [];
        for (const it of items) {
          const name = String(it.name || it.title || "").trim();
          const source = it.source || "";
          const date = it.date || "";
          const description = cleanSearchText(it.description || "");
          if (!name || seenKeys.has(titleKey(name))) continue;

          if (regex.test(name) || regex.test(source) || regex.test(date) || regex.test(description)) {
            seenKeys.add(titleKey(name));
            const score = computeScore({
              title: name,
              content: `${source} ${date} ${description}`,
              exactQuery: query,
              tokens,
            });

            const image = it.imageDesktop || it.image || "";

            results.push({
              id: `news-im-${name.slice(0, 20)}`,
              type: "news",
              typeLabel: "News",
              title: name,
              url: page.slug === "home" ? "/" : `/${page.slug}`,
              excerpt: description || [source, date].filter(Boolean).join(" · ") || "Press Coverage",
              image,
              date,
              source,
              relevanceScore: score + 10,
            });
          }
        }
      }

      // C) Notices block
      if (block.baseComponent === "Notices") {
        const items = Array.isArray(props.noticesItems) ? props.noticesItems : [];
        for (const it of items) {
          const label = String(it.label || "").trim();
          const subLabel = it.subLabel || "";
          if (!label || seenKeys.has(titleKey(label))) continue;

          if (regex.test(label) || regex.test(subLabel)) {
            seenKeys.add(titleKey(label));
            const score = computeScore({
              title: label,
              content: subLabel,
              exactQuery: query,
              tokens,
            });

            results.push({
              id: `news-notice-${label.slice(0, 20)}`,
              type: "news",
              typeLabel: "News",
              title: label,
              url: it.link || `/${page.slug}`,
              excerpt: subLabel ? `Notice · ${subLabel}` : "Official Notice",
              target: it.target || "_self",
              relevanceScore: score + 5,
            });
          }
        }
      }
    }
  }

  // 2. Also check if any Blog has "news" in category or tags
  const newsBlogs = await Blog.find({
    status: "published",
    $or: [{ tags: /news/i }],
  })
    .populate("category")
    .lean();

  for (const b of newsBlogs) {
    if (seenKeys.has(titleKey(b.title))) continue;
    if (regex.test(b.title) || regex.test(b.excerpt || "") || regex.test(b.content || "")) {
      seenKeys.add(titleKey(b.title));
      const score = computeScore({
        title: b.title,
        content: `${b.excerpt || ""} ${b.content || ""}`,
        exactQuery: query,
        tokens,
      });

      results.push({
        id: `news-blog-${b._id}`,
        type: "news",
        typeLabel: "News",
        title: b.title,
        slug: b.slug,
        url: `/blog/${b.slug}`,
        excerpt: extractSnippet(b.excerpt || b.content || "", query, 170) || b.title,
        image: b.featuredImage || "",
        date: b.publishedAt || b.createdAt,
        relevanceScore: score,
      });
    }
  }

  return results;
}

/**
 * Search Annual Reports (title, year, and extracted PDF text)
 */
async function searchAnnualReports({ query, tokens, regex }) {
  const results = [];
  const seenUrls = new Set();
  const urlKey = (url) => String(url || "").trim().toLowerCase();
  const withoutText = (year) =>
    year
      ? `MESCO Annual Report for the financial year ${year}. Document available in PDF.`
      : "MESCO Annual Report. Document available in PDF.";

  const [indexedPdfs, arPage] = await Promise.all([
    PdfSearchIndex.find({
      $or: [
        { category: "annual-report" },
        { title: /annual/i },
        { title: /report/i },
        { filename: /annual/i },
        { filename: /report/i },
      ],
    }).lean(),
    Page.findOne({
      slug: { $in: ["media/annual-reports", "annual-reports"] },
      status: "published",
    }).lean(),
  ]);

  // The title, year and cover come from the card on the Annual Reports page. The index may only know
  // the file name: a PDF is read when it's uploaded, before it has a card.
  const cards = reportCards(withoutHiddenBlocks(arPage?.layout || []));
  const cardByUrl = new Map(cards.map((card) => [urlKey(card.url), card]));

  let reportWords;
  for (const doc of indexedPdfs) {
    const card = cardByUrl.get(urlKey(doc.url));
    const title = card?.title || doc.title || doc.filename;
    const year = card?.year || reportYear(title, doc.year);
    const extractedText = doc.extractedText || "";

    const matchesTitle = regex.test(title);
    const matchesYear = year && regex.test(year);
    const matchesPdfText = extractedText && regex.test(extractedText);

    if (matchesTitle || matchesYear || matchesPdfText) {
      seenUrls.add(urlKey(doc.url));
      const score = computeScore({
        title,
        content: extractedText,
        tags: [year],
        exactQuery: query,
        tokens,
      });

      let excerpt = card?.description || withoutText(year);
      if (matchesPdfText) {
        reportWords ||= wordsOf(indexedPdfs.map((pdf) => pdf.extractedText || "").join(" "));
        excerpt = extractSnippet(joinSplitWords(cleanSearchText(extractedText), reportWords), query, 170);
      }

      results.push({
        id: `report-${doc._id}`,
        type: "report",
        typeLabel: "Annual Report",
        title,
        url: doc.url,
        pdfUrl: doc.url,
        year,
        excerpt,
        image: card?.image || doc.coverImage || "",
        pageCount: doc.pageCount,
        isPdf: true,
        // A report mentions nearly everything somewhere: the page about it comes first.
        relevanceScore: matchesTitle ? score : Math.round(score * 0.6),
      });
    }
  }

  // Cards whose PDF hasn't been read yet, or that match by their tag or description
  for (const { url, title, tag, year, description, image } of cards) {
    if (seenUrls.has(urlKey(url))) continue;
    if (!regex.test(title) && !regex.test(tag) && !regex.test(description)) continue;
    seenUrls.add(urlKey(url));
    results.push({
      id: `report-page-${title.slice(0, 20)}`,
      type: "report",
      typeLabel: "Annual Report",
      title,
      url,
      pdfUrl: url,
      year,
      excerpt: description || withoutText(year),
      image,
      isPdf: true,
      relevanceScore: computeScore({ title, content: `${tag} ${description}`, exactQuery: query, tokens }),
    });
  }

  return results;
}

/**
 * Unified Search across all modules
 *
 * @param {Object} options
 * @param {string} options.query - Search term
 * @param {string} [options.type] - Filter by type ('all' | 'pages' | 'events' | 'blogs' | 'news' | 'reports')
 * @param {number} [options.page=1] - 1-based page
 * @param {number} [options.limit=20] - Page size
 */
async function performUnifiedSearch({
  query = "",
  type = "all",
  page = 1,
  limit = 20,
}) {
  const trimmed = String(query || "").trim();
  if (trimmed.length < 2) {
    return {
      items: [],
      total: 0,
      page: 1,
      totalPages: 0,
      counts: { all: 0, pages: 0, events: 0, blogs: 0, news: 0, reports: 0 },
    };
  }

  await connectDB();

  const tokens = searchWords(trimmed);
  const words = tokens.join(" ") || trimmed;

  const filterType = String(type || "all").toLowerCase();

  // All five kinds at once
  const lookFor = (regex) =>
    Promise.all(
      [searchPages, searchEvents, searchBlogs, searchNews, searchAnnualReports].map((search) =>
        search({ query: words, tokens, regex }),
      ),
    );
  let found = await lookFor(queryMatcher(trimmed));
  // Nothing has all the words ("clinic timing"): show what has one of them.
  if (tokens.length > 1 && !found.flat().length) found = await lookFor(queryMatcher(trimmed, { any: true }));
  const [pagesResults, eventsResults, blogsResults, newsResults, reportsResults] = found;

  const counts = {
    all:
      pagesResults.length +
      eventsResults.length +
      blogsResults.length +
      newsResults.length +
      reportsResults.length,
    pages: pagesResults.length,
    events: eventsResults.length,
    blogs: blogsResults.length,
    news: newsResults.length,
    reports: reportsResults.length,
  };

  // Determine active item set
  let pool = [];
  if (filterType === "pages" || filterType === "page") {
    pool = pagesResults;
  } else if (filterType === "events" || filterType === "event") {
    pool = eventsResults;
  } else if (filterType === "blogs" || filterType === "blog") {
    pool = blogsResults;
  } else if (filterType === "news") {
    pool = newsResults;
  } else if (filterType === "reports" || filterType === "report" || filterType === "annual-reports") {
    pool = reportsResults;
  } else {
    pool = [
      ...pagesResults,
      ...eventsResults,
      ...blogsResults,
      ...newsResults,
      ...reportsResults,
    ];
  }

  // Sort by relevance score descending, then by title
  pool.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    return (a.title || "").localeCompare(b.title || "");
  });

  const currentPage = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));
  const total = pool.length;
  const totalPages = Math.ceil(total / pageSize);
  const skip = (currentPage - 1) * pageSize;
  const paginatedItems = pool.slice(skip, skip + pageSize);

  return {
    items: paginatedItems,
    total,
    page: currentPage,
    totalPages,
    counts,
    query: trimmed,
  };
}

module.exports = {
  performUnifiedSearch,
  searchPages,
  searchEvents,
  searchBlogs,
  searchNews,
  searchAnnualReports,
};
