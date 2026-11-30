# Plan: BRD gaps 2, 4, 5, 6, 8, 9, 12, 14, 15

29 Nov 2026. Numbers are the gap numbers in
`docs/Client-UAT/Requirement Coverage V5 - 27-11-2026.md`. Written from a
read-through of the current code (branch `uat-3-fixes`); nothing here needs a
new permission, so `PERMISSION_CATALOG_VERSION` stays as it is.

## Ground rules for all items

- No new npm packages. The PDF receipt reuses the small PDF writer already in
  `lib/donations/exportFiles.js`.
- Nothing connects to Atlas during development. Checks run on a throwaway
  mongod restored from the 27 Nov backup and a scratch production build.
- Every new field is added to every whitelist that copies fields (admin POST,
  PUT, the Author revision snapshot, workflow approve and publish, editor save
  payloads), otherwise it is silently dropped.
- Public endpoints that write get the same treatment as existing ones:
  per-IP rate limit, length limits, same-origin check (middleware), no PII in
  responses beyond what the signed-in person owns.
- Docs updated in the same change: AGENTS.md (models, API map, key files),
  docs/API.md, the in-app guides in `lib/documentation/adminGuidesData.js`.

---

## 2 + 4. Donation receipts: PDF download and receipt tracking

These share one piece: a receipt number assigned once, when a donation first
becomes successful.

### Data

`models/DonateNowSubmission.js` gains:

| Field | Meaning |
|---|---|
| `receiptNumber` | e.g. `MESCO/2026-27/000123`. Unique, sparse index. |
| `receiptIssuedAt` | When the number was given. |
| `receiptClaimedAt` | Internal: set atomically by whoever issues the receipt first. |
| `receiptEmail.status` | `not_sent` / `sent` / `failed` |
| `receiptEmail.lastSentAt`, `lastError`, `sendCount`, `lastSentBy` | Last attempt; `lastSentBy` is `system`, `donor` or the admin's email. |

The model's stale-schema check (it deletes the cached model when a field is
missing) is extended to the new fields.

New `models/ReceiptCounter.js` (collection `receipt_counters`): one document
per financial year (`2026-27`), `seq` incremented with `$inc`. Financial year
runs April to March, worked out in India time.

`DonationReceiptSettings` gains `receiptPrefix` (default `MESCO`, letters,
digits and `-`, max 12) and `receiptFooterText` (registration / 80G wording,
max 600, empty by default so nothing legal is claimed until MESCO writes it).
Edited in the existing Receipt email settings modal.

### Issuing a receipt (fixes the double-receipt race too)

New `lib/donations/receipts.js`:

- `issueReceiptForDonation(id)`: atomic claim
  `findOneAndUpdate({ _id, status: "success", receiptClaimedAt: null }, { $set: { receiptClaimedAt: now } })`.
  Only the winner continues: takes the next number from the counter, stores
  `receiptNumber`/`receiptIssuedAt`, sends the email, records `receiptEmail`.
  Two callbacks arriving together can no longer send two emails, and numbers
  have no gaps except after a crash between claim and `$inc`.
- `ensureReceiptNumber(donation)`: for older successful donations that have no
  number yet. Same atomic claim, number only, no email. Used by download and
  admin resend.
- `sendReceiptEmail(donation, { by })`: wraps `sendDonationReceiptSafely` and
  writes `receiptEmail` (status, time, error, count, who).

Both payment callbacks (`app/api/payment/callback`, `app/api/payment/razorpay/callback`)
call `issueReceiptForDonation` where they now call `sendDonationReceiptSafely`.
The donor re-send route calls `sendReceiptEmail(…, { by: "donor" })`.

Backfill: `scripts/backfill-receipt-numbers.js` numbers existing successful
donations in `completedAt` order. Dry run by default, `--apply` to write. Not
run against Atlas without approval; until it runs, numbers are given on first
download or resend.

### The PDF

New `lib/pdf/simplePdf.js`: the writer moved out of `exportFiles.js`
(`escapePdf`, `wrapText`, `textCommand`, `serializePdf`), with page size as a
parameter. `exportFiles.js` imports it, so the admin export keeps working
unchanged. Helvetica only, so `₹` is written `Rs.` (the export already does
this).

