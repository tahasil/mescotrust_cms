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
import { contactSubmissionFilter, volunteerSubmissionFilter } from "@/lib/contacts/submissionType";
import CareerSubmission from "@/models/CareerSubmission";
import InternshipSubmission from "@/models/InternshipSubmission";
import VolunteersFeedbackSubmission from "@/models/VolunteersFeedbackSubmission";
import AlumniProfile from "@/models/AlumniProfile";
import AlumniPost from "@/models/AlumniPost";
import AlumniReply from "@/models/AlumniReply";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import Subscriber from "@/models/Subscriber";
import { getPermissionForAdminPage } from "@/lib/rbac/catalog";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";
import { isContentAdmin, isContentAuthor } from "@/lib/workflow/workflowEngine";
import {
  getConfiguredSuperAdminEmails,
  ROLE_KEYS,
} from "@/lib/rbac/constants";

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_USER_DAYS = 7;
const NEW_THIS_WEEK_DAYS = 7;
const RECENT_UPDATES_LIMIT = 6;
const RECENT_DONATIONS_LIMIT = 5;
const UPCOMING_EVENTS_LIMIT = 4;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Start of today, this month or this year in India time, as a Date. */
function istStartOf(unit, now = Date.now()) {
  const ist = new Date(now + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const start = unit === "year" ? Date.UTC(y, 0, 1) : unit === "month" ? Date.UTC(y, m, 1) : Date.UTC(y, m, ist.getUTCDate());
  return new Date(start - IST_OFFSET_MS);
}

const SUCCESSFUL_DONATIONS = { status: "success", isDeleted: { $ne: true } };
// Some successful donations have no completedAt (older callbacks); they count
// on the day they were made, as their receipt numbers do.
const DONATED_AT = { $ifNull: ["$completedAt", "$createdAt"] };

/** What a donation was for, in a few words: its schemes, else its purpose. */
function donationFor(donation) {
  const schemes = Array.isArray(donation?.schemes) ? donation.schemes : [];
  const names = schemes.map((scheme) => normalizeText(scheme?.schemeName)).filter(Boolean);
  if (names.length) return names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
  return normalizeText(donation?.purpose, "General donation");
}

// Matches how the Contact Us and Volunteer Form screens split ContactSubmission.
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

function formatInr(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(toNumber(value));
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
      donations: null,
      events: null,
      newThisWeek: [],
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
      href: "/admin/contacts?status=unread",
      load: () => count(ContactSubmission, { ...UNREAD_CONTACTS, ...contactSubmissionFilter() }),
      label: (n) => `unread contact ${plural(n, "message", "messages")}`,
    },
    {
      key: "volunteers",
      href: "/admin/volunteer-form?status=unread",
      load: () => count(ContactSubmission, { ...UNREAD_CONTACTS, ...volunteerSubmissionFilter() }),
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
      href: "/admin/career-submissions?status=unread",
      load: () => count(CareerSubmission, { isRead: false }),
      label: (n) => `unread job ${plural(n, "application", "applications")}`,
    },
    {
      key: "internships",
      href: "/admin/internship-submissions?status=unread",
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
      key: "receipt-emails",
      href: "/admin/donations?status=success",
      load: () => count(DonateNowSubmission, { ...SUCCESSFUL_DONATIONS, "receiptEmail.status": "failed" }),
      label: (n) => `donation receipt ${plural(n, "email", "emails")} failed to send`,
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
    donations: canOpen("/admin/donations"),
    registrations: canOpen("/admin/event-registrations"),
    subscribers: canOpen("/admin/subscribers"),
    alumni: canOpen("/admin/alumni"),
  };
  const monthStart = istStartOf("month");
  const yearStart = istStartOf("year");
  const todayStart = istStartOf("day");
  const weekAgo = new Date(Date.now() - NEW_THIS_WEEK_DAYS * DAY_MS);

  // "New this week": one row per inbox, only those this person can open.
  const newThisWeekChecks = [
    { key: "contacts", label: "Contact messages", href: "/admin/contacts", load: () => count(ContactSubmission, { isDeleted: { $ne: true }, createdAt: { $gte: weekAgo }, ...contactSubmissionFilter() }) },
    { key: "volunteers", label: "Volunteer forms", href: "/admin/volunteer-form", load: () => count(ContactSubmission, { isDeleted: { $ne: true }, createdAt: { $gte: weekAgo }, ...volunteerSubmissionFilter() }) },
    { key: "feedback", label: "Volunteer feedback", href: "/admin/volunteers-feedback", load: () => count(VolunteersFeedbackSubmission, { createdAt: { $gte: weekAgo } }) },
    { key: "registrations", label: "Event replies and registrations", href: "/admin/event-registrations", load: () => count(EventRegistration, { createdAt: { $gte: weekAgo } }) },
    { key: "careers", label: "Job applications", href: "/admin/career-submissions", load: () => count(CareerSubmission, { createdAt: { $gte: weekAgo } }) },
    { key: "internships", label: "Internship applications", href: "/admin/internship-submissions", load: () => count(InternshipSubmission, { createdAt: { $gte: weekAgo } }) },
    { key: "forms", label: "Form submissions", href: "/admin/form-builder", load: () => count(FormSubmission, { isDeleted: { $ne: true }, createdAt: { $gte: weekAgo } }) },
    { key: "subscribers", label: "Newsletter sign-ups", href: "/admin/subscribers", load: () => count(Subscriber, { createdAt: { $gte: weekAgo } }) },
    { key: "alumni", label: "Alumni sign-ups", href: "/admin/alumni?tab=members", load: () => count(AlumniProfile, { createdAt: { $gte: weekAgo } }) },
  ].filter((item) => canOpen(item.href));

  const donationTotals = () =>
    safeRun(
      () =>
        DonateNowSubmission.aggregate([
          { $match: { ...SUCCESSFUL_DONATIONS, $expr: { $gte: [DONATED_AT, yearStart] } } },
          { $set: { donatedAt: DONATED_AT } },
          {
            $group: {
              _id: null,
              yearAmount: { $sum: "$amount" },
              yearCount: { $sum: 1 },
              monthAmount: { $sum: { $cond: [{ $gte: ["$donatedAt", monthStart] }, "$amount", 0] } },
              monthCount: { $sum: { $cond: [{ $gte: ["$donatedAt", monthStart] }, 1, 0] } },
            },
          },
        ]),
      [],
    );
  const upcomingEventsQuery = {
    ...ownContent,
    status: "published",
    startDate: { $ne: null },
    $and: [{ $or: [{ startDate: { $gte: todayStart } }, { endDate: { $gte: new Date() } }] }],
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
    donationAgg,
    recentDonations,
    upcomingEvents,
    newThisWeekCounts,
    subscriberAgg,
    alumniAgg,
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
                  // Super Admins see each other on the Users screen, nobody else sees them.
                  ...(sessionLike.isSuperAdmin
                    ? {}
                    : {
                        roleKey: { $ne: ROLE_KEYS.SUPER_ADMIN },
                        role: { $not: /^\s*super[\s_-]*admin\s*$/i },
                        email: { $nin: superAdminEmails },
                      }),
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
    canSee.donations ? donationTotals() : [],
    canSee.donations
      ? safeRun(
          () =>
            DonateNowSubmission.aggregate([
              { $match: SUCCESSFUL_DONATIONS },
              { $set: { donatedAt: DONATED_AT } },
              { $sort: { donatedAt: -1, _id: -1 } },
              { $limit: RECENT_DONATIONS_LIMIT },
              { $project: { orderId: 1, amount: 1, schemes: 1, purpose: 1, "donor.name": 1, donatedAt: 1 } },
            ]),
          [],
        )
      : [],
    canSee.events
      ? safeRun(
          () =>
            Event.find(upcomingEventsQuery)
              .sort({ startDate: 1 })
              .limit(UPCOMING_EVENTS_LIMIT)
              .select("title startDate endDate location rsvpEnabled rsvpCapacity")
              .lean(),
          [],
        )
      : [],
    Promise.all(newThisWeekChecks.map((item) => item.load())),
    canSee.subscribers
      ? safeRun(
          () =>
            Subscriber.aggregate([
              { $match: { status: "active" } },
              { $group: { _id: null, total: { $sum: 1 }, month: { $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, 1, 0] } } } },
            ]),
          [],
        )
      : [],
    canSee.alumni
      ? safeRun(
          () =>
            AlumniProfile.aggregate([
              {
                $group: {
                  _id: null,
                  approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
                  pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                },
              },
            ]),
          [],
        )
      : [],
  ]);

  // Replies / registrations for the upcoming events. A registration belongs to
  // an event by its id, or by title for ones from before ids were stored (the
  // same key the Event registrations screen filters on).
  const replyRows =
    canSee.registrations && upcomingEvents.length
      ? await safeRun(
          () =>
            EventRegistration.aggregate([
              {
                $match: {
                  status: { $ne: "cancelled" },
                  $or: [
                    { eventId: { $in: upcomingEvents.map((event) => String(event._id)) } },
                    { eventTitle: { $in: upcomingEvents.map((event) => event.title) } },
                  ],
                },
              },
              { $group: { _id: { eventId: "$eventId", eventTitle: "$eventTitle", attendance: "$attendance" }, n: { $sum: 1 } } },
            ]),
          [],
        )
      : [];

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
  const donationRow = unwrapAggregate(donationAgg);
  const subscriberRow = unwrapAggregate(subscriberAgg);
  const alumniRow = unwrapAggregate(alumniAgg);
  const summary = [
    canSee.donations && {
      key: "donations",
      label: "Donations this month",
      href: `/admin/donations?status=success&month=${new Date(monthStart.getTime() + IST_OFFSET_MS).toISOString().slice(0, 7)}`,
      value: toNumber(donationRow?.monthAmount),
      format: "inr",
      detail: `${toNumber(donationRow?.monthCount)} ${plural(toNumber(donationRow?.monthCount), "donation", "donations")} · ${formatInr(donationRow?.yearAmount)} this year`,
    },
    canSee.alumni && {
      key: "alumni",
      label: "Alumni members",
      href: "/admin/alumni?tab=members",
      value: toNumber(alumniRow?.approved),
      detail: `plus ${toNumber(alumniRow?.pending)} waiting for approval`,
    },
    canSee.subscribers && {
      key: "subscribers",
      label: "Newsletter subscribers",
      href: "/admin/subscribers?status=active",
      value: toNumber(subscriberRow?.total),
      detail: `${toNumber(subscriberRow?.month)} new this month`,
    },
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

  const donations = canSee.donations
    ? (Array.isArray(recentDonations) ? recentDonations : []).map((donation) => ({
        id: String(donation._id),
        donor: normalizeText(donation?.donor?.name, "Donor"),
        amount: toNumber(donation.amount),
        for: donationFor(donation),
        at: donation.donatedAt ? new Date(donation.donatedAt).toISOString() : null,
        href: `/admin/donations?search=${encodeURIComponent(donation.orderId || "")}`,
      }))
    : null;

  const events = canSee.events
    ? (Array.isArray(upcomingEvents) ? upcomingEvents : []).map((event) => {
        const id = String(event._id);
        const rows = (Array.isArray(replyRows) ? replyRows : []).filter(
          (row) => row._id.eventId === id || (!row._id.eventId && row._id.eventTitle === event.title),
        );
        const replies = { yes: 0, maybe: 0, no: 0, total: 0 };
        for (const row of rows) {
          replies.total += toNumber(row.n);
          if (row._id.attendance in replies) replies[row._id.attendance] += toNumber(row.n);
        }
        const byId = rows.some((row) => row._id.eventId === id);
        return {
          id,
          title: normalizeText(event.title, "Untitled event"),
          startDate: event.startDate ? new Date(event.startDate).toISOString() : null,
          location: normalizeText(event.location),
          rsvp: event.rsvpEnabled === true,
          capacity: toNumber(event.rsvpCapacity) || null,
          replies: canSee.registrations ? replies : null,
          href: canOpen(`/admin/events/${id}`) ? `/admin/events/${id}` : "",
          repliesHref:
            canSee.registrations && replies.total
              ? `/admin/event-registrations?event=${encodeURIComponent(byId ? id : event.title)}`
              : "",
        };
      })
    : null;

  const newThisWeek = newThisWeekChecks.map((item, index) => ({
    key: item.key,
    label: item.label,
    href: item.href,
    count: toNumber(newThisWeekCounts[index]),
  }));

  return {
    generatedAt: new Date().toISOString(),
    dbConnected,
    attention,
    actions,
    summary,
    donations,
    events,
    newThisWeek,
    recentUpdates,
  };
}
