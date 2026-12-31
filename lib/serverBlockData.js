/**
 * Data some sections need before their first paint, loaded on the server
 * (BRD gap 15). Without it these sections render nothing until a browser
 * fetch finishes, and the page grows under the reader's eyes.
 *
 * - ShortCode targets (existing): `_shortcodeTargetComponentId`,
 *   `_shortcodeModuleProps`, `_shortcodeDynamicKind` via
 *   attachShortcodeModuleProps.
 * - Events Slider ("Save the date"): `_initialEvents`, the same query the
 *   section sends to /api/events.
 * - Testimonial shortcodes: `_shortcodeTestimonial` and
 *   `_shortcodeTestimonialItems`, the same data the two public testimonial
 *   APIs return.
 * - Team shortcodes: `_shortcodeTeam`, what /api/public/teams returns, so the
 *   names on Our Team, Managing Committee and Advisors are in the first HTML.
 * - Gallery shortcodes: `_shortcodeGallery`, so album and video titles are in
 *   the first HTML.
 * - FAQ sections (a Faqs block, or an FAQ shortcode): `initialFaqs` and
 *   `initialFaqCategories`, what /api/public/faqs returns for that category,
 *   so the questions and their FAQPage data are in the first HTML.
 * - Blog Listing: `_initialBlogs`, and Events Listing: `_initialEvents`, the
 *   first page of each list, so search engines get the titles and links. (A
 *   blog post and an event get theirs from their own route.)
 *
 * - Latest Image Gallery: `_initialImages`, the photos the home page shows.
 *
 * - "Department contacts only" Contact Us sections (BRD-9): `_sharedDepartments`
 *   and `_contactPagePath`, the department list kept on the Contact Us page.
 *
 * Everything is turned into plain JSON (dates and ObjectIds as strings, like
 * the API responses) so client components can take it as props. Any failure
 * leaves the block as it was and the section falls back to its browser fetch.
 */
import { attachShortcodeModuleProps } from "./shortcodeServerProps";
import { faqCategoryFromShortcode, getShortcodeTargetKey, isFaqShortcodeValue } from "./shortcode";
import { queryPublicEvents } from "./events/publicEventsQuery";
import { eventsSliderQuery } from "./events/sliderQuery";
import { eventsListingQuery } from "./events/listingQuery";
import { blogListingQuery } from "./blogs/listingQuery";
import { loadBlogListing } from "./blogs/publicBlogs";
import { loadPublicTestimonial, loadTestimonialPool } from "./testimonials/publicTestimonials";
import { loadPublicTeam } from "./teams/publicTeams";
import { loadPublicFaqs } from "./faqs/publicFaqs";
import { latestImagesSource, loadLatestImages } from "./galleries/latestImages";
import { galleryForPage, loadPublicGallery } from "./galleries/publicGallery";
import { usesSharedDepartments } from "./contacts/departmentContacts";
import { loadSharedDepartments } from "./contacts/departmentContactsServer";

const toPlain = (value) => JSON.parse(JSON.stringify(value));

function baseOf(block) {
  if (typeof block?.baseComponent === "string" && block.baseComponent) return block.baseComponent;
  const populated = block?.componentId;
  if (populated && typeof populated === "object" && populated.baseComponent) return populated.baseComponent;
  return "";
}

/**
 * The FAQ category a block shows, or null when it isn't an FAQ section: a
 * Faqs block, or a ShortCode block with an FAQ shortcode. Same rules as the
 * Faqs component and ShortCode.
 */
function faqCategoryOf(block) {
  const base = baseOf(block);
  const props = block?.props || {};
  if (base === "Faqs") {
    return String(props.categoryFilter || props.category || props.faqsDefaultCategory || "").trim();
  }
  if (base === "ShortCode") {
    const key = String(getShortcodeTargetKey(props) || "");
    if (isFaqShortcodeValue(key)) return faqCategoryFromShortcode(key);
  }
  return null;
}

function walk(blocks, visit) {
  (Array.isArray(blocks) ? blocks : []).forEach((block) => {
    visit(block);
    if (Array.isArray(block?.props?.layout)) walk(block.props.layout, visit);
  });
}