New `lib/donations/receiptPdf.js` → `buildReceiptPdf(donation, org)`: one A4
portrait page: organisation name and address (theme settings), "Donation
receipt", receipt number and date, donor name, email, PAN shown as
`XXXXX1234X`, address, amount in figures, schemes/purpose, payment mode,
transaction ID, order ID, and the footer text from settings. Pure function,
tested offline.

### Where donors get it

- `/my-donations`: each row gets **Download receipt (PDF)** next to "Email
  receipt again". Route `GET /api/public/donor-history/receipt/pdf?orderId=`:
  same session check and same `getHistoryFilter(email) + orderId` scoping as
  the re-send route, rate limited, `Content-Disposition: attachment`,
  `Cache-Control: no-store`.
- After payment: the callback redirect adds a signed token
  (`receipt=<token>`, own HMAC context `mesco:donation-receipt:v1`, orderId,
  30 minutes). The success notice on Donate Now gets a **Download receipt**
  button pointing at `GET /api/public/donation-receipt?token=`. The order ID on
  its own never unlocks a receipt.
- The receipt email gets a "Receipt number" row.

### Admin (item 4)

- Donations table: new **Receipt** column (number, plus Sent / Failed / Not sent
  tag with date). Detail pop-up: receipt section with the last send and error.
- Actions in the detail pop-up: **Resend receipt** (confirm first) and
  **Download PDF**.
