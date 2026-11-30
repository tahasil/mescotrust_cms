// Hidden blocks ("Hide from page" in the Page Builder Layers panel).
//
// A block hidden by an editor stays in Page.layout with `hidden: true` so it
// can be shown again later, but the public site, preview, site search, the
// careers openings list and the public pages API act as if it isn't there.
// The flag lives on the block itself, not in `props`, because several block
// editors replace `props` wholesale when they save.
//
// Media usage counting still sees hidden blocks on purpose: an image in a
// hidden block is still in use and must not be offered for deletion.
//
// Pure, no imports, CommonJS so scripts and client components can both use it.

function isHiddenBlock(block) {
  return Boolean(block && typeof block === "object" && block.hidden === true);
}

/**
 * The layout without hidden blocks, including blocks nested in a Section's
 * `props.layout`. Returns a new array; the blocks that stay keep their
 * identity unless a nested layout had to change.
 */
function withoutHiddenBlocks(layout) {
  if (!Array.isArray(layout)) return [];
  const visible = [];
  for (const block of layout) {
    if (isHiddenBlock(block)) continue;
    const nested = block && block.props && Array.isArray(block.props.layout) ? block.props.layout : null;
    const nextNested = nested ? withoutHiddenBlocks(nested) : null;
    const nestedChanged =
      nested && (nextNested.length !== nested.length || nextNested.some((b, i) => b !== nested[i]));
    visible.push(nestedChanged ? { ...block, props: { ...block.props, layout: nextNested } } : block);
  }
  return visible;
}

module.exports = { isHiddenBlock, withoutHiddenBlocks };