export async function attachServerBlockData(blocks) {
  const layout = await attachShortcodeModuleProps(blocks);

  const eventQueries = new Map();
  const testimonialKeys = new Set();
  const teamKeys = new Set();
  const galleryKeys = new Set();
  const faqCategories = new Set();
  const eventListQueries = new Map();
  const blogListQueries = new Map();
  const imageSources = new Set();
  let needsDepartments = false;
  walk(layout, (block) => {
    const faqCategory = faqCategoryOf(block);
    if (faqCategory !== null) faqCategories.add(faqCategory);
    const base = baseOf(block);
    if (base === "EventsSlider") {
      const query = eventsSliderQuery(block.props);
      eventQueries.set(JSON.stringify(query), query);
    }
    if (base === "EventsListing") {
      const query = eventsListingQuery(block.props);
      eventListQueries.set(JSON.stringify(query), query);
    }
    if (base === "BlogListing") {
      const query = blogListingQuery(block.props);
      blogListQueries.set(JSON.stringify(query), query);
    }
    if (base === "LatestImageGallery") imageSources.add(latestImagesSource(block.props?.latestImageGallerySource));
    const kind = base === "ShortCode" ? block?.props?._shortcodeDynamicKind : "";
    const wanted = { testimonial: testimonialKeys, team: teamKeys, gallery: galleryKeys }[kind];
    if (wanted) {
      const key = String(getShortcodeTargetKey(block.props) || "").trim().toLowerCase();
      if (key) wanted.add(key);
    }
    if (base === "ContactUs" && usesSharedDepartments(block.props)) needsDepartments = true;
  });
  const nothingToLoad = [eventQueries, testimonialKeys, teamKeys, galleryKeys, faqCategories, eventListQueries, blogListQueries, imageSources]
    .every((wanted) => !wanted.size);
  if (nothingToLoad && !needsDepartments) return layout;

  const events = new Map();
  const testimonials = new Map();
  const teams = new Map();
  const galleries = new Map();
  const faqs = new Map();
  const eventLists = new Map();
  const blogLists = new Map();
  const images = new Map();
  let pool = null;
  let shared = null;
  try {
    await Promise.all([
      ...[...eventQueries].map(async ([key, query]) => {
        const { result } = await queryPublicEvents(query);
        // The slider shows the description, never the full event text, so
        // `content` isn't sent with the page.
        events.set(key, toPlain((result.items || []).map(({ content: _content, ...event }) => event)));
      }),
      ...[...eventListQueries].map(async ([key, query]) => {
        const { result } = await queryPublicEvents(query);
        // A card shows the full text only when there's no description.
        eventLists.set(key, toPlain({
          ...result,
          items: result.items.map(({ content, ...event }) => (event.description ? event : { ...event, content })),
        }));
      }),
      ...[...blogListQueries].map(async ([key, query]) => {
        blogLists.set(key, toPlain(await loadBlogListing(query)));
      }),
      ...[...imageSources].map(async (source) => {
        images.set(source, toPlain(await loadLatestImages(source)));
      }),
      ...[...testimonialKeys].map(async (key) => {
        const group = await loadPublicTestimonial(key);
        if (group) testimonials.set(key, toPlain(group));
      }),
      ...[...teamKeys].map(async (key) => {
        const team = await loadPublicTeam(key);
        if (team) teams.set(key, toPlain(team));
      }),
      ...[...galleryKeys].map(async (key) => {
        const gallery = galleryForPage(await loadPublicGallery(key));
        if (gallery) galleries.set(key, toPlain(gallery));
      }),
      ...[...faqCategories].map(async (category) => {
        faqs.set(category, toPlain(await loadPublicFaqs({ category })));
      }),
      testimonialKeys.size
        ? loadTestimonialPool().then((items) => {
            pool = toPlain(items);
          })
        : null,
      needsDepartments
        ? loadSharedDepartments().then((result) => {
            shared = result ? toPlain(result) : null;
          })
        : null,
    ]);
  } catch (err) {
    console.error("[serverBlockData] preload failed:", err?.message || err);
    return layout;
  }

  const decorate = (list) =>
    list.map((block) => {
      const base = baseOf(block);
      let props = block?.props;
      if (base === "EventsSlider") {
        const items = events.get(JSON.stringify(eventsSliderQuery(props)));
        if (items) props = { ...props, _initialEvents: items };
      }
      if (base === "EventsListing") {
        const list = eventLists.get(JSON.stringify(eventsListingQuery(props)));
        if (list) props = { ...props, _initialEvents: list };
      }
      if (base === "BlogListing") {
        const list = blogLists.get(JSON.stringify(blogListingQuery(props)));
        if (list) props = { ...props, _initialBlogs: list };
      }
      if (base === "LatestImageGallery") {
        const photos = images.get(latestImagesSource(props?.latestImageGallerySource));
        if (photos) props = { ...props, _initialImages: photos };
      }
      if (base === "ShortCode" && props?._shortcodeDynamicKind === "testimonial") {
        const key = String(getShortcodeTargetKey(props) || "").trim().toLowerCase();
        const group = testimonials.get(key);
        if (group && pool) props = { ...props, _shortcodeTestimonial: group, _shortcodeTestimonialItems: pool };
      }
      if (base === "ShortCode" && props?._shortcodeDynamicKind === "team") {
        const team = teams.get(String(getShortcodeTargetKey(props) || "").trim().toLowerCase());
        if (team) props = { ...props, _shortcodeTeam: team };
      }
      if (base === "ShortCode" && props?._shortcodeDynamicKind === "gallery") {
        const gallery = galleries.get(String(getShortcodeTargetKey(props) || "").trim().toLowerCase());
        if (gallery) props = { ...props, _shortcodeGallery: gallery };
      }
      // FAQ questions in the first HTML, so the FAQPage data Google reads is
      // there too (the Faqs component skips its first browser fetch).
      const faqCategory = faqCategoryOf(block);
      if (faqCategory !== null && faqs.has(faqCategory)) {
        const { faqs: initialFaqs, categories } = faqs.get(faqCategory);
        props = { ...props, initialFaqs, initialFaqCategories: categories };
      }
      if (base === "ContactUs" && shared && usesSharedDepartments(props)) {
        props = { ...props, _sharedDepartments: shared.departments, _contactPagePath: shared.path };
      }
      if (Array.isArray(props?.layout)) props = { ...props, layout: decorate(props.layout) };
      return props === block?.props ? block : { ...block, props };
    });

  return decorate(layout);
}
