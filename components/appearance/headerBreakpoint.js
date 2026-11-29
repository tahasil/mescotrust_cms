/**
 * Width at which the public site swaps the desktop Appearance header for the
 * mobile one. AppearanceHeader, ResponsiveHeader and the page-ready check all
 * read it from here so they can't disagree. app/globals.css repeats 1199px for
 * the header size defaults because CSS can't import it.
 */
export const MOBILE_HEADER_MAX_WIDTH = 1199;
export const MOBILE_HEADER_MEDIA_QUERY = `(max-width: ${MOBILE_HEADER_MAX_WIDTH}px)`;
export const DESKTOP_HEADER_MEDIA_QUERY = `(min-width: ${MOBILE_HEADER_MAX_WIDTH + 1}px)`;