- Routes:
  - `GET /api/admin/donations/[id]/receipt` → PDF (`submissions.view`)
  - `PUT /api/admin/donations/[id]/receipt` with `{ action: "resend" }`
    (`submissions.edit`; a POST would need `submissions.create`, which the
    module doesn't have).
  Only successful donations; others get 409.
- Export gets Receipt number and Receipt status columns.

---

## 5. Donor profile management

There is no donor record today; details live on each donation. Past donations
and their receipts must keep the details they were made with.

- New `models/DonorProfile.js` (collection `donor_profiles`): `email` (unique,
  lowercase), `name`, `mobile`, `address`, `city`, `state`, `country`,
  `pincode`, `newsletter` (bool), timestamps. No PAN (it's a tax identifier,
  changed only on a donation).
- `/my-donations` gets a second tab **My details** after the OTP sign-in.
  `GET/PUT /api/public/donor-history/profile`, scoped to the session email.
  GET falls back to the latest successful donation's details when no profile
  exists. PUT validates like the Donate form (mobile 10–15 digits, pincode,
  length limits) and is rate limited. The email itself can't be changed here
  (it's the sign-in identity); the page says to contact MESCO for that.
- **Newsletter** checkbox: reads and writes the existing `Subscriber` record
  for that email (`active` / `unsubscribed`), so the admin Subscribers list
  stays the one source.
- **Next donation uses the saved details**: in the returning-donor lookup, the
  verified (POST) response overlays the profile's name, mobile and address on
  the latest donation's. Verification still requires the email plus a mobile
  that matches either the donation or the profile. Masked previews (GET) stay
  as they are. Tested with the existing multi-scheme contract test plus new
  offline cases.

---

## 6. Event application deadline (student events)

- `models/Event.js`: `applicationDeadline` (Date, optional).
- Admin add and edit forms: an **Applications** card (like the RSVP card):
  date picker "Applications close", help text "Visitors can apply using the
  Event / registration link until this date. Leave empty for normal events."
  Disabled while RSVP is on (RSVP has its own closing date).
- Added to every whitelist: POST, PUT, Author revision snapshot, workflow
  approve and publish; the RSVP contract test is extended to check it.
- Public behaviour when a deadline is set:
  - Event page: the Register button shows from publication **until the
    deadline** (today it only shows while the event is running), labelled as
    set in the template, with "Applications close on 12 Dec 2026"; after it,
    "Applications closed on 12 Dec 2026". Events without a deadline behave as
    they do now.
  - Info card gets an "Applications close" row.
  - Listing cards (Events listing, Save the date): an "Apply by 12 Dec" badge
    while open.
  - `/api/events` "active" filter also keeps an event whose deadline hasn't
    passed (for events with no end date).
  - `/api/public/event-registrations`: when the form sends an `eventId` or
    `eventSlug`, the event is looked up and a passed deadline returns
    400 "Applications for this event have closed."

---

## 8. Feedback option in the footer

- Appearance → Footer, legal links panel: **Feedback link** switch (on by
  default) and label (default "Feedback"). New keys go into
  `FOOTER_DEFAULTS`, the editor's save whitelist and the footer renderer.
- The link opens a small pop-up form in the footer: message (required, 2000
  max), name and email (optional), the page it was sent from added
  automatically, a hidden honeypot field.
- `POST /api/public/feedback`: rate limited per IP, stores a
  `ContactSubmission` with `source: "footer-feedback"` and subject "Website
  feedback", sends the usual admin notification. It shows up in the existing
  Contact messages inbox, which gets a Source column/filter if it doesn't
  have one.
- Separate bug found on the way: `LeaveusamessageModal` posts to
  `/api/public/contact`, which doesn't exist. It is pointed at `/api/contact`.

---

## 9. In the News: description and Read more

- In Media items gain `description` (300 max) and `articleUrl` (http/https
  only, scrubbed on save and sanitised on render).
- Cards show the description under the title, and a **Read more** button that
  opens the article in a new tab (`noopener noreferrer`) when a link is set. The
  image "View" pop-up stays.
- Editor: two new fields per item; the save payload includes them.
- Site search indexes the description.

---

## 12. Admin simplification (phase 1)

Based on the client-approved mockup (`docs/Client-UAT/UAT3/DEMO UIS/admin-panel-mockup.html`).
Phase 1 is everything that doesn't need the Page Builder rewritten. The
three-column editor with live editing, undo/redo and device-size preview is
phase 2 and needs MESCO's sign-off (it replaces the edit drawer for every
section, about 70 edit forms).

**Sidebar**
- Regrouped and renamed like the mockup: Dashboard; **Content** (Pages, Blog
  posts, Blog categories, Blog comments, Events, Components); **Site content**
  (Team, Testimonials, FAQs, Gallery, Sliders, Popups, Alumni); **Appearance**
  (Header, Header ribbon, Footer, Menus, Chatbot, Social wall); **Media**
  (Library, Bulk optimize, Media settings); **Inbox** (Donations, Contact
  messages, Volunteer forms, Volunteer feedback, Event registrations, Career
  applications, Internship applications, Subscribers); **Outreach** (Form
  builder, Push notifications); **System** (Users, Roles & permissions, Admin
  theme, Frontend theme, Sitemap, Robots); Documentation stays a single
  top-level link.
- "Add Post" / "Add Event" leave the sidebar (the list pages and Ctrl K have
  them).
- Leaf keys stay equal to their URLs, so permissions, highlighting and search
  keep working. Open groups are remembered in the browser.
- A **View site** button in the header.
- Contract tests that check old labels are updated.

**Pages list**
- Fix: the list asks for no limit, so the API returns only the 50 most
  recently edited pages. It will load all pages.
- Tabs All / Published / Drafts with counts; search by title or URL; Section
  filter (top-level folder, plus Root level); sort Menu order / Title A–Z /
  Title Z–A / Last edited; List or By section view.
- Columns: title (link to edit) with the address underneath, section chip,
  status pill, actions **Edit / View live / Duplicate / Delete**.
- Status pill toggles publish after a confirm (PUT with status only, the same
  request the Status select sends today; the slug normaliser is checked first
  so an old slug can't be rewritten by it).
- Select rows → **Publish / Unpublish** (one PUT per page so menu sync runs as
  usual). No bulk delete.
- Duplicate: `POST /api/admin/pages/[id]/duplicate` (`pages.create`): draft
  copy, title "… (copy)", slug `…-copy`, `-copy-2`…, not added to any menu.
- Delete confirm says when the page is live and gives its address.
- Rows per page 10/20/50 and "Showing a–b of n"; empty states with Clear
  filters / Add page.
- Buttons follow the person's permissions (`useAdminPermission`).

**Page editor (no rewrite)**
- Layers list open by default, with **Move up / Move down** (the handlers
  exist, the buttons don't) and **Show / Hide** per block. Hidden blocks are
  stored as `props._hidden`, skipped by `ComponentRenderer` on the site and
  by site search, and shown faded in the editor.
- Status pill and "Unsaved changes / All changes saved" next to the title.
  Buttons: **Save draft** + **Publish** for drafts, **Update live page** for
  published pages; Publish asks first. Ctrl+S saves. Messages "Draft saved",
  "Page published", "Live page updated". The wrong hint text is removed.
- SEO: **Social share image** (`meta.metaImage`, already read by the site but
  missing from the schema) and a Google result preview.
- Check whether renaming a page's own slug writes a redirect (AGENTS.md
  guarantee 5); fix it in `lib/menuPageSync.js` if it doesn't, with a test.

**Ctrl K search**: mockup placeholder and a short list of common actions
before typing.

---

## 14. Lazy loading

`loading="lazy"` and `decoding="async"` on the Video Playing cover, the
Overview of Our Work card icon, the Volunteer button icon, the Social Wall
pop-up image and the chatbot avatar. Social wall feed: only the first two
images eager, not four.

---

## 15. "Save the date", testimonials and event pages without the late jump

- New `lib/events/publicEventsQuery.js`: the filter and sort code moved out of
  `app/api/events/route.js`, which keeps its exact behaviour.
- New `lib/serverBlockData.js` → `attachServerBlockData(layout)`: runs the
  existing `attachShortcodeModuleProps`, then
  - Events Slider blocks: the same query the section makes, passed as
    `props._initialEvents`;
  - testimonial shortcodes: the group and the shared items, passed as
    `props._shortcodeTestimonial` / `_shortcodeTestimonialItems`.
  The five page routes call it instead. Data is made plain JSON first.
- Events Slider and ShortCode/TestimonialEmbed start from that data (no
  "loading" render) and still refresh in the browser as they do now. Dates
  are formatted with a fixed time zone so server and browser agree.
- Event detail pages: the event the route already loads is passed to
  EventDetails through `propOverrides`, so "Loading event details…" no
  longer shows.

---

## Order and checks

1. 14, 9, 8 (small, separate files).
2. 6, then 15 (both touch events).
3. 2 + 4, then 5 (donations).
4. 12.

Each: lint, the existing offline contract tests, new offline tests
(`test:receipts`, `test:donor-profile`, deadline cases in `test:event-rsvp`,
In Media and footer cases), then a production build on the local copy with
browser checks at 1440 and 390 px: download a receipt as a signed-in donor
and from the thank-you link, admin resend, edit My details and see them on the
next donation, apply before and after a deadline, send footer feedback, Read
more link, Pages list tabs/duplicate/toggle, hide a block, no layout shift on
reload. Nothing is committed or written to Atlas.

## Out of scope / needs MESCO

- Phase 2 of the admin (three-column editor, undo/redo, device preview).
- 80G / registration wording on the receipt (MESCO to supply; the field is
  there).
- Running the receipt backfill on the live database.

---

## Changes after review (29 Nov)

An independent review of this plan against the code found these; the plan
above is superseded where they differ.

**Found while reviewing (fixed now)**
- `/api/events` returned full event documents to the public, including
  unpublished Author drafts (`pendingRevision`), review notes and staff
  emails. The list, the slug lookup and the server-rendered event page now
  leave those fields out (`PUBLIC_EVENT_EXCLUDE` in
  `lib/events/publicEventsQuery.js`).
- `lib/menuPageSync.js`: renaming a page's own slug writes no redirect for that
  page (only for its child pages), and the clean-up step deletes redirects
  pointing at the new slug. Fixed with item 12.

**Receipts (2 + 4)**
- The receipt number and the receipt email are claimed separately. Numbers:
  conditional set while `receiptNumber` is missing (no default, sparse unique
  index), counter document `_id: "2026-27"`. Email: its own claim with a
  timeout, so a crash can't strand a donation.
- Financial year comes from `completedAt` in India time.
- Donations made before this release are **not** numbered on demand (that
  would number them out of order). They get numbers only from the backfill
  script, which must run once at release with approval. Until then their
  PDF shows the order ID and "Receipt number: not issued".
- "Sent" is recorded only when the provider confirms delivery. Resends never
  copy the admin.
- No receipt token in the URL (Google Analytics would record it). The payment
  callback sets a short-lived httpOnly cookie scoped to
  `/api/public/donation-receipt`, and Donate Now shows a lasting success panel
  with the download button instead of an 8-second toast.
- Full PAN on the PDF: it's the donor's tax receipt, reachable only after the
  email code, the post-payment cookie, or by admins. Text is Latin-1; names in
  other scripts can't print in the built-in PDF font (noted for MESCO).
- No receipt prefix setting (fixed `MESCO`); footer text setting only.
  Settings model gets the stale-schema check. New columns go into the CSV/Excel
  export only (the PDF export's fixed widths can't take more).

**Donor profile (5)**
- No newsletter field on the profile; the checkbox reads and writes the
  Subscriber record.
- Mobile validation matches the Donate form (10 digits).
- Saved details are used in both existing-donor branches of payment initiate
  (verified and unverified), and the lookup also finds a donor by a mobile
  saved in the profile.

**Event deadline (6)**
- Deadline is a date and time (default 23:59), shown in India time, ignored
  while RSVP is on. The server check covers the site's own registration form
  only; an external registration link is outside the site's control.

**Admin (12)**
- Admin pages list API cap raised from 100 to 500 (the list and both parent
  selects were silently cut off).
- `pages.publish` enforced on the server whenever a save changes
  published/draft status (only if the system roles already grant it; checked
  first).
- Hidden blocks use a block-level `hidden` field (not a prop, which several
  editors replace wholesale) and are skipped by the renderer, preview, site
  search, the careers openings list, the PDF index and the public pages API.
- "Menu order" sort only for people who can view menus.
- `meta.metaImage` validated (http(s) or a site path).
- Guide steps and admin search sections that name old sidebar labels are
  updated.

**Server data (15)**
- Initial state comes from server data and refreshes quietly without going
  back to "loading", otherwise the jump returns.
- `PageBuilderPage` (blog and event templates) also gets the server data.

## Second review, 30 Nov 2026

A second, independent review of the built work found these, all now fixed and
checked on a local copy:

- Payment start: an unverified returning donor's stored name, email, mobile
  and PAN were sent back to the browser (Razorpay prefill and order notes).
  Older than this work. Now only details the visitor typed, or proved with the
  email code, are prefilled, and the PAN never goes back.
- Footer feedback sent from a page with "volunteer" in its address was filed
  under Volunteers. One shared rule now (`lib/contacts/submissionType.js`).
- Receipts: the real provider error is recorded; a failed resend no longer
  turns "Sent" into "Failed"; a late failed callback can't overwrite a
  success; the numbering race can't send a receipt without its number; a
  donation numbered part-way is numbered on its next download; the backfill
  dates receipts by the donation and marks older ones "Not tracked"; the PDF
  breaks onto a second page and keeps footer line breaks; email and PDF share
  the contact details and payment mode wording.
- My details: the newer of the saved profile and the latest donation wins
  (cleared fields stay cleared), overseas numbers save, a replaced number no
  longer finds or verifies the donor, a failed load can't unsubscribe the
  donor.
- Events: "Save the date" drops an event the moment applications close; RSVP
  events can't keep a leftover deadline; the admin picker is India time in any
  browser; a made-up event id can't skip the closed check; fixed month names.
- Pages: hidden FAQ questions aren't sent to Google; hidden Annual Reports
  leave site search; "Menu order" follows the header's menu; bulk actions only
  touch pages on screen; publish controls need edit too; the public pages and
  testimonial data no longer include who edited them.
- Duplicated code removed: contact/volunteer rule, receipt download, payment
  mode wording, receipt contact lookup, Save the date query, testimonial
  lookup, page address helper, hidden block check, unused redirect helper.
- FAQ schema: the /faq page sent Google no FAQPage data, because its
  questions (an FAQ shortcode) only loaded in the browser. FAQ sections are
  now loaded on the server (`lib/faqs/publicFaqs.js`), so all 12 questions
  and their FAQPage data are in the first HTML; the browser doesn't fetch
  them again. The public FAQ category filter is now escaped.
