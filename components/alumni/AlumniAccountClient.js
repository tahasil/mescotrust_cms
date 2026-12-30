"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  JOB_WORK_TYPES,
  LIMITS,
  POST_TYPE_LABELS,
  PROFILE_STATUS_LABELS,
  normalizePostInput,
  normalizeProfileInput,
} from "@/lib/alumni/alumniRules";
import InnerPageHero from "@/components/site/InnerPageHero/InnerPageHero";
import { PageContainer } from "@/styles/Theme";
import { isValidEmail } from "@/lib/formValidation";
import useCheckOnLeave, { showIn } from "@/components/common/useCheckOnLeave";
import { AlumniStyles, Avatar, Field, Notice } from "./AlumniUi";
import { alumniFetch, formatDay, postHref, profileHref } from "./alumniClient";

/**
 * /alumni/account (UAT3 T3-14): sign in with an emailed code, join, edit the
 * profile and photo, write posts, and see their status.
 */

const EMPTY_PROFILE = {
  fullName: "",
  institution: "",
  batchYear: "",
  course: "",
  country: "India",
  city: "",
  profession: "",
  jobTitle: "",
  organisation: "",
  bio: "",
  linkedinUrl: "",
  phone: "",
  showInDirectory: true,
  showEmailToMembers: false,
  consent: false,
};

const EMPTY_POST = {
  type: "",
  title: "",
  body: "",
  job: { organisation: "", location: "", workType: "full_time", applyUrl: "", applyEmail: "", closesAt: "" },
  meetup: { startsAt: "", isOnline: false, city: "", venue: "", joinUrl: "" },
};

const STATUS_TONE = { pending: "warn", approved: "good", rejected: "bad", archived: "muted" };
const POST_STATUS_TONE = { pending: "warn", published: "good", rejected: "bad", hidden: "muted" };

function safeNext(value) {
  const next = String(value || "");
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "";
}

/**
 * Moves to the first field the server flagged. Runs after the next paint:
 * the fields are still disabled from the save in progress when the response
 * arrives, and a disabled field can't take focus.
 */
