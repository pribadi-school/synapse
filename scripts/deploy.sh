#!/bin/bash
# Update the live site. Run on the server:  bash ~/repositories/synapse/scripts/deploy.sh
# git pull -> packages (only when changed) -> database -> restart -> health check. Safe to repeat.
set -euo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"; cd "$APP"
ACT=$(ls -d "$HOME"/nodevenv/"${APP#"$HOME"/}"/*/bin/activate 2>/dev/null | sort -V | tail -1 || true)
[ -n "$ACT" ] || { echo "Create the app in cPanel > Setup Node.js App first."; exit 1; }
set +u; source "$ACT"; set -u
[ -f .env ] || { echo "Missing $APP/.env (copy .env.example)."; exit 1; }
chmod 600 .env
git pull --ff-only
LOCK=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ "$(cat tmp/installed 2>/dev/null || true)" != "$LOCK" ]; then
  npm install --omit=dev --no-audit --no-fund
  mkdir -p tmp; echo "$LOCK" > tmp/installed
fi
node scripts/migrate.js
mkdir -p tmp; touch tmp/restart.txt
# LiteSpeed runs the app as "lsnode:<path>". Ending that one process makes the next visit start the new code.
pkill -u "$(id -u)" -f "lsnode:$APP/" 2>/dev/null || true
URL=$(grep -E '^BASE_URL=' .env | cut -d= -f2-); WANT=$(git rev-parse --short=7 HEAD)
for _ in 1 2 3 4 5; do
  sleep 3; BODY=$(curl -fsS -m 15 "$URL/healthz" 2>/dev/null || true)
  if [[ "$BODY" == *'"status":"ok"'* && "$BODY" == *"$WANT"* ]]; then echo "Live and healthy: $URL ($WANT)"; exit 0; fi
done
echo "WARNING: $URL/healthz did not confirm version $WANT. Last answer: ${BODY:-none}. Check $APP/stderr.log"; exit 1
