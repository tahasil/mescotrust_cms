#!/usr/bin/env bash
# A copy of the working tree with its own local database and made-up people, for the admin step.
#   local-copy.sh make <folder>            copy the code and build it (heavy: run nothing else meanwhile)
#   local-copy.sh run <folder> [backup]    start its database and the site on http://localhost:3199
#                                          (emails go nowhere: they're kept in <folder>/mail)
# "run" stays in the foreground and stops both when it ends. The first run fills the database with the
# site's content from a backup (default: the newest one) and invented people. It never reads the project's .env.
set -euo pipefail
WHAT=${1:?make or run}
DIR=${2:?folder outside the project}
HERE=$(cd "$(dirname "$0")" && pwd)
PROJECT=$(cd "$HERE/../../.." && pwd)
PORT=3199
DB_PORT=27099
MAIL_PORT=3125
mkdir -p "$DIR"
DIR=$(cd "$DIR" && pwd)
case "$DIR/" in "$PROJECT"/*) echo "Use a folder outside the project." >&2; exit 2;; esac
SITE="$DIR/site"

case "$WHAT" in
make)
  mkdir -p "$SITE"
  rsync -a --delete --exclude .git --exclude '.env*' --exclude node_modules --exclude .next --exclude public/uploads --exclude private-uploads \
    --exclude .claude --exclude 'playwright-*' "$PROJECT/" "$SITE/"
  [ -d "$SITE/public/uploads" ] || cp -Rc "$PROJECT/public/uploads" "$SITE/public/uploads"
  [ -e "$SITE/node_modules" ] || ln -s "$PROJECT/node_modules" "$SITE/node_modules"
  cat > "$SITE/.env" <<ENV
MONGODB_URI=mongodb://127.0.0.1:$DB_PORT/probe
NEXTAUTH_SECRET=$(openssl rand -hex 24)
NEXTAUTH_URL=http://localhost:$PORT
NEXT_PUBLIC_SITE_URL=http://localhost:$PORT
PAYMENT_GATEWAY=ccavenue
CCAVENUE_MERCHANT_ID=1
CCAVENUE_ACCESS_CODE=X
CCAVENUE_WORKING_KEY=0123456789ABCDEF0123456789ABCDEF
CCAVENUE_GATEWAY_URL=http://127.0.0.1:9/none
SMTP_HOST=127.0.0.1
SMTP_PORT=$MAIL_PORT
SMTP_USER=local
SMTP_PASS=local
SMTP_FROM=MESCO local copy <site@example.com>
ADMIN_NOTIFICATION_EMAIL=office@example.com
ENV
  sed -i '' "s/localhost:3000/localhost:$PORT/g" "$SITE/playwright.config.js"
  cd "$SITE"
  env -u MONGODB_URI nice -n 10 npm run build
  ;;
run)
  BACKUP=${3:-$(ls -d "$PROJECT"/../mescotrust_cms_backups/*/database | tail -1)}
  mkdir -p "$DIR/db"
  trap 'kill $(jobs -p) 2>/dev/null; wait' EXIT
  trap 'exit 0' INT TERM
  mongod --dbpath "$DIR/db" --port $DB_PORT --bind_ip 127.0.0.1 --quiet > "$DIR/mongod.log" 2>&1 &
  until nc -z 127.0.0.1 $DB_PORT; do kill -0 $! || { tail -3 "$DIR/mongod.log" >&2; exit 1; }; sleep 1; done
  if [ ! -e "$DIR/db/filled" ]; then
    node "$HERE/seed-local.js" "$SITE" "$BACKUP" "mongodb://127.0.0.1:$DB_PORT/probe"
    touch "$DIR/db/filled"
  fi
  node "$HERE/mail-catcher.js" "$DIR/mail" $MAIL_PORT > /dev/null &
  cd "$SITE"
  env -u MONGODB_URI node node_modules/next/dist/bin/next start -p $PORT > "$DIR/site.log" 2>&1 &
  echo "http://localhost:$PORT/admin, super_admin@, admin@, editor@ and author@example.com, password Test-Admin-2026!"
  wait
  ;;
*) echo "make or run" >&2; exit 2;;
esac
