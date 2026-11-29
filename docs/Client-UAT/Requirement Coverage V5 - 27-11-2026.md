# Requirement coverage: MESCO Website Requirement Proposal (V5)

Checked on 27 Nov 2026 against the code on branch `uat-3-fixes` and the 27 Nov
database backup (read offline). 116 points: 82 covered, 17 partly covered,
6 not covered, 11 need MESCO (content, a decision or handover).

The alumni portal, public form pages, admin global search, receipt email
settings and the Bar Chart / Data Table sections are not committed yet, so
"Covered" for those means covered in code, not yet on the demo site.

## Pending points (most important first)

| # | Ref | Point | Size | Kind |
|---|---|---|---|---|
| 1 | 2b | Campaigns: create and join fundraising for causes. Not built (proposal: "Campaigns & Interactive Events Engine"). Decide: own module or a crowdfunding platform | L | Code |
| 2 | 10a-2, D-4, D-5 | Receipt download / e-receipt on the site. Donors can only have it re-emailed from /my-donations | M | Code |
| 3 | 10a-4 | Existing donor database: old .NET donor and donation records aren't imported, so history and returning-donor lookup only see new-site donations | M | Code + MESCO data |
| 4 | 5f, 10b, 10c | Alumni portal and searchable ex-students directory: built, needs commit, deploy, the /alumni page in the menu and Alumni Settings filled in | S | Code + content |
| 5 | E-2 | Student events: no application-deadline field; Register only shows between event start and end dates | S-M | Code |
| 6 | 9-1, 9-5 | Social wall not placed on any page; Instagram last synced Jun 2026, Facebook not connected; no "Follow Us" button | S | Content + code |
| 7 | N-4 | Feedback option in the footer | S | Code |
| 8 | 5g | In the News: no short description and no "Read more" link out to the article | S | Code |
| 9 | 10a-3 | Donor profile management (edit details, preferences) | M | Code |
| 10 | D-6 | Receipt tracking (receipt number, sent status) and an admin "resend receipt" button | S-M | Code |
| 11 | CMS-9 | "AI" chatbot is a FAQ tree with keyword search, no LLM answers | M | Decision + code |
| 12 | D-3 | Donor registration with password: email-code sign-in chosen instead; MESCO to confirm | - | Decision |
| 13 | T-2 | No server-side caching of public pages (every request reads the database) | M | Code |
| 14 | CMS-1 | Wider admin simplification (UAT3 #6, ADM-04) | M | Code |
| 15 | 4d | CSR page: no impact reporting, no enquiry form (existing sections can do both) | S | Content |
| 16 | V-8 | Volunteer page shows the requirement sentence "Process to Get Involved: Clearly outline simple, step-by-step instructions…" as live text; real steps missing | S | Content |
| 17 | 11a-2 | 8 pages without meta title/description: faq, ex-student-directory, membership, our-founding-story, milestones, mission-vision, advisors, internships | S | Content |
| 18 | H-6, H-7 | Awards share the partners logo strip; partner names can't show (Marquee has no caption field; alt texts "2", "3", "4") | S | Content + code |
| 19 | 11c | 5 images not lazy-loaded (VideoPlaying cover, second OverviewOfOurWork image, Volunteer image, one SocialMediaWall image, chatbot avatar) | S | Code |

## Needs MESCO (content, menus, handover)

- Menu: add Mission & Vision, Events, Testimonials under About Us; "Our Founding Story" item opens Milestones.
- Footer link "Clinics & Dispensaries" goes to /our-works/clinics-dispensaries, which returns 404 (the page is /our-works/clinics).
- Department contacts (6 of 7 have no email/phone), volunteer SPOC, awards list, real advisor and volunteer profiles.
- Confirm the Google Analytics ID (G-VFHX0BGSPJ is saved).
- Handover: admin access, source code on MESCO's server (commit first), training, staging server.

## Covered

Everything else in the document: CMS and Page Builder, roles, form builder,
SEO fields, unified search, media library, payments, social share, GA, home
sections, About/Our Works/Impact pages, Donate Now (schemes, Zakat, interest
money, payroll giving), careers and internships, volunteer flow, media centre,
contact, chatbot widget, push notifications, donor history, alumni portal (in
code), sitemap/robots, FAQ and breadcrumb schema, WebP delivery, dynamic
header/footer, events with RSVP, documentation, security, cookie banner and
privacy policy.
