# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The full project guide lives in AGENTS.md and is imported here. Keep AGENTS.md as the single source of truth: when behaviour changes, update AGENTS.md in the same change rather than adding the detail to this file.

@AGENTS.md

## Project memory (shared by every session of this project)

@.claude/context/STATUS.md
@.claude/context/DECISIONS.md
@.claude/context/LEARNINGS.md

- Design system and brand: `.claude/context/DESIGN.md`. Read it before any UI or visual work.
  This project's look is its own; don't reuse styles from other projects.
- Full history: `.claude/context/LOG.md` (its latest entries are added at session start).
- Project skills: `.claude/skills/`.

## Running tests

There's no `npm test`. Each feature has its own script in `package.json` (`npm run test:<name>`), listed in section 6 of AGENTS.md. They come in three kinds:

- `node --test` suites (receipts, alumni, event-rsvp, form-builder, dashboard and others). Run one test by name with `node --test --test-name-pattern="<part of the name>" scripts/test-receipts-contracts.js`.
- Plain Node scripts with their own small `test()` helper (faqs, xss, 404, donate-*, documentation). These run every scenario; there's no filter, so run the whole file with `node scripts/<file>.js`.
- Playwright specs in `e2e/` (`npm run test:e2e:*`, or `npx playwright test e2e/<spec>.js -g "<title>"` for one test). `playwright.config.js` expects the app already running on http://localhost:3000 (start `npm run dev` first), uses one worker and writes reports under `playwright-report/` and `playwright-artifacts/`.

Most "contract" suites are offline: they read source files and call pure helpers from `lib/`. Scripts that connect to MongoDB (`seed`, `backfill-receipt-numbers`, `migrate-*`, `fix:menu-links`, `test:menu-page-sync`, and some HTTP scenarios in other suites) use `MONGODB_URI` from `.env`, which points at the hosted Atlas database, not a local one. Read a script before running it and don't run anything that writes data without the user's go-ahead.

Before calling a change done, run `npm run lint` (catches missing imports via `no-undef`) and the feature's test script. `npm run build` needs about 1.2 GB of heap and takes a while.

## Things that are easy to miss

- CMS page slugs can't use the reserved paths `admin`, `blog`, `events`, `contact`, `search`, `api`, `preview`, `donation`, `sitemap.xml`, `robots.txt` (enforced when saving a page).
- A new Page Builder block type needs the React component plus registration in `components/cms/ComponentRenderer.js` (CMS blocks) or the site component registry (see AGENTS.md section 7D); the admin Components screen only stores definitions pointing at a `baseComponent` that already exists in code.
- The working tree often has unrelated in-progress changes. Leave them alone.
