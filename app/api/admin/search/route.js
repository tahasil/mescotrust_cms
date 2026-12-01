import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import { getPermissionForAdminPage } from "@/lib/rbac/catalog";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";
import { canAccessFormBuilder } from "@/lib/forms/access";
import { isContentAuthor } from "@/lib/workflow/workflowEngine";
import { ADMIN_SEARCH_SCREENS } from "@/components/admin/search/adminSearchScreens";
import Page from "@/models/Page";
import Blog from "@/models/Blog";
import Event from "@/models/Event";
import Form from "@/models/Form";
import Menu from "@/models/Menu";
import Faq from "@/models/Faq";
import Team from "@/models/Team";
import Testimonial from "@/models/Testimonial";
import Gallery from "@/models/Gallery";
import Media from "@/models/Media";
import DonateNowSubmission from "@/models/DonateNowSubmission";

export const dynamic = "force-dynamic";

// Global admin search (BRD-23 / T3-22).
//
// The RBAC catalog lets this route through for any signed-in admin user
// (lib/rbac/catalog.js, "search" special case) because it spans many modules.
// Every group below is therefore gated here, per module, with the same
// permission the matching list API or admin page needs. Donations are searched
// by donor name, email, mobile, order ID or receipt number for people with
// `submissions.view` (the Donations screen's own permission); a result shows the
// donor's name, amount, status and date only and opens the Donations list
// filtered to that order. Other submission data (contacts, careers, internships,
// registrations, subscribers, volunteers, form entries) is not searched.

const MAX_QUERY_LENGTH = 80;
const MIN_CONTENT_QUERY_LENGTH = 2;
const PER_TYPE_LIMIT = 5;
const FETCH_LIMIT = 15;
const SCREEN_LIMIT = 8;
const QUERY_TIMEOUT_MS = 2500;

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function canOpen(session, href) {
  const required = getPermissionForAdminPage(href);
  return !required || hasPermissionKey(session.permissionKeys, required);
}

function listHrefWithQuery(listHref, text, param = "q") {
  const value = String(text || "").trim().slice(0, MAX_QUERY_LENGTH);
  return value ? `${listHref}?${param}=${encodeURIComponent(value)}` : listHref;
}

// Lower is better: whole title starts with the query, then a word in it does,
// then anything that only contains it.
function matchRank(text, needle) {
  const value = String(text || "").toLowerCase();
  if (!value) return 3;
  if (value.startsWith(needle)) return 0;
  if (value.split(/[\s\-_/]+/).some((word) => word.startsWith(needle))) return 1;
  if (value.includes(needle)) return 2;
  return 3;
}

