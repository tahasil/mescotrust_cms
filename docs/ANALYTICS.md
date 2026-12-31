# Analytics

## Google Analytics

Built in. No code change or environment variable is needed.

1. Copy the **Measurement ID** (`G-...`) from Google Analytics, Admin > Data streams.
2. Paste it in Admin > System > Frontend theme > Advanced > Custom Code & Integrations > Analytics, and save.

The ID is stored as `googleAnalyticsId` on the theme and checked by `sanitizeGoogleAnalyticsId` in `app/layout.js`,
which ignores anything that isn't a real measurement ID. An empty field turns analytics off. The admin never loads it.

`app/layout.js` loads Google's script on every public page with consent mode v2 and everything set to `denied`.
`components/site/CookieConsent/CookieConsent.js` switches `analytics_storage` and `ad_storage` to `granted` when the
visitor accepts, and back to `denied` when they reject. So no analytics cookies are set before that, but the script itself is still
fetched and Google can receive cookieless pings. Visitors can change their answer with **Cookie Settings** in the footer.

## Another analytics service

Add its script address to `script-src` and its data address to `connect-src` in the Content-Security-Policy in
`next.config.js`, or the browser blocks it. If it sets cookies, load it only after the visitor accepts: the banner sends a
`mesco:cookie-consent-changed` event with `detail.value`, `accepted` or not, and keeps the answer in `localStorage` as
`mesco_cookie_consent`.
