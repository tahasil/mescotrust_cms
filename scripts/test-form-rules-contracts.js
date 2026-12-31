/**
 * Contract tests for the rules shared by the public forms: phone numbers and
 * names, checked on the page and again by the server, and error messages tied
 * to their fields for screen readers. Offline, no database.
 *
 * A form added later has to be listed here too.
 *
 * Run with: npm run test:form-rules
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const {
  cleanMobileInput,
  hasWords,
  isValidIndianMobile,
  isValidLocation,
  isValidName,
  isValidPersonName,
  isValidPhoneNumber,
  isValidRegion,
} = require("../lib/formValidation.js");
const { normalizeProfileMobile } = require("../lib/donations/donorProfile.js");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const PHONE_PAGES = [
  "components/forms/ContactForm.js",
  "components/site/Volunteer/Volunteer.js",
  "components/site/VolunteersFeedback/VolunteersFeedback.js",
  "components/site/CareersUpload/CareersUpload.js",
  "components/site/InternshipUpload/InternshipUpload.js",
  "components/site/EventRegistrationForm/EventRegistrationForm.js",
  "components/site/FormEmbed/FormEmbed.js",
];
const PHONE_SERVER = [
  "app/actions/contact.js", // Contact and Volunteer
  "app/api/public/volunteers-feedback/route.js",
  "app/api/public/careers-upload/route.js",
  "app/api/public/internship-upload/route.js",
  "app/api/public/event-registrations/route.js",
  "app/api/public/event-rsvp/route.js",
  "lib/forms/runtimeValidation.js", // Form Builder forms
  "lib/alumni/alumniRules.js",
];

test("1. real numbers pass, however they are typed", () => {
  for (const ok of [
    "9876543210",
    "98765 43210",
    "+91 98765 43210",
    "+91-9876543210",
    "(+91) 98765 43210",
    "919876543210",
    "09876543210",
    "0091 98765 43210",
    "022 2345 6789",
    "+91 22 2345 6789",
    "+971 50 123 4567",
    "00971501234567",
    "+1 (415) 555-2671",
    "+65 8123 4567",
  ]) {
    assert.ok(isValidPhoneNumber(ok), ok);
  }
});

test("2. made-up numbers don't", () => {
  for (const bad of [
    "",
    "123",
    "!!!!",
    "00000",
    "0000000000",
    "1234567890",
    "01234567890",
    "999999999999",
    "2223456789",
    "971501234567",
    "+91 00000 00000",
    "+91 98765",
    "+0000000000",
    "+1111111111",
    "abc9876543210",
    "98+76543210",
  ]) {
    assert.ok(!isValidPhoneNumber(bad), bad);
  }
});

test("3. every form with a phone field uses the shared rule, on the page and on the server", () => {
  for (const file of [...PHONE_PAGES, ...PHONE_SERVER]) {
    const source = read(file);
    assert.ok(source.includes("isValidPhoneNumber("), `${file} checks the phone number`);
    assert.ok(!/digits\.length >= \d+ && digits\.length <= 15/.test(source), `${file} has no length-only copy`);
  }
});

test("4. names: any script, no digits or symbols, on Careers, Internships and blog comments and by their routes", () => {
  for (const ok of ["Asha Khan", "D'Souza", "D\u2019Souza", "Mohammed K.", "José", "आशा", "فاطمہ خان"]) {
    assert.ok(isValidPersonName(ok), ok);
  }
  for (const bad of ["", "123", "!!!!", "Asha1", "-", "<b>"]) assert.ok(!isValidPersonName(bad), bad);
  for (const file of [
    "components/site/CareersUpload/CareersUpload.js",
    "components/site/InternshipUpload/InternshipUpload.js",
    "app/api/public/careers-upload/route.js",
    "app/api/public/internship-upload/route.js",
    "components/blog/BlogComments.js",
    "app/api/public/blogs/[slug]/comments/route.js",
    "components/events/EventRsvp.js",
    "app/api/public/event-rsvp/route.js",
    "lib/alumni/alumniRules.js",
  ]) {
    assert.ok(read(file).includes("isValidPersonName("), file);
  }
});

test("4. the English-letters rule on Contact, Volunteer, Events and Donate takes the same ordinary names", () => {
  for (const ok of ["Asha Khan", "D'Souza", "D\u2019Souza", "Mohammed K.", "Md. Ali-Khan"]) assert.ok(isValidName(ok), ok);
  for (const bad of ["", "123", "!!!!", "Asha1", "-", "'"]) assert.ok(!isValidName(bad), bad);
  const initiate = read("app/api/payment/initiate/route.js");
  assert.equal((initiate.match(/normName = donorName\(donor\);/g) || []).length, 2, "the payment page gets a plain apostrophe");
});

test("5. states and countries with & or a comma pass, numbers don't", () => {
  for (const ok of ["Maharashtra", "Jammu & Kashmir", "Korea, Republic of", "Congo (DRC)", "Côte d\u2019Ivoire"]) {
    assert.ok(isValidRegion(ok), ok);
  }
  for (const bad of ["123", "!!!!", "Maharashtra 400001"]) assert.ok(!isValidRegion(bad), bad);
});

test("6. a city or area can hold numbers but not be only numbers, on Careers and Internships and their routes", () => {
  for (const ok of ["Mumbai", "Sector 15, Vashi", "Kurla/Sion", "मुंबई"]) assert.ok(isValidLocation(ok), ok);
  for (const bad of ["123", "!!!!", "0000000000", "-"]) assert.ok(!isValidLocation(bad), bad);
  for (const file of [
    "components/site/CareersUpload/CareersUpload.js",
    "components/site/InternshipUpload/InternshipUpload.js",
    "app/api/public/careers-upload/route.js",
    "app/api/public/internship-upload/route.js",
  ]) {
    assert.ok(read(file).includes("isValidLocation("), file);
  }
});

test("7. Donate keeps the right 10 digits when a mobile is typed or filled in with +91", () => {
  // Every key press goes through cleanMobileInput, so replay it one key at a time.
  const type = (text) => [...text].reduce((value, key) => cleanMobileInput(value + key), "");
  for (const text of ["+91 98765 43210", "+919876543210", "919876543210", "09876543210", "0091 98765 43210", "9876543210"]) {
    assert.equal(type(text), "9876543210", `typed ${text}`);
    assert.equal(cleanMobileInput(text), "9876543210", `pasted ${text}`);
    assert.equal(normalizeProfileMobile(text), "9876543210", `sent ${text}`);
  }
  assert.equal(type("9198765432"), "9198765432", "a number that really starts with 91 stays");
  assert.equal(type("0000000000"), "0000000000", "junk stays as typed, for the message to point at");
  // None of these may be cut down to 10 digits that look like a real number.
  for (const wrong of ["91987654321", "+971 50 123 4567", "98765432109", "+44 7911 123456"]) {
    assert.ok(!isValidIndianMobile(type(wrong)), `typed ${wrong} became ${type(wrong)}`);
    assert.ok(!isValidIndianMobile(cleanMobileInput(wrong)), `pasted ${wrong}`);
    assert.ok(!isValidIndianMobile(normalizeProfileMobile(wrong)), `sent ${wrong}`);
  }
  const donateNow = read("components/site/DonateNow/DonateNow.js");
  assert.equal((donateNow.match(/maxLength=\{(key === "mobile" \? )?MOBILE_TYPED_LENGTH/g) || []).length, 2, "both mobile fields have room for +91");
  const initiate = read("app/api/payment/initiate/route.js");
  assert.equal((initiate.match(/normMobile = normalizeProfileMobile\(donor\?\.mobile\);/g) || []).length, 2);
});

test("8. alumni sign-in and reply buttons say what's missing instead of being greyed out", () => {
  const account = read("components/alumni/AlumniAccountClient.js");
  assert.ok(!/disabled=\{busy \|\| (!email|code\.length)/.test(account));
  assert.ok(account.includes('"Enter your email address first."') && account.includes('"Enter the 6-digit code from the email."'));
  assert.ok(!/disabled=\{busy \|\| body/.test(read("components/alumni/AlumniPostView.js")));
});

test("9. every error message is tied to its field and announced", () => {
  const forms = {
    "components/forms/ContactForm.js": 5,
    "components/site/Volunteer/Volunteer.js": 9,
    "components/site/VolunteersFeedback/VolunteersFeedback.js": 4,
    "components/site/EventRegistrationForm/EventRegistrationForm.js": 7,
    "components/blog/BlogComments.js": 3,
  };
  for (const [file, fields] of Object.entries(forms)) {
    const source = read(file);
    const count = (pattern) => (source.match(pattern) || []).length;
    assert.equal(count(/aria-invalid=\{/g), fields, `${file} aria-invalid`);
    assert.equal(count(/aria-describedby=\{/g), fields, `${file} aria-describedby`);
    assert.ok(count(/role="alert"/g) >= fields, `${file} role="alert"`);
  }
});

test("10. every public form checks a field when it's left, not only after the button is pressed", () => {
  const CHECKED_ON_LEAVE = [
    "components/forms/ContactForm.js",
    "components/site/Volunteer/Volunteer.js",
    "components/site/VolunteersFeedback/VolunteersFeedback.js",
    "components/site/EventRegistrationForm/EventRegistrationForm.js",
    "components/site/Subscribe/Subscribe.js",
    "components/site/DonateNow/DonateNow.js",
    "components/events/EventRsvp.js",
    "components/blog/BlogComments.js",
    "components/appearance/FooterFeedback.js",
    "components/donations/DonationHistoryClient.js",
    "components/donations/DonorDetailsForm.js",
    "components/alumni/AlumniAccountClient.js",
  ];
  for (const file of CHECKED_ON_LEAVE) {
    const source = read(file);
    assert.match(source, /onBlur=\{checkOnLeave\}/, `${file} should check fields on leaving them`);
    // Without noValidate the browser shows its own pop-up and stops at the first mistake.
    for (const form of source.match(/<(?:form|FeedbackForm)\b[^>]*onSubmit[^]*?>/g) || []) {
      assert.match(form, /noValidate/, `${file}: ${form.slice(0, 80)}`);
    }
  }
  for (const file of [
    "components/site/CareersUpload/CareersUpload.js",
    "components/site/InternshipUpload/InternshipUpload.js",
    "components/site/LeaveusamessageModal/LeaveusamessageModal.js",
    "components/site/FormEmbed/FormEmbed.js",
  ]) {
    assert.match(read(file), /\{\.\.\.antdCheckOnLeave\(form\)\}/, `${file} should check fields on leaving them`);
  }
});

test("11. My details refuses a name with numbers, like Donate", () => {
  const { normalizeProfileInput } = require("../lib/donations/donorProfile.js");
  assert.ok(normalizeProfileInput({ name: "J0hn 99", mobile: "9876543210" }).errors.name);
  assert.strictEqual(normalizeProfileInput({ name: "Asha D\u2019Souza", mobile: "9876543210" }).errors.name, undefined);
});

test("12. pressing the button with mistakes left goes to the first one", () => {
  const hook = read("components/common/useCheckOnLeave.js");
  assert.match(hook, /addEventListener\("submit", onSubmit, true\)/);
  assert.match(hook, /querySelector\('\[aria-invalid="true"\]'\)/);
  assert.match(hook.slice(hook.indexOf("export function antdCheckOnLeave")), /listen\(\);/, "antd forms too");
  const donate = read("components/site/DonateNow/DonateNow.js");
  const reveal = donate.slice(donate.indexOf("const revealFirstError"), donate.indexOf("const handleSubmit"));
  assert.match(reveal, /field\?\.focus\(/, "Donate checks itself without a form submit, so it moves the focus itself");
});

test("13. a text field takes any script and dates, but not only symbols, on every form and by its route", () => {
  for (const ok of ["Immediately", "12/01/2027", "B.Com", "मदद चाहिए", "ok"]) assert.ok(hasWords(ok), ok);
  for (const bad of ["!!!!", "...", "- -", "", "???"]) assert.ok(!hasWords(bad), bad);
  for (const file of [
    "components/forms/ContactForm.js",
    "components/site/Volunteer/Volunteer.js",
    "components/site/VolunteersFeedback/VolunteersFeedback.js",
    "components/site/EventRegistrationForm/EventRegistrationForm.js",
    "components/blog/BlogComments.js",
    "components/appearance/FooterFeedback.js",
    "app/actions/contact.js",
    "app/api/public/feedback/route.js",
    "app/api/public/volunteers-feedback/route.js",
    "app/api/public/careers-upload/route.js",
    "app/api/public/internship-upload/route.js",
    "app/api/public/blogs/[slug]/comments/route.js",
    "lib/alumni/alumniRules.js",
  ]) {
    assert.match(read(file), /!hasWords\(/, file);
  }
  for (const [file, fields] of [
    ["components/site/CareersUpload/CareersUpload.js", ["customPosition", "qualification", "coverLetter"]],
    ["components/site/InternshipUpload/InternshipUpload.js", ["customRole", "skills", "startDate", "statement"]],
    ["components/site/LeaveusamessageModal/LeaveusamessageModal.js", ["message"]],
  ]) {
    for (const field of fields) assert.match(read(file), new RegExp(`name="${field}"[^>]*?rules=\\{\\[[^\\]]*?wordsRule\\b`), `${file}: ${field}`);
    // Every box to type in has a rule: a field added later, or missed as "skills" was, fails here.
    const boxes = [...read(file).matchAll(/<Form\.Item\b((?:(?!<\/Form\.Item>)[\s\S])*?)<(?:Input|Input\.TextArea|TextArea)\b/g)].map((m) => m[1]);
    for (const box of boxes.filter((b) => /name="/.test(b))) assert.match(box, /rules=\{/, `${file}: ${box.match(/name="(\w+)"/)[1]}`);
  }
  // Volunteer's optional fields, field by field.
  const volunteer = read("components/site/Volunteer/Volunteer.js");
  const getErrors = volunteer.slice(volunteer.indexOf("const getErrors = (formData) => {"), volunteer.indexOf("const checkOnLeave"));
  const names = [...new Set([...getErrors.matchAll(/\berror[A-Z]\w+/g)].map((m) => m[0]))];
  const rules = require("../lib/formValidation.js");
  const helpers = ["normalizeText", "isValidName", "isValidEmail", "isValidPhoneNumber", "isValidAge", "hasMinText", "hasWords", "WORDS_ERROR"];
  const check = new Function(...names, "MINIMUM_AGE", ...helpers, `${getErrors}; return getErrors;`)(...names, 18, ...helpers.map((h) => rules[h]));
  const answers = { name: "Asha Rao", email: "a@example.com", phone: "9876543210", age: "30", availability: "10", motivation: "I want to help" };
  const wrong = (more) => Object.keys(check(new Map(Object.entries({ ...answers, ...more }))));
  assert.deepStrictEqual(wrong({}), []);
  assert.deepStrictEqual(wrong({ education: "B.Com", occupation: "Teacher", experience: "2 years" }), []);
  assert.deepStrictEqual(wrong({ education: "!!!!", occupation: "...", experience: "???" }), ["education", "occupation", "experience"]);
});

test("14. footer feedback and the message pop-up refuse a name like '123', and a month has at most 744 volunteer hours", () => {
  for (const file of ["components/appearance/FooterFeedback.js", "app/api/public/feedback/route.js", "components/site/LeaveusamessageModal/LeaveusamessageModal.js"]) {
    assert.match(read(file), /isValidPersonName\((name|value)\)/, file);
  }
  assert.match(read("components/site/Volunteer/Volunteer.js"), /availabilityVal >= 1 && availabilityVal <= 744/);
});

test("15. a Contact or Volunteer message that can't be sent leaves the form as it is", async () => {
  // A server action used directly throws on a lost connection, and the whole page becomes the error screen.
  const walk = (folder) => fs.readdirSync(path.join(root, folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => path.join(folder, f));
  const direct = [...walk("components"), ...walk("app")].filter((file) => /from "@\/app\/actions\//.test(read(file)));
  assert.deepStrictEqual(direct, ["components/common/sendContact.js"]);
  const source = read("components/common/sendContact.js").replace(/import .*\n/, "").replace("export async function", "return async function");
  const send = (submitContact) => new Function("submitContact", source)(submitContact)(null, {});
  assert.match((await send(async () => { throw new TypeError("Failed to fetch"); })).error, /still here/);
  assert.match((await send(async () => undefined)).error, /still here/);
  assert.deepStrictEqual(await send(async () => ({ success: true })), { success: true });
});