function rankAndTrim(items, needle) {
  return items
    .map((item, index) => ({
      item,
      index,
      rank: Math.min(matchRank(item.title, needle), matchRank(item.subtitle, needle) + 1),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, PER_TYPE_LIMIT)
    .map(({ item }) => item);
}

function ownContentFilter(session) {
  const or = [];
  const email = String(session.email || "").trim();
  const userId = session.id || session.userId;
  if (email) or.push({ createdBy: email });
  if (userId) or.push({ creatorId: userId });
  return or.length > 0 ? { $or: or } : { _id: null };
}

function searchScreens(session, needle) {
  return ADMIN_SEARCH_SCREENS.map((screen, index) => {
    const ranks = [
      matchRank(screen.label, needle),
      matchRank(screen.section, needle) + 1,
      ...screen.keywords.map((keyword) => matchRank(keyword, needle) + 1),
    ];
    return { screen, index, rank: Math.min(...ranks) };
  })
    .filter(({ rank }) => rank < 3)
    .filter(({ screen }) => canOpen(session, screen.href))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, SCREEN_LIMIT)
    .map(({ screen }) => ({
      id: screen.href,
      title: screen.label,
      subtitle: screen.section,
      href: screen.href,
    }));
}

const DONATION_DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

function donationSubtitle(doc) {
  const amount = Number(doc.amount);
  const date = doc.completedAt || doc.createdAt;
  return [
    Number.isFinite(amount) ? `₹${amount.toLocaleString("en-IN")}` : "",
    date ? DONATION_DATE_FORMAT.format(new Date(date)) : "",
    doc.receiptNumber ? `Receipt ${doc.receiptNumber}` : doc.orderId,
  ]
    .filter(Boolean)
    .join(" · ");
}

function collectMenuLabels(items, regex, found = [], depth = 0) {
  if (!Array.isArray(items) || depth > 4) return found;
  for (const item of items) {
    if (found.length >= 3) break;
    if (item?.label && regex.test(item.label)) found.push(item.label);
    collectMenuLabels(item?.children, regex, found, depth + 1);
  }
  return found;
}

// Each source declares the permission its list needs, the fields it matches,
// a lean projection, and how a row turns into a result.
const CONTENT_SOURCES = [
  {
    key: "pages",
    label: "Pages",
    permission: "pages.view",
    listHref: "/admin/pages",
    run: (regex) =>
      Page.find({ $or: [{ title: regex }, { slug: regex }] })
        .select("title slug status")
        .sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.title || doc.slug,
      subtitle: `/${String(doc.slug || "").replace(/^\/+/, "")}`,
      status: doc.status,
      editHref: `/admin/pages/${doc._id}`,
    }),
  },
  {
    key: "blogs",
    label: "Blogs",
    permission: "blogs.view",
    listHref: "/admin/blogs",
    run: (regex, session) => {
      const match = { $or: [{ title: regex }, { slug: regex }] };
      const query = isContentAuthor(session) ? { $and: [ownContentFilter(session), match] } : match;
      return Blog.find(query).select("title slug status").sort({ updatedAt: -1 });
    },
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.title || doc.slug,
      subtitle: doc.slug,
      status: doc.status,
      editHref: `/admin/blogs/${doc._id}`,
    }),
  },
  {
    key: "events",
    label: "Events",
    permission: "events.view",
    listHref: "/admin/events",
    run: (regex, session) => {
      const match = { $or: [{ title: regex }, { slug: regex }] };
      const query = isContentAuthor(session) ? { $and: [ownContentFilter(session), match] } : match;
      return Event.find(query).select("title slug status").sort({ updatedAt: -1 });
    },
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.title || doc.slug,
      subtitle: doc.slug,
      status: doc.status,
      editHref: `/admin/events/${doc._id}`,
    }),
  },
  {
    key: "forms",
    label: "Forms",
    permission: "form_builder.view",
    // The forms API also requires an admin/editor (or resolved custom) role.
    allowed: (session) => canAccessFormBuilder(session),
    listHref: "/admin/form-builder",
    run: (regex) =>
      Form.find({ $or: [{ name: regex }, { title: regex }, { shortcode: regex }] })
        .select("formId name title status")
        .sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.name || doc.title || doc.formId,
      subtitle: doc.title && doc.title !== doc.name ? doc.title : "",
      status: doc.status,
      editHref: `/admin/form-builder/${encodeURIComponent(doc.formId)}/edit`,
    }),
  },
  {
    key: "menus",
    label: "Menus",
    permission: "menus.view",
    listHref: "/admin/menus",
    noListQuery: true,
    run: (regex) =>
      Menu.find({
        $or: [
          { name: regex },
          { "items.label": regex },
          { "items.children.label": regex },
          { "items.children.children.label": regex },
        ],
      })
        .select("name items.label items.children.label items.children.children.label")
        .sort({ name: 1 }),
    toItem: (doc, regex) => {
      const labels = collectMenuLabels(doc.items, regex);
      return {
        id: String(doc._id),
        title: doc.name,
        subtitle: labels.length > 0 ? `Contains: ${labels.join(", ")}` : "Menu",
        editHref: "/admin/menus",
      };
    },
  },
  {
    key: "faqs",
    label: "FAQs",
    permission: "faqs.view",
    listHref: "/admin/faqs",
    run: (regex) => Faq.find({ question: regex }).select("question category status").sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.question,
      subtitle: doc.category || "",
      status: doc.status,
      editHref: listHrefWithQuery("/admin/faqs", doc.question),
    }),
  },
  {
    key: "team",
    label: "Team",
    permission: "team.view",
    listHref: "/admin/team",
    run: (regex) =>
      Team.find({ $or: [{ name: regex }, { slug: regex }, { shortcode: regex }] })
        .select("name shortcode status")
        .sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.name,
      subtitle: doc.shortcode ? `[${doc.shortcode}]` : "",
      status: doc.status,
      editHref: `/admin/team/${encodeURIComponent(String(doc._id))}/edit`,
    }),
  },
  {
    key: "testimonials",
    label: "Testimonials",
    permission: "testimonials.view",
    listHref: "/admin/testimonials",
    run: (regex) =>
      Testimonial.find({ $or: [{ name: regex }, { slug: regex }, { shortcode: regex }] })
        .select("name shortcode status")
        .sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.name,
      subtitle: doc.shortcode ? `[${doc.shortcode}]` : "",
      status: doc.status,
      editHref: listHrefWithQuery("/admin/testimonials", doc.name),
    }),
  },
  {
    key: "galleries",
    label: "Galleries",
    permission: "gallery.view",
    listHref: "/admin/gallery",
    run: (regex) =>
      Gallery.find({ $or: [{ name: regex }, { slug: regex }, { shortcode: regex }] })
        .select("name shortcode type status")
        .sort({ updatedAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.name,
      subtitle: [doc.type === "video" ? "Video gallery" : "Image gallery", doc.shortcode ? `[${doc.shortcode}]` : ""]
        .filter(Boolean)
        .join(" "),
      status: doc.status,
      editHref: `/admin/gallery/${encodeURIComponent(String(doc._id))}/edit`,
    }),
  },
  {
    key: "donations",
    label: "Donations",
    permission: "submissions.view",
    listHref: "/admin/donations",
    // The Donations screen reads its filter from ?search=, not ?q=.
    listQueryParam: "search",
    run: (regex) =>
      DonateNowSubmission.find({
        isDeleted: { $ne: true },
        $or: [
          { "donor.name": regex },
          { "donor.email": regex },
          { "donor.mobile": regex },
          { orderId: regex },
          { receiptNumber: regex },
        ],
      })
        .select("donor.name orderId amount status receiptNumber createdAt completedAt")
        .sort({ createdAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.donor?.name || doc.orderId,
      subtitle: donationSubtitle(doc),
      status: doc.status,
      // There is no single-donation screen: the list filtered by the order ID
      // shows just this donation, with its receipt actions.
      editHref: `/admin/donations?search=${encodeURIComponent(doc.orderId || "")}`,
    }),
  },
  {
    key: "media",
    label: "Media",
    permission: "media.view",
    listHref: "/admin/media",
    run: (regex) =>
      Media.find({ $or: [{ title: regex }, { originalName: regex }, { filename: regex }] })
        .select("title originalName mimeType")
        .sort({ createdAt: -1 }),
    toItem: (doc) => ({
      id: String(doc._id),
      title: doc.title || doc.originalName,
      subtitle: doc.title && doc.originalName !== doc.title ? doc.originalName : doc.mimeType || "",
      editHref: listHrefWithQuery("/admin/media", doc.originalName || doc.title),
    }),
  },
];

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  const { searchParams } = new URL(req.url);
  const query = String(searchParams.get("q") || "").trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
  if (!query) return NextResponse.json({ query: "", groups: [] });

  const needle = query.toLowerCase();
  const groups = [];

  const screens = searchScreens(session, needle);
  if (screens.length > 0) {
    groups.push({ key: "screens", label: "Admin screens", items: screens });
  }

  if (query.length < MIN_CONTENT_QUERY_LENGTH) {
    return NextResponse.json({ query, groups });
  }

  const sources = CONTENT_SOURCES.filter(
    (source) =>
      hasPermissionKey(session.permissionKeys, source.permission) &&
      (!source.allowed || source.allowed(session)),
  );
  if (sources.length === 0) return NextResponse.json({ query, groups });

  try {
    await connectDB();
  } catch {
    return NextResponse.json({ query, groups, error: "Search is unavailable right now." }, { status: 503 });
  }

  const regex = new RegExp(escapeRegex(query), "i");
  const settled = await Promise.allSettled(
    sources.map((source) => source.run(regex, session).limit(FETCH_LIMIT).maxTimeMS(QUERY_TIMEOUT_MS).lean()),
  );

  settled.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const source = sources[index];
    const docs = Array.isArray(result.value) ? result.value : [];
    if (docs.length === 0) return;
    const items = rankAndTrim(
      docs.map((doc) => source.toItem(doc, regex)).filter((item) => item.title),
      needle,
    ).map(({ editHref, ...item }) => ({
      ...item,
      // Link straight to the editor when the person may open it, otherwise to
      // the list filtered by the result's name.
      href: canOpen(session, editHref.split("?")[0])
        ? editHref
        : source.noListQuery
          ? source.listHref
          : listHrefWithQuery(source.listHref, item.title, source.listQueryParam),
    }));
    if (items.length === 0) return;
    groups.push({
      key: source.key,
      label: source.label,
      items,
      moreHref:
        !source.noListQuery && docs.length > items.length && canOpen(session, source.listHref)
          ? listHrefWithQuery(source.listHref, query, source.listQueryParam)
          : null,
    });
  });

  return NextResponse.json({ query, groups });
}
