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
 * - FAQ sections (a Faqs block, or an FAQ shortcode): `initialFaqs` and
 *   `initialFaqCategories`, what /api/public/faqs returns for that category,
 *   so the questions and their FAQPage data are in the first HTML.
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
import { loadPublicTestimonial, loadTestimonialPool } from "./testimonials/publicTestimonials";
import { loadPublicFaqs } from "./faqs/publicFaqs";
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
  const faqCategories = new Set();
  let needsDepartments = false;
  walk(layout, (block) => {
    const faqCategory = faqCategoryOf(block);
    if (faqCategory !== null) faqCategories.add(faqCategory);
    const base = baseOf(block);
    if (base === "EventsSlider") {
      const query = eventsSliderQuery(block.props);
      eventQueries.set(JSON.stringify(query), query);
    }
    if (base === "ShortCode" && block?.props?._shortcodeDynamicKind === "testimonial") {
      const key = String(getShortcodeTargetKey(block.props) || "").trim().toLowerCase();
      if (key) testimonialKeys.add(key);
    }
    if (base === "ContactUs" && usesSharedDepartments(block.props)) needsDepartments = true;
  });
  if (!eventQueries.size && !testimonialKeys.size && !faqCategories.size && !needsDepartments) return layout;

  const events = new Map();
  const testimonials = new Map();
  const faqs = new Map();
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
      ...[...testimonialKeys].map(async (key) => {
        const group = await loadPublicTestimonial(key);
        if (group) testimonials.set(key, toPlain(group));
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
      if (base === "ShortCode" && props?._shortcodeDynamicKind === "testimonial") {
        const key = String(getShortcodeTargetKey(props) || "").trim().toLowerCase();
        const group = testimonials.get(key);
        if (group && pool) props = { ...props, _shortcodeTestimonial: group, _shortcodeTestimonialItems: pool };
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
