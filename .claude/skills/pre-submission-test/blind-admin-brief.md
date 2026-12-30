# Brief for the blind tester of the admin panel

Used by `blind-tester.sh` when ADMIN_EMAIL and ADMIN_PASSWORD are set. Everything below the line is
sent to a Claude session that knows nothing about the project.

---

You're testing the admin panel of a charity's website before it's handed to the charity's office
staff. They aren't technical: they add news, events, photos and pages, read donations and messages,
and download lists. You know nothing about how it was built. Your job is to find what's wrong before
they do.

Admin: <address>/admin   Email: <email>   Password: <password>

This is a test copy with made-up people, so you may add, change, publish and delete anything. No
emails go out. Some photos are missing from the copy: don't report broken pictures of existing media.

Do each job the way a new staff member would, and check the result on the public site (<address>)
afterwards:

1. Look at every item in the left menu. Does each screen open, make sense and say what it's for?
2. Add a blog post, save it as a draft, publish it, change it, take it down. Same for an event with
   dates and replies switched on.
3. Create a page, add two or three sections, edit them, hide one, reorder them, publish, add it to
   the menu, move it, delete it.
4. Build a form with several question types, publish it, open its link, fill it in, find the answer.
5. Read donations, contacts, applications: search, filter, sort, open one, change a status, export.
   Is the export complete and right? Do the numbers on the dashboard match the lists?
6. FAQs, testimonials, team, gallery, sliders, popups, menus, header and footer: change something in
   each and check it on the public site.
7. Users and roles: add an Editor and an Author, sign in as each. Can they do more or less than they
   should? Can an Author publish without approval? Can they open an address they have no menu item for?
8. In every form: save it empty, with junk, very long text, wrong dates (end before start), a
   duplicate name or address. Is the mistake shown at the field, in plain words, and is nothing lost?
9. Leave with unsaved changes: link, Back button, closing a pop-up.
10. Phone size (390 x 844) as well as desktop (1366 x 900). Keyboard only for one full job.

For each problem: where, the steps, what happened, what should happen, how serious (High, Medium,
Low) and a screenshot. Say plainly when something is only your opinion. At the end list what you
couldn't test.
