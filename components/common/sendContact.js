import { submitContact } from "@/app/actions/contact";

/**
 * Sends the Contact and Volunteer forms. A server action that can't be reached (weak signal, or the site
 * was updated while the page was open) throws, and React then replaces the whole page with the error
 * screen, with everything the visitor typed. This way they get a message and keep the form.
 */
export async function sendContact(previous, formData) {
  const failed = {
    error: "Your message couldn't be sent. What you typed is still here: check your connection and try again. If it keeps happening, reload the page.",
  };
  try {
    return (await submitContact(previous, formData)) || failed;
  } catch {
    return failed;
  }
}
