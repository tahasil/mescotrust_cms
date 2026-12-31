# API Reference

For low-level details (data models, database schemas, full endpoint list), see [TECHNICAL_DESIGN.md](./TECHNICAL_DESIGN.md).

## Path Convention

All API routes live under `/api/`. The convention is:

| Prefix | Auth | Purpose |
|--------|------|---------|
| `/api/public/*` | None (public) | Published content, and what visitors send: forms, applications, comments, RSVPs. Rate limited |
| `/api/admin/*` | JWT (NextAuth) | Protected CRUD endpoints for admin panel |
| `/api/theme` | GET: public, PUT: Admin | Theme configuration |
| `/api/admin/appearance/[module]` | GET, PUT: Admin | Appearance Header Ribbon, Header and Footer |
| `/api/payment/*` | None, checked per step | Donations and the gateways' callbacks. See [TECHNICAL_DESIGN.md](./TECHNICAL_DESIGN.md) section 4 |
| `/api/cron/social-wall` | `SOCIAL_WALL_CRON_SECRET` | Scheduled fetch of social posts |
| `/api/contact` | None (rate-limited) | Contact form submission |
| `/api/health` | None | Health check (DB connectivity) |
| `/api/auth/*` | NextAuth internal | Authentication (login/session) |

## Public Read APIs

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/public/pages/[slug]` | Single published page by slug |
| GET | `/api/public/forms/[formId]` | Published Form Builder runtime schema by immutable `formId` |
| GET | `/api/public/forms/resolve?shortcode=...` | Published Form Builder runtime schema by immutable shortcode |
| GET | `/api/public/blogs?page=1&limit=12&category=<categoryId>` | Published blog posts (paginated, filterable). Each post has only the fields in `lib/blogs/publicBlogFields.js`: no staff emails, review notes, workflow history or unapproved edits. |
| GET | `/api/public/blogs/[slug]` | Single published blog post by slug, with the same fields. |
| GET | `/api/public/blog-categories` | All blog categories |
| GET | `/api/public/menus?name=header` | Menu by name (e.g. header, footer) |
| GET | `/api/public/search?q=term` | Search pages, events, blog posts, news and annual report PDFs, including the text inside them (`lib/search/unifiedSearch.js`). An annual report shows the title, year and cover of its card on the Annual Reports page |
| GET | `/api/public/latest-image-gallery?source=featured\|latest` | Photos for the Latest Image Gallery section, at most 16: `{ images: [{ url, alt }], source }`. `featured` (default, also used for any other value) returns only album photos marked Featured (`feature = 1`) in Admin > Gallery, most recently updated first; `latest` returns the newest photos from every album, starred or not. Reads the most recently updated image gallery (published or draft), falling back to the PhotoGallery component. Not cached. On error: 200 `{ images: [] }`. |
| GET | `/api/public/internship-upload/openings` | Internship openings the Careers section can list next to its jobs (Careers "Also show internship openings" switch). Taken from the most recently updated published page that has an `InternshipUpload` block: its Careers cards with opening type Internship when the page has a Careers section, otherwise the roles saved on the form block. `{ path, openings: [{ title, kind: "internship", department, location, type }] }`, where `path` is that page's address (`/` for `home`). No such page: `{ path: "", openings: [] }`. Not cached. 500 with the same empty shape on error. |
| GET | `/api/theme` | Active theme configuration. Signed in, it also has every section's saved settings, for the admin editors |
| GET | `/media/[id]?size=original&format=auto` | Stable media delivery endpoint (`format=auto` prefers WebP, then AVIF, then original/JPG). Legacy size names are accepted and resolved to original. |
| GET | `/api/health` | Database connectivity check (200 or 503) |

### Other public routes

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/public/faqs` | Published FAQs, by category or search |
| GET | `/api/public/teams/[shortcode]`, `/api/public/galleries/[slugOrShortcode]`, `/api/public/testimonials/[shortcode]` | One team, gallery or testimonial group. 404 unless published |
| GET | `/api/public/testimonial-items` | The shared testimonials |
| GET | `/api/events` | Published events (`lib/events/publicEventsQuery.js`) |
| GET | `/api/public/popups` | Published pop-ups |
| GET | `/api/public/site-components` | Sections shown on every page: `{ before, after }` |
| GET | `/api/theme/[componentId]` | One section's saved settings. `home-hero`, `marquee`, `subscribe`, `header` and `footer` have routes of their own. PUT is for Admins |
| GET/POST | `/api/public/blogs/[slug]/comments` | Approved comments of a post, or send one for approval |
| GET | `/api/public/blog-comments` | Approved comments per post, or `?recent=<n>` for the latest |
| POST | `/api/public/careers-upload`, `/api/public/internship-upload` | Application with a CV (multipart). The CV goes to `private-uploads/`, never under `public/` |
| POST | `/api/public/event-registrations` | Register for an event |
| POST | `/api/public/volunteers-feedback` | Volunteers feedback form |
| POST | `/api/subscribe` | Newsletter sign-up |
| GET | `/api/public/forms/[formId]/captcha` | Captcha for a form |
| GET | `/api/public/recaptcha/script` | Google's reCAPTCHA script |
| GET | `/api/public/pdf-viewer?src=` | A PDF of this site for the viewer, with byte ranges (`/api/public/notices/pdf` is the same route). Only `/uploads/*.pdf` and `/media/<id>`: 415 for other websites and other file types, which the viewer then opens at their own address |
| GET | `/uploads/[...path]` | Files added to `public/uploads` while the site runs |
| GET | `/api/media/[id]` | Same file as `/media/[id]` |
| GET/POST | `/api/public/social-wall`, `/api/public/social-wall/feed` | Approved social posts |
| GET | `/api/public/social-wall/platforms`, `/api/public/social-wall/media/[id]` | Platforms switched on, and a post's picture or video |
| POST/DELETE | `/api/public/push-subscription` | Turn browser notifications on or off |
| GET | `/api/public/push-subscription/settings`, `/api/public/push-subscription/vapid-key` | What the notifications card shows, and the public key |
| GET | `/api/public/chatbot/settings`, `/api/public/chatbot/faqs/root`, `/api/public/chatbot/faqs/[id]`, `/api/public/chatbot/faqs/by-slug/[slug]`, `/api/public/chatbot/featured`, `/api/public/chatbot/popular`, `/api/public/chatbot/search` | The chat window's settings, topics and answers |
| GET/POST | `/api/public/chatbot/conversations`, `/api/public/chatbot/conversations/[sessionId]/messages` | A visitor's chat |
| POST | `/api/public/chatbot/events` | Chat usage counts |
| POST | `/api/payment/initiate` | Start a donation |
| GET/POST | `/api/payment/donor-lookup` | Returning donor check |
| GET/POST | `/api/payment/callback`, `/api/payment/razorpay/callback` | Where CCAvenue and Razorpay send the donor back |
| GET | `/sitemap.xml`, `/robots.txt` | Edited in Admin > System > Settings |

