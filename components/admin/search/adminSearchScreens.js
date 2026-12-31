// Admin screens offered by the global admin search (BRD-23 / T3-22).
//
// Plain data with no JSX or client-only imports, so the server route can import
// it too. Each screen is filtered on the server with getPermissionForAdminPage(),
// the same check the authenticated admin layout runs before opening a page, so
// the search only lists screens the signed-in person can actually open.
//
// When a sidebar item or admin page is added, add it here as well.

/** What the browser tab says: the screen, or for an editor the list it belongs to. */
export function adminScreenTitle(pathname) {
  if (pathname === "/admin/forbidden") return "Access denied | MESCO admin"; // not in the list: nobody looks for it
  const screen = ADMIN_SEARCH_SCREENS.filter(({ href }) => pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return `${screen ? `${screen.label} | ` : ""}MESCO admin`;
}

export const ADMIN_SEARCH_SCREENS = Object.freeze([
  { href: "/admin", label: "Dashboard", section: "General", keywords: ["home", "overview", "summary"] },
  { href: "/admin/documentation", label: "Documentation", section: "General", keywords: ["help", "guide", "manual", "how to"] },
  { href: "/admin/pages", label: "Pages", section: "Content", keywords: ["page builder", "site pages", "website"] },
  { href: "/admin/pages/new", label: "Add page", section: "Content", keywords: ["create page", "new page", "add a new page"] },
  { href: "/admin/blogs", label: "Blog posts", section: "Content", keywords: ["blog", "blogs", "posts", "articles", "news"] },
  { href: "/admin/blogs/new", label: "Add blog post", section: "Content", keywords: ["create blog", "new blog", "new post", "add post", "write"] },
  { href: "/admin/blog-categories", label: "Blog categories", section: "Content", keywords: ["categories", "tags", "blog"] },
  { href: "/admin/blog-comments", label: "Blog comments", section: "Content", keywords: ["comments", "moderation", "replies", "blog"] },
  { href: "/admin/events", label: "Events", section: "Content", keywords: ["event", "events", "programmes", "calendar"] },
  { href: "/admin/events/new", label: "Add event", section: "Content", keywords: ["create event", "new event", "add an event"] },
  { href: "/admin/components", label: "Components", section: "Content", keywords: ["sections", "blocks", "site components"] },
  { href: "/admin/components/new", label: "Add component", section: "Content", keywords: ["create component", "new component", "new section"] },
  { href: "/admin/team", label: "Team", section: "Site content", keywords: ["members", "committee", "people", "staff"] },
  { href: "/admin/testimonials", label: "Testimonials", section: "Site content", keywords: ["reviews", "quotes", "feedback"] },
  { href: "/admin/faqs", label: "FAQs", section: "Site content", keywords: ["questions", "answers", "help"] },
  { href: "/admin/gallery", label: "Gallery", section: "Site content", keywords: ["photos", "albums", "videos", "images"] },
  { href: "/admin/sliders", label: "Sliders", section: "Site content", keywords: ["carousel", "banner", "hero", "image slider"] },
  { href: "/admin/popups", label: "Popups", section: "Site content", keywords: ["pop-up", "modal", "announcement"] },
  { href: "/admin/alumni", label: "Alumni", section: "Site content", keywords: ["alumni", "former students", "members", "directory", "jobs", "stories", "meetups", "approve members"] },
  { href: "/admin/appearance/header", label: "Header", section: "Appearance", keywords: ["appearance", "top bar", "logo", "navigation"] },
  { href: "/admin/appearance/header-ribbon", label: "Header ribbon", section: "Appearance", keywords: ["appearance", "announcement", "ribbon", "top strip"] },
  { href: "/admin/appearance/footer", label: "Footer", section: "Appearance", keywords: ["appearance", "bottom", "copyright"] },
  { href: "/admin/menus", label: "Menus", section: "Appearance", keywords: ["navigation", "nav", "links", "menu items"] },
  { href: "/admin/chatbot", label: "Chatbot", section: "Appearance", keywords: ["bot", "chat", "assistant", "questions"] },
  { href: "/admin/social-wall", label: "Social wall", section: "Appearance", keywords: ["social media", "instagram", "facebook", "youtube", "feed"] },
  { href: "/admin/media", label: "Library", section: "Media", keywords: ["media library", "media", "images", "files", "uploads", "documents", "pdf"] },
  { href: "/admin/media/bulk-optimize", label: "Bulk optimize", section: "Media", keywords: ["compress", "optimise", "webp", "image size", "bulk optimize media"] },
  { href: "/admin/media/settings", label: "Media settings", section: "Media", keywords: ["upload limits", "image settings"] },
  { href: "/admin/donations", label: "Donations", section: "Inbox", keywords: ["donate", "payments", "receipts", "zakat"] },
  { href: "/admin/contacts", label: "Contact messages", section: "Inbox", keywords: ["contacts", "contact form", "enquiries", "messages"] },
  { href: "/admin/volunteer-form", label: "Volunteer forms", section: "Inbox", keywords: ["volunteers", "volunteer applications", "volunteer form"] },
  { href: "/admin/volunteers-feedback", label: "Volunteer feedback", section: "Inbox", keywords: ["feedback", "volunteers"] },
  { href: "/admin/event-registrations", label: "Event registrations", section: "Inbox", keywords: ["rsvp", "registrations", "attendees"] },
  { href: "/admin/career-submissions", label: "Career applications", section: "Inbox", keywords: ["careers", "jobs", "applications", "cv", "resume", "career submissions"] },
  { href: "/admin/internship-submissions", label: "Internship applications", section: "Inbox", keywords: ["internships", "interns", "applications", "cv", "internship submissions"] },
  { href: "/admin/subscribers", label: "Subscribers", section: "Inbox", keywords: ["newsletter", "mailing list", "subscribe"] },
  { href: "/admin/form-builder", label: "Form builder", section: "Outreach", keywords: ["forms", "fields", "questions", "survey"] },
  { href: "/admin/push-notifications", label: "Push notifications", section: "Outreach", keywords: ["notifications", "alerts", "browser push", "subscribers"] },
  { href: "/admin/users", label: "Users", section: "System", keywords: ["accounts", "people", "logins", "staff"] },
  { href: "/admin/rbac/roles", label: "Roles & permissions", section: "System", keywords: ["rbac", "roles", "permissions", "access"] },
  { href: "/admin/settings/admin-theme", label: "Admin theme", section: "System", keywords: ["admin colours", "admin colors", "logo", "loader", "theme", "settings"] },
  { href: "/admin/settings/frontend-theme", label: "Frontend theme", section: "System", keywords: ["site colours", "site colors", "fonts", "typography", "theme", "settings"] },
  { href: "/admin/settings/sitemap", label: "Sitemap", section: "System", keywords: ["seo", "sitemap.xml", "search engines", "settings"] },
  { href: "/admin/settings/robots", label: "Robots", section: "System", keywords: ["seo", "robots.txt", "crawlers", "search engines", "settings"] },
  { href: "/admin/settings/donation-receipt", label: "Receipts", section: "System", keywords: ["donation receipt", "receipt email", "receipt settings", "receipt text", "80g", "pdf footer", "donation receipt", "settings"] },
]);
