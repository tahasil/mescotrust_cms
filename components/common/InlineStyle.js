/**
 * Renders a <style> block whose CSS reaches the browser byte for byte.
 *
 * `<style>{css}</style>` makes React escape `>`, `&` and quotes in the server
 * HTML but not in the browser, so any CSS with a child selector (`a > b`),
 * `content: ""` or `&` fails hydration ("Text content did not match", React
 * errors 425/422) and React re-renders the whole tree on the client (OWN-03).
 *
 * `<` is written as the CSS escape `\3c ` so a value interpolated into the
 * CSS (an admin colour, say) can never close the style tag.
 */
export default function InlineStyle({ css }) {
  const html = String(css || "").replace(/</g, "\\3c ");
  return <style dangerouslySetInnerHTML={{ __html: html }} />;
}
