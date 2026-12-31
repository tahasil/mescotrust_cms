"use client";

import { useEffect, useId, useRef, useState } from "react";
import { isValidEmail, hasWords, isValidPersonName, WORDS_ERROR } from "@/lib/formValidation";
import useCheckOnLeave, { showIn } from "@/components/common/useCheckOnLeave";

const MESSAGE_MAX = 2000;

/**
 * "Feedback" link in the footer's bottom bar (BRD: footer feedback option).
 * Opens a small dialog; the message is saved as a Contact message with source
 * "footer-feedback" through /api/public/feedback.
 */
export default function FooterFeedback({ label = "Feedback" }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot, never shown
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [sent, setSent] = useState(false);
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  const close = () => {
    setOpen(false);
    setError("");
    setFieldErrors({});
    if (sent) {
      setSent(false);
      setMessage("");
    }
    openerRef.current?.focus();
  };

  const getErrors = () => {
    const next = {};
    if (!message.trim()) next.message = "Please write your feedback first.";
    else if (message.trim().length < 2) next.message = "Please write a little more.";
    else if (!hasWords(message)) next.message = WORDS_ERROR;
    if (name.trim() && !isValidPersonName(name)) next.name = "Please enter your name without numbers or symbols";
    if (email.trim() && !isValidEmail(email)) {
      next.email = "That email address doesn't look right. Leave it empty if you'd rather not say.";
    }
    return next;
  };

  const checkOnLeave = useCheckOnLeave((field) => getErrors()[field] || "", showIn(setFieldErrors));
  const clearFieldError = (field) => {
    if (fieldErrors[field]) setFieldErrors((previous) => ({ ...previous, [field]: "" }));
  };
  const describedBy = (field) => (fieldErrors[field] ? `${ids}-${field}-error` : undefined);
  const renderFieldError = (field) =>
    fieldErrors[field] ? (
      <p id={`${ids}-${field}-error`} className="footer-feedback-error" role="alert">
        {fieldErrors[field]}
      </p>
    ) : null;

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    const nextErrors = getErrors();
    setFieldErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      event.currentTarget.elements[firstError]?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/public/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message.trim(),
          name: name.trim(),
          email: email.trim(),
          website,
          page: typeof window !== "undefined" ? window.location.pathname : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Sorry, we couldn't send that. Please try again.");
        return;
      }
      setSent(true);
      setName("");
      setEmail("");
    } catch {
      setError("Sorry, we couldn't send that. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="footer-feedback-link"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        {label}
      </button>
      <dialog
        ref={dialogRef}
        className="footer-feedback-dialog"
        aria-labelledby={`${ids}-title`}
        onClose={() => open && close()}
        onClick={(event) => {
          if (event.target === dialogRef.current) close();
        }}
      >
        <div className="footer-feedback-panel">
          <div className="footer-feedback-head">
            <h2 id={`${ids}-title`}>Send us feedback</h2>
            <button type="button" className="footer-feedback-close" onClick={close} aria-label="Close">
              ×
            </button>
          </div>
          {sent ? (
            <div className="footer-feedback-done" role="status">
              <p id={`${ids}-done`}>Thank you. Your feedback has reached the MESCO team.</p>
              <button type="button" className="footer-feedback-submit" onClick={close} autoFocus aria-describedby={`${ids}-done`}>
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={submit} onBlur={checkOnLeave} noValidate>
              <p className="footer-feedback-intro">
                Suggestions, questions or something that didn&apos;t work? Tell us here.
              </p>
              <label htmlFor={`${ids}-message`}>Your feedback</label>
              <textarea
                id={`${ids}-message`}
                name="message"
                rows={5}
                maxLength={MESSAGE_MAX}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  clearFieldError("message");
                }}
                required
                aria-invalid={fieldErrors.message ? "true" : undefined}
                aria-describedby={describedBy("message")}
                disabled={busy}
              />
              {renderFieldError("message")}
              <div className="footer-feedback-row">
                <div>
                  <label htmlFor={`${ids}-name`}>Name (optional)</label>
                  <input
                    id={`${ids}-name`}
                    name="name"
                    value={name}
                    maxLength={120}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearFieldError("name");
                    }}
                    autoComplete="name"
                    aria-invalid={fieldErrors.name ? "true" : undefined}
                    aria-describedby={describedBy("name")}
                    disabled={busy}
                  />
                  {renderFieldError("name")}
                </div>
                <div>
                  <label htmlFor={`${ids}-email`}>Email (optional)</label>
                  <input
                    id={`${ids}-email`}
                    name="email"
                    type="email"
                    value={email}
                    maxLength={200}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    aria-invalid={fieldErrors.email ? "true" : undefined}
                    aria-describedby={describedBy("email")}
                    autoComplete="email"
                    disabled={busy}
                  />
                  {renderFieldError("email")}
                </div>
              </div>
              <p className="footer-feedback-hint">Add your email if you&apos;d like a reply.</p>
              <div className="footer-feedback-trap" aria-hidden="true">
                <label htmlFor={`${ids}-website`}>Website</label>
                <input id={`${ids}-website`} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              {error ? (
                <p className="footer-feedback-error" role="alert">
                  {error}
                </p>
              ) : null}
              {/* Not "disabled" while sending: that would throw the keyboard out of the dialog. */}
              <button type="submit" className="footer-feedback-submit" aria-disabled={busy}>
                {busy ? "Sending…" : "Send feedback"}
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
