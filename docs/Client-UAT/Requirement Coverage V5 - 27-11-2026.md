# Requirement coverage: MESCO Website Requirement Proposal (V5)

First checked on 27 Nov 2026, re-checked on 29 Nov 2026 against branch
`uat-3-fixes` (commit d4abc28b plus the 29 Nov fixes) and the 27 Nov database
backup, with a full browser crawl of every public page at desktop and phone
width.

The 29 Nov fixes (hydration warning, search snippets, phone layout, reload
shift and the rest, see the UAT3 sheet rows OWN-03 to OWN-12) don't close any
requirement below on their own, but search (CMS-7) and responsiveness are in
better shape.

## Update 30 Nov 2026

Gaps 2, 4, 5, 6, 8, 9, 12 (phase 1), 14 and 15 below are built and checked on
a local copy (plan and review notes: `docs/BRD_GAPS_PLAN_29-11-2026.md`). Not
committed or deployed yet. Before release: run
`scripts/backfill-receipt-numbers.js` once (dry run first) so older donations
get receipt numbers in date order, and MESCO to supply the PDF receipt footer
(registration / 80G wording). Still open: 1, 3, 7, 10, 11, 13 and the admin
phase 2 (three-column editor, undo/redo, device preview).

## Gaps that need building (code)

| # | Ref | Requirement | What exists today | Gap | Size |
|---|---|---|---|---|---|
| 1 | Our Work b | Campaigns: create and join fundraising for causes | Nothing | Campaign pages with target, raised amount and progress, or links to a crowdfunding platform; admin to manage them | L |
| 2 | Donate, 10a | Receipt download / e-receipt on the website | Receipt is emailed; /my-donations can re-send it | Download the receipt (PDF) from /my-donations and from the thank-you page | M |
| 3 | 10a | Integration with the existing donor database | Only donations made on the new site are known | Import old .NET donors and donations so history and the returning-donor lookup see them (needs MESCO's export) | M |
| 4 | Donate | Donation management: receipt tracking | Admin donations list, export, receipt email settings | Receipt number and sent status per donation, admin "Resend receipt" button | S-M |
| 5 | 10a | Donor profile management | Donors sign in with an email code to see history | Let donors edit contact details and communication preferences | M |
| 6 | Event page | Student events: visible until the application deadline; application form per event | Events with dates, venue, RSVP, an event link | An "applications close" date that keeps the event and its Apply link visible until then (Register now only shows between start and end) | S-M |
| 7 | 9 | Social media wall on the Home or Media page, with a "Follow Us" button | The Social Wall section and admin exist | Place it on a page, reconnect Instagram (last synced July), connect Facebook, add the Follow Us button | S |
| 8 | Footer | Feedback option or form in the footer | Contact page enquiry form | A "Feedback" link/form in the footer (could open a Form Builder form) | S |
| 9 | 5g | In the News: short description and "Read more" link to the article | In Media shows image, name, source, date | Add description and article link fields to each item and a Read more button | S |
| 10 | CMS-9, 7 | AI-powered chatbot | FAQ-tree chatbot with keyword search and hand-off to the contact form | Real AI answers (needs a decision on provider and cost) | M |
| 11 | Tech | Server-side caching | Pages are rendered on every request | Cache public pages and clear the cache when content is saved | M |
| 12 | CMS-1 | Admin easy enough for non-technical staff | Simplified in places, in-app documentation | The wider admin simplification agreed with UAT3 #6 | M |
| 13 | Home | Partner names under the logos; separate Awards | One logo strip for partners and awards; alt texts "2", "3", "4" | Caption field on Marquee logos; a separate Awards strip or section | S |
| 14 | 11c | Lazy loading of all images | Most images lazy-load | 5 still don't: Video Playing cover, second Overview image, Volunteer image, one Social Wall image, chatbot avatar | S |
| 15 | Event page | "Save the date" and testimonials load without a jump | They render only after their data arrives in the browser | Load them on the server so the page doesn't grow after it appears | S-M |

## Needs a decision from MESCO

- Donor registration with a password (D-3): we built email-code sign-in instead. Keep it, or add passwords?
- Campaigns (#1): build our own module, or link to a crowdfunding platform?
- AI chatbot (#10): which provider, and is a monthly running cost acceptable?

## Content and handover (no code)

- Menu: add Mission & Vision, Events and Testimonials (the BRD puts Events under Our Work). "Our Founding Story" opens Milestones.
- Footer link "Clinics & Dispensaries" goes to /our-works/clinics-dispensaries, which is a 404. The page is /our-works/clinics.
- Volunteer page: the feedback heading still contains the requirement sentence "Process to Get Involved: Clearly outline…", and the real step-by-step process isn't on the page. No SPOC details.
- Contact Us: all 7 department cards show the same office, email and phone. Each needs its own contact (BRD 6c).
- Advisors, Sub-Committees & Volunteers page shows only the office bearers. Membership page shows only the advisory board.
- Meta title and description missing on 8 pages: faq, ex-student-directory, membership, our-founding-story, milestones, mission-vision, advisors-sub-committees-volunteers, internships.
- Awards list (one card today), real advisor and volunteer profiles, one placeholder staff photo.
- Alumni portal: add /alumni to the menu, fill in Alumni Settings.
- Confirm the Google Analytics ID.
- Handover: admin access, source code on MESCO's server, training, staging server.

## Covered

Everything else in the document: CMS and Page Builder, roles, form builder,
SEO fields, unified search, media library, payments, social share, GA, home
sections, About/Our Works/Impact pages, Donate Now (donor type, schemes,
Zakat, interest money, payroll giving, automatic receipt email), careers and
internships, volunteer flow and feedback form, media centre, enquiry form,
chatbot widget, push notifications, donor history, alumni registration,
search, community, job posts, meetups and showcase, sitemap/robots, FAQ and
breadcrumb schema, WebP delivery, dynamic header/footer, events with RSVP,
in-app documentation, security, cookie banner and privacy policy.
