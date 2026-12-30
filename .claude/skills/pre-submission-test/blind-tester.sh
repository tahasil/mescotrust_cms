#!/bin/bash
# Runs the blind tester: a separate Claude session that knows nothing about this
# project and has only a browser. Everything except GET is stopped inside that
# browser, so it's safe on the live demo (no form, payment, email or chat gets out).
#
#   blind-tester.sh <site address> <output folder> [spending limit in dollars, default 40]
#
# With ADMIN_EMAIL and ADMIN_PASSWORD set it tests the admin panel instead. That one saves
# and deletes things, so it only runs on a localhost copy with made-up people.
#
# Takes about 30 minutes. The report is <output folder>/report.md, its screenshots
# are in shots/, and the session's own log is <output folder>.log.
set -euo pipefail
SITE=${1:?site address}
OUT=${2:?output folder, outside the project}
LIMIT=${3:-40}
HERE=$(cd "$(dirname "$0")" && pwd)
PROJECT=$(cd "$HERE/../../.." && pwd)

ADMIN=${ADMIN_EMAIL:+yes}
if [ -n "$ADMIN" ]; then
  : "${ADMIN_PASSWORD:?ADMIN_PASSWORD}"
  [[ "$SITE" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/?$ ]] || { echo "The admin tester changes things: localhost only." >&2; exit 2; }
fi

mkdir -p "$OUT/shots"
OUT=$(cd "$OUT" && pwd)
case "$OUT/" in "$PROJECT"/*) echo "Use a folder outside the project: the tester mustn't see the code." >&2; exit 2;; esac
SETUP=$(mktemp -d)
trap 'rm -rf "$SETUP"' EXIT

cat > "$SETUP/readonly.ts" <<'TS'
export default async ({ page }) => {
  await page.context().route("**/*", (route) =>
    ["GET", "HEAD", "OPTIONS"].includes(route.request().method()) ? route.continue() : route.abort("blockedbyclient"),
  );
};
TS
CHROME=$(cd "$PROJECT" && node -e 'console.log(require("@playwright/test").chromium.executablePath())')
node -e '
const [chrome, setup, out, admin] = process.argv.slice(1);
console.log(JSON.stringify({ mcpServers: { browser: { command: "npx", args: ["-y", "@playwright/mcp@0.0.88", "--headless", "--isolated",
  "--executable-path", chrome, "--block-service-workers", ...(admin ? [] : ["--init-page", setup + "/readonly.ts"]), "--output-dir", out + "/shots", "--viewport-size", admin ? "1366x900" : "390x844"] } } }));
' "$CHROME" "$SETUP" "$OUT" "$ADMIN" > "$SETUP/mcp.json"

{
  if [ -n "$ADMIN" ]; then
    sed '1,/^---$/d' "$HERE/blind-admin-brief.md" |
      sed -e "s|<address>|${SITE%/}|g" -e "s|<email>|$ADMIN_EMAIL|" -e "s|<password>|$ADMIN_PASSWORD|"
  else
    sed '1,/^---$/d' "$HERE/blind-tester-brief.md" |
      sed -e "s|^Site: <address>|Site: $SITE|" -e "s|<address you can read>|none. You can't receive email.|"
    cat <<'TXT'

Your browser can't send anything: every request except GET is stopped before it leaves. A form that
passes the page's own checks will then fail to send or show an error. That failure is your browser's,
not the site's, so don't report it. What matters is what the page accepts or refuses before that
point. After a stopped request, reload the page before you go on.
TXT
  fi
  cat <<'TXT'

Stay on this site: when a link leads to another website, only note where it goes. Use the browser
tools (mcp__browser__...). Look at screenshots, not only at the page's text. Type into fields slowly,
one key at a time, the way a person does.

Write the report to report.md in the current folder. Create it early and add each issue as you find
it, so nothing is lost if you're cut off, then put it in order at the end. Save screenshots in the
shots folder.
TXT
} > "$SETUP/brief.txt"

cd "$OUT"
claude -p --strict-mcp-config --mcp-config "$SETUP/mcp.json" --setting-sources "" --permission-mode default \
  --tools "Read,Write,Edit" --allowedTools "mcp__browser,Read(./**),Write(./**),Edit(./**)" \
  --disallowedTools "mcp__browser__browser_run_code_unsafe,mcp__browser__browser_file_upload" \
  --max-budget-usd "$LIMIT" --output-format stream-json --verbose < "$SETUP/brief.txt" > "$OUT.log" 2>&1
echo "$OUT/report.md"
