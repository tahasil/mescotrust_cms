/**
 * Public event list query, shared by GET /api/events and the server render of
 * the Events Slider ("Save the date"), so both always return the same events.
 * Behaviour is unchanged from the original route.
 *
 * Params (strings, like the query string): page, limit, search,
 * sort=upcoming|recent|grouped, locale, featured=true|false,
 * visibility=active|live|past|all, fields=sidebar
 */
import Event from "@/models/Event";

/**
 * Fields that must never reach the public site: unpublished Author drafts
 * (pendingRevision), review notes and staff emails. Used by the list, the
 * slug lookup and the server-rendered event page.
 */
export const PUBLIC_EVENT_EXCLUDE = [
  "pendingRevision",
  "workflowHistory",
  "reviewComments",
  "rejectionReason",
  "reviewedBy",
  "reviewedAt",
  "submittedAt",
  "publishedBy",
  "createdBy",
  "creatorId",
  "updatedBy",
];
const PUBLIC_EVENT_SELECT = PUBLIC_EVENT_EXCLUDE.map((field) => `-${field}`).join(" ");

/** One published event by slug, without internal fields. */
export function findPublicEventBySlug(slug) {
  return Event.findOne({ slug, status: "published" }).select(PUBLIC_EVENT_SELECT).lean();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getStartOfTodayUtc() {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function getEndOfTodayUtc(todayStart) {
  return new Date(todayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
}

function buildActiveDateCondition(todayStart) {
  return {
    $or: [
      { endDate: { $gte: todayStart } },
      { endDate: null, startDate: { $gte: todayStart } },
      { endDate: null, startDate: null },
      // Student events stay listed until the moment applications close (not
      // the end of the UTC day). RSVP events don't use a deadline.
      { applicationDeadline: { $gte: new Date() }, rsvpEnabled: { $ne: true } },
    ],
  };
}

function buildPastDateCondition(todayStart) {
  return {
    $or: [
      { endDate: { $lt: todayStart } },
      { endDate: null, startDate: { $lt: todayStart } },
    ],
  };
}

/** Start and end dates are inclusive for the whole current UTC day. */
function buildLiveDateCondition(todayStart) {
  const todayEnd = getEndOfTodayUtc(todayStart);
  return {
    $and: [
      { startDate: { $ne: null, $lte: todayEnd } },
      {
        $or: [
          { endDate: { $gte: todayStart } },
          {
            endDate: null,
            startDate: { $gte: todayStart, $lte: todayEnd },
          },
        ],
      },
    ],
  };
}

function buildStatusGroupedItemsQuery({ filter, todayStart, page, limit }) {
  const todayEnd = getEndOfTodayUtc(todayStart);
  const epoch = new Date(0);
  const farFuture = new Date("9999-12-31T23:59:59.999Z");
  const effectiveEndDate = { $ifNull: ["$endDate", "$startDate"] };
  const isLive = {
    $and: [
      { $ne: ["$startDate", null] },
      { $lte: ["$startDate", todayEnd] },
      { $gte: [effectiveEndDate, todayStart] },
    ],
  };
  const isPast = {
    $and: [
      { $ne: [effectiveEndDate, null] },
      { $lt: [effectiveEndDate, todayStart] },
    ],
  };

  return Event.aggregate([
    { $match: filter },
    {
      $addFields: {
        __eventStatusRank: {
          $cond: [isLive, 0, { $cond: [isPast, 2, 1] }],
        },
      },
    },
    {
      $addFields: {
        __eventGroupSortDate: {
          $cond: [
            { $eq: ["$__eventStatusRank", 2] },
            { $subtract: [epoch, effectiveEndDate] },
            {
              $subtract: [
                { $ifNull: ["$startDate", farFuture] },
                epoch,
              ],
            },
          ],
        },
      },
    },
    { $sort: { __eventStatusRank: 1, __eventGroupSortDate: 1, updatedAt: -1 } },
    { $skip: (page - 1) * limit },
    { $limit: limit },
    {
      $project: {
        __eventStatusRank: 0,
        __eventGroupSortDate: 0,
        ...Object.fromEntries(PUBLIC_EVENT_EXCLUDE.map((field) => [field, 0])),
      },
    },
  ]);
}

/** Reads params from a URLSearchParams or a plain object. */
function readParam(params, key) {
  if (!params) return null;
  if (typeof params.get === "function") return params.get(key);
  const value = params[key];
  return value == null ? null : String(value);
}

export async function queryPublicEvents(params) {
  const page = Math.max(1, parseInt(readParam(params, "page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(readParam(params, "limit") || "12", 10)));
  const search = readParam(params, "search")?.trim() || null;
  const sortMode = (readParam(params, "sort") || "upcoming").toLowerCase();
  const locale = readParam(params, "locale") || null;
  const featuredParam = (readParam(params, "featured") || "").toLowerCase();
  const featured =
    featuredParam === "true" || featuredParam === "1"
      ? true
      : featuredParam === "false" || featuredParam === "0"
        ? false
        : null;
  const visibility = (readParam(params, "visibility") || "active").toLowerCase();
  const fieldsMode = (readParam(params, "fields") || "").toLowerCase();
  const todayStart = getStartOfTodayUtc();

  const andConditions = [{ status: "published" }];
  if (locale) andConditions.push({ locale });
  if (featured === true) andConditions.push({ featured: true });
  if (featured === false) andConditions.push({ featured: { $ne: true } });
  if (search) {
    const query = escapeRegex(search);
    andConditions.push({
      $or: [
        { title: new RegExp(query, "i") },
        { description: new RegExp(query, "i") },
        { content: new RegExp(query, "i") },
        { slug: new RegExp(query, "i") },
      ],
    });
  }
  if (visibility === "past") {
    andConditions.push(buildPastDateCondition(todayStart));
  } else if (visibility === "live") {
    andConditions.push(buildLiveDateCondition(todayStart));
  } else if (visibility !== "all") {
    andConditions.push(buildActiveDateCondition(todayStart));
  }
  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

  const sort =
    visibility === "past"
      ? { endDate: -1, startDate: -1, updatedAt: -1 }
      : sortMode === "recent"
        ? { updatedAt: -1, startDate: -1 }
        : { startDate: 1, updatedAt: -1 };
  const select =
    fieldsMode === "sidebar"
      ? "slug title featuredImageDesktop featuredImageMobile startDate endDate updatedAt"
      : null;
  const includeTotal = fieldsMode !== "sidebar";

  const useStatusGroupedSort = sortMode === "grouped" && fieldsMode !== "sidebar";
  const findQuery = useStatusGroupedSort
    ? null
    : Event.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit);
  if (findQuery) findQuery.select(select || PUBLIC_EVENT_SELECT);

  const itemsPromise = useStatusGroupedSort
    ? buildStatusGroupedItemsQuery({ filter, todayStart, page, limit })
    : findQuery.lean();
  const totalPromise = includeTotal ? Event.countDocuments(filter) : Promise.resolve(null);
  const [items, total] = await Promise.all([itemsPromise, totalPromise]);

  return {
    featured,
    result: {
      items,
      total: total ?? items.length,
      page,
      limit,
      totalPages: includeTotal ? Math.ceil(total / limit) : 1,
    },
  };
}
