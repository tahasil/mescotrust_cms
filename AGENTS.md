# AGENTS.md

Project operating guide for engineers and coding agents working in `mescotrust_cms`.

## 1. Project Snapshot

- Project: MESCO Trust CMS
- Framework: Next.js 14 (App Router), pinned to 14.2.35 or later in the 14 line: older ones let a request header skip `middleware.js` (CVE-2025-29927). No release of 14 fixes the critical hole on Windows servers (GHSA-p293-qw3h-jr36): move to 15.5.28 or later before hosting on Windows. `next/image` never resizes (`images.unoptimized`), because `/_next/image` fetched and opened pictures from any address for anyone; `/media/<id>` does the resizing. Keep `sharp` at 0.35.5 or later
- Runtime: Node.js + React 18
- Database: MongoDB via Mongoose
- Auth: NextAuth Credentials + JWT sessions
- UI: Ant Design 5 + Bootstrap + styled-components

Primary goals:
- Public website rendering from CMS-managed content.
- Admin panel for content, media, theme, menus, users, and operations.
- Reusable block/page builder + site component platform.

## 2. High-Level Architecture

- `app/`:
  - Public routes: `app/(site)/...`
  - Admin routes: `app/admin/...`
  - API routes: `app/api/...`
- `components/`:
  - CMS block renderer and block library: `components/cms/`
  - Site components (header/footer + business sections): `components/site/`
  - Admin UI/forms: `components/admin/`
- `models/`: Mongoose schemas
- `lib/`: shared utilities (DB, auth, permissions, validation, layout, integrations)
- `scripts/`: operational scripts (seed, backup, DB checks, migrations)
- `docs/`: product, API, architecture, admin manuals, ops notes

Core rendering flow:
1. Middleware sets `x-pathname` on requests.
2. `app/(site)/layout.js` calls `getLayoutData(pathname)` from `lib/layoutData.js`.
3. Theme + menus + site component metadata + independent Appearance Header Ribbon/Header/Footer settings are assembled.
4. `components/layout/PublicShell.js` renders the Appearance shell (including Header Ribbon above Header, and falling back to legacy Header/Footer components when Appearance is unavailable).
5. Page layouts are rendered by `components/cms/ComponentRenderer.js`.
6. Site components are dynamically registered from `components/site/index.js`.

## 3. Authentication and Permissions

- NextAuth config: `lib/auth.js` and `app/api/auth/[...nextauth]/route.js`
- Route protection:
  - `middleware.js` protects `/admin/*` and `/api/admin/*`
  - unauthenticated users are redirected to `/admin/login`
- API auth helper:
  - `lib/apiAuth.js` -> `requireAuth(req)` used by admin APIs
- Role helpers:
  - `lib/permissions.js` -> `isAdmin`, `isEditor`
- RBAC:
  - `lib/rbac/catalog.js` maps the current admin modules/pages/APIs to generated permissions
  - `lib/rbac/resolver.js` resolves active database-backed role permissions
  - middleware, the authenticated admin layout, and `requireAuth` enforce permissions
  - publishing or unpublishing a page (a PUT that changes status to or from published, or a POST with status published) also needs `pages.publish`, otherwise 403
  - a new module goes at the END of `ADMIN_MODULES` (existing bitmask positions stay put) with an entry in `ADDITIVE_PERMISSION_GRANTS`; `lib/rbac/bootstrap.js` then gives the system roles their defaults for it once (recorded in `AdminRole.appliedPermissionGrants`) and bumps `permissionVersion` only, so nobody is signed out and customised roles aren't reset. Only bump `PERMISSION_CATALOG_VERSION` when removing or reordering permissions

Security notes currently implemented:
- Login rate limiting in middleware for auth POST. Every rate limit reads the visitor's address through `lib/clientIp.js` (`X-Real-IP`, else the last `X-Forwarded-For` entry): nginx appends to whatever `X-Forwarded-For` the browser sends, so the first entry can be made up.
- Same-origin checks for state-changing API requests (POST/PUT/PATCH/DELETE).

## 4. Data Model Inventory

