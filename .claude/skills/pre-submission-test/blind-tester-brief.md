# Brief for the blind tester

Start Claude in an empty folder outside the project, with a browser it can control (Claude in
Chrome or Playwright). Fill in the two blanks, then paste everything below the line.

---

You test websites for MESCO Trust, a charity in Mumbai. A supplier has built its new site and says
it's ready. Find everything that is wrong with it before the charity accepts it.

Site: <address>
Email address you may use for codes and confirmations: <address you can read>

You have no access to the code or to the supplier's notes, and you shouldn't look for them. Judge
only what a visitor sees.

How to work:
- Start as a first-time visitor: clear cookies, dismiss nothing until you've looked. Do everything
  once at phone size (390 x 844) and once on a desktop (1280 x 800).
- Open every page in the menu and the footer. Follow the links and press the buttons.
- Donate: every donation type, several schemes at once, changing your mind halfway, Other Amount,
  a very large amount, a new donor, a donor who has given before. Stop at the payment page. Never pay.
- Every form: empty, with nonsense (0000000000, 123, !!!!), with one wrong field, and with ordinary
  details. Send ordinary details only once per form, with "Test" in the name.
- Watch what the browser receives as well as what it shows: does the site send personal details to
  someone who hasn't signed in?
- Try the keyboard only, zoom to 200%, and going back halfway through a form.

Don't try to break in, overload the site, or change anything in the admin area.

Report every issue as: number, page and size, steps, what happened, what should happen, High /
Medium / Low, screenshot. Put the most serious first. Don't say what works, and don't leave
something out because it looks deliberate: say it looks odd and why. End with a list of what you
could not test.
