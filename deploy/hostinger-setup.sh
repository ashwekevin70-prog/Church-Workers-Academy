#!/usr/bin/env bash
# First-time setup of Church Workers Academy on a Hostinger VPS (Ubuntu 24.04). Run it once, as root,
# from inside the unzipped app folder:
#
#   sudo bash deploy/hostinger-setup.sh academy.yourdomain.org            # without Cloudflare
#   sudo bash deploy/hostinger-setup.sh academy.yourdomain.org cloudflare # with Cloudflare in front (recommended)
#
# It is safe to run again: it skips what is already done and never touches /etc/cwa.env or your data once they exist.
set -euo pipefail

DOMAIN="${1:-}"
MODE="${2:-}"
if [ -z "$DOMAIN" ]; then echo "Give your domain, for example: sudo bash deploy/hostinger-setup.sh academy.yourdomain.org"; exit 1; fi
if [ "$(id -u)" != "0" ]; then echo "Run this as root (sudo)."; exit 1; fi
if [ -n "$MODE" ] && [ "$MODE" != "cloudflare" ]; then echo "The second word can only be: cloudflare"; exit 1; fi

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/cwa
DATA=/var/lib/cwa
if [ ! -f "$SRC/server.js" ]; then echo "Run this from the unzipped app folder (server.js not found in $SRC)."; exit 1; fi

echo "== 1. System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl gnupg ufw unzip zip sqlite3 poppler-utils unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== 2. Node.js 22"
if ! node -v 2>/dev/null | grep -Eq '^v(2[2-9]|[3-9][0-9])\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -q nodejs
fi
node -v

echo "== 3. Caddy (HTTPS web server)"
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q && apt-get install -y -q caddy
fi

echo "== 4. App user, folders and code"
id cwa >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin cwa
mkdir -p "$APP/releases" "$DATA"
chown cwa:cwa "$DATA"; chmod 700 "$DATA"
REL="$APP/releases/$(date +%Y%m%d-%H%M%S)"
cp -a "$SRC" "$REL"
rm -rf "$REL"/academy.db* "$REL"/backups "$REL"/storage "$REL"/.env "$REL"/.git
chown -R root:root "$REL"
ln -sfn "$REL" "$APP/current"

echo "== 5. Settings file /etc/cwa.env"
if [ ! -f /etc/cwa.env ]; then
  TP=1; [ "$MODE" = "cloudflare" ] && TP=cloudflare
  cat > /etc/cwa.env <<EOF
# Church Workers Academy settings. After a change: sudo systemctl restart cwa
APP_SECRET=$(openssl rand -hex 32)
BASE_URL=https://$DOMAIN
PORT=3000
TRUST_PROXY=$TP
# The first admin is made from these two on the very first start. Change the password after you sign in.
ADMIN_EMAIL=
ADMIN_PASSWORD=
# The secret admin sign-in address (keep it private)
ADMIN_PATH=admin-$(openssl rand -hex 8)
CONTACT_EMAIL=
WHATSAPP=
# Paystack live secret key (Paystack dashboard > Settings > API Keys). Webhook URL: https://$DOMAIN/api/paystack/webhook
PAYSTACK_SECRET=
# Email: fill ONE of these two
RESEND_API_KEY=
BREVO_API_KEY=
MAIL_FROM=Church Workers Academy <no-reply@$DOMAIN>
MAIL_PER_SEC=2
REQUIRE_2FA=1
# Bot guard on sign-up (free at Cloudflare Turnstile)
TURNSTILE_SITEKEY=
TURNSTILE_SECRET=
# Encrypted off-site backups. Keep the passphrase in two safe places away from this server.
BACKUP_PASSPHRASE=
BACKUP_S3_ENDPOINT=
BACKUP_S3_BUCKET=
BACKUP_S3_REGION=
BACKUP_S3_KEY=
BACKUP_S3_SECRET=
EOF
  chmod 600 /etc/cwa.env
  echo "   Wrote /etc/cwa.env. Fill in ADMIN_EMAIL, ADMIN_PASSWORD and the keys before starting."
else
  echo "   /etc/cwa.env already exists; left as it is."
fi

echo "== 6. Service"
cp "$REL/deploy/cwa.service" /etc/systemd/system/cwa.service
systemctl daemon-reload
systemctl enable cwa >/dev/null

echo "== 7. Caddy site"
mkdir -p /var/log/caddy && chown caddy:caddy /var/log/caddy
sed "s/DOMAIN/$DOMAIN/" "$REL/deploy/Caddyfile" > /etc/caddy/Caddyfile
if [ "$MODE" = "cloudflare" ]; then
  sed -i 's|#TLS#|tls /etc/caddy/origin.pem /etc/caddy/origin.key|' /etc/caddy/Caddyfile
  if [ ! -f /etc/caddy/origin.pem ]; then
    echo "   Cloudflare mode: paste your Cloudflare Origin Certificate into /etc/caddy/origin.pem and its private key into"
    echo "   /etc/caddy/origin.key (see DEPLOY_HOSTINGER.md), then run: sudo systemctl reload caddy"
  else
    chown root:caddy /etc/caddy/origin.pem /etc/caddy/origin.key; chmod 640 /etc/caddy/origin.key
    systemctl reload caddy || systemctl restart caddy
  fi
else
  sed -i 's|#TLS#||' /etc/caddy/Caddyfile
  systemctl reload caddy || systemctl restart caddy
fi

echo "== 8. Firewall"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
if [ "$MODE" = "cloudflare" ]; then
  # Only Cloudflare may reach the web ports, so nobody can go around it or fake the visitor address
  ufw delete allow 80/tcp >/dev/null 2>&1 || true
  ufw delete allow 443/tcp >/dev/null 2>&1 || true
  for ip in $(curl -fsS https://www.cloudflare.com/ips-v4) $(curl -fsS https://www.cloudflare.com/ips-v6); do
    ufw allow proto tcp from "$ip" to any port 80,443 comment cloudflare >/dev/null
  done
else
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi
ufw --force enable >/dev/null
ufw status | head -5

echo "== 9. Daily database copy kept on this server (the app also makes encrypted off-site backups)"
cat > /etc/cron.daily/cwa-local-copy <<'EOF'
#!/bin/sh
mkdir -p /var/backups/cwa
sqlite3 /var/lib/cwa/academy.db ".backup '/var/backups/cwa/academy-$(date +%a).db'" 2>/dev/null || true
chmod 600 /var/backups/cwa/*.db 2>/dev/null || true
EOF
chmod 755 /etc/cron.daily/cwa-local-copy

echo
echo "Done. Next:"
echo "  1. sudo nano /etc/cwa.env      (fill in ADMIN_EMAIL, ADMIN_PASSWORD and your keys)"
echo "  2. sudo systemctl start cwa"
echo "  3. sudo journalctl -u cwa -n 20   (shows the secret admin address)"
echo "  4. Open https://$DOMAIN"
