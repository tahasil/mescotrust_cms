import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import Blog from "@/models/Blog";
import BlogComment from "@/models/BlogComment";
import Event from "@/models/Event";
import EventRegistration from "@/models/EventRegistration";
import Form from "@/models/Form";
import FormSubmission from "@/models/FormSubmission";
import User from "@/models/User";
import ContactSubmission from "@/models/ContactSubmission";
import CareerSubmission from "@/models/CareerSubmission";
import InternshipSubmission from "@/models/InternshipSubmission";
import VolunteersFeedbackSubmission from "@/models/VolunteersFeedbackSubmission";
import AlumniProfile from "@/models/AlumniProfile";
import AlumniPost from "@/models/AlumniPost";
import AlumniReply from "@/models/AlumniReply";
import { getPermissionForAdminPage } from "@/lib/rbac/catalog";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";
import { isContentAdmin, isContentAuthor } from "@/lib/workflow/workflowEngine";
import {
  getConfiguredSuperAdminEmails,
  ROLE_KEYS,
} from "@/lib/rbac/constants";

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_USER_DAYS = 7;
const RECENT_UPDATES_LIMIT = 6;

// Matches how the Contact Us and Volunteer Form screens split ContactSubmission.
const VOLUNTEER_MATCH = /volunteer/i;
const VOLUNTEER_FIELDS = [
  { source: VOLUNTEER_MATCH },
  { page: VOLUNTEER_MATCH },
  { "payload.subject": VOLUNTEER_MATCH },
];
const UNREAD_CONTACTS = { isRead: false, isDeleted: { $ne: true } };

const QUICK_ACTIONS = [
  { key: "new-page", label: "Add a page", href: "/admin/pages/new" },
  { key: "new-blog", label: "Write a blog post", href: "/admin/blogs/new" },
  { key: "new-event", label: "Add an event", href: "/admin/events/new" },
  { key: "media", label: "Upload photos or files", href: "/admin/media" },
  { key: "documentation", label: "Read the guides", href: "/admin/documentation" },
];

function toNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function unwrapAggregate(result) {
  if (!Array.isArray(result) || !result.length || !result[0]) return null;
  return result[0];
}

async function safeRun(task, fallback) {
  try {
    return await task();
  } catch {
    return fallback;
  }
}

function normalizeText(value, fallback = "") {
  const text = String(value || "").trim();
  return text || fallback;
}

function plural(count, one, many) {
  return count === 1 ? one : many;
}

function statusLabel(status) {
  const text = normalizeText(status, "updated").replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function mapRecentItems(items, { type, titleField, href }) {
  return (Array.isArray(items) ? items : [])
    .map((item) => {
      const activityDate = item?.updatedAt || item?.createdAt || null;
      return {
        id: `${type}-${item?._id}`,
        type,
        title: normalizeText(item?.[titleField], `Untitled ${type.toLowerCase()}`),
        status: statusLabel(item?.status),
        href: href(item),
        updatedAt: activityDate ? new Date(activityDate).toISOString() : null,
      };
    })
    .filter((item) => item.updatedAt);
}

function countByStatus(model, match = {}) {
  return safeRun(
    () =>
      model.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            published: { $sum: { $cond: [{ $eq: ["$status", "published"] }, 1, 0] } },
          },
        },
      ]),
    [],
  );
}

/**
 * Everything on the dashboard, limited to what this person can open. Nothing is
 * counted or sent for a screen they can't reach, and Authors only see their own
 * blog posts and events, matching those screens.
 */