Models in `models/`:
- `Page` (blocks carry `hidden` for "Hide from page", skipped by the site, preview, search, careers openings, PDF index and public pages API through `lib/visibleBlocks.js`; `meta.metaImage` is the social share image)
- `Component`
- `SiteComponentMeta`
- `Appearance` (collection: `appearance`; independent Header Ribbon/Header/Footer shell configuration)
- `ThemeConfig`
- `Menu`
- `PageSlugRedirect` (slug history so moved/renamed pages redirect instead of 404)
- `User`
- `Media`
- `SiteFileSetting`
- `Blog`
- `BlogCategory`
- `BlogComment`
- `ContactSubmission` (which ones are volunteer submissions is decided in one place, `lib/contacts/submissionType.js`; footer feedback and the message pop-up always stay with contact messages)
- `CareerSubmission`
- `InternshipSubmission`
- `Subscriber` (staff take someone off the list, or put them back, with `PUT /api/admin/subscribers/[id]` `{ status }`; the site has no unsubscribe link of its own)
- `Donation`
- `DonateNowSubmission` (also `receiptNumber` "202600123" (calendar year in India time + 5-digit count, restarting each 1 January; a few early numbers may be in the older "MESCO/2026-27/000123" form), `receiptIssuedAt`, `receiptEmail` status/first and last delivered send/last failure/count; `status` stays "sent" once delivered, "untracked" marks donations from before tracking; receipt numbers are never changed once given. Payment callbacks save through `lib/donations/callbackSave.js`, so a late "failed" callback can't overwrite a success. Each `schemes[]` line has its own `category` (Zakat, Non-Zakat, Interest Money, Other), since one payment can cover several types; `donationCategory` is then "Zakat + Non-Zakat" and `zakat` is "Yes" if any line is Zakat. Older donations have no line category and one type in `donationCategory`. Read them through `lib/donations/categoryBreakdown.js` (no imports; used by the admin details, exports, receipt PDF and history))
- `ReceiptCounter` (collection: `receipt_counters`; one document per calendar year, `_id: "2026"`, `seq` incremented atomically; `"2026-27"`-style counters are from the earlier financial-year numbering and unused)
- `DonorProfile` (collection: `donor_profiles`; a donor's own contact details from /my-donations, one per email, no PAN; used to prefill the next donation when it is newer than their latest donation; a number replaced here no longer finds or verifies the donor; overseas numbers keep their country code)
- `DonationReceiptSettings` (collection: `donation_receipt_settings`; single document with the admin-edited receipt email subject, opening and closing text)
- `DonorHistoryOtp` (collection: `donor_history_otps`; hashed one-time codes for the public donation history page and the Donate form's existing donor check, kept apart by `purpose`, TTL-purged)
- `AlumniProfile` (collection: `alumni_profiles`; one alumni member: private email/phone, institution, batch, country, profession, photo, privacy choices, status `pending`/`approved`/`rejected`/`archived`, featured for the Showcase)
- `AlumniPost` (collection: `alumni_posts`; `job`/`story`/`community`/`meetup` posts by members or MESCO, moderated)
- `AlumniReply` (collection: `alumni_replies`; members' replies to posts)
- `AlumniSettings` (collection: `alumni_settings`; one document: sign-ups open, institution and profession lists, who can see the directory and board, moderation, meetup event tag, alumni contact email, portal page)
- `AlumniOtp` (collection: `alumni_otps`; hashed sign-in codes for the alumni portal, TTL-purged)
- `Event`
- `EventRegistration`
- `VolunteersFeedbackSubmission`
- `Form`
- `FormSubmission`
- `SubmissionFile`
- `FormCounter`
- `SocialWallSettings`
- `SocialWallPlatformConfig`
- `SocialWallPost`
- `SocialWallFetchLog`
- `SocialWallConfigAudit`
- `Team`
- `Testimonial` (collection: `testimonials`; testimonial groups with card/slider style, titles, typography, and a unique shortcode rendered via ShortCode)
- `TestimonialItem` (collection: `testimonial_items`; the single shared pool of testimonial entries rendered by every testimonial group)
- `Gallery`
- `Faq`
- `AdminRole`
- `Permission`
- `RolePermission`
- `PermissionAuditLog`
- `PushSubscription`
- `PushNotification`
- `PdfSearchIndex` (extracted PDF text and document metadata for unified search)

For field-level schema details, use `docs/TECHNICAL_DESIGN.md`.

## 5. API Surface (Practical Map)

Conventions:
- `/api/public/*` -> public read endpoints
- `/api/admin/*` -> authenticated admin CRUD endpoints
- `/api/theme` and `/api/theme/*` -> theme and site-component defaults. `/api/theme` includes the sections' saved settings only for someone signed in, and the public layout hands `PublicShell` only the settings of sections shown on every page (`globalComponentProps` in `lib/layoutData.js`), never the merged theme: whatever `PublicShell` gets is in every page's source
- `/api/auth/*` -> NextAuth
- `/api/health` -> DB health

Key public groups:
- Pages, blogs, categories, menus, search, theme, social wall, event registrations, faqs. None of them sends staff emails, who created, edited or approved something, review or moderation notes, or an author's unapproved edits. Blogs send only the fields listed in `lib/blogs/publicBlogFields.js`; a new blog field the site needs has to be added there. A post handed to a client component goes through `toPublicBlog()` from the same file, because everything in its props can be read in the page source
- Event RSVP under `/api/public/event-rsvp` (Yes/Maybe/No replies, capacity, signed change links) and `/api/public/event-rsvp/calendar` (.ics)
- Donor history under `/api/public/donor-history/*` (email OTP, signed session cookie, donor's own successful donations, receipt re-send, `receipt/pdf?orderId=` PDF download, `profile` GET/PUT for My details)
- Receipt straight after payment: `GET /api/public/donation-receipt?order=` (only with the 30-minute httpOnly `mesco_receipt` cookie the payment callback sets, path-scoped to that route)
- Footer feedback `POST /api/public/feedback` (saved as a Contact message with source `footer-feedback`)
- Internship openings for the Careers section under `/api/public/internship-upload/openings`
- Home gallery under `/api/public/latest-image-gallery` (`?source=featured|latest`)
- Public form pages at `/forms/<formId>` (published forms only, noindex), shared from Form Builder "Copy link". The page starts below the fixed header and passes `formEmbedHeadingTag: "h1"` so the form name is its only `<h1>`; `FormEmbed` sends starting values through `<Form initialValues>` (not `setFieldsValue` before the form mounts) and keeps the captcha with the fields, whatever the Submit alignment
- Alumni portal under `/api/public/alumni/*` (email-code sign in with a 7-day `mesco_alumni` cookie, own profile and photo, directory, profiles, board posts and replies, meetups, showcase, config). Fixed public pages `/alumni/account`, `/alumni/profile/<slug>` (never indexed) and `/alumni/posts/<id>` (only stories indexed); every other `/alumni/...` path is still a Page Builder page. Rules and public field whitelists live in `lib/alumni/alumniRules.js`; plan in `docs/ALUMNI_PORTAL_PLAN.md`

Key admin groups:
- Pages, blogs, categories, comments, components, site-components, menus, faqs
- Appearance Header Ribbon/Header/Footer under `/api/admin/appearance/*`
- Sitemap and robots management under `/api/admin/settings/*`
- Media, contacts, users, subscribers, donations, events, event-registrations, volunteers-feedback, fonts
- Roles and permissions under `/api/admin/rbac/*`
- Global admin search `GET /api/admin/search?q=` (Ctrl/Cmd + K). Results are filtered per module permission on the server and Authors only see their own blogs/events. Donations are found by donor name, email, mobile, order ID or receipt number for people with `submissions.view`, showing only name, amount, date, receipt number and status, and open `/admin/donations?search=<orderId>`; contacts and other submissions are not searched. `lib/rbac/catalog.js` maps the `search` segment to no module (like `workflow`), so only sign-in is checked there.
- Donation receipt email settings under `/api/admin/settings/donation-receipt` (maps to `settings.settings_access`; also the PDF receipt footer text), edited on Admin > System > Receipts (`/admin/settings/donation-receipt`), not on the Donations screen
- Donation receipt per donation: `GET /api/admin/donations/[id]/receipt` (PDF, `submissions.view`) and `PUT` `{ action: "resend" }` (`submissions.edit`; a POST would need `submissions.create`, which the module doesn't have)
- Check with CCAvenue: `PUT /api/admin/donations/[id]/gateway-status` `{ action: "check" }` (`submissions.edit`), the "Check with CCAvenue" button in a donation's details for CCAvenue donations that aren't successful. It asks CCAvenue's Order Status API (`orderStatusTracker` 1.2, live or test address picked from `CCAVENUE_GATEWAY_URL`, or `CCAVENUE_STATUS_API_URL`, which must be https on ccavenue.com) through `lib/donations/ccavenueStatus.js`. A success counts only when order, amount, currency and CCAvenue's reference match; it's saved through `saveCallbackOutcome` and gets its receipt number and email like a callback. Aborted/Cancelled become cancelled, Unsuccessful/Timeout/Fraud and similar become failed, and Initiated/Awaited/Refunded or no record leave the donation as it is. CCAvenue only answers from server IPs registered for API access in the merchant dashboard, with the access code and working key it issues for that IP (`CCAVENUE_API_ACCESS_CODE` / `CCAVENUE_API_WORKING_KEY`; without them the payment pair is tried and refused with "Access_code: Invalid Parameter", error 51407)
- Alumni under `/api/admin/alumni/*` (members, posts, replies, settings, member export) on `/admin/alumni`, module `alumni`. Members are archived rather than deleted; permanent delete (for erasure requests) only works on archived members and also removes their photo, posts and replies
- Submission records can't be deleted: the DELETE handlers for donations, contacts, career/internship submissions, event registrations, volunteers feedback, subscribers and form submissions return 405 `SUBMISSION_DELETE_DISABLED`. `submissions.delete` still exists in the catalog because removing it needs a `PERMISSION_CATALOG_VERSION` bump (permissions are a bitmask over catalog order in the session JWT).

Use `docs/API.md` for endpoint behavior and request/response contracts.

## 6. Environment and Commands

Required env vars:
- `MONGODB_URI`
- `NEXTAUTH_SECRET`
- `NEXTAUTH_URL`

Common optional env vars:
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (seed)
- Email settings (`SMTP_FROM`, `ADMIN_NOTIFICATION_EMAIL`, `EMAIL_FROM`, `EMAIL_TO`, `RESEND_API_KEY` or SMTP vars)
- `NEXT_PUBLIC_SITE_URL`
- Social media wall provider credentials
- `PRIVATE_UPLOADS_DIR` (where CVs and form files are kept, default `private-uploads/` in the project folder)

The project uses one environment file: `.env`. It is git-ignored (only
`.env.example` is tracked) because it holds live credentials — never commit
real values.

Sender/recipient resolution lives in `lib/mailTransport.js` and is the single
source of truth used by every email call site in `lib/email.js`:
- From address: `SMTP_FROM` -> `EMAIL_FROM` -> caller fallback
- Admin copy: `ADMIN_NOTIFICATION_EMAIL` -> `EMAIL_TO` -> `ADMIN_EMAIL`

The sender domain must be verified with the active provider (SES identity /
Resend domain), or every send fails. Check config and deliver a real test
receipt with `npm run test:email-config -- --send <email>`.

NPM scripts:
- `npm run dev` -> start development server
- `npm run build` -> production build (runs Next with a 1.5 GB Node heap: the build needs about 1.2 GB, more than Node's default on a 2 GB server, where it failed with "JavaScript heap out of memory". Passed as a `node` flag, not `NODE_OPTIONS`, so it works on every OS; the flag reaches Next's compile worker)
- `npm run start` -> start production server
- `npm run lint` -> ESLint (`no-undef` is an error, so a missing import fails lint instead of crashing an admin Edit screen at runtime)
- `npm run seed` -> initial admin + baseline CMS setup
- `npm run check-db` -> DB connectivity check script
- `npm run seed-subscribe` -> seed subscribers from source data
- `npm run backup-db` -> complete Extended JSON database backup outside the repository
- `npm run audit:menu-links` -> report every nav link that would 404 (read-only)
- `npm run fix:menu-links` -> re-point menu items at the slug that actually resolves
- `npm run test:menu-page-sync` -> end-to-end tests for page/menu sync and move behaviour
- `npm run test:xss` -> comprehensive XSS contract security test suite
- `npm run test:e2e:xss` -> Playwright E2E browser XSS execution protection test suite
- `npm run test:404` -> comprehensive HTTP 404 status and SEO verification test suite
- `npm run test:e2e:404` -> Playwright E2E browser 404 status, responsive UI, and navigation test suite
- `npm run test:donate-schemes` -> contract test suite for multi-scheme selection, trusted pricing, and returning donor restoration
- `npm run test:donate-categories` -> contract test suite for unified donation category dropdown and Non-Zakat scheme allocation rules (DON-04); the first 4 are offline, the rest use `MONGODB_URI` and a running app
- `npm run test:donate-pan` -> offline contract test suite for the PAN rule (mandatory at ₹50,000 or more, optional below)
- `npm run test:donate-type` -> offline contract test suite for the Donate Now donation type rules, the admin "Zakat Scheme" switch (and pages saved with the older opposite "Non-Zakat only" switch) and its one built-in default, the amount locked to scheme prices, quantity rules and limits, returning donors' lines restored by type (`lib/donations/donationCart.js`), the category breakdown, the returning-donor refill that keeps a changed selection, and the payment route's checks called directly (`lib/donations/donationRequest.js`: per-line types, Zakat refusal, page switch, Payroll and multi-scheme pricing, Other Amount alongside schemes, duplicates, invalid types, quantity and amount limits, older clients). The page itself is covered by `e2e/donate-multi-scheme.spec.js` (type buttons with counts, Zakat and Non-Zakat lines in one donation, a changed selection kept with a Repeat last donation offer, the summary grouped by type, locked amount, Other Amount, quantity cap, mobile notices above the sticky bar); that spec seeds through mongoose from `.env`, so run it only against a local database
- `npm run test:donate-form-checks` -> offline contract tests for the 28 Dec 2026 donation test report: no past donation or record ID before the emailed code, the encrypted lookup reference, the lookup limit, the notifications popup (after the cookie choice, above the mobile donation bar), mobile/pincode/city/state/country rules on the page, payment route and My details, the live amount limit in one wording, nothing selected on opening (no default scheme left in the config or editor), the desktop Donate button, screen reader error links, scheme icons, the visitor address used by every rate limit, and the encrypted 30-minute proof with "verify again" when it runs out
- `npm run test:membership-button` -> contract test suite for Admin CMS management and frontend integration of Membership Header Button
- `npm run test:careers-role` -> offline contract test suite for Careers: the application form lists the Careers cards' current openings plus Other, server-side role validation, and Job/Internship opening types (NEW-03, T3-09, T3-10)
- `npm run test:internships` -> contract test suite for Internship Upload component and Internship Submissions admin management (including no delete on submissions)
- `npm run test:form-rules` -> offline contract tests for the rules shared by the public forms: phone numbers and names on the page and the server, state and country, and error messages tied to their fields. Also that every public form checks a field on leaving it. A new public form has to be added to it
- `npm run test:public-fields` -> offline contract tests for what the public APIs leave out (staff emails, review and moderation details, unapproved edits). A new field on the Blog model fails it until it's marked public or private
- `npm run test:page-redirects` -> offline tests for the redirects written when a page changes address (no database)
- `npm run test:admin-export` -> offline contract tests for CSV/Excel exports: columns, rows, the formula guard, and that no export is written under `public/`
- `npm run test:page-editor` -> offline contract tests for hidden blocks, share image validation, publish permission, the page editor buttons, sections checked on publish only, posts and events saved before a status change, admin lists that load every record, and Indent in the menu
- `npm run test:receipts` -> offline contract tests for donation receipts: financial-year numbering, the PDF (MESCO's receipt design and logo, page breaks, footer line breaks), the logo inline in the receipt email, the settings screen under System > Receipts, the post-payment download pass, callback single-send and no downgrade, sent status, download scoping
- `npm run test:ccavenue-status` -> offline tests for Check with CCAvenue: the status request, reading CCAvenue's answers (found, not found, refused, wrong key), which statuses change a donation, the success checks, saved payment details, the admin route and button
- `npm run test:donor-profile` -> offline contract tests for donor My details: validation (overseas numbers), newer details win, replaced numbers, session scoping, use in lookup and payment initiate, no stored details or PAN echoed to an unverified donor, and the emailed codes (single use, per page and donor, lock, expiry, resend wait)
- `npm run test:donor-history` -> donation history (DON-05) contract tests: offline OTP/session/PII checks, plus HTTP scenarios when `npm run dev` is running (set `DONOR_HISTORY_TEST_EMAIL` to also exercise real code and receipt emails)
- `npm run test:faqs` -> contract test suite for FAQ management, document section 6 requirements, admin sidebar, shortcode integration, and FAQ sections loaded on the server (FAQPage data in the first HTML)
- `npm run test:event-rsvp` -> offline contract test suite for event RSVP (NEW-06): seat rules, closing rules, change links, calendar files and emails
- `npm run test:alumni` -> offline contract test suite for the alumni portal (T3-14): profile and post rules, private-field whitelists, visibility settings, session keys, emails, permission mapping, the one-time permission grant, and section registration
- `npm run test:dashboard` -> offline contract tests for the admin dashboard: permission filtering (including donations, events, alumni, subscribers and the weekly inbox counts), real links, no decorative data, and the shared contact/volunteer rule
- `npm run test:form-builder` -> offline contract test suite for the Form Builder editor (reordering, status changes keep unsaved edits, unsaved-changes warning, Ctrl/Cmd+S, Add question by type, Advanced fields), shared link helpers, the public `/forms/<formId>` page, FormEmbed and the site form labels
- `npm run test:qa-fixes` -> offline contract tests for what the QA rounds and the checks before each submission found, one test per fault: donor search in the admin search, department contacts on other pages, Careers link to Internships, Contact Us WhatsApp, the footer Cookie Settings link, multi-day event times, empty team groups, private uploads, emails, floating buttons, annual reports in search, and that no visitor-facing route fetches an address it was given (a new one that must fetch something goes on the short list in test 31)
- Not offline, and they load `.env` themselves (the hosted database): `test:pdf-viewer` (inserts and deletes a media record), `test:unified-search`, `test:advanced-search`, `test:social-wall-smoke` (starts `next dev`). `e2e/push-notifications.spec.js` really sends to every subscriber in the database it's pointed at. Run them only on a local copy
- `npm run test:documentation` -> contract test suite for the Documentation sidebar link, RBAC route access, the in-app documentation hub, 24-module guide coverage, real screen links, plain writing, and that `docs/API.md` lists every route

## 7. Standard Workflows

### A) First-time local setup
1. Install dependencies: `npm install`
2. Configure `.env`
3. Seed baseline data: `npm run seed`
4. Start app: `npm run dev`
5. Verify:
   - public: `/`
   - admin: `/admin`
   - health: `/api/health`

### B) Content/page editing workflow
1. Admin updates page/blog/component/theme/menu through UI.
2. Admin API routes validate and persist to MongoDB.
3. Public pages render from saved `Page.layout` + component props.
4. Global shell elements (header/footer/global before/after) come from layout/theme data assembly.

### C) Add a new admin-managed domain module (recommended pattern)
1. Add model in `models/`.
2. Add admin API list/create route in `app/api/admin/<resource>/route.js`.
3. Add admin API detail route in `app/api/admin/<resource>/[id]/route.js`.
4. Protect with `requireAuth(req)` and role checks where required.
5. Add admin pages under `app/admin/(authenticated)/<resource>/...`.
6. Add public API + public pages only if needed.
7. Run `npm run lint` and smoke test CRUD manually.

### D) Add a new site component (supported scaffold flow)
Preferred path:
1. Create in Admin: Components -> New component
2. System scaffolds files and registration via `/api/admin/site-components`:
   - `components/site/<ComponentId>/<ComponentId>.js`
   - `components/site/<ComponentId>/EditForm.js`
   - `components/site/<ComponentId>/index.js`
3. Ensure registry + exports are present:
   - `lib/siteComponentRegistry.js`
   - `components/site/index.js` (including `EDITABLE_SITE_EDIT_FORMS`)
   - `components/site/publicComponents.js`: the list the public pages render from. A section that isn't in it works in the editor and shows nothing on the site (Modal, until 31 December)
4. Validate edit drawer + preview behavior in:
   - `app/admin/(authenticated)/components/[id]/edit/page.js`

Detailed checklist: `docs/NEW_SITE_COMPONENT_CHECKLIST.md`

### E) Backup workflow before risky changes
1. Run `npm run backup-db`
2. Confirm timestamped output under `../mescotrust_cms_backups/YYYY-MM-DD_HH-mm-ss/database/`
3. If media changed, back up `public/uploads/` as well, and `private-uploads/` (CVs and form files)

Reference: `docs/BACKUPS.md`

### F) Pre-release sanity checks
1. `npm run lint`
2. `npm run build`
3. Validate auth redirects and role restrictions
4. Smoke test high-risk paths:
   - page render
   - blog list/detail
   - admin save/edit flows
   - media upload
   - contact/subscribe flows
   - payment callbacks (if touched)

## 8. Code Patterns to Follow

- Always reuse `connectDB()` from `lib/db.js`.
- For admin APIs:
  - call `requireAuth(req)` first
  - apply role restrictions with `isAdmin`/`isEditor` as needed
- Keep page layout blocks flat (`layout[]` of blocks).
- Keep component prop schemas aligned with `defaultProps`.
- For public rendering, map by `baseComponent` through `ComponentRenderer`.
- Prefer existing patterns in equivalent modules before introducing new abstractions.
- Public form rules live in `lib/formValidation.js` and are checked on the page and again by the server. Phone fields use `isValidPhoneNumber` with `PHONE_ERROR`: Indian mobiles, Indian landlines with their area code, other countries only with "+" or "00" and the country code. It covers Contact, Volunteer, Volunteers Feedback, Careers, Internships, Event Registration, RSVP, Form Builder forms and alumni. Donate keeps its own rule (`isValidIndianMobile`, 10 digits): its mobile fields run through `cleanMobileInput`, which turns a number typed, pasted or filled in with +91, 0091, 91 or 0 into the plain 10 digits and leaves any other length as typed, so it's refused. Never cut a mobile at 10 digits: "+91 98765 43210" became 9198765432, which looks real. Names use `isValidName` (English letters) or, on Careers, Internships and blog comments, `isValidPersonName` (any script); City on Careers and Internships uses `isValidLocation` (numbers allowed, but not only numbers); state and country on Donate and My details use `isValidRegion`. Text fields, optional ones too, need at least one letter or number (`hasWords`, or `wordsRule` in an antd form). Text questions in Form Builder forms go through `textAnswerError(label, value)`, on the page and the server: one with "name" in its text also needs a letter. Each error needs `aria-invalid`, `aria-describedby` and `role="alert"`, as in `ContactForm.js`, and shows as soon as the visitor leaves the field, not only when the button is pressed: plain forms use the `useCheckOnLeave` hook and antd forms spread `antdCheckOnLeave(form)`, both from `components/common/useCheckOnLeave.js`. Error text uses `--primary-text-color` or `getTextColor`, not the brand red. Volunteers must be 18 (`MINIMUM_AGE` in `Volunteer.js`, matching the page's own list). Don't grey out a submit button because a field is empty: let it be pressed and say what's missing. Use `components/common/FormSelect.js` instead of antd's `Select` inside a public antd form. A server action is never used directly in a form: when it can't be reached it throws, and the whole page, typed text included, becomes the error screen. Contact and Volunteer send through `components/common/sendContact.js`, which turns that into a message.
- Before a build goes to MESCO for review, run the `pre-submission-test` skill (`.claude/skills/pre-submission-test/`) on the deployed site. Each round works from a list of every public page, every admin screen in the code and the jobs that need a hand (`round.js`), and can't be closed while something hasn't been looked at. A build goes out only after two full rounds in a row without a new high or medium fault in the code, and once a person has done the payment page and both phones. A fault is finished when it's been looked for everywhere and a check or test catches it from then on. Try a change on a local copy (`local-copy.sh`) before deploying it.
- Small text in the brand red or pinks fails WCAG AA on the light backgrounds. For text colours use `getTextColor(key)` from `styles/Theme.js` (Primary becomes the darker Primary Text `--primary-text-color` #C0322A; Primary Soft/Pale become Primary Soft Text #DE5A52 for `{ large: true }` headings); keep `getColor` for fills, borders and icons, except behind small white text (buttons), where `getSmallButtonFill(key)` turns Primary into the same darker red. Every section's button fill setting goes through it, and `test:qa-fixes` 34 fails when a new one uses `getColor`. `.fable-eyebrow`, `.partners-sub-title`, `.fable-heading em` and `.noticeHeading em` are remapped in `app/globals.css`. The banner breadcrumb is cream unless a colour is chosen, with only its slashes faint. Black Muted is rgba(42, 40, 62, 0.68); a saved palette still holding the old 0.52 default is read as 0.68 (`lib/themeColorFallbacks.js`).
- Long body text is justified from 768px up and left-aligned below (rich text via `app/globals.css`, component paragraphs with their own `@media (min-width: 768px)` rule); headings, buttons, centred intros, card captions and table cells are not.

### Permanent site-component wrapper invariant

When editing or redesigning any site component, never remove, replace, rename,
or modify these outer wrapper elements:

```jsx
<FullWidthBackground className={sectionBgClassName} style={sectionBgStyle}>
  <PageContainer style={pageContainerBgStyle}>
```

New design markup, styling, and behavior must be implemented only inside these
wrappers. Preserve each component as an independent, self-contained component;
do not couple or merge its logic, styles, data, or animations with another
component.

## 9. Page <-> Menu Sync Invariant

A page's URL is derived from where it sits in the menu tree: a `page` item
nested under `Media` lives at `/media/<basename>`. Two admin surfaces mutate
that structure — the Page Builder "Parent Menu" select and the Menu editor
(drag / Indent / Move up level). Both must stay in sync, and neither may
leave a navigation link pointing at a dead slug.

**All of this lives in `lib/menuPageSync.js`.** Never re-implement slug
rewalking inside a route handler. The entry points are:

| Caller | Function |
| --- | --- |
| `PUT /api/admin/pages/[id]` | `syncAfterPageChange({ oldSlug, newSlug, title })` |
| `PUT|POST /api/admin/menus` and `PUT /api/admin/menus/[name]` | `syncAfterMenuSave({ menuName, items })` |
| `DELETE /api/admin/pages/[id]` | `removePageItems(items, slug)` |
| Public page routes | `resolveRedirect(slug)` |

Guarantees the module provides:

1. **Menu position decides the folder; the basename only changes when the
   page is explicitly renamed.**
2. **Moves are subtree moves** — moving `a/b` to `c/b` also moves `a/b/...`.
   Descendant pages are never orphaned.
3. **Every menu is repaired after any change**, so footer / secondary menus
   never keep a stale `pageSlug` or `url` for a page that moved.
4. **Healed items are re-nested** under the parent they now belong to,
   otherwise the other menu would pull the page back on its next save.
5. **Every address change writes a `PageSlugRedirect` row**, for the page
   itself and each moved child, and the public routes answer with a
   `permanentRedirect` instead of a 404. Redirects that led to the old address
   are re-pointed at the new one (one hop), and a redirect away from an address
   that is a page again is removed (`recordRedirects`). Public routes look the
   page up before any redirect, so a published page always wins over a redirect
   from its own address.
6. **`order` is re-indexed per sibling group** after every mutation, so the
   header renders in the order shown in the editor.
7. **Moves are atomic** — a slug collision aborts the whole batch and the menu
   keeps linking to the slug that actually exists, so a conflict degrades into
   a warning rather than a broken link.
8. **Page labels are only auto-updated** when the menu label still matches the
   page's previous title; custom navigation labels are never clobbered.

Verify with:

```
npm run test:menu-page-sync   # round-trip tests (creates + removes its own data; uses MONGODB_URI, never run it against the live database)
npm run test:page-redirects   # offline, no database
npm run audit:menu-links      # read-only report of links that would 404
npm run fix:menu-links        # re-point menu items at the slug that resolves
```

`lib/menuPageSync.js` is CommonJS on purpose so operational scripts can
`require` it directly; route handlers still use named ESM imports.

## 10. Operational Notes

- Working tree may contain unrelated changes; do not revert unless explicitly requested.
- There is no formal automated test suite wired in `package.json`; validation is currently lint + build + manual smoke tests + targeted scripts.

## 11. Reference Index

Core docs:
- `README.md`
- `docs/TECHNICAL_DESIGN.md`
- `docs/API.md`
- `docs/PERMISSIONS.md`
- `docs/SITE_COMPONENTS_STORAGE.md`
- `docs/NEW_SITE_COMPONENT_CHECKLIST.md`
- `docs/DYNAMIC_IMAGE_CROP_AND_VALIDATION_GUIDE.md`
- `docs/COMPONENT_PLATFORM.md`
- `docs/BACKUPS.md`
- `docs/ANALYTICS.md`
- `docs/I18N.md`

Key implementation files:
- `components/admin/loading/AdminLoading.js` (single source of truth for every admin loader/skeleton; colours come from Admin Settings → Admin Loader via `--admin-loader-color`)
- `lib/admin/dashboardData.js` (Admin dashboard data, limited on the server to what the signed-in person can open)
- `components/admin/dashboard/CommonDashboard.js` (Admin dashboard: quick-action buttons, a key-numbers strip (donations this month (successful only, India time, `completedAt` falling back to `createdAt`), alumni, subscribers, staff), then two columns: needs your attention, latest donations and recent changes on the left; upcoming events with RSVP/registration counts, new in the last 7 days and website content counts on the right; responsive to the dashboard's own width with CSS container queries (so opening or collapsing the sidebar re-lays it out): one column in importance order below 760px, two columns above, key numbers on one row from 900px, capped at 1440px and centred)
- `middleware.js`
- `lib/auth.js`
- `lib/apiAuth.js`
- `lib/rbac/catalog.js`
- `lib/rbac/bootstrap.js`
- `lib/rbac/resolver.js`
- `lib/layoutData.js`
- `lib/menuPageSync.js` (single source of truth for Page <-> Menu sync: subtree moves, cross-menu repair, slug redirects)
- `models/PageSlugRedirect.js`
- `components/cms/ComponentRenderer.js`
- `components/layout/PublicShell.js`
- `components/admin/AppearanceEditor.js`
- `components/appearance/AppearanceHeader.js`
- `components/appearance/AppearanceHeaderRibbon.js`
- `components/appearance/AppearanceFooter.js`
- `models/Appearance.js`
- `lib/appearance.js`
- `lib/siteComponentRegistry.js`
- `components/site/index.js`
- `app/api/admin/site-components/route.js`
- `app/api/admin/appearance/[module]/route.js`
- `app/admin/(authenticated)/components/[id]/edit/page.js`
- `lib/webPush.js` (Web Push VAPID signing and chunked broadcast engine)
- `public/sw.js` (Service Worker handling push and notificationclick events)
- `components/site/PushNotification/PushNotificationWidget.js` (Client-side opt-in notification bell widget)
- `components/admin/push-notifications/PushNotificationsModule.js` (Push Notifications admin management module)
- `models/PdfSearchIndex.js` (PDF text search index schema)
- `lib/emailTemplates/formMessages.js` (emails after Contact, Volunteer, footer Feedback and Event Registration, to the visitor and to the office, in the shared layout from `renderEmail` in `lib/emailTemplates/alumni.js`. The office copy has the phone and subject, and Reply goes to the person who wrote. Careers, Internships and newsletter sign-ups send no email. Never put a picture in an email by its site address: `/uploads/...` has no domain there)
- `lib/privateUploads.js` (CVs from Careers and Internships and Form Builder files: kept in `private-uploads/`, never under `public/`. Their address stays `/uploads/careers/<file>`, `/uploads/internships/...`, `/uploads/forms/...`, which `next.config.js` sends to `app/api/admin/submission-files/[...path]`: signed-in staff with `submissions.view` (forms: `form_builder.manage`) only. A new route that takes files from visitors must use `savePrivateUpload`) + `app/uploads/[...path]/route.js` (alumni photos and fonts added while the site runs: a production server only serves the `public/` files that were there when it started)
- `lib/pdf/extractor.js` (PDF text extraction and search indexing engine; it imports `pdf.worker.mjs` itself, because the production build leaves out a file pdf.js only names at run time, and without it no PDF uploaded on a server was searchable)
- `lib/pdf/reportCards.js` (reads the cards of the Reports sections; shared by the PDF index and the search. An annual report's title, year and cover in search come from its card on the Annual Reports page, not from the index, which may only know the file name. The year is taken from the title, because a card's tag is often just "Annual Report")
- `lib/search/unifiedSearch.js` (Unified Search across Pages, Events, Blogs, News, and Annual Reports; `titleKey` drops results whose titles differ only by the kind of dash, `joinSplitWords` mends words a PDF split, like "E ducational"; `NON_TEXT_KEY` and `isNonTextValue` keep settings, form messages, switched-off titles and sample headings out of the results. Which words count and what they match is in `lib/search/searchWords.js`, shared with the chat search: small words are dropped, a word matches from its beginning, all words in any order, and one of them when nothing has all. The order counts how often a page says the word, and a report found only by its text comes after the page about it. A page's picture in the results is its share image or the first content picture, never a banner's `bgImage`: those are faded and look like an empty box)
- `components/search/SearchResultsClient.js` (Search Results client component with tabs, filters, highlighting)
- `app/(site)/search/page.js` (Search results public route)
- `lib/security/sanitize.js` (Universal sanitization engine: HTML allowlist, plain-text tag stripping, URL protocol filter, CSS token defense)
- `lib/security/urlScrub.js` (Deep link filter for stored CMS data, used by admin save routes, `ComponentRenderer` and `lib/layoutData.js`, plus the browser click guard in `app/(site)/layout.js`)
- `lib/security/jsonLd.js` (Unicode-escaped JSON-LD serializer preventing inline script breakout)
- `lib/workflow/constants.js` (Content approval workflow statuses and metadata)
- `lib/workflow/workflowEngine.js` (RBAC ownership validation, review transitions, and published revision engine)
- `app/api/admin/blogs/[id]/workflow/route.js` (Blog workflow approval, rejection, and publish API)
- `app/api/admin/events/[id]/workflow/route.js` (Event workflow approval, rejection, and publish API)
- `scripts/test-rbac-workflow-security.js` (Automated RBAC workflow security contract test suite)
- `e2e/rbac-content-approval.spec.js` (Playwright E2E content approval verification suite)
- `scripts/test-xss-security.js` (Automated contract security suite)
- `e2e/xss-protection.spec.js` (Playwright E2E browser execution prevention suite)
- `app/not-found.js` (Custom 404 Page with brand styling, animated SVG scene, section exploration, and soft 404 prevention)
- `scripts/test-404-seo.js` (Automated contract test suite for HTTP 404, status codes, and XML sitemap integrity)
- `e2e/404-seo-handling.spec.js` (Playwright E2E 404 status codes and responsive design verification suite)
- `lib/donateNowConfig.js` (Canonical donation schemes, category eligibility rules, and multi-scheme calculation)
- `components/site/DonateNow/DonateNow.js` (Donate Now public client component: Zakat / Non-Zakat buttons above the scheme cards (on by default, set under "Donation Type Buttons" in the editor, where Other and Interest Money can be added; `isSchemeShownForType` filters the cards and Purpose list: Zakat and Interest Money show only the schemes with "Zakat Scheme" on, Non-Zakat and Other show every scheme, and the Other Amount card (stored as Other Donation) is under every type; the Donation Category field is hidden while they're on). The cart is keyed by type and scheme (`cartKey` in `lib/donations/donationCart.js`), so a donor can add schemes under Zakat and under Non-Zakat and pay once; switching type only changes which cards show, each button shows how many lines it holds, and the summary groups the lines by type with a total each. Other Amount has its own typed amount per type (on its card, or in the Amount field when it's the only line) and can sit alongside schemes. Amount is the total and locked whenever anything but a lone Other Amount is selected, and empty until something is. The Purpose list in the details form keeps the line's own type and quantity and offers only that type's schemes. A failed Donate moves the cursor to the first mistake, and a message about the selection goes away when the selection changes. The page opens with nothing selected and ₹0 (the editor's old "Default Selected Purpose" is gone). A returning donor's previous lines come back only after the emailed code (the lookup sends no past donation), under their previous type where it's offered and shows the scheme, else under Non-Zakat, then Other, never Zakat (`restorePreviousSchemes`). They fill the selection only while it's still empty (`sameCart` with the starting cart); otherwise the selection is kept and a "Repeat last donation" offer under the returning-donor panel applies them on click. Mobile (10 digits starting 6-9), pincode (6 digits, not starting 0), address (`hasWords`), city, state and country (no digits) are checked by field whatever validation the page was saved with (`isValidIndianMobile`, `isValidPincode`, `isValidCity`, `isValidRegion` in `lib/formValidation.js`), and the payment route and My details check the same. Errors carry `aria-invalid` and `aria-describedby`, labels point at their fields. Cards without an uploaded icon get a built-in one (`components/site/DonateNow/schemeIcons.js`). The desktop Donate button is only disabled while submitting; a missing donor type is explained on click. Once something is chosen, a link to the Donate page itself (the header's Donate Now, a menu item) goes to the form instead of loading the page again and emptying the donation. On mobile the notifications popup sits above the donation bar and the floating buttons, and (on every page) it only opens by itself once the cookie banner has been answered. Quantity starting at the scheme's Default Student Count and capped at `MAX_SCHEME_QUANTITY` (100), with no quantity controls when "Enable Select Student" is off (quantity stays 1), totals over `MAX_ONLINE_DONATION_AMOUNT` (₹1 crore) warned about as soon as they're typed and refused before payment, a "Your donation" summary above the Donate button on desktop and the sticky bar and drawer on mobile, sharing one item renderer)
- Which schemes can take Zakat is the "Zakat Scheme" switch on each scheme in the Donate Now editor (on: shown under Zakat and Non-Zakat; off: Non-Zakat only). Pages saved before it have the opposite `isNonZakatOnly` switch, which is read inverted; a scheme saved with neither falls back to every scheme but High Cost Education Scholarship, a rule kept in one place, `isNonZakatOnlyByDefault` in `lib/donateNowConfig.js`. `isSchemeNonZakatOnly` reads `isZakatScheme` first. Price modes are just `fixed` (every scheme) and `custom` (Other Donation); whatever an older save holds on a scheme reads as `fixed`. The editor warns when the type buttons are off (then the whole donation has one type, and a scheme with Zakat Scheme off makes it Non-Zakat), when a scheme has no button that shows it, and when the Zakat button has no schemes. `app/api/payment/initiate` reads the switch from the published Donate Now section on the donor's `pagePath` (or the first published page with one) through `lib/donations/donateNowPageRules.js` when any line is Zakat or Interest Money, and passes it to the pure checks in `lib/donations/donationRequest.js` (`resolveDonationCategory`, `verifyDonationRequest`): each line's own `category` (a line without one takes the donation's), unknown types refused, a scheme with Zakat Scheme off refused for Zakat and Interest Money (`isSchemeAllowedForCategory`), the same scheme twice under one type refused, built-in price x quantity (1 to 100), Other Donation charged the amount on its line (once per type), at most ₹1 crore per payment. It returns the combined `donationCategory` and the `zakat`/`interestMoney` flags the route saves
- `scripts/test-donate-non-zakat-and-category-contracts.js` (Automated contract test suite for unified categories and DON-04 Non-Zakat rules)
- `scripts/test-donate-multi-scheme-contracts.js` (Automated contract test suite for multi-scheme selection, trusted pricing, and returning donor restoration)
- `scripts/test-donate-pan-threshold-contracts.js` (Automated offline contract test suite for the Donate Now PAN amount rule)
- `scripts/test-membership-header-button-contracts.js` (Automated contract test suite for Membership Header Button admin CMS management and frontend integration)
- `scripts/test-careers-role-contracts.js` (Automated contract test suite for Careers application form active openings and Other conditional input)
- `components/admin/testimonials/TestimonialEntriesTable.js` (Manage Testimonials tab on `/admin/testimonials`: table for the shared testimonial pool with drag reorder and per-item saves)
- `models/InternshipSubmission.js` (Internship application submission schema)
- `components/site/InternshipUpload/` (Internship application form component and Page Builder EditForm)
- `app/api/public/internship-upload/route.js` (Public internship application and CV upload API)
- `app/api/admin/internship-submissions/` (Admin internship submissions management and export APIs)
- `app/api/admin/career-submissions/export/` (Admin career submissions export API)
- `app/admin/(authenticated)/internship-submissions/page.js` (Admin internship submissions list, review, export, and status management UI)
- `app/admin/(authenticated)/career-submissions/page.js` (Admin career submissions list, review, export, and status management UI)
- `scripts/test-internship-submissions-contracts.js` (Automated contract test suite for Internship component, submissions, compact CV ellipsis, and exports)
- `lib/donations/donorHistoryAuth.js` (Donation history OTP, session token, identifier parsing and PII-safe row mapping; builtin imports only so scripts can require it)
- `lib/donations/emailCodes.js` (sends and checks the donor email codes for both My Donations and `app/api/payment/donor-lookup`. On the Donate form an existing donor sees masked details until the email and mobile match and the emailed code is correct (`maskByField` in the lookup route: first letters of the name, first two of the email, last two digits of the mobile, and only `******` for PAN, address, city, state and pincode); they can still donate unverified with the details on file. The lookup (15 per address in 10 minutes) sends no past donation, status or record ID: its `verificationToken` is an encrypted reference (`lib/donations/donorLookupRef.js`) that payment initiate reads as `lookup.lookupToken` (2 hours). The last donation comes only with the verified answer, along with an encrypted `verificationProof` (30 minutes) that payment needs to accept edited details. A proof that has run out is refused with `code: "VERIFICATION_EXPIRED"`, and the page asks the donor to verify again, keeping what they edited, instead of paying with the saved details)
- `lib/donations/signedToken.js` (HMAC token sign/verify shared by donor lookup and donor history, each with its own key)
- `app/api/public/donor-history/` (request-otp, verify-otp, list/sign-out, receipt re-send routes)
- `app/(site)/my-donations/page.js` + `components/donations/DonationHistoryClient.js` (Public donation history page)
- `scripts/test-donor-history-contracts.js` (Donation history contract tests)
- `lib/alumni/alumniRules.js` (Alumni portal rules: field limits, profile/post/settings normalising, visibility, public field whitelists; pure, safe in client components) + `lib/alumni/alumniAuth.js` (sign-in codes and session cookie, own key) + `lib/alumni/alumniServer.js` (session lookup, settings, photo re-encoding with sharp, emails) + `lib/alumni/alumniQueries.js` (profile/post reads shared by API routes and the server pages)
- `components/alumni/` (alumni account, profile and post pages plus the shared `AlumniUi.js` kit used by the Alumni Directory, Alumni Board and Alumni Showcase sections in `components/site/`)
- `lib/events/rsvp.js` (Event RSVP rules: attendance values, seat rules, open/full state, .ics builder; pure and safe to import in client components)
- `lib/events/rsvpToken.js` (Signed "change your reply" links; server only, keeps `crypto` out of client bundles)
- `app/api/public/event-rsvp/` (Public RSVP status, reply and calendar routes)
- `components/events/EventRsvp.js` (Public Yes/Maybe/No card on the event page, replaces the Register button when RSVP is on). Names on RSVP and alumni forms are `isValidPersonName`, on the page and the server
- `components/admin/events/EventRsvpFields.js` (RSVP settings shared by the Add Event and Edit Event forms)
- `app/api/admin/event-registrations/summary/` (Server-counted RSVP totals per event)
- `scripts/test-event-rsvp-contracts.js` (Automated offline contract test suite for event RSVP)
- `models/Faq.js` (FAQ database schema)
- `lib/faqDefaults.js` (12 baseline FAQs across 8 categories from document Section 6)
- `app/api/admin/faqs/` (Admin FAQ management CRUD, seed, and reorder routes)
- `app/api/public/faqs/` (Public FAQs endpoint with category and search filtering) + `lib/faqs/publicFaqs.js` (`loadPublicFaqs`, shared with the server render)
- `app/admin/(authenticated)/faqs/page.js` (Admin FAQs module with category filtering, CRUD, and shortcode copy helper)
- `components/site/Faqs/Faqs.js` (Public FAQs component with live search, category tabs, accessible accordion, and Schema.org FAQPage JSON-LD; takes `initialFaqs` from the server so the questions and the JSON-LD are in the first HTML). FAQ shortcode rules (`isFaqShortcodeValue`, `faqCategoryFromShortcode`) live in `lib/shortcode.js`
- `scripts/test-faqs-contracts.js` (Automated contract test suite for FAQs and shortcode integration)
- `lib/documentation/adminGuidesData.js` (Single source of truth for in-app CMS documentation: guide groups, common tasks and all 24 guides. Written for MESCO office staff, checked against the real screens)
- `components/admin/documentation/DocumentationHub.js` (Documentation page: search, common tasks and guides grouped by topic)
- `app/admin/(authenticated)/documentation/page.js` (Admin documentation hub route `/admin/documentation`)
- `scripts/test-documentation-contracts.js` (Automated contract test suite for the Documentation link, RBAC route access, guide coverage, and plain writing)
- `components/admin/search/AdminGlobalSearch.js` (Ctrl/Cmd + K admin search pop-up in the header) + `components/admin/search/adminSearchScreens.js` (list of admin screens it can find; add new sidebar pages here. The browser tab of each admin screen gets its title from the same list, `adminScreenTitle`) + `app/api/admin/search/route.js` (permission-filtered search API)
- `components/admin/AdminLayoutClient.js` scrolls to the top whenever the admin path changes (not on browser Back/Forward or `#anchors`); without it a long list's scroll carried into the editor opened from it. Editors show `AdminPageSkeleton` while loading, not a fixed overlay
- `components/admin/forms/useUnsavedChangesGuard.js` (warns before leaving an editor with unsaved changes: reload/close, in-app links and browser Back; use `guard.leave(url)` after a successful create). The Menu editor uses it too. For a drawer or pop-up with a form, use `components/admin/forms/useAskBeforeClose.js`: spread `ask.watch` on a wrapper around the form and close through `ask.before(close)`, so Cancel, X and Esc ask only when something was typed. A new drawer with a form needs it, and `test:qa-fixes` fails without it. When the form stays mounted after a save, call `ask.saved()` once it worked. `dirtyOnInteraction` marks the form just after the event: never set state in an `onInputCapture` or `onChangeCapture` handler, it threw away the first key typed in every section panel
- `components/admin/forms/saveFeedback.js` (`useSaveFeedback`: one consistent error toast + top-of-editor Alert for failed saves, scrolls to and opens the first invalid field; `showFirstError(container)` for windows and panels: names the refused field and opens the closed group it's in. Never answer a refused form with only "fill in all required fields". The box over the editor loses each mistake as it's put right, and an address that's taken is said at the field)
- Section forms (`EditForm.js`) take their values from `form.getFieldsValue(true)` after `await form.validateFields()`, never from what `validateFields()` returns: that has only the fields in groups that were opened, and "Welcome to MESCO" and "Our Impact" lost all their other text on Update (20 October to 31 December). `Form.useWatch()` is empty for a field in a closed group too: an effect that writes to the form asks `form.getFieldValue()`. The Update button of a panel calls `updateLoadedForm(event, formRef)` from `components/admin/forms/updateLoadedForm.js`, which does nothing while the form still loads
- `lib/admin/addressWhileTyping.js` (for a page address or shortcode field, on every key: a hyphen at the end stays, because the next letter is still to come. With `slugify` there "about-us" became "aboutus". Tidy the end on leaving the field) + `lib/admin/sampleText.js` (`publishQuestion`: the Publish question names visible sections that still have "Lorem ipsum")
- `lib/admin/linkRule.js` (`linkRule` for every link field in the admin: a path starting with `/`, a `#` or `?` address, or a full address; "!!!!" in the header ribbon went live on every page. A new link field needs it, or a rule of its own: `test:qa-fixes` 48 lists the ones without. The menu editor refuses on Save)
- `components/admin/loading/LoadFailed.js` (shown instead of a form whose content couldn't be fetched. A form with built-in values looks like the saved one, and Save would put them over the real content. Save is disabled until the content is there. On Components, `components/admin/forms/SectionContentGate.js` does this for every section form)
- `components/admin/forms/SeoFields.js` + `lib/admin/fieldLimits.js` (meta title/description fields with counters and Google-length warnings; shared field limits)
- `components/admin/RichTextEditor.js` (Quill editor; toolbar buttons get hover labels; `onUserEdit` fires only for real user edits, for dirty tracking; an emptied box sends "", because Quill's own `<p><br></p>` got past every "required") and `components/admin/PageBuilder.js` `onUnsavedEditsChange` (reports unapplied block edits)
- `components/cms/SafeHtml.js` (normalises Quill's flat `<ol><li data-list>` markup into real nested `<ul>`/`<ol>` before sanitising)
- `components/appearance/headerBreakpoint.js` (single header desktop/mobile breakpoint shared by the header and `PublicPageReadySignal`); `--appearance-header-offset` is a fixed ribbon + header height, and `app/layout.js` sets `html[data-header-stuck]` before hydration so the mobile header doesn't snap in on a restored scroll
- `components/site/HomeSlider/overlay.js` (slide overlay rules: 0% really means no overlay; slides without text or buttons get none)
- `components/site/BarChart/` and `components/site/DataTable/` (CSS-only bar charts and row-by-row tables for the Page Builder)
- `lib/siteFiles.js` (sitemap.xml and robots.txt. A saved copy is served with the address the site has now, `withOwnAddress`: robots.txt saved on the demo would otherwise go on sending Google there after the move to MESCO's domain)
- `lib/admin/fetchAllPages.js` (loads a whole admin list, 100 records at a time; use it for any admin screen that searches or filters in the browser, since the list APIs send 50 by default)
- `lib/adminExportService.js` (every CSV/Excel export, Form Builder submissions included: sent straight to the person who asked and never written under `public/`, and a cell starting with `=`, `+`, `-` or `@` gets a `'` in front unless it's a plain number or phone). Form exports and the submission details use the question text and the option labels, in local time (`lib/forms/submissionUtils.js`)
- Going live: `getPublishProblem` in `lib/validateLayout.js` checks picture sizes and required text only when a page ends up published, never on a draft (sample sections don't all pass). `getFormPublishProblem` in `lib/forms/lifecycle.js` refuses a form that's still "Untitled Form" or has an unnamed question. The post and event editors save unsaved edits before any status change, their Status list offers only Draft and Published (`statusSwitchOptions` in `lib/workflow/constants.js`), and unpublishing or publishing an undated event asks first
- `components/admin/AdminLayoutClient.js` adds `body.admin-shell`, where `overflow-x: clip` replaces the site's `hidden` (with `hidden` nothing sticky sticks in the admin), and a "Skip to content" link to `#admin-content`. It also stops Enter in a date box from submitting the form around it, and sets the wording of required-field messages for every admin form (`FORM_MESSAGES`)
- Links on the dashboard to unread messages, volunteers, applications and feedback open the list with `?status=unread`, and each list has a Read/Unread filter that starts from it
- `/admin/donations?month=YYYY-MM` opens the list on that month (the dashboard's "Donations this month" uses it). On a phone the list has two columns only: the donor with amount, status and date, and View
- Dates of posts are shown in India time through `getPostDay`/`formatPostDate` in `components/blog/blogDisplay.js` (a post published before 05:30 used to show the day before). Export file names use India time too
- Notices in the bottom corner, the thank-you message included, move up while the cookie banner is open (`CookieConsent.js`). The thank-you message after a public form stays 20 seconds. At antd's 3 or 4 it was gone before people had read it
- `.fable-media` (the rounded photo frame in `app/globals.css`) goes on a plain element inside an antd `Col`, never on the `Col`: its side padding shows inside the frame
- `components/common/useCheckOnLeave.js` (checks a form field when the visitor leaves it, and after a failed submit goes to the first mistake; the field's `name`, or `data-check` around it, says which one. Waits while a mouse button or finger is down, so a message can't move the button being pressed)
- Buttons that appear on hover (PDF cards in `Reports.js`, `InMedia.js`, team cards) must also appear on keyboard focus (`:focus-within:has(:focus-visible)`) and carry the item's name in `aria-label`. A scheme card on Donate is a plain box with its choice button inside (`CardChoice`, `data-scheme-card`), never a button around other buttons
- `lib/seo.js` `browserTitle()` (adds "| MESCO Trust" once) and `SYSTEM_DEFAULT_DESCRIPTION` (used by pages with no description of their own)
- Keyboard use of the public site. Anything that opens over the page (dialog, drawer, viewer, menu) calls `useDialogFocus(open, panelRef)` from `components/common/useDialogFocus.js`: the keyboard moves in, stays in, and goes back to what opened it. Esc closes it too. A slider that moves by itself waits while the keyboard is on it (`onFocus` with `:focus-visible`; an Ant Design Carousel takes `{...waitForKeyboard(carouselRef)}` from `components/common/useSlideTabOrder.js` on the element around it, because its own `pauseOnFocus` never notices a link in a slide), and `components/common/useSlideTabOrder.js`, called once in `PublicShell.js`, keeps links in hidden slides out of the Tab order. Whatever is closed or off screen is `visibility: hidden`. Never `outline: none` on `:focus-visible` without another clear ring, and buttons are at least 24 px to press: a small dot gets a transparent border with `background-clip: padding-box`, and its colour is set with `background-color`, because `background` paints the border as well. The cookie banner and the notifications card keep the bottom of the page free while they're open (`--mesco-cookie-space`, `--mesco-push-space`), and the card doesn't open by itself on a screen under 500 px high. The space for the fixed header is `scroll-padding-top` on `html` in `app/globals.css`, so sections don't need a `scroll-margin-top`. `CookieConsent` comes before `PublicShell` in `app/(site)/layout.js`, so it's the first thing Tab reaches. A jump within the page also fires `popstate`: `PageTransitionLoader.js` shows its screen only when the path changes. Numbers that count up are the real ones in the HTML and start from 0 only once they're on screen. `test:qa-fixes` 36 to 41 hold these, and the page check presses Tab through every page (`tryTabWalk` in `stranger-check.js`)
- "Reject" in the cookie banner also deletes the cookies Google Analytics has already set (`_ga*`, `_gid`, `_gat*`)
- `components/layout/PublicShell.js` holds the "Skip to main content" link and `#main-content`. `components/site/ChatbotWidget.js` loads, and so creates, a chat record only when the chat is opened
- `components/site/shared/PdfDocumentViewer.js` (continuous scroll with lazy page rendering, text layer, search and go-to-page). `app/api/public/notices/pdf/route.js` (also `/api/public/pdf-viewer`) feeds it from this site's own files only: `/uploads/*.pdf` and `/media/<id>`. For another website's PDF it answers 415 and `PdfViewerModal` opens the address itself. Never fetch an address that comes with a public request: whatever comes back is shown under MESCO's address
- `lib/careers/openings.js` (Careers cards are the one list of current openings for the careers and internship forms; passed by `ComponentRenderer` as `pageOpenings`) + `app/api/public/internship-upload/openings/route.js`
- `lib/donations/trustedSchemePrices.js` (Donate Now shows the same built-in scheme prices that `app/api/payment/initiate` charges; prices are read-only in the editor. Payroll Giving is a fixed ₹500 per unit, as the payment route always charged)
- `models/DonationReceiptSettings.js` + `app/api/admin/settings/donation-receipt/route.js` + `components/admin/donations/ReceiptSettingsForm.js` on `/admin/settings/donation-receipt` (admin-edited receipt email text used by `lib/emailTemplates/donationReceipt.js`, plus the PDF footer)
- `lib/donations/receipts.js` (receipt numbering in the calendar year of the donation's completion date, India time, single first send via an atomic claim, send tracking, PDF rendering) + `lib/donations/receiptNumbers.js` + `lib/donations/receiptPdf.js` + `lib/pdf/simplePdf.js` (dependency-free PDF writer, Latin-1 text, JPEG images only) + `lib/donations/receiptToken.js` (post-payment download pass) + `lib/donations/receiptOrg.js` (MESCO name, contact and logo for both the receipt email and the PDF; the logo is the fixed file `public/images/receipt-logo.jpg`, made from `public/images/logo.svg`, so replace it if the logo changes. The email carries it as an inline `cid:` attachment through `lib/mailTransport.js`, since mail apps block remote images, and falls back to a text wordmark) + `lib/donations/paymentMode.js` (payment mode wording for both). Older donations get numbers only from `scripts/backfill-receipt-numbers.js` (dry run by default; run once at release with approval; dates their receipts by the donation and marks them "Not tracked"). A new donation whose numbering failed part-way gets its number on its next download or resend (`ensureReceiptNumber`)
- `lib/donations/donorProfile.js` (My details rules: validation, profile over latest donation, mobile matching) + `components/donations/DonorDetailsForm.js`
- `lib/events/publicEventsQuery.js` (public event list query shared by `/api/events` and server rendering; `PUBLIC_EVENT_EXCLUDE` keeps Author drafts, review notes and staff emails off the public site) + `lib/events/applications.js` (student event application deadline rules; the admin picker means India time wherever the admin is, and the date text uses fixed month names from `lib/events/months.js`; an event link is an http(s) address or a path on the site, `EVENT_LINK_PATTERN` in `lib/formValidation.js`, checked in both editors and both event routes) + `lib/events/sliderQuery.js` (the Save the date query shared by the slider and the server render)
- `lib/serverBlockData.js` (`attachServerBlockData`: shortcode targets, Save the date events, the home page photos, testimonial, team and gallery shortcodes, FAQ sections and the first page of Blog Listing and Events Listing loaded on the server so those sections, and the FAQPage data Google reads, are in the first paint). The list queries are shared with the APIs: `lib/blogs/publicBlogs.js`, `lib/events/publicEventsQuery.js`, `lib/teams/publicTeams.js`, `lib/galleries/publicGallery.js` and `lib/galleries/latestImages.js`, with the opening query of each section in `lib/blogs/listingQuery.js` and `lib/events/listingQuery.js`. A blog post and an event come from their own route as `initialPost` and `initialEvent` (with `initialRelated` for Related Events). Alumni sections still load in the browser: what they show depends on who is signed in. A section that shows text from the database should get it this way: one that only fetches in the browser sends "Loading..." to search engines and link previews
- `lib/contentRedirects.js` (a post or event whose address changes keeps its old one as a redirect, in the same `PageSlugRedirect` collection as pages, `blog/<old>` and `events/<old>`. Their slugs are made with `normalizeSlug(text, { folders: false })`: one part, no "/"). `lib/visibleBlocks.js` (`withoutHiddenBlocks`: drop blocks hidden with "Hide from page" before rendering, search or indexing) + `lib/pageMeta.js` (share image validation, publish-state change check) + `components/admin/pages/pageEditorBar.js` (status pill, unsaved-changes text, Ctrl+S)
- `lib/admin/pagesList.js` (Pages list helpers: section, address, header-menu order following Appearance > Header via `GET /api/admin/menus?withHeader=1`, filter and sort) + `app/api/admin/pages/[id]/duplicate/route.js` (draft copy at `<slug>-copy`, never added to a menu). The admin pages GET allows `limit` up to 500
- `components/appearance/FooterFeedback.js` (footer Feedback link and form; switch and label in Appearance > Footer). The footer also has a fixed **Cookie Settings** link that reopens the cookie banner (`mesco:open-cookie-settings`, handled in `components/site/CookieConsent/CookieConsent.js`). While the banner is open it sets `--mesco-cookie-space`, which pads the page so the footer can be reached and lifts the notifications popup above it
- Everything that floats over a page stays under the header (`z-index: 100`, 120 with the phone menu open), so menus, search, photo and PDF viewers and pop-ups cover it: back to top 84, chat button 85, the Donate bar on phones 86 (chat and back to top 87 there), notifications card 88. Only the cookie banner, the open chat window and short notices sit above. The page check's "over a pop-up" rule and `test:qa-fixes` watch this
- Draft and Archived galleries, teams and testimonial groups are hidden from the public site: their loaders in `lib/galleries`, `lib/teams` and `lib/testimonials` return null, and `lib/shortcodeServerProps.js` marks a shortcode that points at one with `_shortcodeDynamicKind: "hidden"`, which `ShortCode.js` renders as nothing instead of a "form not found" box
- `lib/contacts/departmentContacts.js` (pure) + `lib/contacts/departmentContactsServer.js` (department contacts, BRD-9/10: the list is kept once, on the Contact Us page's Contact Us section; another page adds a Contact Us section set to "Department contacts only", which by default shows that list filtered by department name, attached on the server by `lib/serverBlockData.js` as `_sharedDepartments`. Rows have designation, description, office hours, location and a "Show on the website" switch. The Contact Us section also has an optional WhatsApp number)
- `components/site/Careers/Careers.js` shows a "Looking for an internship?" link to the Internships page under job lists (switch and text in the Careers editor; not on the Internships page itself). `components/site/TeamEmbed/TeamEmbed.js` renders nothing for a team with no members, so an empty group (e.g. Volunteers on the Advisors page) stays off the site until people are added
- `components/events/eventDisplay.js` `formatEventTimeText`: a multi-day event's time range shows each time with its day ("11:00, 31 Dec – 08:00, 2 Jan"); single-day events keep the text as entered
- `app/(site)/forms/[formId]/page.js` (shareable public page for one published form)
- `components/admin/form-builder/FormBuilderParts.js` + `FormBuilder.module.css` (Form Builder editor parts: questions collapse to a one-line summary and one opens at a time, "Add question" picks the type first, field name/section/answer keys sit under Advanced, and `FormPreview` shows the form roughly as visitors see it). The editor page keeps the schema and handlers, warns on leaving with unsaved changes (More > Submissions included), saves on Ctrl/Cmd+S through `usePageSaveShortcut(..., { drawerBlocks: false })`, needs a form title, says how many answers a form has (changing a question's text renames it for the answers already sent too), takes its defaults with `??` and never `||` (an emptied question box filled itself with "Question 1" while the new text was being typed), and offers Restore to draft for archived forms (the `unpublish` transition already allowed archived -> draft). Publish/Unpublish/Archive/Restore only update the status, never reload the form, so unsaved edits survive. Move up/down renumber `order`, since `normalizeSchema` re-sorts by it. `lib/forms/formLinks.js` holds the `/forms/<formId>` link and shortcode helpers, and `FormStatusPill` is the one status label for the list and the editor
- `components/cms/FadeInSection.js` shows every section at once on the first Tab press and before printing: until a section fades in it's `visibility: hidden`, so the keyboard skipped the forms and links in it. For the same reason GSAP reveals in site sections use `opacity`, never `autoAlpha`
- `components/admin/Popups/PopupPreview.js` shows a popup by the same rule as `RoutePopupHost.js` (next to a picture or a form, only ModalForm shows the title and description) and says what visitors don't see. Change both together. `PopupOnWebsite` in `PopupsTable.js` is the one answer to "do visitors get it?"
- `components/layout/RoutePopupHost.js`: a popup without an image or form shows its title and description, and one with nothing to show never opens
- The Volunteer and Donate buttons in the header fall back to "Volunteer" and "Donate Now" when their label is cleared, inside `components/appearance/AppearanceHeader.js` (labels reach it from both `app/(site)/layout.js` and `PublicShell.js`)
- `components/common/InlineStyle.js` (use for any `<style>` with CSS text, as `<InlineStyle cssText={...} />`: `<style>{css}</style>` escapes `>`/`&`/quotes on the server only and breaks hydration on every page that renders it. Never name the prop `css`: the styled-components compiler in `next.config.js` rewrites any JSX `css` prop and the style renders empty) + `components/admin/useHydrated.js` (`forceRender={hydrated}` for antd Modals that keep a form mounted while closed; a plain `forceRender` fails hydration)
- `middleware.js` `PERMANENT_PUBLIC_REDIRECTS` (the Page Builder templates `/blogs`, `/blog-details`, `/event-list`, `/event-deatils` redirect to `/blog` and `/events`; the real routes load them by page ID). Blog/event detail routes pass `propOverrides` and `pageTitle` to `PageBuilderPage` so the post/event title is the only `<h1>` and ends the breadcrumb

---

If this file diverges from implementation, treat code as source of truth and update `AGENTS.md` in the same change.
