---
name: pre-submission-test
description: Test the deployed site the way MESCO's tester will, before sending it to them. Use before submitting, handing over or sending a build to MESCO for review, when asked to "test before submission", "run the stranger check" or "find what MESCO will find", after fixing a MESCO test report, and before deploying a change to the site.
argument-hint: "[site address]"
---

Our own suites check that a feature does what we built. MESCO's tester opens the site knowing nothing
about it and reports whatever looks wrong. This does the same, first.

On 30 December four rounds in a row kept finding faults, nearly all of them months old. A script finds
only what it has a rule for, one general tester sees only part of the site (a phone menu cut off since
March got past the first two), and nobody could tell what hadn't been looked at: the admin check said
"47 screens, nothing new" and had never opened Menus, Header or Footer. So a round now works from a list,
and it can't be closed while something on the list hasn't been looked at.

Site to test: `$ARGUMENTS`. If empty, use the demo site, and make sure the build being submitted is the
one deployed there.

One thing at a time: one browser, one build or one server set, never two checks side by side. On 30
December several ran together and the Mac had to be restarted. The checks save after every page, and
everything goes in the round's folder in `playwright-artifacts/` (not in git), because a restart empties
the scratch folder.

Below, `S` is `${CLAUDE_SKILL_DIR}` and `R` the round's folder, e.g.
`playwright-artifacts/pre-submission-02-01-2027/round-5`. Run everything from the project folder.

## Before each deploy

Look at a change on a local copy first, not on the demo afterwards:

```
$S/local-copy.sh make <scratch folder>      # copies and builds, a few minutes
$S/local-copy.sh run <scratch folder>       # database and site on http://localhost:3199, prints the sign-ins
node $S/stranger-check.js http://localhost:3199 --out <scratch folder>/live --pages /the,/changed,/pages
```

`run` keeps going until it's stopped, and stops its own database. Delete the folder at the end. Add
`node $S/admin-check.js` (see 4) when the admin changed.

## 1. Start the round

```
node $S/round.js start $R <site address> --build <commit deployed there>
node $S/round.js status $R
```

The list holds every public page, every admin screen in the code, and the jobs that need a hand. For each
page it asks whether it was looked at on a phone, on a computer, with the keyboard only, as Google gets it
(without scripts), as a returning donor where that applies, and by a tester. `status` says what's missing
and writes `$R/coverage.md`. The checks and testers fill it in themselves. For the rest:

```
node $S/round.js tick $R <job> "<how it was tested>"
node $S/round.js leave $R <job> "<why it can't be tested>"      # goes in the message to MESCO
```

Tick only what was really done on this build. A job that can't be done is left with its reason, never ticked.

Three jobs need no browser and found the worst faults of the fourth check. **doors**: `node $S/doors.js <site
address> --out $R/doors` tries, without signing in, every admin screen and admin API in the code, files that
must stay shut, and what the public APIs send. It only reads and takes seconds, so run it on every build. **server-log**: read the error log
of the app on the demo server (read-only) and explain every line that repeats. "Cannot find module
pdf.worker.mjs" stood there 17 times: no PDF uploaded on the server could be found in search, while every test
on this Mac passed. **packages**: `npm audit --omit=dev`, and the security notes of the Next.js version in
`package.json`. A version from two years ago let a request header skip the sign-in check in the middleware.
Open every critical and high one and ask whether the site uses that part. "No fix in this version" still has to
be told to the user: Next.js 14 has a hole on Windows servers that only 15 closes.

**The requirements list** is the first job: one row per point in the BRD and in every report MESCO has
sent, in the newest `docs/Client-UAT/Pre-submission check *.csv`. Add the points of a new report first, then

```
node $S/requirements.js <site address> --table "docs/Client-UAT/Pre-submission check 30-12-2026.csv" --out $R/requirements
```

looks at about 70 of them again and lists what the table calls Done and isn't, and the other way round. Look
at the picture before believing a "no": on 30 December 7 of 17 were the script's mistake. The rows it has no
check for are at the end of its report: do them by hand or in the admin step. Give a new public point a check
of its own in that file. "The code is there" doesn't count as done. In the October round 23 of 64 points were
missing requirements, not bugs, so tell MESCO up front what isn't built.

## 2. Page check

