"use client";

import { useEffect, useState } from "react";
import { PROFILE_LIMITS, normalizeProfileInput } from "@/lib/donations/donorProfile";
import useCheckOnLeave, { showIn } from "@/components/common/useCheckOnLeave";

const API = "/api/public/donor-history/profile";

// Lengths come from the shared rules; mobile allows room for "+", spaces and a country code.
const FIELDS = [
  { name: "name", label: "Full name", autoComplete: "name", maxLength: PROFILE_LIMITS.name },
  { name: "mobile", label: "Mobile number", autoComplete: "tel", inputMode: "tel", maxLength: 20 },
  { name: "address", label: "Address", autoComplete: "street-address", maxLength: PROFILE_LIMITS.address, wide: true },
  { name: "city", label: "City", autoComplete: "address-level2", maxLength: PROFILE_LIMITS.city },
  { name: "state", label: "State", autoComplete: "address-level1", maxLength: PROFILE_LIMITS.state },
  { name: "pincode", label: "Pincode", autoComplete: "postal-code", maxLength: PROFILE_LIMITS.pincode },
  { name: "country", label: "Country", autoComplete: "country-name", maxLength: PROFILE_LIMITS.country },
];

/**
 * "My details" on /my-donations (BRD 10a: donor profile management). The
 * saved details fill in the next donation; past receipts don't change.
 */
export default function DonorDetailsForm({ email, onSignedOut }) {
  const [values, setValues] = useState(null);
  const [newsletter, setNewsletter] = useState(false);
  // Only sent once known (loaded, or ticked/unticked by the donor), so a
  // failed load followed by a save can't unsubscribe them by accident.
  const [newsletterKnown, setNewsletterKnown] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [state, setState] = useState({ busy: false, error: "", saved: "" });

  useEffect(() => {
    let cancelled = false;
    fetch(API, { cache: "no-store", credentials: "same-origin" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.status === 401) {
          onSignedOut?.();
          return;
        }
        if (!res.ok) {
          setState({ busy: false, error: data.error || "We couldn't load your details.", saved: "" });
          setValues({});
          return;
        }
        setValues(data.details || {});
        setNewsletter(Boolean(data.newsletter));
        setNewsletterKnown(true);
      })
      .catch(() => {
        if (!cancelled) {
          setState({ busy: false, error: "We couldn't reach the server.", saved: "" });
          setValues({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [onSignedOut]);

  // The same rules the server uses.
  const checkOnLeave = useCheckOnLeave(
    (name) => normalizeProfileInput(values || {}).errors[name] || "",
    showIn(setFieldErrors),
  );

  const save = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: "", saved: "" });
    setFieldErrors({});
    try {
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ...values, ...(newsletterKnown ? { newsletter } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        onSignedOut?.();
        return;
      }
      if (!res.ok) {
        setFieldErrors(data.fields || {});
        setState({ busy: false, error: data.error || "We couldn't save your details.", saved: "" });
        const first = Object.keys(data.fields || {})[0];
        if (first) document.getElementById(`dd-${first}`)?.focus();
        return;
      }
      setValues(data.details || values);
      setNewsletter(Boolean(data.newsletter));
      setNewsletterKnown(true);
      setState({ busy: false, error: "", saved: data.message || "Your details are saved." });
    } catch {
      setState({ busy: false, error: "We couldn't reach the server.", saved: "" });
    }
  };

  if (!values) {
    return (
      <div className="dh-card dh-loading" aria-live="polite">
        Loading your details…
      </div>
    );
  }

  return (
    <form className="dh-card dd-form" onSubmit={save} onBlur={checkOnLeave} noValidate>
      <p className="dd-intro">
        These details fill in your next donation. Receipts you already have keep the details they were issued with.
      </p>
      <div className="dd-grid">
        <div className="dd-field dd-wide">
          <span className="dh-label">Email</span>
          <span className="dd-readonly">{email}</span>
          <span className="dh-hint">This is how you sign in. To change it, please contact MESCO.</span>
        </div>
        {FIELDS.map((field) => (
          <div key={field.name} className={`dd-field${field.wide ? " dd-wide" : ""}`}>
            <label className="dh-label" htmlFor={`dd-${field.name}`}>
              {field.label}
            </label>
            <input
              id={`dd-${field.name}`}
              name={field.name}
              className="dh-input"
              value={values[field.name] || ""}
              onChange={(e) => {
                const { value } = e.target;
                setValues((current) => ({ ...current, [field.name]: value }));
                if (fieldErrors[field.name]) setFieldErrors((current) => ({ ...current, [field.name]: "" }));
              }}
              autoComplete={field.autoComplete}
              inputMode={field.inputMode}
              maxLength={field.maxLength}
              aria-invalid={fieldErrors[field.name] ? "true" : undefined}
              aria-describedby={fieldErrors[field.name] ? `dd-${field.name}-error` : undefined}
              disabled={state.busy}
            />
            {fieldErrors[field.name] ? (
              <span id={`dd-${field.name}-error`} className="dh-error dd-field-error" role="alert">
                {fieldErrors[field.name]}
              </span>
            ) : null}
          </div>
        ))}
        <label className="dd-check dd-wide">
          <input type="checkbox" checked={newsletter} onChange={(e) => {
              setNewsletter(e.target.checked);
              setNewsletterKnown(true);
            }} disabled={state.busy} />
          <span>Email me MESCO&apos;s newsletter and news</span>
        </label>
      </div>
      {state.error ? (
        <p className="dh-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p className="dd-saved" role="status">
          {state.saved}
        </p>
      ) : null}
      <button type="submit" className="dh-btn" disabled={state.busy}>
        {state.busy ? "Saving…" : "Save my details"}
      </button>
      <style jsx>{`
        .dd-form {
          display: grid;
          gap: 16px;
        }
        .dd-intro {
          margin: 0;
          color: #555;
          font-size: 14.5px;
        }
        .dd-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px 18px;
        }
        .dd-field {
          display: grid;
          gap: 6px;
          align-content: start;
        }
        .dd-wide {
          grid-column: 1 / -1;
        }
        .dd-readonly {
          font-weight: 600;
          word-break: break-all;
        }
        .dd-field-error {
          margin: 0;
          font-size: 13px;
        }
        .dd-check {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 40px;
          font-size: 15px;
          cursor: pointer;
        }
        .dd-check input {
          width: 18px;
          height: 18px;
        }
        .dd-saved {
          margin: 0;
          color: #1f4d2b;
          font-weight: 600;
        }
        @media (max-width: 600px) {
          .dd-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </form>
  );
}
