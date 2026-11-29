/**
 * Shared character limits for admin content fields (pages, blogs, events).
 *
 * "Recommended" limits follow Google's search snippet guidance and only
 * produce a soft warning. "Max" limits are hard caps on the input box; they
 * are loose enough that existing content is never cut (inputs do not trim a
 * longer saved value, they only stop new typing past the cap).
 */

export const META_TITLE_RECOMMENDED = 60;
export const META_TITLE_MAX = 70;

export const META_DESCRIPTION_RECOMMENDED = 160;
export const META_DESCRIPTION_MAX = 200;

export const META_KEYWORDS_MAX = 255;

export const CONTENT_TITLE_MAX = 200;

// Matches MAX_SLUG_LENGTH in lib/slug.js (the server rejects anything longer).
export const SLUG_MAX = 200;