```
node $S/stranger-check.js <site address> --out $R/live --all            # about 50 minutes
node $S/stranger-check.js <site address> --out $R/live --all --resume   # if it was cut off
```

Opens every page at phone and desktop size with nothing dismissed, fills each form with junk and then with
ordinary details, tries the keyboard, compares what the server sends with what the visitor reads, looks for
slips in the text (tags shown as text, the same button twice, one icon on every card) and for anything a
floating button covers, on opening, at the end of the page and over open menus, photos and PDFs (`--popups`
does only that last part), and reads the search results. Everything except GET is stopped inside the browser, so it's safe on the live demo.

Read all of `report.md` and look at every `-whole.jpg`, the picture of the whole page: the script only sees
what it has a rule for. (Until 30 December it kept only the first screen, a third of it under the cookie
banner.) Then sort each line into fix, ask MESCO, or fine as it
is (with the reason). "check failed" and "form not tested" are gaps, not passes. Known to be fine:

- Zakat already chosen on Donate, and the cookie banner covering the chat button until answered.
- Donate taking Indian mobiles only from new donors ("real details refused" for +971).
- The ₹ box on Donate under "error not announced": the limit is read out while typing, and the
  Amount field carries it after Donate is pressed.
- My Donations under "form went through with junk" for "0000000000" and "999999999999" only: an old
  donation can hold a mobile like that, so any 10 to 15 digits may be looked up.
- `_id` and image fields sent by the public blog, category and team APIs.
- A Google Maps error on Contact Us and a black video on Home, because the check stops Google's and
  YouTube's own POSTs.
- On a local copy, 404s under `/uploads/`: the copy doesn't have every image.
- Alumni sections, My Donations and the alumni account under "text only in the browser": what they show
  depends on who is signed in.
- Empty space under the footer in a phone `-whole.jpg`, and pictures missing low down: that's how the
  picture is taken. Measure on the page before calling it a fault.

## 3. Three blind testers on the live site

A session that has read this project knows what we fixed and looks for that. These know nothing, and each
plays one person, so together they see more than one general tester does. One after the other, in this order:

```
$S/blind-tester.sh help-seeker <site address> $R
$S/blind-tester.sh phone-donor <site address> $R
$S/blind-tester.sh keyboard-user <site address> $R      # last: it also opens the pages the others left
```

Each stops at $15 (a fourth argument changes that). Their browser can only read. The pages they opened are
taken from their logs, not from what they say. Don't add hints, the fix list or notes about the code to
`testers/`. `BRIEF_ONLY=1` in front prints what a tester is told, without running it.

Read each report whole and check each code point in the code before fixing it (some are wrong). They can't
receive emailed codes: that's a job on the list, on a local copy.

## 4. The admin panel