export async function getDashboardData(sessionLike = {}) {
  const permissionKeys = sessionLike?.permissionKeys || [];
  const canOpen = (href) =>
    hasPermissionKey(permissionKeys, getPermissionForAdminPage(href.split("?")[0]));

  const isAuthor = isContentAuthor(sessionLike);
  const isReviewer = isContentAdmin(sessionLike);
  const email = String(sessionLike?.email || "").trim();
  const userId = sessionLike?.id || sessionLike?.userId;
  const ownContent = isAuthor
    ? { $or: [{ createdBy: email }, ...(userId ? [{ creatorId: userId }] : [])] }
    : {};

  const actions = [
    ...QUICK_ACTIONS.filter((action) => canOpen(action.href)),
    { key: "website", label: "View the website", href: "/", external: true },
  ];

  let dbConnected = true;
  try {
    await connectDB();
  } catch {
    dbConnected = false;
  }

  if (!dbConnected) {
    return {
      generatedAt: new Date().toISOString(),
      dbConnected,
      attention: [],
      actions,
      summary: [],
      recentUpdates: [],
    };
  }

  const count = (model, query) => safeRun(() => model.countDocuments(query), 0);
  const awaitingReview = {
    $or: [{ status: "pending_review" }, { "pendingRevision.hasPendingRevision": true }],
  };
  const needsChanges = { ...ownContent, status: "changes_requested" };

  const attentionChecks = [
    {
      key: "comments",
      href: "/admin/blog-comments?status=pending",
      load: () => count(BlogComment, { status: "pending" }),
      label: (n) => `${plural(n, "comment", "comments")} waiting for approval`,
    },
    {
      key: "registrations",
      href: "/admin/event-registrations?status=new",
      load: () => count(EventRegistration, { status: "new" }),
      label: (n) => `new event ${plural(n, "reply", "replies")} or ${plural(n, "registration", "registrations")}`,
    },
    {
      key: "contacts",
      href: "/admin/contacts",
      load: () => count(ContactSubmission, { ...UNREAD_CONTACTS, $nor: VOLUNTEER_FIELDS }),
      label: (n) => `unread contact ${plural(n, "message", "messages")}`,
    },
    {
      key: "volunteers",
      href: "/admin/volunteer-form",
      load: () => count(ContactSubmission, { ...UNREAD_CONTACTS, $or: VOLUNTEER_FIELDS }),
      label: (n) => `unread volunteer ${plural(n, "form", "forms")}`,
    },
    {
      key: "feedback",
      href: "/admin/volunteers-feedback?status=unread",
      load: () => count(VolunteersFeedbackSubmission, { isRead: false }),
      label: (n) => `unread volunteer feedback ${plural(n, "form", "forms")}`,
    },
    {
      key: "careers",
      href: "/admin/career-submissions",
      load: () => count(CareerSubmission, { isRead: false }),
      label: (n) => `unread job ${plural(n, "application", "applications")}`,
    },
    {
      key: "internships",
      href: "/admin/internship-submissions",
      load: () => count(InternshipSubmission, { isRead: false }),
      label: (n) => `unread internship ${plural(n, "application", "applications")}`,
    },
    {
      key: "forms",
      href: "/admin/form-builder",
      load: () => count(FormSubmission, { isRead: false, isDeleted: { $ne: true } }),
      label: (n) => `unread form ${plural(n, "submission", "submissions")}`,
    },
    {
      key: "alumni-members",
      href: "/admin/alumni?tab=members&status=pending",
      load: () => count(AlumniProfile, { status: "pending" }),
      label: (n) => `alumni ${plural(n, "member", "members")} waiting for approval`,
    },
    {
      key: "alumni-posts",
      href: "/admin/alumni?tab=posts&status=pending",
      load: () => count(AlumniPost, { status: "pending" }),
      label: (n) => `alumni ${plural(n, "post", "posts")} waiting for approval`,
    },
    {
      key: "alumni-replies",
      href: "/admin/alumni?tab=replies&status=pending",
      load: () => count(AlumniReply, { status: "pending" }),
      label: (n) => `alumni ${plural(n, "reply", "replies")} waiting for approval`,
    },
    ...(isReviewer
      ? [
          {
            key: "blog-review",
            href: "/admin/blogs",
            load: () => count(Blog, awaitingReview),
            label: (n) => `blog ${plural(n, "post", "posts")} waiting for your review`,
          },
          {
            key: "event-review",
            href: "/admin/events",
            load: () => count(Event, awaitingReview),
            label: (n) => `${plural(n, "event", "events")} waiting for your review`,
          },
        ]
      : []),
    ...(isAuthor
      ? [
          {
            key: "blog-changes",
            href: "/admin/blogs",
            load: () => count(Blog, needsChanges),
            label: (n) => `blog ${plural(n, "post needs", "posts need")} changes`,
          },
          {
            key: "event-changes",
            href: "/admin/events",
            load: () => count(Event, needsChanges),
            label: (n) => `${plural(n, "event needs", "events need")} changes`,
          },
        ]
      : []),
  ].filter((item) => canOpen(item.href));

  const canSee = {
    pages: canOpen("/admin/pages"),
    blogs: canOpen("/admin/blogs"),
    events: canOpen("/admin/events"),
    forms: canOpen("/admin/form-builder"),
    users: canOpen("/admin/users"),
  };
  const since = new Date(Date.now() - NEW_USER_DAYS * DAY_MS);
  const superAdminEmails = getConfiguredSuperAdminEmails();
  const recent = (model, query, fields) =>
    safeRun(
      () =>
        model
          .find(query)
          .sort({ updatedAt: -1 })
          .limit(RECENT_UPDATES_LIMIT)
          .select(fields)
          .lean(),
      [],
    );

  const [
    attentionCounts,
    pagesAgg,
    blogsAgg,
    eventsAgg,
    formsAgg,
    usersAgg,
    recentPages,
    recentBlogs,
    recentEvents,
    recentForms,
  ] = await Promise.all([
    Promise.all(attentionChecks.map((item) => item.load())),
    canSee.pages ? countByStatus(Page) : [],
    canSee.blogs ? countByStatus(Blog, ownContent) : [],
    canSee.events ? countByStatus(Event, ownContent) : [],
    canSee.forms ? countByStatus(Form) : [],
    canSee.users
      ? safeRun(
          () =>
            User.aggregate([
              {
                $match: {
                  status: "active",
                  roleKey: { $ne: ROLE_KEYS.SUPER_ADMIN },
                  role: { $not: /^\s*super[\s_-]*admin\s*$/i },
                  email: { $nin: superAdminEmails },
                },
              },
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  recent: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, 1, 0] } },
                },
              },
            ]),
          [],
        )
      : [],
    canSee.pages ? recent(Page, {}, "title status updatedAt createdAt") : [],
    canSee.blogs ? recent(Blog, ownContent, "title status updatedAt createdAt") : [],
    canSee.events ? recent(Event, ownContent, "title status updatedAt createdAt") : [],
    canSee.forms ? recent(Form, {}, "name formId status updatedAt createdAt") : [],
  ]);

  const attention = attentionChecks
    .map((item, index) => ({
      key: item.key,
      href: item.href,
      count: toNumber(attentionCounts[index]),
      label: item.label(toNumber(attentionCounts[index])),
    }))
    .filter((item) => item.count > 0);

  const publishedTile = (key, label, href, aggregate) => {
    const row = unwrapAggregate(aggregate);
    return {
      key,
      label,
      href,
      value: toNumber(row?.total),
      detail: `${toNumber(row?.published)} published`,
    };
  };
  const usersRow = unwrapAggregate(usersAgg);
  const summary = [
    canSee.pages && publishedTile("pages", "Pages", "/admin/pages", pagesAgg),
    canSee.blogs && publishedTile("blogs", isAuthor ? "My blog posts" : "Blog posts", "/admin/blogs", blogsAgg),
    canSee.events && publishedTile("events", isAuthor ? "My events" : "Events", "/admin/events", eventsAgg),
    canSee.forms && publishedTile("forms", "Forms", "/admin/form-builder", formsAgg),
    canSee.users && {
      key: "users",
      label: "Staff accounts",
      href: "/admin/users",
      value: toNumber(usersRow?.total),
      detail: `${toNumber(usersRow?.recent)} added this week`,
    },
  ].filter(Boolean);

  const recentUpdates = [
    ...mapRecentItems(recentPages, { type: "Page", titleField: "title", href: (item) => `/admin/pages/${item._id}` }),
    ...mapRecentItems(recentBlogs, { type: "Blog post", titleField: "title", href: (item) => `/admin/blogs/${item._id}` }),
    ...mapRecentItems(recentEvents, { type: "Event", titleField: "title", href: (item) => `/admin/events/${item._id}` }),
    ...mapRecentItems(recentForms, { type: "Form", titleField: "name", href: (item) => `/admin/form-builder/${item.formId || item._id}/edit` }),
  ]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, RECENT_UPDATES_LIMIT)
    .map((item) => (canOpen(item.href) ? item : { ...item, href: "" }));

  return {
    generatedAt: new Date().toISOString(),
    dbConnected,
    attention,
    actions,
    summary,
    recentUpdates,
  };
}
