const hasText = (value) => String(value ?? "").trim() !== "";

/** True when the slide shows hero text or a button over its image. */
export function slideHasContent(slide) {
  if (!slide) return false;
  return Boolean(
    hasText(slide.smallTitle) ||
      hasText(slide.headingLine1) ||
      hasText(slide.headingLine2) ||
      hasText(slide.headingHighlight) ||
      hasText(slide.description) ||
      (hasText(slide.primaryButtonLabel) && hasText(slide.primaryButtonUrl)) ||
      (hasText(slide.secondaryButtonLabel) && hasText(slide.secondaryButtonUrl)),
  );
}

/**
 * Overlay (scrim) opacity from 0 to 1.
 * The overlay is there to keep hero text readable, so a slide with no text and
 * no button gets none. Otherwise "Overlay strength" is used as set, and 0 means
 * no overlay. It used to be `Number(value) || 100`, which turned 0 into 100.
 * An empty value keeps the old default of 100%.
 */
export function slideOverlayOpacity(slide) {
  if (!slideHasContent(slide)) return 0;
  const raw = slide?.overlayOpacity;
  const value = raw == null || raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(value)) return 1;
  return Math.min(100, Math.max(0, value)) / 100;
}