function focusFirstError(formRef, fieldErrors) {
  const first = Object.keys(fieldErrors || {})[0];
  if (!first) return;
  setTimeout(() => {
    const el = formRef.current?.querySelector(`[name="${CSS.escape(first)}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 60);
}

/** One line under the form: the field messages already say what's wrong. */
function formErrorText(res) {
  const count = Object.keys(res.fieldErrors || {}).length;
  if (count > 1) return `${count} details need fixing. They're marked above.`;
  if (count === 1) return "One detail needs fixing. It's marked above.";
  return res.error;
}

// ---------------------------------------------------------------------------
// Sign in
// ---------------------------------------------------------------------------

function SignIn({ registrationOpen, onSignedIn }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const emailRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // One field per step: leaving it empty says nothing until the button is pressed.
  const checkOnLeave = useCheckOnLeave(
    (name) => {
      if (name === "email") {
        if (!email.trim()) return undefined;
        return isValidEmail(email) ? "" : "Enter a valid email address.";
      }
      return code && code.length !== 6 ? "Enter the 6-digit code from the email." : undefined;
    },
    (_name, message) => setError(message),
  );

  const requestCode = async (event) => {
    event?.preventDefault();
    if (!isValidEmail(email)) {
      setError(email.trim() ? "Enter a valid email address." : "Enter your email address first.");
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    const res = await alumniFetch("auth/request-otp", { method: "POST", body: { email } });
    setBusy(false);
    if (!res.ok || !res.data?.ok) {
      setError(res.error || res.data?.message || "We couldn't send a code.");
      return;
    }
    setChallenge({ id: res.data.challengeId, message: res.data.message });
    setResendIn(Number(res.data.resendAfterSeconds) || 60);
    setCode("");
    setTimeout(() => codeRef.current?.focus(), 50);
  };

  const verify = async (event) => {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Enter the 6-digit code from the email.");
      codeRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    const res = await alumniFetch("auth/verify-otp", { method: "POST", body: { challengeId: challenge.id, code } });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSignedIn(res.data);
  };

  return (
    <div className="fable-card" style={{ padding: "clamp(22px,3vw,40px)", width: "100%", maxWidth: 520 }}>
      {!challenge ? (
        <form onSubmit={requestCode} onBlur={checkOnLeave} noValidate>
          <h2 className="al-h2" style={{ marginBottom: 14 }}>Sign in or join</h2>
          <p className="al-hint" style={{ fontSize: 15, marginBottom: 20 }}>
            Enter your email and we&apos;ll send you a 6-digit code. No password needed.
            {registrationOpen ? " New here? The same code lets you create your alumni profile." : ""}
          </p>
          <Field label="Email address" htmlFor="al-email" error={error}>
            <input
              id="al-email"
              ref={emailRef}
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError("");
              }}
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? "al-email-error" : undefined}
            />
          </Field>
          <div className="al-actions" style={{ marginTop: 20 }}>
            <button type="submit" className="fable-button" disabled={busy}>
              {busy ? "Sending…" : "Email me a code"}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={verify} onBlur={checkOnLeave} noValidate>
          <h2 className="al-h2" style={{ marginBottom: 14 }}>Check your email</h2>
          <p className="al-hint" style={{ fontSize: 15, marginBottom: 20 }} aria-live="polite">
            {challenge.message}
          </p>
          <Field label="6-digit code" htmlFor="al-code" error={error}>
            <input
              id="al-code"
              ref={codeRef}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                if (error) setError("");
              }}
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? "al-code-error" : undefined}
              style={{ letterSpacing: "0.4em", fontSize: 20 }}
            />
          </Field>
          <div className="al-actions" style={{ marginTop: 20 }}>
            <button type="submit" className="fable-button" disabled={busy}>
              {busy ? "Checking…" : "Sign in"}
            </button>
            <button type="button" className="al-link-button" disabled={busy || resendIn > 0} onClick={requestCode}>
              {resendIn > 0 ? `Send a new code in ${resendIn}s` : "Send a new code"}
            </button>
            <button
              type="button"
              className="al-link-button"
              onClick={() => {
                setChallenge(null);
                setError("");
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Profile form
// ---------------------------------------------------------------------------

function ProfileForm({ initial, settings, isNew, disabled, onSaved }) {
  const [values, setValues] = useState(() => ({ ...EMPTY_PROFILE, ...initial, consent: !isNew }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  const years = useMemo(() => {
    const list = [];
    for (let year = settings.maxBatchYear; year >= settings.minBatchYear; year -= 1) list.push(year);
    return list;
  }, [settings.maxBatchYear, settings.minBatchYear]);

  const set = (name) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [name]: value }));
    setSaved("");
    if (fieldErrors[name]) setFieldErrors((current) => ({ ...current, [name]: "" }));
  };

  // The same rules the server uses.
  const checkOnLeave = useCheckOnLeave(
    (name) => normalizeProfileInput(values, settings).errors[name] || "",
    showIn(setFieldErrors),
  );

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    const res = await alumniFetch("me", {
      method: "PUT",
      body: { ...values, batchYear: Number(values.batchYear) || null },
    });
    setBusy(false);
    if (!res.ok) {
      setError(formErrorText(res));
      setFieldErrors(res.fieldErrors || {});
      focusFirstError(formRef, res.fieldErrors);
      return;
    }
    setFieldErrors({});
    setSaved(res.data.message || "Saved.");
    onSaved(res.data.profile);
  };

  const fieldProps = (name) => ({
    id: `al-${name}`,
    name,
    value: values[name] ?? "",
    onChange: set(name),
    disabled: disabled || busy,
    "aria-invalid": fieldErrors[name] ? "true" : undefined,
    "aria-describedby": fieldErrors[name] ? `al-${name}-error` : undefined,
  });
  const err = (name) => fieldErrors[name] || "";

  return (
    <form ref={formRef} onSubmit={submit} onBlur={checkOnLeave} noValidate>
      <div className="al-form">
        <Field label="Full name" htmlFor="al-fullName" error={err("fullName")}>
          <input {...fieldProps("fullName")} autoComplete="name" maxLength={LIMITS.fullName} aria-required="true" />
        </Field>
        <Field label="School, college or programme" htmlFor="al-institution" error={err("institution")}>
          {settings.institutions?.length ? (
            <select {...fieldProps("institution")} aria-required="true">
              <option value="">Choose one</option>
              {settings.institutions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          ) : (
            <input {...fieldProps("institution")} maxLength={LIMITS.institution} aria-required="true" />
          )}
        </Field>
        <Field label="Year you finished (batch)" htmlFor="al-batchYear" error={err("batchYear")} hint="Still studying? Choose the year you expect to finish.">
          <select {...fieldProps("batchYear")} aria-required="true">
            <option value="">Choose a year</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Course or class (optional)" htmlFor="al-course" error={err("course")}>
          <input {...fieldProps("course")} maxLength={LIMITS.course} placeholder="e.g. B.Sc. Nursing, Class X" />
        </Field>
        <Field label="Country" htmlFor="al-country" error={err("country")}>
          <select {...fieldProps("country")} autoComplete="country-name" aria-required="true">
            <option value="">Choose a country</option>
            {settings.countries.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </Field>
        <Field label="City (optional)" htmlFor="al-city" error={err("city")}>
          <input {...fieldProps("city")} autoComplete="address-level2" maxLength={LIMITS.city} />
        </Field>
        <Field label="Field of work" htmlFor="al-profession" error={err("profession")}>
          <select {...fieldProps("profession")} aria-required="true">
            <option value="">Choose one</option>
            {settings.professions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Job title (optional)" htmlFor="al-jobTitle" error={err("jobTitle")}>
          <input {...fieldProps("jobTitle")} autoComplete="organization-title" maxLength={LIMITS.jobTitle} />
        </Field>
        <Field label="Organisation (optional)" htmlFor="al-organisation" error={err("organisation")}>
          <input {...fieldProps("organisation")} autoComplete="organization" maxLength={LIMITS.organisation} />
        </Field>
        <Field label="LinkedIn (optional)" htmlFor="al-linkedinUrl" error={err("linkedinUrl")}>
          <input {...fieldProps("linkedinUrl")} type="url" inputMode="url" maxLength={LIMITS.url} placeholder="linkedin.com/in/your-name" />
        </Field>
        <Field
          label="A few words about you (optional)"
          htmlFor="al-bio"
          error={err("bio")}
          hint={`${String(values.bio || "").length} / ${LIMITS.bio}`}
          wide
        >
          <textarea {...fieldProps("bio")} rows={4} maxLength={LIMITS.bio} />
        </Field>
        <Field
          label="Phone (optional, only MESCO sees it)"
          htmlFor="al-phone"
          error={err("phone")}
        >
          <input {...fieldProps("phone")} type="tel" autoComplete="tel" maxLength={LIMITS.phone} />
        </Field>
        <div className="is-wide" style={{ display: "grid", gap: 12 }}>
          <label className="al-check">
            <input type="checkbox" name="showInDirectory" checked={values.showInDirectory} onChange={set("showInDirectory")} disabled={disabled || busy} />
            <span>Show my profile in the alumni directory</span>
          </label>
          <label className="al-check">
            <input type="checkbox" name="showEmailToMembers" checked={values.showEmailToMembers} onChange={set("showEmailToMembers")} disabled={disabled || busy} />
            <span>Let signed-in alumni see my email address so they can contact me</span>
          </label>
          <label className="al-check">
            <input
              type="checkbox"
              name="consent"
              checked={values.consent}
              onChange={set("consent")}
              disabled={disabled || busy}
              aria-invalid={fieldErrors.consent ? "true" : undefined}
              aria-describedby={fieldErrors.consent ? "al-consent-error" : undefined}
            />
            <span>
              I agree that MESCO Trust may keep these details and show my name, photo, batch, work and city to
              visitors of the alumni network. My phone number is never shown.
            </span>
          </label>
          {fieldErrors.consent ? <p id="al-consent-error" className="al-error" role="alert">{fieldErrors.consent}</p> : null}
        </div>
      </div>
      {error ? (
        <p className="al-error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="al-hint" role="status" style={{ marginTop: 16, color: "#1d6b3a", fontWeight: 600 }}>
          {saved}
        </p>
      ) : null}
      {!disabled ? (
        <div className="al-actions" style={{ marginTop: 20 }}>
          <button type="submit" className="fable-button" disabled={busy}>
            {busy ? "Saving…" : isNew ? "Send my details" : "Save changes"}
          </button>
        </div>
      ) : null}
    </form>
  );
}

function PhotoEditor({ profile, disabled, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("The photo is larger than 5 MB. Please choose a smaller one.");
      return;
    }
    const formData = new FormData();
    formData.append("photo", file);
    setBusy(true);
    setError("");
    const res = await alumniFetch("me/photo", { method: "POST", formData });
    setBusy(false);
    if (!res.ok) setError(res.error);
    else onSaved(res.data.profile);
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    const res = await alumniFetch("me/photo", { method: "DELETE" });
    setBusy(false);
    if (!res.ok) setError(res.error);
    else onSaved(res.data.profile);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <Avatar name={profile.fullName} photoUrl={profile.photoUrl} size={96} />
      <div style={{ display: "grid", gap: 8 }}>
        <div className="al-actions">
          <button type="button" className="fable-button al-button-ghost" disabled={busy || disabled} onClick={() => inputRef.current?.click()}>
            {busy ? "Uploading…" : profile.photoUrl ? "Change photo" : "Add a photo"}
          </button>
          {profile.photoUrl ? (
            <button type="button" className="al-link-button" disabled={busy || disabled} onClick={remove}>
              Remove photo
            </button>
          ) : null}
        </div>
        <p className="al-hint">JPG, PNG or WebP, up to 5 MB. We crop it to a square.</p>
        {error ? <p className="al-error" role="alert">{error}</p> : null}
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden onChange={upload} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

function ComposePost({ types, initialType, needsApproval, onPosted }) {
  const [values, setValues] = useState(() => ({ ...EMPTY_POST, type: types.includes(initialType) ? initialType : types[0] || "" }));
  const [image, setImage] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const imageRef = useRef(null);

  const clearErrors = (...names) => {
    if (names.some((name) => fieldErrors[name])) {
      setFieldErrors((current) => ({ ...current, ...Object.fromEntries(names.map((name) => [name, ""])) }));
    }
  };
  const setTop = (name) => (event) => {
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setDone("");
    clearErrors(name);
  };
  const setNested = (group, name) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [group]: { ...current[group], [name]: value } }));
    setDone("");
    // A job needs a link or an email, so filling in either settles the other.
    clearErrors(`${group}.${name}`, ...(name === "applyUrl" || name === "applyEmail" ? ["job.applyUrl"] : []));
  };

  // The same rules the server uses. "Add a link or an email" waits for the
  // button: whoever leaves the link empty may be about to add the email.
  const checkOnLeave = useCheckOnLeave((name) => {
    if (name === "job.applyUrl" && !values.job.applyUrl.trim()) return undefined;
    return normalizePostInput(values, { allowedTypes: types }).errors[name] || "";
  }, showIn(setFieldErrors));

  const err = (name) => fieldErrors[name] || "";

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      type: values.type,
      title: values.title,
      body: values.body,
      ...(values.type === "job" ? { job: values.job } : {}),
      ...(values.type === "meetup"
        ? { meetup: { ...values.meetup, startsAt: values.meetup.startsAt ? new Date(values.meetup.startsAt).toISOString() : "" } }
        : {}),
    };
    let res;
    if (image) {
      const formData = new FormData();
      formData.append("data", JSON.stringify(payload));
      formData.append("image", image);
      res = await alumniFetch("posts", { method: "POST", formData });
    } else {
      res = await alumniFetch("posts", { method: "POST", body: payload });
    }
    setBusy(false);
    if (!res.ok) {
      setError(formErrorText(res));
      setFieldErrors(res.fieldErrors || {});
      focusFirstError(formRef, res.fieldErrors);
      return;
    }
    setFieldErrors({});
    setDone(res.data.message || "Thank you.");
    setValues({ ...EMPTY_POST, type: values.type });
    setImage(null);
    onPosted(res.data.post);
  };

  if (!types.length) return <p className="al-hint">Members can't add posts at the moment.</p>;

  return (
    <form ref={formRef} onSubmit={submit} onBlur={checkOnLeave} noValidate>
      <div className="al-form">
        <Field label="What are you posting?" htmlFor="al-post-type" error={err("type")}>
          <select id="al-post-type" name="type" value={values.type} onChange={setTop("type")} disabled={busy}>
            {types.map((type) => (
              <option key={type} value={type}>
                {type === "job" ? "A job opening" : type === "story" ? "A story to share" : type === "meetup" ? "A meetup" : "A community post"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title" htmlFor="al-post-title" error={err("title")}>
          <input id="al-post-title" name="title" value={values.title} onChange={setTop("title")} maxLength={LIMITS.postTitle} disabled={busy} />
        </Field>

        {values.type === "job" ? (
          <>
            <Field label="Organisation" htmlFor="al-job-org" error={err("job.organisation")}>
              <input id="al-job-org" name="job.organisation" value={values.job.organisation} onChange={setNested("job", "organisation")} maxLength={LIMITS.organisation} disabled={busy} />
            </Field>
            <Field label="Location (optional)" htmlFor="al-job-location" error={err("job.location")}>
              <input id="al-job-location" name="job.location" value={values.job.location} onChange={setNested("job", "location")} maxLength={LIMITS.location} placeholder="e.g. Hyderabad, or Remote" disabled={busy} />
            </Field>
            <Field label="Type of work" htmlFor="al-job-type">
              <select id="al-job-type" name="job.workType" value={values.job.workType} onChange={setNested("job", "workType")} disabled={busy}>
                {JOB_WORK_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Last date to apply (optional)" htmlFor="al-job-closes" error={err("job.closesAt")}>
              <input id="al-job-closes" name="job.closesAt" type="date" value={values.job.closesAt} onChange={setNested("job", "closesAt")} disabled={busy} />
            </Field>
            <Field label="Link to apply" htmlFor="al-job-url" error={err("job.applyUrl")} hint="A link, an email, or both.">
              <input id="al-job-url" name="job.applyUrl" type="url" inputMode="url" value={values.job.applyUrl} onChange={setNested("job", "applyUrl")} maxLength={LIMITS.url} placeholder="https://" disabled={busy} />
            </Field>
            <Field label="Email to apply" htmlFor="al-job-email" error={err("job.applyEmail")}>
              <input id="al-job-email" name="job.applyEmail" type="email" inputMode="email" value={values.job.applyEmail} onChange={setNested("job", "applyEmail")} disabled={busy} />
            </Field>
          </>
        ) : null}

        {values.type === "meetup" ? (
          <>
            <Field label="Date and time" htmlFor="al-meet-when" error={err("meetup.startsAt")}>
              <input id="al-meet-when" name="meetup.startsAt" type="datetime-local" value={values.meetup.startsAt} onChange={setNested("meetup", "startsAt")} disabled={busy} />
            </Field>
            <div className="fable-field" style={{ justifyContent: "flex-end" }}>
              <label className="al-check">
                <input type="checkbox" name="meetup.isOnline" checked={values.meetup.isOnline} onChange={setNested("meetup", "isOnline")} disabled={busy} />
                <span>This meetup is online</span>
              </label>
            </div>
            <Field label={values.meetup.isOnline ? "City (optional)" : "City"} htmlFor="al-meet-city" error={err("meetup.city")}>
              <input id="al-meet-city" name="meetup.city" value={values.meetup.city} onChange={setNested("meetup", "city")} maxLength={LIMITS.city} disabled={busy} />
            </Field>
            <Field label="Venue (optional)" htmlFor="al-meet-venue" error={err("meetup.venue")}>
              <input id="al-meet-venue" name="meetup.venue" value={values.meetup.venue} onChange={setNested("meetup", "venue")} maxLength={LIMITS.venue} disabled={busy} />
            </Field>
            <Field label="Joining or sign-up link (optional)" htmlFor="al-meet-url" error={err("meetup.joinUrl")} wide>
              <input id="al-meet-url" name="meetup.joinUrl" type="url" inputMode="url" value={values.meetup.joinUrl} onChange={setNested("meetup", "joinUrl")} maxLength={LIMITS.url} placeholder="https://" disabled={busy} />
            </Field>
          </>
        ) : null}

        <Field
          label={values.type === "job" ? "About the role" : values.type === "meetup" ? "Details" : "Your post"}
          htmlFor="al-post-body"
          error={err("body")}
          hint={`${values.body.length} / ${LIMITS.postBody}`}
          wide
        >
          <textarea id="al-post-body" name="body" rows={7} value={values.body} onChange={setTop("body")} maxLength={LIMITS.postBody} disabled={busy} />
        </Field>

        {values.type === "story" || values.type === "community" ? (
          <div className="fable-field is-wide">
            <label htmlFor="al-post-image">Photo (optional)</label>
            <div className="al-actions">
              <button type="button" className="fable-button al-button-ghost" onClick={() => imageRef.current?.click()} disabled={busy}>
                {image ? "Change photo" : "Add a photo"}
              </button>
              {image ? (
                <>
                  <span className="al-hint">{image.name}</span>
                  <button type="button" className="al-link-button" onClick={() => setImage(null)} disabled={busy}>
                    Remove
                  </button>
                </>
              ) : null}
            </div>
            <input
              id="al-post-image"
              ref={imageRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                event.target.value = "";
                if (file && file.size > 5 * 1024 * 1024) {
                  setError("The photo is larger than 5 MB. Please choose a smaller one.");
                  return;
                }
                setImage(file);
              }}
            />
          </div>
        ) : null}
      </div>
      {error ? (
        <p className="al-error" role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}
      {done ? (
        <p className="al-hint" role="status" style={{ marginTop: 16, color: "#1d6b3a", fontWeight: 600 }}>
          {done}
        </p>
      ) : null}
      <div className="al-actions" style={{ marginTop: 20 }}>
        <button type="submit" className="fable-button" disabled={busy}>
          {busy ? "Sending…" : needsApproval ? "Send for approval" : "Publish"}
        </button>
      </div>
    </form>
  );
}

function MyPosts({ refreshKey }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    alumniFetch("me/posts").then((res) => {
      if (alive) setItems(res.ok ? res.data.items || [] : []);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (items === null) return <p className="al-hint">Loading your posts…</p>;
  if (!items.length) return <p className="al-hint">You haven&apos;t posted anything yet.</p>;
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
      {items.map((post) => (
        <li key={post.id} className="fable-card" style={{ padding: "14px 18px", display: "grid", gap: 6 }}>
          <div className="al-actions" style={{ justifyContent: "space-between" }}>
            <Link href={postHref(post.id)} prefetch={false} style={{ fontWeight: 600, color: "var(--fable-ink)" }}>
              {post.title}
            </Link>
            <span className={`al-chip is-${POST_STATUS_TONE[post.status] || "muted"}`}>{post.statusLabel}</span>
          </div>
          <span className="al-hint">
            {POST_TYPE_LABELS[post.type]} · {formatDay(post.createdAt)}
            {post.replyCount ? ` · ${post.replyCount} ${post.replyCount === 1 ? "reply" : "replies"}` : ""}
          </span>
          {post.rejectionReason ? <span className="al-hint">Reason: {post.rejectionReason}</span> : null}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function Section({ id, title, children }) {
  return (
    <section id={id} role="tabpanel" className="fable-card" style={{ padding: "clamp(22px,3vw,40px)", scrollMarginTop: "calc(var(--appearance-header-offset, 90px) + 16px)" }}>
      <h2 className="al-h2" style={{ marginBottom: 14 }}>{title}</h2>
      {children}
    </section>
  );
}

const TABS = [
  { key: "profile", label: "My profile" },
  { key: "write", label: "Write a post", membersOnly: true },
  { key: "posts", label: "My posts" },
];

export default function AlumniAccountClient() {
  const searchParams = useSearchParams();
  const composeType = String(searchParams?.get("compose") || "");
  const next = safeNext(searchParams?.get("next"));
  const [state, setState] = useState({ loading: true, error: "", data: null });
  const [postsKey, setPostsKey] = useState(0);
  const [formKey, setFormKey] = useState(0);
  const [tab, setTab] = useState(composeType ? "write" : "profile");

  const load = useCallback(async () => {
    const res = await alumniFetch("me");
    setState({ loading: false, error: res.ok ? "" : res.error, data: res.ok ? res.data : null });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const signOut = async () => {
    await alumniFetch("auth/session", { method: "DELETE" });
    setState({ loading: true, error: "", data: null });
    setTab("profile");
    load();
  };

  const updateProfile = (profile) => {
    setState((current) => ({ ...current, data: { ...current.data, profile } }));
  };

  const data = state.data;
  const settings = data?.settings;
  const profile = data?.profile;
  const isMember = profile?.status === "approved";
  const tabs = TABS.filter((item) => !item.membersOnly || isMember);
  const activeTab = tabs.some((item) => item.key === tab) ? tab : "profile";

  const heroDescription = !data?.signedIn
    ? "Sign in with your email to find classmates, share openings and meetups, and keep your profile up to date. No password needed."
    : `Signed in as ${data.email}`;

  return (
    <AlumniStyles>
      <InnerPageHero
        title="Alumni *account*"
        description={state.loading ? "" : heroDescription}
        breadcrumbItems={[
          { label: "Home", href: "/" },
          { label: "Alumni", href: settings?.portalPath || "/alumni" },
          { label: "Account", href: "" },
        ]}
        pageTitle="Alumni account"
      />
      <PageContainer>
        <div className="fable-section" style={{ display: "grid", gap: 24 }}>
          {state.loading ? <p className="al-hint">Loading…</p> : null}
          {!state.loading && state.error ? <Notice tone="bad" title="Something went wrong">{state.error}</Notice> : null}

          {!state.loading && data && !data.signedIn ? (
            <div style={{ display: "grid", justifyItems: "center" }}>
              <SignIn
                registrationOpen={settings?.registrationOpen}
                onSignedIn={(result) => {
                  if (next && result?.hasProfile && result?.status === "approved") {
                    window.location.assign(next);
                    return;
                  }
                  setState({ loading: true, error: "", data: null });
                  load();
                }}
              />
            </div>
          ) : null}

          {!state.loading && data?.signedIn ? (
            <>
              <div className="al-actions" style={{ justifyContent: "space-between" }}>
                {profile ? (
                  <div className="fable-filters" role="tablist" aria-label="Your alumni account" style={{ margin: 0 }}>
                    {tabs.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === item.key}
                        className={`fable-filter${activeTab === item.key ? " is-active" : ""}`}
                        onClick={() => setTab(item.key)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span />
                )}
                <div className="al-actions">
                  {next ? (
                    <Link href={next} className="fable-text-link" prefetch={false}>
                      Back to where you were
                    </Link>
                  ) : null}
                  {isMember ? (
                    <Link href={settings.portalPath || "/alumni"} className="fable-text-link" prefetch={false}>
                      Alumni network
                    </Link>
                  ) : null}
                  {isMember && profile.showInDirectory ? (
                    <Link href={profileHref(profile.slug)} className="fable-text-link" prefetch={false}>
                      View my profile
                    </Link>
                  ) : null}
                  <button type="button" className="fable-button al-button-ghost" onClick={signOut}>
                    Sign out
                  </button>
                </div>
              </div>

              {!profile && !settings.registrationOpen ? (
                <Notice tone="quiet" title="Sign-ups are closed">
                  New alumni sign-ups are closed at the moment. Please check back later.
                </Notice>
              ) : null}

              {!profile && settings.registrationOpen ? (
                <Section id="join" title="Join the alumni network">
                  <p className="al-hint" style={{ fontSize: 15, marginBottom: 20 }}>
                    Tell us a little about yourself. MESCO checks every new profile before it appears in the network.
                  </p>
                  <ProfileForm
                    key={`new-${formKey}`}
                    initial={{}}
                    settings={settings}
                    isNew
                    onSaved={(saved) => {
                      updateProfile(saved);
                      setFormKey((value) => value + 1);
                    }}
                  />
                </Section>
              ) : null}

              {profile?.status === "pending" ? (
                <Notice tone="quiet" title="Waiting for approval">
                  Thank you for joining. MESCO will check your details and email you once your profile is approved.
                  You can still change your details below.
                </Notice>
              ) : null}
              {profile?.status === "rejected" ? (
                <Notice tone="bad" title="Your profile needs a change">
                  <p>
                    We couldn&apos;t approve your profile as it is.
                    {profile.rejectionReason ? ` Reason: ${profile.rejectionReason}` : ""}
                  </p>
                  <p>Update your details below and save to send them again.</p>
                </Notice>
              ) : null}
              {profile?.status === "archived" ? (
                <Notice tone="quiet" title="Your profile is archived">
                  Your alumni profile is hidden and can&apos;t be changed. Please contact MESCO if you&apos;d like it back.
                </Notice>
              ) : null}
              {isMember && !profile.showInDirectory ? (
                <div className="al-bar">
                  <span>You&apos;re a member, but people can&apos;t find you in the directory.</span>
                  <span>Tick &ldquo;Show my profile in the alumni directory&rdquo; to change that.</span>
                </div>
              ) : null}

              {profile && activeTab === "profile" ? (
                <Section id="my-profile" title="My profile">
                  <div className="al-actions" style={{ justifyContent: "space-between", marginBottom: 22 }}>
                    <PhotoEditor profile={profile} disabled={profile.status === "archived"} onSaved={updateProfile} />
                    <span className={`al-chip is-${STATUS_TONE[profile.status] || "muted"}`}>
                      {PROFILE_STATUS_LABELS[profile.status] || profile.status}
                    </span>
                  </div>
                  <ProfileForm
                    key={`edit-${profile.slug}-${formKey}`}
                    initial={profile}
                    settings={settings}
                    isNew={false}
                    disabled={profile.status === "archived"}
                    onSaved={updateProfile}
                  />
                </Section>
              ) : null}

              {isMember && activeTab === "write" ? (
                <Section id="write-a-post" title="Write a post">
                  <p className="al-hint" style={{ fontSize: 15, marginBottom: 20 }}>
                    Share a job opening, a story, a meetup or a message for other alumni.
                    {settings.postsNeedApproval ? " MESCO checks posts before they appear." : ""}
                  </p>
                  <ComposePost
                    types={settings.memberPostTypes}
                    initialType={composeType}
                    needsApproval={settings.postsNeedApproval}
                    onPosted={() => setPostsKey((value) => value + 1)}
                  />
                </Section>
              ) : null}

              {profile && activeTab === "posts" ? (
                <Section id="my-posts" title="My posts">
                  <MyPosts refreshKey={postsKey} />
                </Section>
              ) : null}
            </>
          ) : null}
        </div>
      </PageContainer>
    </AlumniStyles>
  );
}