On a local copy of the build being sent (`local-copy.sh` copies the working tree, so nothing uncommitted
may be in it that isn't on the site), with the site's content from a backup and more than 200 made-up messages, donations
and registrations (with 20 every list looks right):

```
ADMIN_EMAIL=.. ADMIN_PASSWORD=.. node $S/admin-check.js http://localhost:3199 --out $R/admin --try-forms
ADMIN_EMAIL=.. ADMIN_PASSWORD=.. $S/blind-tester.sh office-staff http://localhost:3199 $R
ADMIN_EMAIL=.. ADMIN_PASSWORD=.. $S/blind-tester.sh office-lists http://localhost:3199 $R
```

Then MESCO's admin points and ours, about 38 of them, each really tried:

```
node $S/requirements-admin.js http://localhost:3199 --out $R/requirements-admin     # --only A-1,T3-24 for a few
```

The first opens every screen on the list at desktop and phone size, tabs through it, saves empty forms and
lists buttons a laptop shows only after scrolling a table sideways. Look at all its pictures too: a video
with a PDF icon and a cut-off date column were only seen that way. The two testers do an office worker's jobs, one
after the other: news, events and pages, then forms, lists and the small content. They add and delete things, so
they refuse anything but localhost. (Until 31 December one tester had all of it and ran out of time before Form
Builder, FAQs, team and gallery.)
"not opened" in the first report means no record was found to open: do that screen by hand.

Then the jobs that need a payment, an emailed code or an upload, start to end:

```
node $S/jobs-check.js http://localhost:3199 <scratch folder>/mail --out $R/jobs     # --only payment,emails for a few
```

`local-copy.sh run` also starts `mail-catcher.js`, which keeps every email the site sends in `<scratch
folder>/mail`, and the script plays CCAvenue's page itself: paid, refused, cancelled and left halfway. It
covers receipts, the returning donor, alumni, the event reply, CVs and photos, and the email after each form.
It only says whether things arrived, so look at its pictures, every email and the receipt PDF. It doesn't
stand in for CCAvenue's real page or for real delivery. The fourth check found CVs open to anyone, and an
email whose logo never loaded, here and nowhere else.

Two more jobs, each with its own script (both write, so localhost only):

```
PRIVATE_UPLOADS_DIR=<scratch folder>/site/private-uploads node $S/rights-check.js http://localhost:3199 --out $R/rights
node $S/saves-check.js http://localhost:3199 --out $R/saves          # --resume after an interruption
```

The first signs in as Author, Editor and Admin and tries every screen and API they have no menu item for, other
people's drafts, more rights than they were given, and CVs. What a role may not do is written in the script in
plain words, not taken from `lib/rbac`, so a new module has to be added there. More than two runs in a minute
hit the sign-in limit. The second saves every page as it is, presses Update in every section's form without a
change, adds every section to a draft, and saves a post, an event, the header, the themes, a role and every other
kind of record: whatever is different afterwards is a fault. (`--only pages`, `sections` or `records` for one part.)
On 31 December it found Update emptying two sections of the home page, two months after it began.

`admin-check.js` without `--try-forms` only reads, so it can run on the live admin with a login the user
gives. Its screenshots hold real people's details: delete them afterwards.

## 5. Every fault, everywhere, for good

Note each fault from any step, then finish it completely:

```
node $S/round.js fault $R <high|medium|low> <code|content|decision> "<what>" --where "<page>" [--known]
node $S/round.js fixed $R <number> --also "<where else it was looked for>" --rule "<check or test that catches it now>"
```

`--known` is for something already raised in an earlier round. High: someone loses money, data or privacy,
or can't do what they came for. Medium: it works, but misleads or takes a way round.

- Search the code for the same mistake on every other page, form, drawer and server route, and fix them
  together. On 30 December the name rule reached Careers but not event replies, and the "ask before closing"
  fix reached one drawer when 12 others needed it.
- Give it a rule that runs on every page: in `stranger-check.js` or `admin-check.js` when it can be seen in
  a browser, in `scripts/test-form-rules-contracts.js` for form rules, else in the feature's own suite. Run
  the rule against the old code once: it has to fail there. Then `node --test $S/checks.test.js`.
- When markup changes, check that the rules still find it. The Donate keyboard rule stopped finding the
  cards after one of our own fixes, and passed without testing anything.

## 6. What only a person can do

The payment page, and an iPhone and an Android phone with the browser's data cleared: Donate up to the
payment page, Contact, Careers and the menu. Ask the user. Nothing is ready before these are done.

## 7. The finish line

```
node $S/round.js close $R
```

It refuses while anything on the list is missing, keeps the result in
`.claude/context/pre-submission-rounds.json`, and says READY TO SEND only when

- two full rounds in a row found no new high or medium fault in the code,
- none is open, or fixed but not yet seen on the deployed build,
- a person has done the payment page and both phones.

A new feature between two rounds starts the count again: don't close the next one as the second in a row.
Two clean rounds make a new report from MESCO unlikely, not impossible. Content and decisions don't hold
the count back, but they come back in every report until they're settled: put the "Tell MESCO" list it
prints in the message to them.

Give the user the open points, what wasn't tested, and the verdict in plain words.

## Pitfalls

- Don't accept cookies or close popups before looking. Our browser tests did, and missed two of
  the eleven issues in the 28 December report.
- Playwright's `fill()` skips a field's length limit, so it can't show what a person typing gets. It hid
  Donate turning "+91 98765 43210" into 9198765432. Type key by key, 25 ms apart: with no gap, straight
  after `fill()`, keys go missing that no person would lose.
- A test that passes can be checking the wrong thing. An old Donate test asserted the bug.
- Don't loop over every `npm run test:*`: some load `.env` and reach the hosted database (LEARNINGS.md).
- `.env` holds the hosted database. For anything that writes, use the local copy, never the project folder.
- Take a copy of the demo server's logs soon after MESCO tests: they're kept about 10 days.
