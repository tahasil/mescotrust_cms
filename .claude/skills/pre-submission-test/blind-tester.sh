#!/bin/bash
# Runs one blind tester: a separate Claude session that knows nothing about this project, has only a
# browser, and plays one role from testers/. One at a time, never two side by side.
#
#   blind-tester.sh <phone-donor|help-seeker|keyboard-user> <site address> <round folder> [limit in dollars, default 15]
#   ADMIN_EMAIL=.. ADMIN_PASSWORD=.. blind-tester.sh <office-staff|office-lists> http://localhost:3199 <round folder> [limit]
#
# For the first three everything except GET is stopped inside the browser, so they're safe on the live
# demo: no form, payment, email or chat gets out. The two office ones save and delete things, so they only run
# on a localhost copy with made-up people. keyboard-user goes last: it also gets the pages nobody opened.
#
# The tester works in a folder of its own outside the project. Its report, screenshots and log are copied
# to <round folder>/testers/<role>/ every minute, so a restart doesn't lose them, and the pages it really
# opened are added to the round's list.
set -euo pipefail
ROLE=${1:?role: phone-donor, help-seeker, keyboard-user, office-staff or office-lists}
SITE=${2:?site address}
ROUND=${3:?round folder, made with round.js start}
LIMIT=${4:-15}
HERE=$(cd "$(dirname "$0")" && pwd)
PROJECT=$(cd "$HERE/../../.." && pwd)
BRIEF="$HERE/testers/$ROLE.md"
[ -f "$BRIEF" ] && [ "$ROLE" != _common ] || { echo "No such role: $ROLE" >&2; exit 2; }
[ -f "$ROUND/round.json" ] || { echo "No round in $ROUND. Start one with round.js start." >&2; exit 2; }
SITE=${SITE%/}
ROUND=$(cd "$ROUND" && pwd)

STAFF=
if [[ "$ROLE" = office-* ]]; then
  STAFF=yes
  : "${ADMIN_EMAIL:?ADMIN_EMAIL}" "${ADMIN_PASSWORD:?ADMIN_PASSWORD}"
  [[ "$SITE" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]] || { echo "$ROLE changes things: localhost only." >&2; exit 2; }
fi
setting() { sed -n "/^---\$/q;s/^$1: //p" "$BRIEF"; }

KEEP="$ROUND/testers/$ROLE"
[ ! -e "$KEEP/report.md" ] || { echo "$KEEP already has a report. Start a new round, or move it." >&2; exit 2; }
WORK=$(mktemp -d) # outside the project: the tester mustn't see the code
SETUP=$(mktemp -d)
mkdir "$WORK/shots"
trap 'rm -rf "$SETUP" "$WORK"' EXIT

cat > "$SETUP/readonly.ts" <<'TS'
export default async ({ page }) => {
  await page.context().route("**/*", (route) =>
    ["GET", "HEAD", "OPTIONS"].includes(route.request().method()) ? route.continue() : route.abort("blockedbyclient"),
  );
};
TS
CHROME=$(cd "$PROJECT" && node -e 'console.log(require("@playwright/test").chromium.executablePath())')
node -e '
const [chrome, setup, work, size, staff, device] = process.argv.slice(1);
console.log(JSON.stringify({ mcpServers: { browser: { command: "npx", args: ["-y", "@playwright/mcp@0.0.88", "--headless", "--isolated",
  "--executable-path", chrome, "--block-service-workers", ...(staff ? [] : ["--init-page", setup + "/readonly.ts"]), "--output-dir", work + "/shots", ...(device ? ["--device", device] : ["--viewport-size", size])] } } }));
' "$CHROME" "$SETUP" "$WORK" "$(setting Size)" "$STAFF" "$(setting Device)" > "$SETUP/mcp.json"

{
  sed '1,/^---$/d' "$BRIEF" | sed -e "s|<address>|$SITE|g" -e "s|<email>|${ADMIN_EMAIL:-}|" -e "s|<password>|${ADMIN_PASSWORD:-}|"
  echo
  cat "$HERE/testers/_common.md"
  if [ "$(setting Leftovers)" = yes ]; then
    printf '\nBefore you finish, also open each of these pages, the way your role would:\n'
    node "$HERE/round.js" unseen "$ROUND" | sed "s|^|$SITE|"
  fi
  [ -n "$STAFF" ] || cat <<'TXT'

You can't receive email or text messages. Your browser can't send anything either: every request except
GET is stopped before it leaves. A form that passes the page's own checks will then fail to send or show
an error. That failure is your browser's, not the site's, so don't report it. What matters is what the
page accepts or refuses before that point. After a stopped request, reload the page before you go on.
TXT
  cat <<'TXT'

Stay on this site: when a link leads to another website, only note where it goes. Use the browser
tools (mcp__browser__...). Look at screenshots, not only at the page's text. Type into fields slowly,
one key at a time, the way a person does.

Write the report to report.md in the current folder. Create it early and add each issue as you find
it, so nothing is lost if you're cut off, then put it in order at the end. Save screenshots in the
shots folder.
TXT
} > "$SETUP/brief.txt"
[ -z "${BRIEF_ONLY:-}" ] || { cat "$SETUP/brief.txt" "$SETUP/mcp.json"; exit 0; } # to read what a tester is told

mkdir -p "$KEEP"
keep() { rsync -a "$WORK/" "$KEEP/"; [ ! -f "$SETUP/session.log" ] || cp "$SETUP/session.log" "$KEEP/session.log"; }
(while sleep 60; do keep; done) > /dev/null 2>&1 &
COPIER=$!
trap 'kill $COPIER 2>/dev/null || true; wait $COPIER 2>/dev/null || true; keep; rm -rf "$SETUP" "$WORK"' EXIT

cd "$WORK"
ENDED=0
claude -p --strict-mcp-config --mcp-config "$SETUP/mcp.json" --setting-sources "" --permission-mode default \
  --tools "Read,Write,Edit" --allowedTools "mcp__browser,Read(./**),Write(./**),Edit(./**)" \
  --disallowedTools "mcp__browser__browser_run_code_unsafe,mcp__browser__browser_file_upload" \
  --max-budget-usd "$LIMIT" --output-format stream-json --verbose < "$SETUP/brief.txt" > "$SETUP/session.log" 2>&1 || ENDED=$?
cd "$PROJECT"
[ "$ENDED" = 0 ] || echo "The session stopped early (exit $ENDED, limit \$$LIMIT). The report holds what it had by then."
tail -1 "$SETUP/session.log" | grep -o '"total_cost_usd":[0-9.]*' || true
node "$HERE/round.js" seen "$ROUND" "$ROLE" "$SETUP/session.log" --site "$SITE"
echo "$KEEP/report.md"
