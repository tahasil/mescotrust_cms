---
name: pre-submission-test
description: Test the deployed site the way MESCO's tester will, before sending it to them. Use before submitting, handing over or sending a build to MESCO for review, when asked to "test before submission", "run the stranger check" or "find what MESCO will find", and after fixing a MESCO test report.
argument-hint: "[site address]"
---

Our own suites check that a feature does what we built. MESCO's tester opens the site knowing
nothing about it and reports whatever looks wrong. This does the same, first.

Site to test: `$ARGUMENTS`. If empty, use the demo site, and make sure the build being submitted
is the one deployed there. Never test only on localhost.

## 1. Requirements list

One row per point in the BRD and in every report MESCO has sent (`docs/Client-UAT/`,
`docs/BRD_GAPS_PLAN_29-11-2026.md`, plus any newer file the user has): the point, the page, what
should happen, a screenshot from the deployed site, and Done / Not built / Not tested. "The code
is there" doesn't count as done. In the October round 23 of 64 points were missing requirements,
not bugs, so tell MESCO up front what isn't built.

## 2. Stranger check

From the project folder:

```
node ${CLAUDE_SKILL_DIR}/stranger-check.js <site address> --out <scratch folder> --all
```

`--pages /donate-now,/get-involved/contact-us` checks a few pages, `--sizes phone` one size. The
whole site takes about 15 minutes. It opens every page at phone and desktop size with nothing
dismissed, fills each form with junk, then with ordinary details, and stops everything except GET
inside the browser, so it is safe on the live demo.

Read all of `report.md`, look at every screenshot, then sort each line into fix, ask MESCO, or
fine as it is (with the reason). Known to be fine:

- Zakat already chosen on Donate, and the cookie banner covering the chat button until answered.
- Donate taking Indian mobiles only from new donors ("real details refused" for +971).
- The ₹ box on Donate under "error not announced": the limit is read out while typing, and the
  Amount field carries it after Donate is pressed.
- My Donations under "form went through with junk": the page only asks for something to be typed, the
  server checks it and answers with the message.
- Name on a blog post's comment form under "junk accepted": the browser stops at the junk email first.
  With a real email the name is refused.
- `_id` and image fields sent by the public blog and category APIs.
- A Google Maps error on Contact Us, because the check stops Google's own POST.
- On a local copy, 404s under `/uploads/`: the copy doesn't have every image.

It can't see: the message pop-ups that open from a button, anything after a form is sent, emails,
the payment page, receipts, signed-in pages and the admin panel. Test those by hand on a scratch
copy, or list them as not tested.

## 3. Blind tester

A session that has read this project knows what we fixed and looks for that. So ask the user to
start a new Claude session in an empty folder outside the project, and paste the brief from
`${CLAUDE_SKILL_DIR}/blind-tester-brief.md`. Don't add hints, the fix list or notes about the
code. Compare its report with step 2.

## 4. Every bug, on every page

For each bug from steps 2 and 3, search the code for the same mistake on other pages and in the
matching server route, and fix them together. (The phone rule was once fixed on Donate only,
while nine other forms still took 0000000000.) If the stranger check should have caught it, add
the rule to `stranger-check.js`. If it's a form rule, add it to `scripts/test-form-rules-contracts.js`.

## 5. A real phone

Someone opens the site on an iPhone and an Android phone with the browser's data cleared, and goes
through Donate up to the payment page, Contact, Careers and the menu. Claude can't do this step:
ask the user.

## 6. Send it only when

- steps 2 and 3 were run on the exact build being sent,
- no high or medium issue is open,
- everything not built or not tested is written in the message to MESCO.

Give the user the open points, what was not tested, and a clear "ready" or "not ready".

## Pitfalls

- Don't accept cookies or close popups before looking. Our browser tests did, and missed two of
  the eleven issues in the 28 December report.
- Playwright's `fill()` skips a field's length limit, so it can't show what a person typing gets. It hid
  Donate turning "+91 98765 43210" into 9198765432. Type key by key.
  Leave a gap between keys (25 ms): with none, straight after `fill()`, keys go missing that no person would lose.
- A test that passes can be checking the wrong thing. An old Donate test asserted the bug.
- `.env` holds the hosted database. For anything that writes, use a scratch copy with a local
  database (see LEARNINGS.md), never the project folder.
- Take a copy of the demo server's logs soon after MESCO tests: they're kept about 10 days.
