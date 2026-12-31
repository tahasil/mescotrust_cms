"use client";

import { useEffect, useState, useCallback, useRef } from "react";

const VAPID_KEY_FALLBACK =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  "BP2rup-CdHoYF0c6X6z4l490R8cx7cIDD1PDvqZ33Q1v7yuhvzyN9Sqpx34rAo1Z4Ls7LZllZdR-okBvuW1rWeg";

// How long "Not Now" keeps the prompt away before asking once more.
const PROMPT_DISMISSED_KEY = "mesco_push_dismissed_at";
const PROMPT_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

function wasPromptRecentlyDismissed() {
  try {
    const dismissedAt = Number(localStorage.getItem(PROMPT_DISMISSED_KEY));
    return dismissedAt > 0 && Date.now() - dismissedAt < PROMPT_DISMISS_MS;
  } catch {
    return false;
  }
}

// Ad blockers, privacy extensions and Brave (by default) block the browser's
// push service, so subscribing fails with "AbortError: Registration failed -
// push service error". Once that has happened, stop opening the card on its
// own for a while; it can still be opened from the bell or footer link.
const PUSH_BLOCKED_KEY = "mesco_push_service_blocked_at";
const PUSH_BLOCKED_MS = 7 * 24 * 60 * 60 * 1000;

function wasPushServiceRecentlyBlocked() {
  try {
    const blockedAt = Number(localStorage.getItem(PUSH_BLOCKED_KEY));
    return blockedAt > 0 && Date.now() - blockedAt < PUSH_BLOCKED_MS;
  } catch {
    return false;
  }
}

function rememberPushServiceBlocked() {
  try {
    localStorage.setItem(PUSH_BLOCKED_KEY, String(Date.now()));
  } catch {}
}

// Brave exposes navigator.brave. It turns off the push service unless the
// visitor enables "Use Google services for push messaging" in its settings.
function isBraveBrowser() {
  return typeof navigator !== "undefined" && typeof navigator.brave !== "undefined";
}

// The push service refused the subscription: blocked, not a temporary fault.
function isPushServiceBlocked(err) {
  return err?.name === "AbortError" || /push service/i.test(String(err?.message || ""));
}

// The cookie banner (components/site/CookieConsent) stores the visitor's
// choice here and fires this event when they make it.
const COOKIE_CONSENT_KEY = "mesco_cookie_consent";
const COOKIE_CONSENT_EVENT = "mesco:cookie-consent-changed";

function cookieChoiceMade() {
  try {
    return Boolean(localStorage.getItem(COOKIE_CONSENT_KEY));
  } catch {
    // Storage blocked: the banner shows on every visit, so don't stack on it.
    return false;
  }
}

// The card only opens by itself to ask someone who hasn't answered yet. Anyone
// who has allowed or blocked notifications has nothing to decide on a page load,
// and nobody is asked where the push service is known to be blocked. It also
// waits for the cookie banner to be answered, so the two never open together.
function shouldAutoOpenCard() {
  return (
    typeof window !== "undefined" &&
    window.innerHeight >= 500 && // on a phone held sideways it covers half the page
    cookieChoiceMade() &&
    typeof Notification !== "undefined" &&
    Notification.permission === "default" &&
    !wasPromptRecentlyDismissed() &&
    !wasPushServiceRecentlyBlocked() &&
    !isBraveBrowser()
  );
}

// Registration with the browser's push service can fail briefly and then work.
async function subscribeWithRetry(registration, options) {
  try {
    return await registration.pushManager.subscribe(options);
  } catch (err) {
    if (err?.name !== "AbortError") throw err;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return registration.pushManager.subscribe(options);
  }
}

