"use client";

import { useState } from "react";
import { saveResponseAsFile } from "./saveResponseAsFile";

/**
 * Shown on Donate Now after a verified payment (replaces the 8-second toast,
 * which vanished before donors could act on it). The receipt download works
 * for 30 minutes in this browser (cookie set by the payment callback); after
 * that, or on another device, donors use My donations.
 */
export default function DonationSuccessPanel({ orderId, historyHref = "/my-donations", onClose }) {
  const [state, setState] = useState({ busy: false, error: "" });

  const download = async () => {
    setState({ busy: true, error: "" });
    try {
      const res = await fetch(`/api/public/donation-receipt?order=${encodeURIComponent(orderId)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setState({ busy: false, error: data?.error || "We couldn't make the receipt right now." });
        return;
      }
      await saveResponseAsFile(res);
      setState({ busy: false, error: "" });
    } catch {
      setState({ busy: false, error: "We couldn't reach the server. Please try again." });
    }
  };

  return (
    <div className="donation-success" role="status" aria-live="polite">
      <div className="donation-success__body">
        <p className="donation-success__title">Donation successful. Thank you.</p>
        <p className="donation-success__text">
          {orderId ? <>Order ID <strong>{orderId}</strong>. </> : null}
          We also email your receipt. If it hasn't arrived, download it here or from My donations.
        </p>
        {state.error ? (
          <p className="donation-success__error" role="alert">
            {state.error} <a href={historyHref}>Open My donations</a>
          </p>
        ) : null}
      </div>
      <div className="donation-success__actions">
        {orderId ? (
          <button type="button" className="donation-success__button" onClick={download} disabled={state.busy}>
            {state.busy ? "Preparing…" : "Download receipt (PDF)"}
          </button>
        ) : null}
        <a className="donation-success__link" href={historyHref}>
          My donations
        </a>
        {onClose ? (
          <button type="button" className="donation-success__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        ) : null}
      </div>
      <style jsx>{`
        .donation-success {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 16px 24px;
          margin: 0 0 28px;
          padding: 20px 24px;
          border: 1px solid rgba(39, 134, 79, 0.35);
          border-radius: 16px;
          background: #f1f9f4;
          color: #1d3b2a;
        }
        .donation-success__title {
          margin: 0 0 4px;
          font-size: 18px;
          font-weight: 650;
        }
        .donation-success__text,
        .donation-success__error {
          margin: 0;
          font-size: 14.5px;
        }
        .donation-success__error {
          margin-top: 8px;
          color: #b42318;
        }
        .donation-success__actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 12px 18px;
        }
        .donation-success__button {
          min-height: 44px;
          padding: 10px 22px;
          border: 0;
          border-radius: 999px;
          background: #1d6b40;
          color: #fff;
          font-weight: 600;
          font-size: 15px;
          cursor: pointer;
        }
        .donation-success__button[disabled] {
          opacity: 0.65;
          cursor: progress;
        }
        .donation-success__link {
          font-weight: 600;
          color: inherit;
          text-decoration: underline;
        }
        .donation-success__close {
          width: 34px;
          height: 34px;
          border: 0;
          border-radius: 50%;
          background: rgba(29, 59, 42, 0.08);
          font-size: 20px;
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}
