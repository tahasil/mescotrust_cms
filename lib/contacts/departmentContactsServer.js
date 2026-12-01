/**
 * Server-only half of lib/contacts/departmentContacts.js: finds the department
 * list kept on the Contact Us page. Kept apart so client components that use
 * the pure helpers never pull Mongoose into the browser bundle.
 */
import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import { withoutHiddenBlocks } from "@/lib/visibleBlocks";
import { isDepartmentsOnlyBlock, normalizeDepartments } from "./departmentContacts";

const text = (value) => (value == null ? "" : String(value)).trim();

function blockName(block) {
  if (typeof block?.baseComponent === "string" && block.baseComponent) return block.baseComponent;
  const populated = block?.componentId;
  if (populated && typeof populated === "object" && populated.baseComponent) return populated.baseComponent;
  return typeof populated === "string" ? populated : "";
}

/**
 * The published page whose Contact Us section holds the department list (the
 * full Contact Us section, not a "departments only" copy). Server only.
 */
export async function loadSharedDepartments() {
  await connectDB();
  const pages = await Page.find(
    {
      status: "published",
      $or: [{ "layout.baseComponent": "ContactUs" }, { "layout.componentId": "ContactUs" }],
    },
    { slug: 1, layout: 1 },
  )
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean();
  for (const page of pages) {
    const block = withoutHiddenBlocks(page.layout).find(
      (item) => blockName(item) === "ContactUs" && !isDepartmentsOnlyBlock(item?.props),
    );
    if (!block) continue;
    const slug = text(page.slug).replace(/^\/+|\/+$/g, "");
    return {
      departments: normalizeDepartments(block.props?.contactUsDepartments),
      path: slug && slug !== "home" ? `/${slug}` : "/",
    };
  }
  return null;
}
