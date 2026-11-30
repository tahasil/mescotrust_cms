import { NextResponse } from "next/server";
import { scrubUnsafeUrls } from "@/lib/security/urlScrub";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import { normalizeSlug } from "@/lib/slug";
import {
  filterLayoutValidationErrors,
  validateLayoutProps,
} from "@/lib/validateLayout";
import { syncMediaUsageForPage } from "@/lib/media/usageTracker";
import { sanitizeVideoPlayingLayout } from "@/lib/videoPlayingImageValidation";
import { sanitizePhotoGalleryLayout } from "@/lib/photoGalleryImageValidation";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";
import { PAGE_STATUSES, validateMetaImage } from "@/lib/pageMeta";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    // Up to 500 so the Pages list and the Parent Menu selects get every page.
    // Callers that ask for nothing still get 50.
    const limit = Math.min(500, Math.max(1, Number(searchParams.get("limit")) || 50));
    const skip = (page - 1) * limit;
    const includeTotalParam = String(searchParams.get("includeTotal") || "").toLowerCase();
    const includeTotal = !(includeTotalParam === "0" || includeTotalParam === "false");
    const fieldsParam = String(searchParams.get("fields") || "").trim();

    let selectedFields = null;
    if (fieldsParam && fieldsParam !== "all" && fieldsParam !== "*") {
      const requested = fieldsParam
        .split(",")
        .map((field) => field.trim())
        .filter(Boolean);
      if (!requested.includes("_id")) requested.unshift("_id");
      if (requested.length > 0) selectedFields = requested.join(" ");
    } else if (fieldsParam === "summary") {
      selectedFields = "_id title slug status updatedAt locale";
    }

    await connectDB();
    const pagesQuery = Page.find().sort({ updatedAt: -1 }).skip(skip).limit(limit);
    if (selectedFields) pagesQuery.select(selectedFields);

    const [pages, total] = await Promise.all([
      pagesQuery.lean(),
      includeTotal ? Page.countDocuments() : Promise.resolve(null),
    ]);

    const payload = {
      items: pages,
      page,
      limit,
    };
    if (includeTotal) {
      payload.total = total;
      payload.totalPages = Math.ceil(total / limit);
    }
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const body = scrubUnsafeUrls(await req.json());
    const { title, slug: rawSlug, status, layout, meta, locale } = body;

    const cleanTitle = sanitizePlainText(title).trim();
    if (!cleanTitle) {
      return NextResponse.json(
        { error: "Page title is required. Open Page Settings and enter a title." },
        { status: 400 },
      );
    }
    const result = normalizeSlug(rawSlug || cleanTitle);
    if (!result.valid) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const slug = result.slug;
    if (status && !PAGE_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Status must be draft or published." }, { status: 400 });
    }
    // Creating a page that is live straight away is publishing it.
    if (status === "published" && !hasPermissionKey(session.permissionKeys, "pages.publish")) {
      return NextResponse.json(
        {
          error: "Your role can't publish pages. Save it as a draft and ask an admin to publish it.",
          requiredPermission: "pages.publish",
        },
        { status: 403 },
      );
    }
    const metaImage = meta && typeof meta === "object" ? validateMetaImage(meta.metaImage) : { value: "" };
    if (metaImage.error) {
      return NextResponse.json({ error: metaImage.error }, { status: 400 });
    }

    await connectDB();
    const existing = await Page.findOne({ slug });
    if (existing) {
      return NextResponse.json({ error: "A page with this slug already exists" }, { status: 400 });
    }

    const safeLayout = Array.isArray(layout)
      ? sanitizePhotoGalleryLayout(sanitizeVideoPlayingLayout(layout))
      : [];

    if (safeLayout.length > 0) {
      const validationErrors = await validateLayoutProps(safeLayout);
      const blockingValidationErrors = filterLayoutValidationErrors(
        validationErrors,
        { nonBlockingBaseComponents: ["PhotoGallery"] },
      );
      if (blockingValidationErrors.length > 0) {
        return NextResponse.json({ error: `Layout validation: ${blockingValidationErrors.join("; ")}` }, { status: 400 });
      }
    }

    const cleanMeta = meta && typeof meta === "object" ? {
      ...meta,
      metaTitle: sanitizePlainText(meta.metaTitle),
      metaDescription: sanitizePlainText(meta.metaDescription),
      metaKeywords: sanitizePlainText(meta.metaKeywords),
      metaImage: metaImage.value,
    } : {};

    const page = await Page.create({
      title: cleanTitle,
      slug,
      status: status || "draft",
      layout: safeLayout,
      meta: cleanMeta,
      ...(locale && { locale }),
      createdBy: session.email || "",
      updatedBy: session.email || "",
    });
    await syncMediaUsageForPage(page);
    return NextResponse.json(page);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
