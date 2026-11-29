# Alumni Portal (UAT3 T3-14, BRD-21)

## What MESCO asked for

BRD item 21: "Alumni registration, alumni search by country, batch or profession,
community and job posts, meetup tools, and alumni content sharing."

The signed proposal (section 3, "Alumni Portal & Networking", line item 4) lists:

| Proposal bullet | What we build |
| --- | --- |
| Alumni Registration & Public Profiles | Email-code sign in, a registration form, admin approval, a profile page per member |
| Directory (Search by Batch/Country/Profession) | Directory section with search and filters for institution, batch, country and profession |
| Community Interaction Panels | Community posts with replies from members |
| Internal Job Postings & Career Panels | Job posts (organisation, location, type, how to apply, closing date) |
| Meetup Planning & Alumni Showcases | Meetups tab (MESCO events tagged `alumni` with the existing RSVP, plus meetups posted by members) and a Showcase section of featured alumni |
| Content & Story Sharing Engines | Story posts with their own page and share buttons |

## Decisions (and why)

- **No passwords.** Members sign in with a 6-digit code sent to their email, the same
  way the donation history page works. Nothing new to forget or leak, and the email
  is proven before anything is saved.
- **Every new member is approved by MESCO** before they appear anywhere or can post.
  Rejected members can fix their details and send them again.
- **Members' email and phone are never public.** A member can choose to show their
  email to other signed-in members. Phone is only for MESCO.
- **Profile pages are not indexed by search engines.** Stories are, because they are
  meant to be shared.
- **Who can see what is a setting**, not code:
  - Directory: everyone, or signed-in members only.
  - Jobs, community posts and meetups: everyone, or signed-in members only
    (default: members only, since the proposal says "internal" job postings).
  - Stories and the Showcase are always public.
- **Posts need approval by default.** Replies from approved members appear straight
  away (MESCO can hide any reply). Both are settings.
- **Meetups reuse Events.** An event tagged `alumni` (the tag is a setting) shows in
  the Meetups tab and keeps its normal page, RSVP and calendar file. Members can also
  post their own meetups.
- **Pages are built with the Page Builder.** Three new sections: Alumni Directory,
  Alumni Board (jobs, community, stories, meetups) and Alumni Showcase. MESCO places
  them on any page (for example `/alumni`). A few fixed pages exist because they need
  their own address:
  - `/alumni/account` sign in, join, edit profile, write a post
  - `/alumni/profile/<slug>` one member
  - `/alumni/posts/<id>` one post with its replies

  Only these three paths are taken. `/alumni` itself and every other `/alumni/...`
  page still come from the Page Builder.
- **No permanent delete of members by default.** Members are archived (hidden). A
  permanent delete exists for erasure requests, only for archived members and only
  for roles with Alumni - Delete. It also removes their photo, posts and replies.
  Posts and replies can be deleted (spam).
- **Permissions without logging anyone out.** A new "Alumni" module is added at the
  end of the permission catalog. The catalog version is not bumped (that would reset
  the customised system roles and log everyone out). Instead a one-time grant adds
  the Alumni permissions to the system roles that should have them (Admin: all;
  Editor: all except export and settings; Author: none) and refreshes their sessions
  in place.

## Data

| Model | Collection | Holds |
| --- | --- | --- |
| `AlumniProfile` | `alumni_profiles` | One member: name, private email/phone, institution, batch year, course, country, city, profession, job title, organisation, bio, LinkedIn, photo, privacy choices, status (`pending`, `approved`, `rejected`, `archived`), featured + quote, admin notes |
| `AlumniPost` | `alumni_posts` | `job`, `story`, `community` or `meetup`; title, text, image, job fields, meetup fields, author, status (`pending`, `published`, `rejected`, `hidden`), reply count |
| `AlumniReply` | `alumni_replies` | Reply to a post, status (`published`, `pending`, `hidden`) |
| `AlumniSettings` | `alumni_settings` | One document: registration open, institutions, professions, visibility, moderation, post types, meetup tag, notification email, portal page |
| `AlumniOtp` | `alumni_otps` | Hashed sign-in codes (TTL purged), same rules as donor history |

## Rules (lib/alumni)

- `alumniAuth.js`: code and session rules. Own signing key (`mesco:alumni:v1`), 7-day
  session cookie `mesco_alumni`, httpOnly, re-checked against the database on every
  request so archiving a member takes effect at once.
- `alumniRules.js` (pure, no `@/` imports so the test script can require it):
  field limits, profile and post normalising, LinkedIn and link checks, visibility
  (`canViewDirectory`, `canViewPostType`), public field whitelists (`toPublicProfile`,
  `toPublicPost`) so private fields can't leak if a query changes, slug building.
- `alumniServer.js`: session lookup, settings loader, photo processing with `sharp`
  (re-encoded to a 480 px WebP, which also strips location data), admin emails.

## Public API (`/api/public/alumni/*`)

| Route | Does |
| --- | --- |
| `POST auth/request-otp`, `POST auth/verify-otp`, `DELETE auth/session` | Sign in and out |
| `GET/PUT me`, `POST/DELETE me/photo` | Own profile (create sends it for approval) |
| `GET me/posts` | Own posts with status |
| `GET directory` | Approved, visible members with filters and facet lists |
| `GET profiles/[slug]` | One member, email only to members when allowed |
| `GET/POST posts`, `GET posts/[id]`, `POST posts/[id]/replies` | Board |
| `GET meetups` | Upcoming alumni events plus member meetups |
| `GET showcase` | Featured members |
| `GET config` | Public settings (lists, visibility, post types) |

Every write is rate limited per IP, needs an approved member session, and goes through
the sanitiser.

## Admin

`/admin/alumni` with tabs Members, Posts, Replies and Settings (pop-ups, not side
panels). Members: filter, view, edit, approve, reject with reason, archive, restore,
feature, export. Posts: moderation queue, publish, reject with reason, hide, edit,
delete, and "New post" to publish as MESCO. Settings: everything in `AlumniSettings`.

Also: sidebar item, global search entry, dashboard "needs your attention" counts,
documentation guide, `docs/API.md`, `AGENTS.md`.

## Emails

Sign-in code; to MESCO for a new member or a post waiting for approval; to the member
when approved or not approved (with the reason); to the author when a post is
published or not.

## Tests

`npm run test:alumni`: offline contract tests for the rules above, the permission
mapping, the one-time grant, registration of the sections, and that public routes
never return private fields.

## Out of scope for this round

Private messages between members, importing an old alumni list, notifications for
new replies, and member-to-member connections. Each can be added later without
changing the data above.
