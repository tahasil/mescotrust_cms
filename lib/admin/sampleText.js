/** New sections come filled with "Lorem ipsum". Names the visible ones that still have it, for the Publish question. */
function sectionsWithSampleText(layout) {
  const has = (value) =>
    typeof value === "string"
      ? /lorem ipsum/i.test(value.replace(/<[^>]+>|&nbsp;/g, " ").replace(/\s+/g, " "))
      : value && typeof value === "object" && Object.values(value).some(has);
  const names = (Array.isArray(layout) ? layout : [])
    .filter((block) => block && block.hidden !== true && has(block.props))
    .map((block) => String(block.displayName || block.baseComponent || "Section").replace(/([a-z])([A-Z])/g, "$1 $2"));
  return [...new Set(names)];
}

/** The text of "Publish this page?". */
function publishQuestion(path, layout) {
  const names = sectionsWithSampleText(layout);
  return `It will be visible to everyone at ${path}.${names.length ? ` It still has sample text ("Lorem ipsum") in: ${names.join(", ")}.` : ""}`;
}

module.exports = { sectionsWithSampleText, publishQuestion };
