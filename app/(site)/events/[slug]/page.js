import { cache } from "react";
import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSiteUrl } from "@/lib/env";
import {
  buildCanonicalUrl,
  getGlobalFallbackImageFromTheme,
  resolveShareMetadata,
  toAbsoluteUrl,
} from "@/helpers/socialShare";
import ThemeConfig from "@/models/ThemeConfig";
import {
  browserTitle,
  extractGlobalSeoFromTheme,
  parseMetaKeywords,
} from "@/lib/seo";
import { getEventImageSources } from "@/components/events/eventDisplay";
import PageBuilderPage from "@/components/cms/PageBuilderPage";
import { findPublicEventBySlug } from "@/lib/events/publicEventsQuery";
import { serializeJsonLd } from "@/lib/security/jsonLd";

export const revalidate = 60;

// The event title is the page's <h1>; the template banner heading is text.
const HERO_AS_TEXT = { InnerPageHero: { titleTag: "p" } };

const EVENT_DETAILS_PAGE_ID = "6a607fd6c6f74b41ae902782";

// Without drafts, review notes or staff emails (the event goes to the browser).
const getPublishedEventBySlug = cache(async (slug) => {
  await connectDB();
  return findPublicEventBySlug(slug);
});

const getThemeForEventDetail = cache(async () => {
  await connectDB();
  return ThemeConfig.findOne({
    $or: [{ themeKey: "default" }, { themeKey: { $exists: false } }],
  })
    .sort({ updatedAt: -1 })
    .select(
      "logoLightUrl logoImageUrl logoMobileUrl logoDarkUrl faviconUrl seoImage ogImage socialShareImage defaultMetaTitle defaultMetaDescription defaultMetaKeywords defaultMetaImage",
    )
    .lean();
});

function contentExcerpt(html, max = 160) {
  const text = String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 100 ? cut.lastIndexOf(" ") : max)}…`;
}

function getEventShareMeta(event, themeDoc, slug) {
  const siteUrl = getSiteUrl();
  const canonicalUrl = buildCanonicalUrl(siteUrl, `/events/${slug}`);
  const globalSeo = extractGlobalSeoFromTheme(themeDoc);
  const globalFallbackImage = toAbsoluteUrl(
    getGlobalFallbackImageFromTheme(themeDoc),
    siteUrl,
  );
  const metaTitle = String(event?.meta?.metaTitle || "").trim();
  const metaDescription = String(event?.meta?.metaDescription || "").trim();
  const title = String(event?.title || "").trim();
  const { desktop, mobile } = getEventImageSources(event || {});
  const resolved = resolveShareMetadata({
    canonicalUrl,
    title,
    metaTitle,
    // Events saved without a summary still get a search snippet from the body.
    description: event?.description || contentExcerpt(event?.content),
    metaDescription,
    featuredImageDesktop: event?.featuredImageDesktop || desktop,
    featuredImageMobile: event?.featuredImageMobile || mobile,
    globalFallbackImage,
  });

  return {
    canonicalUrl,
    title: metaTitle || globalSeo.title || resolved.title || title,
    description:
      metaDescription || globalSeo.description || resolved.description || "",
    image: toAbsoluteUrl(resolved.image || globalSeo.image, siteUrl),
    keywords:
      parseMetaKeywords(event?.meta?.metaKeywords) || globalSeo.keywords,
  };
}

export async function generateMetadata({ params }) {
  try {
    const [event, themeDoc] = await Promise.all([
      getPublishedEventBySlug(params.slug),
      getThemeForEventDetail(),
    ]);
    if (!event) {
      return {
        title: "Event Not Found",
        description: "The requested event could not be found.",
        robots: { index: false, follow: false, nocache: true },
      };
    }
    const share = getEventShareMeta(event, themeDoc, params.slug);
    return {
      title: browserTitle(share.title),
      description: share.description,
      ...(share.keywords?.length ? { keywords: share.keywords } : {}),
      alternates: { canonical: `/events/${params.slug}` },
      openGraph: {
        title: share.title,
        description: share.description,
        url: share.canonicalUrl,
        type: "website",
        ...(share.image ? { images: [{ url: share.image, alt: share.title }] } : {}),
      },
      twitter: {
        card: share.image ? "summary_large_image" : "summary",
        title: share.title,
        description: share.description,
        ...(share.image ? { images: [share.image] } : {}),
      },
    };
  } catch {
    return {
      title: "Event Not Found",
      robots: { index: false, follow: false, nocache: true },
    };
  }
}

/** /events/[slug] uses the Event Details Page Builder page as its template. */
export default async function EventDetailPage({ params }) {
  const event = await getPublishedEventBySlug(params.slug).catch(() => null);
  if (!event) notFound();

  const themeDoc = await getThemeForEventDetail().catch(() => null);
  const share = getEventShareMeta(event, themeDoc, params.slug);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    ...(share.description ? { description: share.description } : {}),
    url: share.canonicalUrl,
    ...(share.image ? { image: share.image } : {}),
    ...(event.startDate
      ? { startDate: new Date(event.startDate).toISOString() }
      : {}),
    ...(event.endDate
      ? { endDate: new Date(event.endDate).toISOString() }
      : {}),
    eventAttendanceMode: event.isOnline
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    ...(event.isOnline
      ? {
          location: {
            "@type": "VirtualLocation",
            url: event.eventLink || share.canonicalUrl,
          },
        }
      : event.location
        ? { location: { "@type": "Place", name: event.location } }
        : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <main>
        <PageBuilderPage
          pageId={EVENT_DETAILS_PAGE_ID}
          pathname={`/events/${params.slug}`}
          emitBreadcrumbs={false}
          propOverrides={{
            ...HERO_AS_TEXT,
            // Already loaded above; plain JSON like the /api/events response.
            EventDetails: { initialEvent: JSON.parse(JSON.stringify(event)) },
          }}
          pageTitle={event.title}
        />
      </main>
    </>
  );
}