### Public form page

`/forms/<formId>` (page route `app/(site)/forms/[formId]/page.js`, not an API) shows one published Form Builder form on its own page, for sharing by link (the "Copy link" button in Admin > Form Builder). The form loads and submits through `/api/public/forms/[formId]` like an embedded form. `formId` is matched as given and upper-cased. Draft, archived and unknown forms return a real 404. The page is `noindex, follow` with a canonical of `/forms/<formId>`. If the database can't be reached it shows a "Service temporarily unavailable" message instead. The page starts below the fixed header and renders `FormEmbed` with `formEmbedHeadingTag: "h1"`, so the form name is the page's only `<h1>` (an embedded form keeps an `<h2>`).

## Donor History (public, UAT DON-05)

Backs the public `/my-donations` page. A donor proves they own the email on
their donations with a 6-digit code, then gets a 30-minute httpOnly session
cookie (`mesco_donor_history`, `SameSite=Lax`, `Path=/api/public/donor-history`,
`Secure` over HTTPS). Rules live in `lib/donations/donorHistoryAuth.js`. The request step tells the visitor whether an email/mobile has donations (by product decision, matching the Donate page lookup), so the per-IP limit is the only brake on checking a list of addresses.
All routes fail closed with 503 when `NEXTAUTH_SECRET` is missing. POST/DELETE
go through the normal middleware same-origin check.

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/public/donor-history/request-otp` | Body `{ identifier }` (email, or a 10-15 digit mobile). Codes go only to donors with a successful, non-deleted donation; for a mobile, to the email on the most recent one. Sent: 200 `{ ok: true, challengeId, sentTo (masked email), message, resendAfterSeconds, expiresInSeconds }`. Asked again within 60s, or hourly cap (5) reached while a code is still valid: same 200 shape with the existing `challengeId` and a message saying so. No donations: 200 `{ ok: false, found: false, message }`. Only pending/failed donations: 200 `{ ok: false, found: true, completed: false, message }`. Errors: 400 malformed identifier, 429 cooldown/hourly cap with no usable code or more than 10 requests/min per IP (`retryAfterSeconds`), 502 the email couldn't be sent, 503 no mail provider configured. |
| POST | `/api/public/donor-history/verify-otp` | Body `{ challengeId, code }`. 200 `{ ok, email }` and sets the session cookie. Every failure (unknown challenge, wrong code, expired, used, locked) returns the same 400 message. Codes expire after 10 minutes and lock after 5 attempts; only the newest code for an email works. |
| GET | `/api/public/donor-history?page=1` | With a valid session: `{ signedIn: true, email, sessionExpiresAt, page, pageSize, total, totalPages, items[] }`, 20 per page, newest first. Items carry `orderId, date, amount, currency, purpose, schemes[{ name, quantity, subtotal }], category, paymentMode, transactionId` and never PAN, address or mobile. Only `status: "success"` and non-deleted rows. Without a valid session: 200 `{ signedIn: false }`. |
| DELETE | `/api/public/donor-history` | Signs out (clears the cookie). |
| POST | `/api/public/donor-history/receipt` | Body `{ orderId }`. Re-sends the receipt email for one of the session donor's own successful donations, donor only (no admin copy). 401 without a session, 404 for an order that isn't theirs, 429 after 3 re-sends of one order in 10 minutes, 502 if the mail provider didn't deliver. |
| GET | `/api/public/donor-history/receipt/pdf?orderId=` | The PDF receipt for one of the session donor's own successful donations (`Content-Disposition: attachment`, `no-store`). 401 without a session, 404 for an order that isn't theirs, 429 after 20 downloads in 10 minutes. |
| GET | `/api/public/donor-history/profile` | My details: `{ email, details{ name, mobile, address, city, state, country, pincode }, newsletter, updatedAt }`. Details come from the saved profile, or the latest successful donation when there is none. `newsletter` is the Subscriber record's status for that email. |
| PUT | `/api/public/donor-history/profile` | Body: the details above plus optional `newsletter` (boolean). Validation matches the Donate form (10-digit mobile, 6-digit pincode); 400 `{ error, fields{} }` otherwise. The email can't be changed. Saved details prefill the next donation (both lookup paths and payment initiate); past donations and receipts are unchanged. 10 saves per 10 minutes. |

### Receipt after payment

`GET /api/public/donation-receipt?order=<orderId>` returns the PDF receipt
straight after payment. The payment callback (CCAvenue and Razorpay) sets an
httpOnly cookie `mesco_receipt` (`Path=/api/public/donation-receipt`,
`SameSite=Lax`, 30 minutes, signed with its own key) on the redirect after a
verified success, and Donate Now shows a "Download receipt (PDF)" button. The
order in the cookie must equal `order`; otherwise 403. Receipt numbers
(`<year><5 digits>`, e.g. `202600123`: calendar year in India time, count restarting each 1 January) are given when a donation first
succeeds; donations from before this feature print "Not issued" until
`scripts/backfill-receipt-numbers.js --apply` has run.

### Footer feedback

`POST /api/public/feedback` with `{ message, name?, email?, page?, website }`
(`website` is a honeypot). Message 2 to 2000 characters, email optional but
must be valid when given. Saved as a Contact message with
`source: "footer-feedback"` and subject "Website feedback"; the admin
notification goes out as usual. 5 per 10 minutes per IP.

## Event RSVP (public, UAT NEW-06)

Yes / Maybe / No replies on the event page, for events with `rsvpEnabled` on.
Replies are `EventRegistration` rows with `attendance` set, one per email per
event (unique partial index). Yes and Maybe each hold a seat against
`rsvpCapacity`, unless the row is `waitlisted` or `cancelled`. No never does.
Replies close at `rsvpClosesAt` or when the event ends, whichever is first.

A repeat reply from the public form never overwrites the first. It emails a
signed change link instead, so knowing someone's email isn't enough to change
their answer. That email goes out at most once per reply every 10 minutes.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/public/event-rsvp?slug=...&token=...` | `{ enabled, open, full, closesAt, tokenInvalid, reply }`. `reply` is only returned for a valid change link. Not cached. |
| POST | `/api/public/event-rsvp` | Body `{ slug, attendance, name, email, phone?, token? }`. 201 `{ status: "saved" }`; 200 `{ status: "already_replied" }`; 200 `saved` when a `token` updates a reply; 409 `{ code: "full" \| "closed" }`; 403 `{ code: "invalid_token" }`; 404 when the event is unpublished or RSVP is off; 429 over 60 requests per IP per minute. |
| GET | `/api/public/event-rsvp/calendar?slug=...` | The published event as an `.ics` file (`METHOD:PUBLISH`). 404 when it has no start date. |

