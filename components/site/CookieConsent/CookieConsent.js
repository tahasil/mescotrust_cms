"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";

const STORAGE_KEY = "mesco_cookie_consent";
const CONSENT_EVENT = "mesco:cookie-consent-changed";

/**
 * Cookie consent banner with Google Consent Mode v2 integration.
 *
 * Reads/writes consent state from localStorage. When the user accepts,
 * calls window.gtag("consent", "update", { analytics_storage: "granted" })
 * so Google Analytics (already injected in app/layout.js) starts tracking.
 *
 * Default state (set in app/layout.js as a beforeInteractive script) is "denied".
 *
 * Visibility:
 *  - Hidden until client-side mount (avoids SSR flash)
 *  - Hidden if user has already chosen
 *  - A footer "Cookie Settings" link can dispatch the global event
 *    `mesco:open-cookie-settings` to re-open the banner.
 */
export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const bannerRef = useRef(null);
  const returnFocusRef = useRef(null);

  // The page gets the banner's height as extra room at the bottom, so the footer
  // links (Privacy Policy, Cookie Settings) can be scrolled out from under it.
  useEffect(() => {
    const banner = bannerRef.current;
    if (!banner || typeof ResizeObserver === "undefined") return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() =>
      root.style.setProperty("--mesco-cookie-space", `${banner.offsetHeight + 32}px`),
    );
    observer.observe(banner);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--mesco-cookie-space");
    };
  }, [mounted, visible]);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (!stored) setVisible(true);
    } catch {
      // localStorage blocked — show banner anyway
      setVisible(true);
    }

    // The footer link is far from the banner, so the keyboard goes with it.
    const reopen = () => {
      returnFocusRef.current = document.activeElement;
      setVisible(true);
      window.setTimeout(() => bannerRef.current?.querySelector("button")?.focus(), 50);
    };
    window.addEventListener("mesco:open-cookie-settings", reopen);
    return () => window.removeEventListener("mesco:open-cookie-settings", reopen);
  }, []);

  const persist = useCallback((value) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* ignore */
    }
    try {
      if (typeof window.gtag === "function") {
        window.gtag("consent", "update", {
          analytics_storage: value === "accepted" ? "granted" : "denied",
          ad_storage: value === "accepted" ? "granted" : "denied",
        });
      }
    } catch {
      /* ignore */
    }
    // Google leaves its cookies behind when consent is taken back.
    if (value !== "accepted") {
      const site = window.location.hostname.split(".");
      const domains = ["", ...site.slice(0, -1).map((_, i) => `; domain=.${site.slice(i).join(".")}`)];
      for (const cookie of document.cookie.split("; ")) {
        const name = cookie.split("=")[0];
        if (/^_g(a|id|at)/.test(name)) domains.forEach((domain) => { document.cookie = `${name}=; max-age=0; path=/${domain}`; });
      }
    }
    try {
      window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: { value } }));
    } catch {
      /* ignore */
    }
    setVisible(false);
    returnFocusRef.current?.focus?.({ preventScroll: true });
    returnFocusRef.current = null;
  }, []);

  if (!mounted || !visible) return null;

  return (
    <>
      <div
        ref={bannerRef}
        role="dialog"
        aria-live="polite"
        aria-label="Cookie consent"
        className="mesco-cookie-banner"
      >
        <div className="mesco-cookie-inner">
          <div className="mesco-cookie-text">
            <strong>We value your privacy.</strong> We use cookies to improve
            your browsing experience and analyse site traffic. By clicking
            &ldquo;Accept All&rdquo;, you consent to our use of cookies. You
            can manage your preferences anytime via the &ldquo;Cookie
            Settings&rdquo; link in the footer.{" "}
            <Link href="/privacy-policy">Read our Privacy Policy</Link>
          </div>
          <div className="mesco-cookie-actions">
            <button
              type="button"
              className="mesco-cookie-btn mesco-cookie-btn-secondary"
              onClick={() => persist("rejected")}
            >
              Reject
            </button>
            <button
              type="button"
              className="mesco-cookie-btn mesco-cookie-btn-primary"
              onClick={() => persist("accepted")}
            >
              Accept All
            </button>
          </div>
        </div>
      </div>
      <style dangerouslySetInnerHTML={{ __html: `
        .mesco-cookie-banner {
          position: fixed;
          left: 16px;
          right: 16px;
          bottom: 16px;
          z-index: 9998;
          background: var(--card-bg-color, #ffffff);
          color: var(--text-color, #222222);
          border: 1px solid var(--border-color, rgba(0, 0, 0, 0.08));
          border-radius: var(--card-radius, 12px);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
          padding: 18px 20px;
          font-family: var(--font-family, system-ui, sans-serif);
          font-size: 14px;
          line-height: 1.55;
          animation: mescoCookieFadeIn 0.35s ease-out;
        }
        body:has(.mesco-cookie-banner) {
          padding-bottom: var(--mesco-cookie-space, 0px);
        }
        /* The thank-you after a form came up behind the banner. */
        body:has(.mesco-cookie-banner) :is(.ant-notification-bottomRight, .ant-notification-bottomLeft, .ant-notification-bottom) {
          bottom: var(--mesco-cookie-space, 0px) !important;
        }
        /* Whatever Tab reaches stops above the banner, not under it. */
        html:has(.mesco-cookie-banner) {
          scroll-padding-bottom: var(--mesco-cookie-space, 0px);
        }
        /* Both lie under the banner, so Tab would reach them unseen. */
        body:has(.mesco-cookie-banner) :is(.scroll-to-top-btn, [data-chatbot-launcher]) {
          visibility: hidden !important;
        }
        .mesco-cookie-text a {
          color: var(--primary-text-color, #C0322A);
          text-decoration: underline;
        }
        .mesco-cookie-inner {
          max-width: var(--layout-width, 1200px);
          margin: 0 auto;
          display: flex;
          flex-wrap: wrap;
          gap: 16px;
          align-items: center;
          justify-content: space-between;
        }
        .mesco-cookie-text {
          flex: 1 1 320px;
          min-width: 0;
        }
        .mesco-cookie-text strong {
          color: var(--heading-color, var(--text-color, #111111));
        }
        .mesco-cookie-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          flex-shrink: 0;
        }
        .mesco-cookie-btn {
          appearance: none;
          border: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
          background: transparent;
          color: inherit;
          padding: 10px 18px;
          font-family: inherit;
          font-size: 14px;
          font-weight: 600;
          border-radius: var(--button-radius, 8px);
          cursor: pointer;
          transition: transform 0.15s ease, opacity 0.15s ease;
        }
        .mesco-cookie-btn:hover {
          transform: translateY(-1px);
        }
        /* 14px button text: white on the brand red is 4.3:1, under AA, so
           both buttons use the text-safe red (5.6:1 with white). */
        .mesco-cookie-btn-primary {
          background: var(--primary-text-color, #C0322A);
          border-color: var(--primary-text-color, #C0322A);
          color: var(--button-color, #ffffff);
        }
        .mesco-cookie-btn-secondary {
          background: transparent;
          border-color: var(--primary-text-color, #C0322A);
          color: var(--primary-text-color, #C0322A);
        }
        @keyframes mescoCookieFadeIn {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @media (max-width: 640px) {
          .mesco-cookie-banner {
            box-sizing: border-box;
            left: max(8px, env(safe-area-inset-left, 0px));
            right: max(8px, env(safe-area-inset-right, 0px));
            bottom: max(8px, env(safe-area-inset-bottom, 0px));
            max-height: calc(100vh - 16px - env(safe-area-inset-bottom, 0px));
            max-height: calc(100dvh - 16px - env(safe-area-inset-bottom, 0px));
            padding: 14px;
            overflow-x: hidden;
            overflow-y: auto;
            overscroll-behavior: contain;
          }
          .mesco-cookie-inner {
            flex-direction: column;
            align-items: stretch;
            gap: 12px;
          }
          .mesco-cookie-text {
            flex: 0 1 auto;
            width: 100%;
            overflow-wrap: anywhere;
          }
          .mesco-cookie-actions {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            width: 100%;
            gap: 8px;
          }
          .mesco-cookie-btn {
            width: 100%;
            min-height: 44px;
            padding: 10px 12px;
            line-height: 1.2;
            white-space: normal;
          }
        }
        @media (max-width: 360px) {
          .mesco-cookie-banner {
            padding: 12px;
            font-size: 13px;
          }
          .mesco-cookie-inner {
            gap: 10px;
          }
        }
      ` }} />
    </>
  );
}
