/**
 * Emails after the public forms: Contact, Volunteer, the footer's Feedback and Event Registration.
 *
 * Same layout as the alumni, RSVP and receipt emails. No logo picture: the site's logo address has no
 * domain, so mail apps showed a broken image. Relative imports keep this usable from plain-node tests.
 */

import { renderEmail } from "./alumni.js";

const oneLine = (value) => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

/** To the office. `kind` is "contact", "volunteer" or "feedback". */
export function renderOfficeMessage({ kind = "contact", payload = {}, page = "", orgName = "MESCO Trust" }) {
  const name = oneLine(payload.name);
  const email = oneLine(payload.email);
  const from = name || email || "no name given";
  const [subject, title] = {
    volunteer: [`Volunteer application: ${from}`, "New volunteer application"],
    feedback: [`Website feedback: ${from}`, "Feedback from the website"],
    contact: [`Contact form: ${from}`, "New message from the website"],
  }[kind];
  return renderEmail(subject, {
    orgName,
    title,
    quote: String(payload.message || "").trim(),
    details: [
      ["Name", name],
      ["Email", email],
      ["Phone", oneLine(payload.phone)],
      ["Subject", kind === "feedback" ? "" : oneLine(payload.subject)],
      ["Page", oneLine(page)],
    ],
    note: email
      ? `Reply to this email to answer ${name || "them"}. The message is also in the admin panel, under Inbox.`
      : "They left no email address. The message is also in the admin panel, under Inbox.",
  });
}

/** To the visitor, for Contact and Volunteer. */
export function renderVisitorReply({ kind = "contact", name = "", orgName = "MESCO Trust" }) {
  const volunteer = kind === "volunteer";
  return renderEmail(volunteer ? "We received your volunteer application" : "We received your message", {
    orgName,
    title: volunteer ? "Thank you for offering to volunteer" : "Thank you for writing to us",
    paragraphs: [
      oneLine(name) ? `Dear ${oneLine(name)},` : "Hello,",
      volunteer
        ? `Your application has reached the ${orgName} office. We'll contact you about the next steps.`
        : `Your message has reached the ${orgName} office. We'll get back to you soon.`,
    ],
    note: `You're receiving this email because this address was used on the ${orgName} website.`,
  });
}

/** To the person who registered, and a copy to the office. */
export function renderEventRegistrationEmail({
  forOffice = false, payload = {}, eventTitle = "", eventDate = "", submitted = "", orgName = "MESCO Trust", orgEmail = "", orgPhone = "",
}) {
  const name = oneLine(payload.name);
  const event = oneLine(eventTitle) || "our event";
  const contact = [orgEmail, orgPhone].map(oneLine).filter(Boolean).join(" or ");
  return renderEmail(forOffice ? `Event registration: ${event}, ${name}` : `Registration received: ${event}`, {
    orgName,
    title: forOffice ? "New event registration" : "Registration received",
    paragraphs: forOffice
      ? []
      : [name ? `Dear ${name},` : "Hello,", "We have received your registration. Our team will look at it and contact you with the next steps."],
    details: [
      ["Event", event],
      ["Event date", oneLine(eventDate)],
      ["Name", name],
      ["Email", oneLine(payload.email)],
      ["Phone", oneLine(payload.phone)],
      ["School / Institution", oneLine(payload.school)],
      ["Class / Year", oneLine(payload.classOrYear)],
      ["Sent", submitted],
    ],
    quote: String(payload.message || "").trim(),
    note: forOffice
      ? `Reply to this email to answer ${name || "them"}. It's also in the admin panel, under Inbox > Event registrations.`
      : contact ? `Questions? Contact us: ${contact}.` : `Thank you for your interest in ${orgName}.`,
  });
}
