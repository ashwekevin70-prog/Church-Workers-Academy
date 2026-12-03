#!/usr/bin/env bash
# Install a new version. Upload and unzip the new zip anywhere (for example /root/new), then from inside that folder:
#   sudo bash deploy/update.sh
# It keeps your data and settings, starts the new version, checks it answers, and goes back to the old one if it does not.
set -euo pipefail
if [ "$(id -u)" != "0" ]; then echo "Run this as root (sudo)."; exit 1; fi
SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/cwa
if [ ! -f "$SRC/server.js" ]; then echo "Run this from the unzipped app folder."; exit 1; fi
OLD="$(readlink -f "$APP/current" || true)"

REL="$APP/releases/$(date +%Y%m%d-%H%M%S)"
cp -a "$SRC" "$REL"
rm -rf "$REL"/academy.db* "$REL"/backups "$REL"/storage "$REL"/.env "$REL"/.git
chown -R root:root "$REL"

# a copy of the database before the new version runs any changes on it
mkdir -p /var/backups/cwa
[ -f /var/lib/cwa/academy.db ] && sqlite3 /var/lib/cwa/academy.db ".backup '/var/backups/cwa/before-update-$(date +%Y%m%d-%H%M%S).db'"

ln -sfn "$REL" "$APP/current"
cp "$REL/deploy/cwa.service" /etc/systemd/system/cwa.service && systemctl daemon-reload
systemctl restart cwa

ok=0
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/healthz >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done

if [ "$ok" = "1" ]; then
  echo "The new version is running: $REL"
  ls -1dt "$APP"/releases/* | tail -n +6 | xargs -r rm -rf   # keep the last 5 versions
else
  echo "The new version did not start. Going back to the old one. Last log lines:"
  journalctl -u cwa -n 30 --no-pager || true
  if [ -n "$OLD" ]; then ln -sfn "$OLD" "$APP/current"; systemctl restart cwa; fi
  echo "If the new version changed the database, the copy made before the update is in /var/backups/cwa/."
  exit 1
fi