function describeSubscribeFailure(stage, err) {
  if (stage === "worker") {
    return "This browser couldn't start notifications for this site. Please reload the page and try again.";
  }
  if (stage === "save") {
    return "We couldn't save your alert settings. Please check your connection and try again.";
  }
  if (err?.name === "NotAllowedError") {
    return "Notifications are turned off for this browser. Allow them in your device settings, then try again.";
  }
  if (isPushServiceBlocked(err)) {
    return isBraveBrowser()
      ? "Brave blocks website notifications by default. To get alerts, turn on 'Use Google services for push messaging' in Brave's privacy settings, or use another browser. The rest of the website works as normal."
      : "Notifications can't be turned on in this browser right now. An ad blocker or privacy setting may be blocking them. The rest of the website works as normal.";
  }
  return "We couldn't turn on notifications just now. Please check your connection and try again.";
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PushNotificationWidget({ initialSettings = null }) {
  const [supported, setSupported] = useState(() => {
    if (typeof window !== "undefined") {
      return (
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
      );
    }
    return false;
  });

  const [permission, setPermission] = useState(() => {
    if (typeof window !== "undefined" && typeof Notification !== "undefined") {
      return Notification.permission;
    }
    return "default";
  });

  const [isSubscribed, setIsSubscribed] = useState(() => {
    if (typeof window !== "undefined" && typeof Notification !== "undefined") {
      if (Notification.permission === "granted") {
        return localStorage.getItem("mesco_push_subscribed") !== "0";
      }
    }
    return false;
  });

  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [subscribeError, setSubscribeError] = useState(null);

  const [settings, setSettings] = useState(() => {
    const base = {
      cardTitle: "Notifications",
      cardDescription:
        "Stay connected with MESCO Trust! Enable notifications to receive timely updates on emergency relief, education aid, and community events.",
      enableButtonText: "Enable Alerts",
      dismissButtonText: "Not Now",
      enabled: true,
      showBellIcon: false, // Default to false initially to prevent flash of bell icon before settings load
    };
    if (initialSettings) {
      return {
        ...base,
        ...initialSettings,
        showBellIcon: initialSettings.showBellIcon === true,
      };
    }
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("mesco_push_settings_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          return {
            ...base,
            ...parsed,
            showBellIcon: parsed.showBellIcon === true,
          };
        }
      } catch {}
    }
    return base;
  });

  const [cardOpen, setCardOpen] = useState(shouldAutoOpenCard);

  const [settingsLoaded, setSettingsLoaded] = useState(true);
  const cardRef = useRef(null);
  const [card, setCard] = useState(null);
  const cameFromRef = useRef(null);

  // First visit: the cookie banner comes first, and the card opens once the
  // visitor has answered it.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let timer = null;
    const onCookieChoice = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (shouldAutoOpenCard()) setCardOpen(true);
      }, 800);
    };
    window.addEventListener(COOKIE_CONSENT_EVENT, onCookieChoice);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_EVENT, onCookieChoice);
      window.clearTimeout(timer);
    };
  }, []);

  // The page keeps this much free at the bottom while the card is open, so that whatever Tab reaches
  // stops above it. The card moves with the cookie banner and the donation bar.
  useEffect(() => {
    const root = cardRef.current;
    if (!card || !root || typeof ResizeObserver === "undefined") return undefined;
    const page = document.documentElement;
    const measure = () => page.style.setProperty("--mesco-push-space", `${Math.round(window.innerHeight - card.getBoundingClientRect().top + 16)}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    root.addEventListener("transitionend", measure);
    root.addEventListener("animationend", measure);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      root.removeEventListener("transitionend", measure);
      root.removeEventListener("animationend", measure);
      window.removeEventListener("resize", measure);
      page.style.removeProperty("--mesco-push-space");
    };
  }, [card]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 4000);
  };

  const handleClose = useCallback(() => {
    setCardOpen(false);
    // It opens by itself, so the keyboard goes back to where it was before Tab reached the card.
    cameFromRef.current?.focus?.({ preventScroll: true });
    setSubscribeError(null);
    try {
      localStorage.setItem(PROMPT_DISMISSED_KEY, String(Date.now()));
    } catch {}
  }, []);

  // Check support and current subscription status
  useEffect(() => {
    if (typeof window === "undefined") return;

    const isPushSupported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    if (!isPushSupported) {
      setSupported(false);
      return;
    }

    setSupported(true);
    setPermission(Notification.permission);

    // 1. Immediately verify service worker push subscription in parallel (0ms latency, does not wait for network)
    if (Notification.permission === "granted") {
      navigator.serviceWorker
        ?.getRegistration()
        .then((reg) => {
          if (reg) return reg.pushManager.getSubscription();
          return null;
        })
        .then((sub) => {
          if (sub) {
            setIsSubscribed(true);
            try {
              localStorage.setItem("mesco_push_subscribed", "1");
            } catch {}
            // Keep background sync with server
            try {
              const rawJson = sub.toJSON();
              fetch("/api/public/push-subscription", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  endpoint: sub.endpoint,
                  keys: rawJson.keys,
                  userAgent: navigator.userAgent,
                  deviceType: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
                    ? "mobile"
                    : "desktop",
                }),
              }).catch(() => {});
            } catch {}
          } else {
            setIsSubscribed(false);
            try {
              localStorage.setItem("mesco_push_subscribed", "0");
            } catch {}
          }
        })
        .catch(() => {});
    }

    // 2. Fetch and update card settings from backend in background
    fetch(`/api/public/push-subscription/settings?t=${Date.now()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        const fetchedSettings = data?.settings || {};
        try {
          localStorage.setItem("mesco_push_settings_cache", JSON.stringify(fetchedSettings));
        } catch {}
        setSettings((prev) => ({
          ...prev,
          ...fetchedSettings,
          showBellIcon: fetchedSettings.showBellIcon === true,
        }));
        setSettingsLoaded(true);

        if (shouldAutoOpenCard()) setCardOpen(true);
      })
      .catch(() => {
        setSettingsLoaded(true);
      });

    // Allow opening via global custom event (e.g., from footer links)
    const handleOpen = () => setCardOpen(true);
    window.addEventListener("mesco:open-push-settings", handleOpen);

    return () => {
      window.removeEventListener("mesco:open-push-settings", handleOpen);
    };
  }, []);

  // Fetch public VAPID key
  const getPublicKey = async () => {
    try {
      const res = await fetch("/api/public/push-subscription/vapid-key");
      if (res.ok) {
        const data = await res.json();
        if (data.publicKey) return data.publicKey;
      }
    } catch {
      /* fallback below */
    }
    return VAPID_KEY_FALLBACK;
  };

  // Handle subscribe action
  const handleSubscribe = useCallback(async () => {
    setLoading(true);
    setSubscribeError(null);
    let stage = "permission";
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setLoading(false);
        if (perm === "denied") {
          showToast("Notification permission was denied.");
        }
        return;
      }

      // Register or get service worker
      stage = "worker";
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      stage = "subscribe";
      const publicKey = await getPublicKey();
      const applicationServerKey = urlBase64ToUint8Array(publicKey);

      // Subscribe with push manager
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await subscribeWithRetry(reg, {
          userVisibleOnly: true,
          applicationServerKey,
        });
      }

      const rawJson = sub.toJSON();

      // Save to server
      stage = "save";
      const res = await fetch("/api/public/push-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: rawJson.keys,
          userAgent: navigator.userAgent,
          deviceType: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
            ? "mobile"
            : "desktop",
        }),
      });

      if (!res.ok) {
        throw new Error(`Server responded ${res.status}`);
      }

      try {
        localStorage.setItem("mesco_push_subscribed", "1");
      } catch {}
      setIsSubscribed(true);
      setCardOpen(false);
      showToast("Subscribed to MESCO Trust notifications!");
    } catch (err) {
      // Details stay in the console for support; visitors get a plain message.
      console.warn(`[PushNotificationWidget] Subscription failed at ${stage}:`, err);
      if (stage === "subscribe" && isPushServiceBlocked(err)) {
        rememberPushServiceBlocked();
      }
      setSubscribeError({ message: describeSubscribeFailure(stage, err) });
    } finally {
      setLoading(false);
    }
  }, []);

  // Handle unsubscribe action
  const handleUnsubscribe = useCallback(async () => {
    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();

      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();

        // Notify server
        await fetch("/api/public/push-subscription", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }

      try {
        localStorage.setItem("mesco_push_subscribed", "0");
      } catch {}
      setIsSubscribed(false);
      setCardOpen(false);
      showToast("Unsubscribed from notifications.");
    } catch (err) {
      console.error("[PushNotificationWidget] Unsubscribe failed:", err);
      showToast("Failed to unsubscribe. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  if (!supported || !settingsLoaded) return null;
  if (!cardOpen && settings.showBellIcon === false && !toastMsg) return null;

  return (
    <div
      className={`mesco-push-root ${settings.showBellIcon ? "has-bell" : "no-bell"}`}
      ref={cardRef}
    >
      {/* Floating Bell Icon Button */}
      {settings.showBellIcon && (
        <button
          type="button"
          className={`mesco-push-bell-btn ${isSubscribed ? "is-active" : ""}`}
          onClick={() => setCardOpen((prev) => !prev)}
          aria-label="Toggle notifications prompt"
          title="Notifications"
          data-testid="push-bell-btn"
        >
          <svg
            className="mesco-push-bell-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {isSubscribed ? (
            <span className="mesco-push-badge-active" title="Notifications active" />
          ) : (
            <span className="mesco-push-badge-dot" title="Subscribe to notifications" />
          )}
        </button>
      )}

      {/* Direct Notifications Prompt Card */}
      {cardOpen && (
        <div
          ref={setCard}
          className="mesco-push-card"
          role="dialog"
          aria-modal="false"
          aria-label={settings.cardTitle || "Notifications"}
          onFocus={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) cameFromRef.current = event.relatedTarget;
          }}
          onKeyDown={(event) => event.key === "Escape" && handleClose()}
        >
          <div className="mesco-push-card-header">
            <div className="mesco-push-card-title-group">
              <span className="mesco-push-icon-badge">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </span>
              <div>
                <h4 className="mesco-push-card-title">{settings.cardTitle || "Notifications"}</h4>
                <p className="mesco-push-card-status">
                  {permission === "denied"
                    ? "Status: Blocked in browser"
                    : isSubscribed
                    ? "Status: Subscribed & Active"
                    : "Status: Not Subscribed"}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="mesco-push-close-btn"
              onClick={handleClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>

          <div className="mesco-push-card-body">
            {permission === "denied" ? (
              <p className="mesco-push-desc">
                Notifications are blocked for this site in your browser settings.
                To enable alerts, click the lock or settings icon beside the address
                bar and switch &ldquo;Notifications&rdquo; to Allow.
              </p>
            ) : isSubscribed ? (
              <p className="mesco-push-desc">
                You are currently subscribed to receive instant alerts for announcements,
                educational aids, events, and initiatives from MESCO Trust.
              </p>
            ) : (
              <p className="mesco-push-desc">
                {settings.cardDescription ||
                  "Stay connected with MESCO Trust! Enable notifications to receive timely updates on emergency relief, education aid, and community events."}
              </p>
            )}
            {subscribeError ? (
              <div className="mesco-push-error" role="alert">
                <p>{subscribeError.message}</p>
              </div>
            ) : !isSubscribed && permission !== "denied" && isBraveBrowser() ? (
              <p className="mesco-push-desc">
                Using Brave? It blocks website notifications unless &ldquo;Use Google
                services for push messaging&rdquo; is turned on in its privacy settings.
              </p>
            ) : null}
          </div>

          <div className="mesco-push-card-actions">
            {permission === "denied" ? (
              <button
                type="button"
                className="mesco-push-btn mesco-push-btn-secondary"
                onClick={handleClose}
              >
                Close
              </button>
            ) : isSubscribed ? (
              <>
                <button
                  type="button"
                  className="mesco-push-btn mesco-push-btn-danger"
                  onClick={handleUnsubscribe}
                  disabled={loading}
                >
                  {loading ? "Updating..." : "Unsubscribe"}
                </button>
                <button
                  type="button"
                  className="mesco-push-btn mesco-push-btn-secondary"
                  onClick={handleClose}
                >
                  Keep Active
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="mesco-push-btn mesco-push-btn-secondary"
                  onClick={handleClose}
                  disabled={loading}
                >
                  {settings.dismissButtonText || "Not Now"}
                </button>
                <button
                  type="button"
                  className="mesco-push-btn mesco-push-btn-primary"
                  onClick={handleSubscribe}
                  disabled={loading}
                >
                  {loading ? "Enabling..." : (settings.enableButtonText || "Enable Alerts")}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="mesco-push-toast" role="status">
          {toastMsg}
        </div>
      )}

      <style jsx>{`
        .mesco-push-error {
          flex: 0 0 100%;
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #fef2f2;
          color: #991b1b;
          font-size: 13px;
          line-height: 1.45;
        }
        .mesco-push-error p {
          margin: 0 0 4px;
        }
        .mesco-push-error code {
          display: block;
          font-size: 11px;
          color: #7f1d1d;
          word-break: break-word;
        }
        .mesco-push-root {
          position: fixed;
          bottom: 24px;
          left: 24px;
          z-index: 88;
          font-family: var(--font-family, system-ui, -apple-system, sans-serif);
          transition: bottom 0.3s ease;
        }

        :global(body:has(.mesco-cookie-banner)) .mesco-push-root {
          bottom: var(--mesco-cookie-space, 110px);
        }

        /* On a phone held sideways the card fills the screen, so only what leaves room for the page. */
        :global(html:has(body .mesco-push-card)) {
          scroll-padding-bottom: min(var(--mesco-push-space, 0px), max(0px, 100vh - 260px));
        }
        :global(html body:has(.mesco-push-card)) {
          padding-bottom: var(--mesco-push-space, 0px);
        }

        .mesco-push-bell-btn {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: var(--card-bg-color, #ffffff);
          color: var(--text-color, #222222);
          border: 1px solid var(--border-color, rgba(0, 0, 0, 0.12));
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease, color 0.2s ease;
        }

        .mesco-push-bell-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
          background: #fbfbfb;
        }

        .mesco-push-bell-btn.is-active {
          color: var(--primary-color, #e03c33);
        }

        .mesco-push-bell-icon {
          width: 22px;
          height: 22px;
        }

        .mesco-push-badge-dot {
          position: absolute;
          top: 8px;
          right: 9px;
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #e03c33;
          border: 2px solid #ffffff;
        }

        .mesco-push-badge-active {
          position: absolute;
          top: 8px;
          right: 9px;
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #52c41a;
          border: 2px solid #ffffff;
        }

        /* When bell icon is visible, position card cleanly above it */
        .mesco-push-root.has-bell .mesco-push-card {
          position: absolute;
          bottom: 60px;
          left: 0;
        }

        /* When bell icon is hidden, card stays at bottom corner */
        .mesco-push-root.no-bell .mesco-push-card {
          position: relative;
          bottom: 0;
          left: 0;
        }

        .mesco-push-card {
          position: relative;
          width: 320px;
          max-width: calc(100vw - 48px);
          background: var(--card-bg-color, #ffffff);
          color: var(--text-color, #222222);
          border: 1px solid var(--border-color, rgba(0, 0, 0, 0.1));
          border-radius: 12px;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.18);
          padding: 18px;
          animation: mescoPushSlideUp 0.25s ease-out;
        }

        .mesco-push-card-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 12px;
        }

        .mesco-push-card-title-group {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .mesco-push-icon-badge {
          width: 34px;
          height: 34px;
          border-radius: 8px;
          background: rgba(224, 60, 51, 0.1);
          color: var(--primary-color, #e03c33);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .mesco-push-icon-badge svg {
          width: 18px;
          height: 18px;
        }

        .mesco-push-card-title {
          margin: 0;
          font-size: 15px;
          font-weight: 600;
          color: var(--heading-color, #111111);
          line-height: 1.25;
        }

        .mesco-push-card-status {
          margin: 3px 0 0;
          font-size: 12px;
          color: #666666;
          line-height: 1;
          transition: color 0.2s ease;
        }

        .mesco-push-close-btn {
          background: transparent;
          border: none;
          font-size: 20px;
          line-height: 1;
          color: #666666;
          cursor: pointer;
          padding: 0 4px;
        }

        .mesco-push-close-btn:hover {
          color: #333333;
        }

        .mesco-push-card-body {
          margin-bottom: 16px;
          min-height: 54px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
        }

        .mesco-push-desc {
          margin: 0;
          font-size: 13px;
          line-height: 1.5;
          color: #555555;
          transition: opacity 0.2s ease;
        }

        .mesco-push-card-actions {
          display: flex;
          gap: 8px;
          justify-content: flex-end;
        }

        .mesco-push-btn {
          appearance: none;
          border: 1px solid var(--border-color, rgba(0, 0, 0, 0.15));
          background: transparent;
          color: inherit;
          padding: 8px 14px;
          font-size: 13px;
          font-weight: 600;
          border-radius: 6px;
          cursor: pointer;
          transition: background 0.15s ease, opacity 0.15s ease;
        }

        .mesco-push-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .mesco-push-btn-primary {
          background: var(--primary-text-color, #c0322a);
          border-color: var(--primary-text-color, #c0322a);
          color: #ffffff;
        }

        .mesco-push-btn-primary:hover:not(:disabled) {
          opacity: 0.92;
        }

        .mesco-push-btn-secondary:hover:not(:disabled) {
          background: rgba(0, 0, 0, 0.04);
        }

        .mesco-push-btn-danger {
          background: transparent;
          border-color: #cf1322;
          color: #cf1322;
        }

        .mesco-push-btn-danger:hover:not(:disabled) {
          background: rgba(255, 77, 79, 0.08);
        }

        .mesco-push-toast {
          position: relative;
          margin-top: 8px;
          width: max-content;
          max-width: 280px;
          background: #1f1f1f;
          color: #ffffff;
          padding: 8px 14px;
          border-radius: 6px;
          font-size: 12px;
          line-height: 1.4;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
          animation: mescoPushSlideUp 0.2s ease-out;
        }

        @keyframes mescoPushSlideUp {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @media (max-width: 576px) {
          /* Leaves the chat and scroll-to-top buttons' side free. */
          .mesco-push-root {
            bottom: 16px;
            left: 16px;
            right: 90px;
          }
          :global(body:has([data-chatbot-launcher][data-chatbot-position="left"])) .mesco-push-root {
            left: 90px;
            right: 16px;
          }
          .mesco-push-card-actions {
            flex-wrap: wrap;
          }
          :global(body:has(.mesco-cookie-banner)) .mesco-push-root {
            bottom: var(--mesco-cookie-space, 140px);
          }
          .mesco-push-card {
            width: 100%;
            max-width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