## Alumni Portal (public, UAT3 T3-14)

Plan and decisions: `docs/ALUMNI_PORTAL_PLAN.md`. Members sign in with a
6-digit emailed code (same rules as donor history: 10 minutes, 5 tries, one
per minute, 5 per hour per email, own HMAC key). A good code sets the
httpOnly `mesco_alumni` cookie for 7 days. The cookie only proves the email;
every route loads the profile again, so archiving or rejecting a member takes
effect on their next request. A "member" below is an approved profile.

Visibility comes from `AlumniSettings`: the directory and profiles follow
`directoryVisibility`, jobs, community posts and meetups follow
`boardVisibility` (default members only). Stories and the showcase are always
public. A list the viewer can't see answers 200 `{ restricted: true }`.
Profiles leave the server only through `toPublicProfile` (never the phone,
the email only to members when the owner shared it) and posts through
`toPublicPost` (never the author's email).

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/public/alumni/auth/request-otp` | `{ email }`. 200 `{ ok, challengeId, sentTo, message, resendAfterSeconds }`; 403 when sign-ups are closed and the email has no profile; 429 cooldown/cap or over 6 requests per IP per minute; 502 mail failed; 503 no secret or mail provider. |
| POST | `/api/public/alumni/auth/verify-otp` | `{ challengeId, code }`. 200 `{ ok, email, hasProfile, status }` and sets the cookie; 400 one message for every failure. |
| DELETE | `/api/public/alumni/auth/session` | Sign out. |
| GET | `/api/public/alumni/config` | `{ settings, viewer: { signedIn, member, status } }`. `settings` is `toPublicSettings` (no contact email). |
| GET / PUT | `/api/public/alumni/me` | GET `{ signedIn: false }` or `{ signedIn, email, profile, settings }`. PUT creates or updates the profile (`consent: true` required); a new or resent profile is `pending` and emails the alumni contact. 400 with `fieldErrors`; 403 archived or sign-ups closed. |
| POST / DELETE | `/api/public/alumni/me/photo` | Multipart `photo`, up to 5 MB; re-encoded to a 480 px WebP. |
| GET | `/api/public/alumni/me/posts` | The member's own posts with status and reason. |
| GET | `/api/public/alumni/directory` | `?q&institution&batch&country&profession&page&pageSize` (4 to 48). `{ items, total, totalPages, facets }`. 60 requests per IP per minute. |
| GET | `/api/public/alumni/profiles/[slug]` | `{ profile, posts, own }`; 404 for unknown or unlisted profiles (the owner can always see theirs). |
| GET / POST | `/api/public/alumni/posts` | GET `?type=job\|story\|community\|meetup&page`. `{ items, totalPages, canPost }`; closed jobs and past meetups drop out. POST (member, JSON or multipart `data` + `image`) is `pending` while "Posts need approval" is on. 6 posts per 10 minutes. |
| GET | `/api/public/alumni/posts/[id]` | `{ post, replies, canReply, own, postStatus }`; the author can open their own post in any status. |
| POST | `/api/public/alumni/posts/[id]/replies` | Member only, `{ body }`; published straight away unless "Replies need approval" is on. |
| GET | `/api/public/alumni/meetups` | `{ events, posts }`: published events tagged with `meetupEventTag` (default `alumni`) from today on, plus member meetups. |
| GET | `/api/public/alumni/showcase?limit=8` | Featured, listed members with their quote. |

Admin side (module `alumni`; `/settings` needs `alumni.settings_access`,
`/export` needs `alumni.export_data`):

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/alumni/profiles` | Filters `q, status, institution, batch, country, profession, featured`; returns `counts` per status and filter `options`. |
| GET / PUT / DELETE | `/api/admin/alumni/profiles/[id]` | PUT `{ action?: approve\|reject\|archive, reason?, fields?, featured?, featuredQuote?, featuredOrder?, adminNotes? }` returns `{ item, emailed }`. DELETE only for archived members (else 409 `ARCHIVE_FIRST`) and removes their photo, posts and replies. |
| POST | `/api/admin/alumni/profiles/export` | Same modes as the other exports; cells starting with `= + - @` are prefixed so they can't run as formulas. |
| GET / POST | `/api/admin/alumni/posts` | POST publishes straight away under the organisation's name. |
| PUT / DELETE | `/api/admin/alumni/posts/[id]` | PUT `{ action?: publish\|reject\|hide, reason?, fields?, removeImage? }` (JSON or multipart with `image`); the author is emailed when a waiting post is published or not. |
| GET | `/api/admin/alumni/replies` | Filters `q, status`. |
| PUT / DELETE | `/api/admin/alumni/replies/[id]` | PUT `{ status: published\|hidden }`; reply counts are recounted. |
| GET / PUT | `/api/admin/alumni/settings` | `{ settings, defaults }`. |

## Admin APIs

All admin APIs require authentication via JWT and the operation-specific permission resolved by `requireAuth`. The role names below describe the default system-role grants; custom roles can receive the same permissions.

| Method | Endpoint | Role | Description |
|--------|----------|------|-------------|
| GET/POST | `/api/admin/pages` | Admin, Editor | List/create pages. GET `limit` up to 500 (default 50). POST with `status: "published"` needs `pages.publish`. `meta.metaImage` must be http(s) or a site path starting with "/", 1000 characters at most (400 otherwise). |
| GET/PUT/DELETE | `/api/admin/pages/[id]` | Admin, Editor | Read/update/delete page. A PUT that changes status to or from published needs `pages.publish` (403). Same `meta.metaImage` rule. Blocks may carry `hidden: true` ("Hide from page"). |
| POST | `/api/admin/pages/[id]/duplicate` | `pages.create` | Draft copy titled "<title> (copy)" at `<slug>-copy` (`-copy-2`...), same layout and meta, not added to any menu. 409 if the slug is taken at the same moment. |
| GET/POST | `/api/admin/blogs` | Admin, Editor | List/create blog posts |
| GET/PUT/DELETE | `/api/admin/blogs/[id]` | Admin, Editor | Read/update/delete post |
| GET/POST | `/api/admin/blog-categories` | Admin, Editor | List/create categories |
| GET/PUT/DELETE | `/api/admin/blog-categories/[id]` | Admin, Editor | Read/update/delete category |
| GET/POST | `/api/admin/components` | Admin, Editor | List/create components |
| GET/PUT/DELETE | `/api/admin/components/[id]` | Admin, Editor | Read/update/delete component |
| GET | `/api/admin/components/[id]/usage` | Admin, Editor | Count pages using component |
| GET/POST | `/api/admin/media` | Admin, Editor | List/upload media |
| GET/PUT/DELETE | `/api/admin/media/[id]` | Admin, Editor | Read/update/delete media |
| POST | `/api/admin/media/[id]/replace` | Admin, Editor | Replace file in-place for same media record |
| GET | `/api/admin/media/usage?mediaId=<id>` | Admin, Editor | Where-used references for media |
| GET | `/api/admin/media/settings` | Admin, Editor | Read media optimization settings |
| PUT | `/api/admin/media/settings` | Admin only | Update media optimization settings |
| GET | `/api/admin/media/jobs` | Admin only | List media optimization jobs |
| POST | `/api/admin/media/jobs` | Admin only | Start media optimization job |
| GET | `/api/admin/media/jobs/[jobId]` | Admin only | Job progress/details |
| POST | `/api/admin/media/jobs/[jobId]/cancel` | Admin only | Cancel running media job |
| GET/POST | `/api/admin/menus` | Admin, Editor | List/create menus. `GET ?withHeader=1` returns `{ menus, headerMenuName }` (the menu named in Appearance > Header) instead of the bare array |
| GET/PUT | `/api/admin/menus/[name]` | Admin, Editor | Read/update menu by name |
| GET/POST | `/api/admin/forms` | Admin, Editor | List/create Form Builder forms |
| GET/PUT/DELETE | `/api/admin/forms/[formId]` | Admin, Editor | Read/update/delete form metadata |
| PUT | `/api/admin/forms/[formId]/schema` | Admin, Editor | Update canonical form schema (sections/questions) |
| POST | `/api/admin/forms/[formId]/publish` | Admin, Editor | Transition form status `draft -> published`. 400 while the form is still "Untitled Form" or a question has no text |
| POST | `/api/admin/forms/[formId]/unpublish` | Admin, Editor | Transition form status `published|archived -> draft` |
| POST | `/api/admin/forms/[formId]/archive` | Admin, Editor | Transition form status `draft|published -> archived` |
| GET | `/api/admin/forms/[formId]/submissions` | Admin, Editor | List form submissions with filters (`page`, `limit`, `search`, `isRead`, `dateFrom`, `dateTo`, `sort`) |
| GET/PATCH | `/api/admin/forms/[formId]/submissions/[submissionId]` | Admin, Editor | Read submission detail or mark `isRead`. DELETE returns 405 `SUBMISSION_DELETE_DISABLED` (see below) |
| GET | `/api/admin/forms/submissions/unread?limit=10` | Admin, Editor | Latest unread Form Builder submissions across forms |
| POST | `/api/admin/forms/[formId]/submissions/export` | Roles with `form_builder.export_data` | Export form submissions (`csv_filtered`, `xlsx_all`, `custom`). Columns are named after the questions, answers use the option labels, times are local |
| GET | `/api/admin/contacts` | Admin, Editor | List contact submissions |
| PATCH | `/api/admin/contacts/[id]` | Admin, Editor | Mark a contact/volunteer submission read or unread (`{ isRead }`). DELETE returns 405 `SUBMISSION_DELETE_DISABLED` |
| POST | `/api/admin/contacts/export` | Roles with `submissions.export_data` | Export contact/volunteer submissions |
| POST | `/api/admin/subscribers/export` | Roles with `submissions.export_data` | Export subscribers |
| GET | `/api/admin/event-registrations/summary` | Roles with `submissions.view` | RSVP totals per event: `yes`, `maybe`, `no`, `seatsTaken`, `capacity` |
| POST | `/api/admin/event-registrations/export` | Roles with `submissions.export_data` | Export event registrations, including the `attendance` reply column and filter |
| POST | `/api/admin/volunteers-feedback/export` | Roles with `submissions.export_data` | Export volunteers feedback submissions |
| GET/POST | `/api/admin/donations/export` | Roles with `submissions.export_data` | Export donations/donate-now submissions |
| GET/PUT | `/api/admin/settings/donation-receipt` | Roles with `settings.settings_access` | Donation receipt email wording and PDF footer, edited on Admin > System > Receipts (`/admin/settings/donation-receipt`, see below) |
| GET | `/api/admin/search?q=term` | Any signed-in admin user, filtered per module | Global admin search (Ctrl+K / Cmd+K, see below) |
| GET/POST | `/api/admin/users` | Admin only | List/create users |
| GET/PUT/DELETE | `/api/admin/users/[id]` | Admin only | Read/update/delete user |
| GET | `/api/admin/rbac/permissions` | Role Manager | List the active, current-project permission catalog |
| GET/POST | `/api/admin/rbac/roles` | User Manager / Role Manager | List assignable roles or create a custom role |
| GET/PUT/DELETE | `/api/admin/rbac/roles/[key]` | User Manager / Role Manager | Read, update, or safely delete a role |
| PUT | `/api/theme` | Admin only | Update theme configuration |
| GET/POST/DELETE | `/api/admin/fonts` | Admin, Editor | List/upload/delete custom fonts |

Every export is sent directly in the response, whatever its size. Cells starting with `= + - @` get a `'` in front so they can't run as formulas (plain numbers and phone numbers are left as they are).

### Other admin routes

The permission comes from `lib/rbac/catalog.js`: the module in the table plus the action for the method (GET view, POST create, PUT/PATCH edit, DELETE delete, `/export` export_data).

| Method | Endpoint | Module | Description |
|--------|----------|--------|-------------|
| GET | `/api/admin/dashboard` | dashboard | Dashboard data, limited to what the person can open |
| GET/POST, GET/PUT/DELETE | `/api/admin/events`, `/api/admin/events/[id]` | events | Events. A changed address keeps the old one as a redirect, as for blog posts |
| POST | `/api/admin/blogs/[id]/workflow`, `/api/admin/events/[id]/workflow` | blogs, events | Send for review, approve, ask for changes, reject, publish, unpublish |
| GET | `/api/admin/workflow/notifications` | any signed-in user | Posts and events waiting for this person |
| GET/PATCH/DELETE | `/api/admin/blog-comments` | blogs | Moderate comments |
| GET/POST, GET/PUT/DELETE | `/api/admin/faqs`, `/api/admin/faqs/[id]` | faqs | FAQs. `POST /api/admin/faqs/seed` adds the missing default ones |
| GET/POST, GET/PUT/DELETE | `/api/admin/teams`, `/api/admin/teams/[id]` | team | Teams |
| GET/POST, GET/PUT/DELETE | `/api/admin/galleries`, `/api/admin/galleries/[id]` | gallery | Galleries |
| GET/POST, GET/PUT/DELETE | `/api/admin/testimonials`, `/api/admin/testimonials/[id]` | testimonials | Testimonial groups |
| GET/POST, PUT/DELETE | `/api/admin/testimonial-items`, `/api/admin/testimonial-items/[id]` | testimonials | The shared testimonials. Order: `PUT /api/admin/testimonial-items/reorder` |
| GET/POST, GET/PUT/DELETE | `/api/admin/popups`, `/api/admin/popups/[componentId]` | popups | Pop-ups |
| GET/POST, GET/PUT/DELETE | `/api/admin/site-components`, `/api/admin/site-components/[id]` | components | Sections kept in code, and where they show. `POST /api/admin/components/seed` adds the default blocks |
| POST | `/api/admin/media/bulk` | media | Work on several files at once |
| GET | `/api/admin/donations` | submissions | Donations, with search, status and month |
| PUT | `/api/admin/donations/[id]/gateway-status` | submissions | `{ action: "check" }`: ask CCAvenue about a donation that isn't successful and save the answer. A confirmed success gets its receipt |
| GET | `/api/admin/career-submissions`, `/api/admin/internship-submissions`, `/api/admin/event-registrations`, `/api/admin/volunteers-feedback` | submissions | Lists; one record is at `/[id]` |
| POST | `/api/admin/career-submissions/export`, `/api/admin/internship-submissions/export` | submissions | Exports |
| GET | `/api/admin/submission-files/[...path]` | submissions, form_builder | A CV or a form's file. `/uploads/careers`, `/uploads/internships` and `/uploads/forms` addresses are sent here |
| GET/POST, GET/PUT/DELETE | `/api/admin/push-notifications`, `/api/admin/push-notifications/[id]` | push_notifications | Notifications. `POST /api/admin/push-notifications/[id]/send` sends one to every subscriber |
| GET/PUT, GET | `/api/admin/push-notifications/settings`, `/api/admin/push-notifications/stats` | push_notifications | Settings of the card, and subscriber counts |
| GET/POST/PUT | `/api/admin/settings/[type]` | settings | `sitemap` or `robots`: read, generate, save |
| GET/PUT | `/api/admin/chatbot/settings` | chatbot | Chat settings. `GET /api/admin/chatbot/analytics` for its numbers |
| GET/POST, PUT/DELETE | `/api/admin/chatbot/faqs`, `/api/admin/chatbot/faqs/[id]` | chatbot | Chat topics. Also `/api/admin/chatbot/faqs/[id]/status`, `/api/admin/chatbot/faqs/[id]/duplicate` and `/api/admin/chatbot/faqs/reorder` |
| GET/PUT | `/api/admin/social-wall/settings`, `/api/admin/social-wall/platforms`, `/api/admin/social-wall-config` | social_wall | Settings and platform keys, stored encrypted |
| GET, PATCH | `/api/admin/social-wall/posts`, `/api/admin/social-wall/posts/[id]/status`, `/api/admin/social-wall/posts/[id]/feature` | social_wall | Approve, hide or feature posts |
| POST, GET | `/api/admin/social-wall/sync`, `/api/admin/social-wall/jobs`, `/api/admin/social-wall/logs`, `/api/admin/social-wall/dashboard` | social_wall | Fetch now, clean up, logs and numbers |

### Submission records can't be deleted

Submission records are kept permanently (UAT ADM-05 / T3-17). These DELETE handlers still require auth, then always answer `405` with an `Allow` header listing the methods that remain, and delete nothing:

```json
{ "error": "Deleting a donation is not allowed. Submission records are kept permanently.", "code": "SUBMISSION_DELETE_DISABLED" }
```

| DELETE endpoint | `Allow` |
|-----------------|---------|
| `/api/admin/donations/[id]` | `GET` |
| `/api/admin/contacts/[id]` (Contact Us and Volunteer Form) | `PATCH` |
| `/api/admin/career-submissions/[id]` | `GET, PATCH` |
| `/api/admin/internship-submissions/[id]` | `GET, PATCH` |
| `/api/admin/event-registrations/[id]` | `GET, PATCH` |
| `/api/admin/volunteers-feedback/[id]` | `GET, PATCH` |
| `/api/admin/subscribers?id=...` | `GET` (and `PUT /api/admin/subscribers/[id]` `{ "status": "active" \| "unsubscribed" }`, `submissions.edit`) |
| `/api/admin/forms/[formId]/submissions/[submissionId]` | `GET, PATCH` |

The `error` text names the record type; `code` is always `SUBMISSION_DELETE_DISABLED`. The admin screens no longer show delete buttons for these records.

### `GET /api/admin/search`

Backs the admin top-bar search (`components/admin/search/AdminGlobalSearch.js`).

Query params:
- `q` (trimmed, whitespace collapsed, max 80 characters)

Behavior:
- The RBAC catalog lets the route through for any signed-in admin user; each group is then gated with the permission its own list needs.
- Admin screens (`components/admin/search/adminSearchScreens.js`) match from the first character and only include screens the user can open (`getPermissionForAdminPage`), up to 8.
- Content needs 2 or more characters and searches pages, blogs, events, forms, menus, FAQs, team, testimonials, galleries, donations and media, up to 5 per type. Authors only get their own blogs and events.
- Donations (`submissions.view`): matches donor name, email, mobile, order ID or receipt number on `DonateNowSubmission` (deleted ones excluded). An item shows the donor's name, then amount, date (India time) and receipt number (or order ID), with the payment status; it links to `/admin/donations?search=<orderId>`, and "show all" to `/admin/donations?search=<q>`. PAN and contact details are not returned.
- Other submission data (contacts, careers, internships, registrations, subscribers, volunteers, form entries) is not searched.
- Each item links to its editor when the user may open it, otherwise to the list filtered with `?q=` (`?search=` for donations).

Response:
- `{ query, groups: [{ key, label, items: [{ id, title, subtitle, status?, href }], moreHref? }] }`. Screen results use `key: "screens"`, `label: "Admin screens"`. `moreHref` (list filtered by the query) is set when a type had more matches than shown.
- Empty `q`: `{ query: "", groups: [] }`.
- `503` with `{ query, groups, error: "Search is unavailable right now." }` when the database can't be reached (screen results are still included).

### `GET/PUT /api/admin/donations/[id]/receipt`

GET returns the donation's PDF receipt (`submissions.view`). PUT with
`{ action: "resend" }` emails it to the donor again, without the admin copy
(`submissions.edit`), and records the outcome on the donation
(`receiptEmail.status`, `firstSentAt`, `lastSentAt`, `lastFailedAt`,
`lastError`, `sendCount`, `lastSentBy`). `status` is `sent` once any send was
delivered and stays so: a later failed resend only sets `lastFailedAt` and
`lastError` (the real provider error, or "No email provider is set up on the
server"). `failed` means no send was ever delivered; `untracked` marks
donations from before tracking (set by the backfill script). Only successful
donations (409 otherwise); 5 resends per donation per 10 minutes. A donation
whose numbering failed part-way is numbered on its next download or resend.
The donations list and exports show the receipt number and email status.

### `GET/PUT /api/admin/settings/donation-receipt`

Wording of the donation receipt email (UAT BRD-22), used for the receipt sent after a successful payment and for receipts re-sent from `/my-donations`. Under `/api/admin/settings`, so both methods need `settings.settings_access` (Super Admin and Admin by default). Stored as one `DonationReceiptSettings` document (`key: "default"`).

GET response:
- `{ subject, openingText, closingText, receiptFooterText, defaults, limits, updatedAt, updatedBy }`. Empty strings mean the built-in wording in `defaults` is used.

PUT request body:
- `subject` (max 200, single line), `openingText` (max 2000), `closingText` (max 2000), `receiptFooterText` (max 600, printed at the bottom of the PDF receipt, e.g. registration and 80G wording; empty prints nothing). Any omitted field is saved empty.
- Placeholders `{donorName}`, `{orderId}`, `{amount}`, `{orgName}` are filled in per donation. Text is treated as plain text and escaped.
- `400` for a non-string field, text over its limit, or invalid JSON. Returns the same shape as GET.

The sender address is not part of this setting; it comes from the mail configuration (`lib/mailTransport.js`).

### Media Upload / Replace Contract

`POST /api/admin/media` and `POST /api/admin/media/[id]/replace` share the same contract for raster images.

Request (`multipart/form-data`):
- `file` (required)
- `crop` (required for raster images): JSON string `{ "x": number, "y": number, "width": number, "height": number }`
- `width`, `height` (optional; if one is sent, both are required)
- `title` (optional)
- `altText` (optional)

Raster MIME types requiring crop confirmation:
- `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/avif`

Non-raster bypass:
- `image/svg+xml`, `application/pdf` (crop payload not required)

Validation/error responses (`400`):
- `CROP_CONFIRMATION_REQUIRED`
- `INVALID_CROP_PAYLOAD`
- `WIDTH_HEIGHT_BOTH_REQUIRED`
- `INVALID_DIMENSIONS`
- `DIMENSIONS_EXCEED_SOURCE`

Processing contract for new raster uploads/replacements:
- Single-size only (`generatedSizes.original` is written for new records)
- Output formats are generated from confirmed crop result:
  - `original`
  - `jpg`
  - `webp`
  - `avif`
- JPG generation uses deterministic alpha flattening on white (`#ffffff`) for transparent inputs.

## Form Builder (Phase 1)

### Roles and protection

- UI paths under `/admin/form-builder*` are restricted to `Admin` and `Editor`.
- API paths under `/api/admin/forms*` are restricted to `Admin` and `Editor`.
- `Author` receives `403` for Form Builder API access.

### `GET /api/admin/forms`

Query params:
- `page` (default `1`)
- `limit` (default `20`, max `100`)
- `search` (matches `formId`, `name`, `shortcode`, `shortcodeAlt`)
- `status` (`draft|published|archived`)

Response:
- `{ items, total, page, totalPages, limit }`

### `POST /api/admin/forms`

Request body:
- `name` (optional, defaults to `"Untitled Form"`)
- `shortcode` (optional candidate; unique shortcode still enforced)
- `schema` or `formSchema` (optional, normalized and validated)

Behavior:
- Creates a blank draft form when schema is omitted.
- Generates immutable `formId` (`FORM_###`) from `FormCounter`.
- Generates immutable unique `shortcode`.
- Persists `shortcodeAlt` from `formId`.

### `GET /api/admin/forms/[formId]`

Response includes both keys for compatibility:
- `schema`
- `formSchema`

Both contain the canonical sections/questions structure.

### `PUT /api/admin/forms/[formId]`

Mutable fields:
- `name`

Rejected in this endpoint:
- `formId`, `shortcode`, `shortcodeAlt` (immutable)
- `status` (must use lifecycle endpoints)
- `schema`/`formSchema` (must use `/schema` endpoint)

### `DELETE /api/admin/forms/[formId]`

Delete policy:
- Returns `409` `{ error: "This form has submissions. Archive the form instead of deleting.", submissionsCount }` when one or more submissions exist. Because submissions can't be deleted, a form that has had a submission can never be deleted; archive or unpublish it instead.
- Hard delete allowed only when submission count is zero.

### `PUT /api/admin/forms/[formId]/schema`

Request body:
- `schema` or `formSchema` (required)

Behavior:
- Validates sections/questions linkage and field naming rules.
- Increments `schemaVersion` only when schema actually changes.

### Lifecycle endpoints

- `POST /api/admin/forms/[formId]/publish`
- `POST /api/admin/forms/[formId]/unpublish`
- `POST /api/admin/forms/[formId]/archive`

Invalid transitions return `400` with an actionable error.

### `GET /api/admin/forms/submissions/unread?limit=10`

Response:
- `{ items, limit }`
- `items[]` includes: `_id`, `formId`, `isRead`, `createdAt`, `payloadByFieldNameSnapshot`

## Form Builder (Phase 3 Runtime + Inbox)

### `GET /api/public/forms/[formId]`

Behavior:
- Resolves runtime schema only for `published` forms.
- Returns `404` for missing, draft, or archived forms.

Response:
- `{ formId, name, shortcode, schemaVersion, status, schema, formSchema, defaults }`

### `GET /api/public/forms/resolve?shortcode=...`

Behavior:
- Resolves published form by immutable `shortcode` or `shortcodeAlt`.
- Returns the same runtime payload shape as `/api/public/forms/[formId]`.

### `POST /api/public/forms/[formId]/upload`

Request:
- `multipart/form-data`
- required fields: `fieldKey`, `file`

Behavior:
- Form must be `published`.
- Field must exist in current schema and be type `file`.
- Server validates MIME type, extension, and size constraints.
- Stores a `SubmissionFile` in `pending` state until linked during submit.

Response:
- `{ submissionFileId, formId, fieldKey, filename, mimeType, size, url, status }`

### `POST /api/public/forms/[formId]/submit`

Request body supports:
- `answersByFieldKey` (preferred)
- `answers` / `payloadByFieldKey` aliases
- `answersByFieldName` / `payload` aliases

Behavior:
- Form must be `published`.
- Server-side validation is authoritative.
- Persists:
  - `fieldSnapshot`
  - `payloadByFieldKey`
  - `payloadByFieldNameSnapshot`
  - normalized `searchText`
- Links uploaded pending files to the created submission and marks them `linked`.

Validation error response:
- status `400`
- payload: `{ error: "Validation failed", errors: [{ fieldKey, error }] }`

Success response:
- status `201`
- payload: `{ success: true, formId, submissionId, message }`

### `GET /api/admin/forms/[formId]/submissions`

Query params:
- `page` (default `1`)
- `limit` (default `20`, max `100`)
- `search` (matches denormalized `searchText`)
- `isRead` (`true|false|all`, default `all`)
- `dateFrom`, `dateTo` (ISO date filters)
- `sort` (`createdAt_desc` default, `createdAt_asc`)

Response:
- `{ form, items, total, page, totalPages, limit }`
- `items[]` includes `_id`, `formId`, `isRead`, `createdAt`, `payloadByFieldNameSnapshot`, `source`, `pagePath`

### `GET /api/admin/forms/[formId]/submissions/[submissionId]`

Response:
- Full submission detail including:
  - `schemaVersion`
  - `fieldSnapshot`
  - `payloadByFieldKey`
  - `payloadByFieldNameSnapshot`
  - `isRead`, timestamps, metadata

### `PATCH /api/admin/forms/[formId]/submissions/[submissionId]`

Request:
- `{ "isRead": true|false }`

Behavior:
- Only `isRead` updates are allowed.

### `DELETE /api/admin/forms/[formId]/submissions/[submissionId]`

Disabled. Returns `405` with `code: "SUBMISSION_DELETE_DISABLED"` and `Allow: GET, PATCH`. Submissions and their uploaded files are kept.

## Component Props Schema Format

Each component definition includes a `propsSchema` array that describes the editable fields for that component. The page builder and layout validation use this schema.

### Field object

| Key | Type | Required | Description |
|-----|------|----------|-------------|
| `key` | string | yes | Property name in the `props` object (e.g. `"text"`, `"src"`) |
| `type` | string | yes | One of: `text`, `richtext`, `image`, `url`, `number`, `select`, `boolean`, `json` |
| `label` | string | yes | Human-readable label shown in the page builder |
| `required` | boolean | no | If `true`, validation rejects empty/missing values |
| `maxLength` | number | no | Max string length (validated on page save) |
| `options` | string[] | no | Choices for `select` type fields |

### Example

```json
[
  { "key": "text", "type": "richtext", "label": "Body text", "required": true },
  { "key": "align", "type": "select", "label": "Alignment", "options": ["left", "center", "right"] },
  { "key": "showBorder", "type": "boolean", "label": "Show border" }
]
```

### defaultProps

The `defaultProps` object must conform to the `propsSchema`. The API validates this on component create/update — any `required` field must be present and `maxLength` constraints apply. When a new block is added in the page builder, `defaultProps` are copied into the block instance.

## Page Layout Data Structure

A page's `layout` is a **flat array** of blocks (no nesting). Each block has:

| Key | Type | Description |
|-----|------|-------------|
| `instanceId` | string | Unique ID for this block instance (generated client-side) |
| `componentId` | ObjectId \| null | Reference to `Component` document in DB (null for core-only blocks) |
| `baseComponent` | string | Name that maps to a React component in `COMPONENT_MAP` (e.g. `"Paragraph"`, `"Heading"`) |
| `props` | object | Instance-specific props (conforms to the component's `propsSchema`) |
| `order` | number | Sort order (0-based) |

**Flat-only design:** The layout array is strictly flat — there is no nested block structure. Components like `Columns` accept a `content` prop (array of column data) but this is a regular prop value, not nested layout blocks. No max-depth or child-block handling is needed.

## Public Page API Layout Contract

`GET /api/public/pages/[slug]` returns a published page with its `layout` array (hidden blocks left out, and no `createdBy`/`updatedBy`). Each block in the array includes:

- `baseComponent` — resolved from the block itself or from the populated `componentId.baseComponent`
- `componentId` — populated with the full component document (includes `propsSchema`, `defaultProps`, metadata)
- `props` — the instance props
- `instanceId`, `order` — as stored

The **public renderer** (`ComponentRenderer`) uses `baseComponent` to look up the React component from the in-app `COMPONENT_MAP`. It does **not** use the populated component metadata at render time — that data is available for external/headless consumers who may need schema information.

## Schema Change Handling

The layout stores **props values directly** (not a snapshot of the schema). When a component's `propsSchema` is updated:

1. **Existing pages are not automatically migrated.** Old prop values remain as-is in each page's layout.
2. **On next page save**, `validateLayoutProps` checks every block's props against the component's **current** schema. If a newly required field is missing, the save is rejected with a clear 400 error listing the violations.
3. **On render**, the component receives whatever props are stored. Extra/obsolete props are harmlessly ignored; missing props fall through to the component's own defaults or produce empty output.

**Recommended workflow when changing a schema:** Update the component definition first, then edit and re-save affected pages (the admin usage count endpoint `GET /api/admin/components/[id]/usage` helps identify them). No automated migration tooling exists in v1.

## Versioning

The API is currently **unversioned** (no `/v1/` prefix). This is intentional for simplicity in the initial release.

**Breaking change policy:** Breaking changes to the public read APIs (`/api/public/*`) will be announced in the repository's release notes before deployment. Admin APIs may change between releases as the admin panel is always deployed alongside the API.

If versioning becomes necessary (e.g. for third-party integrations), the recommended migration path is to introduce a `/api/v2/public/*` prefix for new endpoints while keeping `/api/public/*` as an alias for v1.

## Data Access in Server Components

Public-facing Next.js pages (home, `[slug]`, blog) are implemented as **Server Components** that query the database directly. This is the [recommended Next.js App Router pattern](https://nextjs.org/docs/app/building-your-application/data-fetching) — Server Components run on the server and do not need to go through HTTP API endpoints.

The public read APIs exist for:
- External or headless consumers
- Client Components that need to fetch data (e.g. search)
- Third-party integrations

Both patterns (direct DB in Server Components, public APIs for client/external use) return the same data shape and filter by `status: "published"`.
