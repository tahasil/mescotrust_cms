/**
 * Server-side ShortCode target resolution.
 *
 * A `ShortCode` page block renders another component (e.g. `[shortcode="HomeSlider"]`).
 * Without help, the ShortCode component resolves that target in a `useEffect` and
 * fetches `/api/theme/<Component>`, so the target renders only after hydration.
 * That delays the page hero/slider and keeps that content out of the SSR HTML.
 *
 * This helper resolves the same targets on the server and hands the props to the
 * block, so ShortCode can render immediately on the server and skip the client fetch.
 * Client-side resolution stays in place as a fallback (page-builder preview, etc).
 */
import Component from "@/models/Component";
import Gallery from "@/models/Gallery";
import Team from "@/models/Team";
import Testimonial from "@/models/Testimonial";
import { SITE_COMPONENT_IDS } from "./siteComponentRegistry";
import {
  findComponentIdByShortcodeValue,
  getShortcodeTargetKey,
  normalizeShortcodeText,
} from "./shortcode";

const SHORTCODE_BASE = "ShortCode";

/** Sanitizes a `/api/theme/<id>` payload the same way the client does. */
function sanitizePayload(data) {
  if (!data || typeof data !== "object") return {};
  const payload = { ...data };
  delete payload.themePalette;
  delete payload.colors;
  return payload;
}

function eachBlock(blocks, visit) {
  (Array.isArray(blocks) ? blocks : []).forEach((block) => {
    visit(block);
    const nested = block?.props?.layout;
    if (Array.isArray(nested)) eachBlock(nested, visit);
  });
}

function getBlockBaseComponent(block) {
  if (typeof block?.baseComponent === "string" && block.baseComponent) {
    return block.baseComponent;
  }
  const populated = block?.componentId;
  if (populated && typeof populated === "object" && populated.baseComponent) {
    return populated.baseComponent;
  }
  return "";
}

/** Collects every shortcode target used by the ShortCode blocks in a layout. */
export function collectShortcodeTargetKeys(blocks) {
  const keys = new Set();
  eachBlock(blocks, (block) => {
    if (getBlockBaseComponent(block) !== SHORTCODE_BASE) return;
    const targetKey = getShortcodeTargetKey(block?.props || {});
    if (!targetKey) return;
    const componentId = findComponentIdByShortcodeValue(targetKey, SITE_COMPONENT_IDS);
    if (componentId) keys.add(normalizeShortcodeText(componentId));
  });
  return [...keys];
}

/** Shortcode values that aren't site components (galleries, teams, testimonials). */
function collectDynamicShortcodeValues(blocks) {
  const values = new Set();
  eachBlock(blocks, (block) => {
    if (getBlockBaseComponent(block) !== SHORTCODE_BASE) return;
    const targetKey = getShortcodeTargetKey(block?.props || {});
    if (!targetKey || findComponentIdByShortcodeValue(targetKey, SITE_COMPONENT_IDS)) return;
    values.add(String(targetKey).trim().toLowerCase());
  });
  return [...values].filter(Boolean);
}

/**
 * Works out which public API serves each gallery / team / testimonial
 * shortcode, in the order the ShortCode block tries them. Without this the
 * block probes gallery, then team, then testimonials one after another, which
 * logs 404s in the console and shows a testimonial group last.
 */
async function resolveDynamicShortcodeKinds(values) {
  const kinds = {};
  if (!values.length) return kinds;
  // Read whatever its status: one that's a draft or archived is marked "hidden",
  // so the page shows nothing there instead of a "form not found" box.
  try {
    const [galleries, teams, testimonials] = await Promise.all([
      Gallery.find({ $or: [{ shortcode: { $in: values } }, { slug: { $in: values } }] })
        .select("shortcode slug status")
        .lean(),
      Team.find({ shortcode: { $in: values } }).select("shortcode status").lean(),
      Testimonial.find({ shortcode: { $in: values } }).select("shortcode status").lean(),
    ]);
    const found = [
      ...testimonials.map((doc) => ["testimonial", doc, [doc.shortcode]]),
      ...teams.map((doc) => ["team", doc, [doc.shortcode]]),
      ...galleries.map((doc) => ["gallery", doc, [doc.shortcode, doc.slug]]),
    ];
    const live = ([, doc]) => doc.status !== "draft" && doc.status !== "archived";
    // Live ones last, so they win over a draft with the same shortcode.
    [...found.filter((item) => !live(item)), ...found.filter(live)].forEach((item) => {
      item[2].forEach((value) => {
        const key = String(value || "").trim().toLowerCase();
        if (key) kinds[key] = live(item) ? item[0] : "hidden";
      });
    });
  } catch {
    // Leave it to the client-side probe.
  }
  return kinds;
}

/**
 * Returns the layout with `_shortcodeTargetComponentId` / `_shortcodeModuleProps`
 * added to every ShortCode block whose target is a site component, and
 * `_shortcodeDynamicKind` ("gallery" | "team" | "testimonial") on blocks whose
 * shortcode belongs to one of those records, or "hidden" when that record is a
 * draft or archived (ShortCode then renders nothing).
 */
export async function attachShortcodeModuleProps(blocks, dynamicKinds = null) {
  const targetIds = collectShortcodeTargetKeys(blocks);
  const componentPropsById = {};
  const kinds = dynamicKinds || (await resolveDynamicShortcodeKinds(collectDynamicShortcodeValues(blocks)));

  if (targetIds.length > 0) {
    try {
      const docs = await Component.find({
        baseComponent: { $in: targetIds },
      }).lean();
      (docs || []).forEach((doc) => {
        if (!doc?.baseComponent) return;
        componentPropsById[doc.baseComponent] = sanitizePayload({
          ...(doc.defaultProps && typeof doc.defaultProps === "object" ? doc.defaultProps : {}),
        });
      });
    } catch {
      // Leave the map empty: ShortCode falls back to client-side resolution.
    }
  }

  return Promise.all((Array.isArray(blocks) ? blocks : []).map(async (block) => {
    const nextProps = { ...(block?.props || {}) };
    const nestedLayout = Array.isArray(nextProps.layout) ? nextProps.layout : null;

    if (getBlockBaseComponent(block) === SHORTCODE_BASE) {
      const targetKey = getShortcodeTargetKey(block?.props || {});
      const componentId = findComponentIdByShortcodeValue(targetKey, SITE_COMPONENT_IDS);
      const moduleProps = componentId ? componentPropsById[componentId] : null;
      if (componentId) nextProps._shortcodeTargetComponentId = componentId;
      if (moduleProps) nextProps._shortcodeModuleProps = moduleProps;
      const kind = !componentId && targetKey ? kinds[String(targetKey).trim().toLowerCase()] : null;
      if (kind) nextProps._shortcodeDynamicKind = kind;
    }

    if (nestedLayout) nextProps.layout = await attachShortcodeModuleProps(nestedLayout, kinds);

    return { ...block, props: nextProps };
  }));
}
