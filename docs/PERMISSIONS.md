# Roles and Permissions

The admin uses database-backed role-based access control (RBAC). The permission catalog is generated from the current MESCO Trust admin module manifest in `lib/rbac/catalog.js`; it is not shared with or copied from another CMS.

## System roles

| Role | Default scope |
|------|---------------|
| Super Admin | Every permission, including protected role management |
| Admin | All current admin modules except Roles & Permissions |
| Editor | Content and operations modules; excludes Admin-only settings/actions, Users, Theme, and Roles & Permissions |
| Author | Dashboard plus Blog/Event content actions; excludes category/comment management |

Custom roles can be created at `/admin/rbac/roles` and assigned from `/admin/users`. Permissions are attached to roles only; direct per-user permission assignment is rejected.

## Current module catalog

The catalog covers Dashboard, Pages, Components, Appearance, Social Wall, Form Builder, Sliders, Popups, Team, Testimonials, Gallery, FAQs, Blogs, Events, Media, Menus, Chatbot, Theme, Settings, Submissions, Push Notifications, Users, Roles & Permissions, Documentation, and Alumni.

Supported actions are generated per module from: `view`, `create`, `edit`, `delete`, `manage`, `publish`, `export_data`, `settings_access`, `user_management`, and `role_management`.

## Publishing

`publish` applies to Pages, Form Builder, Popups, Blogs and Events. Putting a page online or taking it offline needs `pages.publish`, whether it's done from the editor, the Pages list or the API (403 otherwise). Blog posts and events are different: only Admins and Super Admins can publish them, whatever the role's `blogs.publish` and `events.publish` boxes say, because `canPublishContent` in `lib/workflow/workflowEngine.js` looks at the role. Authors send theirs for review.

## Submissions and uploaded files

`submissions.delete` is still in the catalog, but nothing uses it: submission records can't be deleted. CVs need `submissions.view` to open, and files sent through Form Builder forms need `form_builder.manage`. Changing a subscriber's status, sending a receipt again and **Check with CCAvenue** need `submissions.edit`.

## Export permission

`export_data` is a dedicated action available on the **Submissions** (`submissions.export_data`), **Form Builder** (`form_builder.export_data`) and **Alumni** (`alumni.export_data`) modules.

- It is required by every admin export endpoint: `/api/admin/subscribers/export`, `/api/admin/contacts/export`, `/api/admin/event-registrations/export`, `/api/admin/volunteers-feedback/export`, `/api/admin/donations/export`, `/api/admin/career-submissions/export`, `/api/admin/internship-submissions/export`, `/api/admin/forms/[formId]/submissions/export`, and `/api/admin/alumni/profiles/export`.
- It also requires the matching module `view` permission, so export can never be wider than read access.
- An Admin grants or revokes it per role at `/admin/rbac/roles` → Edit role → module → **Export Data**.
- Roles without the permission see a locked, disabled **Export** button instead of the export menu, and the API returns `403 Forbidden: insufficient permission`.
- Defaults: Super Admin and Admin include it; Editor excludes it by default and must be granted explicitly; Author has no Submissions/Form Builder export scope.

## Enforcement

- `middleware.js` checks the JWT permission snapshot before admin page/API routing.
- `app/admin/(authenticated)/layout.js` resolves current database permissions and blocks unauthorized pages.
- `lib/apiAuth.js` resolves the active user and role before every existing admin API operation.
- `components/admin/AdminLayoutClient.js` hides sidebar items the current role cannot access.
- Role or permission changes increment affected users' permission/session versions and require a fresh login. Saving a role without changing its name, priority, status or permissions doesn't.

The special configured Super Admin email remains protected. System roles cannot be deleted or deactivated, custom roles assigned to users cannot be deleted, and non-Super-Admins cannot grant protected permissions or roles at an equal/higher priority.

## Adding a module

Add it at the **end** of `ADMIN_MODULES`: permissions travel in the session as a bitmask over that order. Give it an entry in `ADDITIVE_PERMISSION_GRANTS`, and the system roles get their defaults for it once, without signing anyone out or resetting changed roles. Bump `PERMISSION_CATALOG_VERSION` only when removing or reordering permissions.

## Catalog synchronization

`ensureRbacBootstrap()` upserts current permission definitions, deactivates stale definitions, initializes system-role mappings once per catalog version, and migrates legacy users to `roleKey` plus permission/session versions. Existing content collections and public APIs are unchanged.
