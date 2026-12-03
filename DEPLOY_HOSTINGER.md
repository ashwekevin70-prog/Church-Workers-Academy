# Going live on Hostinger

This puts the Academy on a Hostinger VPS in the USA, with Cloudflare (free plan) in front.
Allow about 2 hours the first time. You type commands into the VPS terminal (hPanel > VPS > Browser terminal, or SSH).

## 1. The right Hostinger plan
- Use a **VPS**, not shared web hosting or the "Node.js web app" hosting. The Academy runs all the time, keeps its own database file, and needs the `poppler-utils` program for handout page pictures. Only a VPS allows that.
- **KVM 2** (2 CPU, 8 GB memory) is enough for 10,000 students. KVM 1 is fine for the first few hundred.
- Operating system: **Ubuntu 24.04** (the plain one, without a control panel).
- Location: the USA is fine. Cloudflare keeps the pictures, fonts and code close to each student, so only the pages that change travel to the USA.
- In hPanel, turn on the weekly **VPS backups** too. They are a second safety net next to the Academy's own encrypted backups.

## 2. Cloudflare (free)
Cloudflare makes the site faster far from the USA, hides the server, and blocks attacks.
1. Create a free Cloudflare account and add your domain. Change the domain's nameservers to the two Cloudflare gives you (at the place you bought the domain).
2. **DNS:** add an `A` record for `academy` (or `@`) pointing to your VPS IP address, with the orange cloud **on**.
3. **SSL/TLS > Overview:** choose **Full (strict)**.
4. **SSL/TLS > Edge Certificates:** turn on **Always Use HTTPS**.
5. **SSL/TLS > Origin Server > Create Certificate:** keep the defaults (15 years) and press Create. Leave the page open; you paste the two blocks in step 4 below.
6. **Security > WAF > Custom rules:** add a rule named "Paystack webhook": *URI Path equals* `/api/paystack/webhook`, action **Skip** (all remaining custom rules, Bot Fight Mode and Super Bot Fight Mode). Without it Cloudflare may block Paystack's payment messages and students' classes would not open after paying.
7. Leave caching on the defaults. The Academy marks what may be cached, and nothing under `/api/` is cached.

## 3. Put the code on the server (from GitHub)
The code lives in your private GitHub repository `ashwekevin70-prog/church-workers-academy`. The server gets its own read-only key, so it can download the code but never change it.

On the server:
```
apt-get install -y git
ssh-keygen -t ed25519 -f ~/.ssh/cwa_deploy -N "" -C "hostinger-vps"
cat ~/.ssh/cwa_deploy.pub
```
Copy the line it prints. On GitHub open the repository > **Settings > Deploy keys > Add deploy key**, paste it, name it "Hostinger VPS" and leave **Allow write access** off. Then on the server:
```
printf 'Host github.com\n  IdentityFile ~/.ssh/cwa_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
git clone git@github.com:ashwekevin70-prog/church-workers-academy.git /root/cwa-src
cd /root/cwa-src
sudo bash deploy/hostinger-setup.sh academy.yourdomain.org cloudflare
```
(Answer `yes` the first time git asks whether to trust github.com.)

The script installs Node.js 22, Caddy (HTTPS), poppler and the firewall, creates the `cwa` service and writes your settings file. The firewall lets only Cloudflare reach the web ports.

(Not using Cloudflare? Leave off the word `cloudflare`. Caddy then gets a free certificate by itself.)

## 4. The Cloudflare certificate
```
sudo nano /etc/caddy/origin.pem     # paste the "Origin Certificate" block, save (Ctrl+O, Enter, Ctrl+X)
sudo nano /etc/caddy/origin.key     # paste the "Private Key" block, save
sudo chown root:caddy /etc/caddy/origin.*; sudo chmod 640 /etc/caddy/origin.key
sudo systemctl reload caddy
```

## 5. Your settings
```
sudo nano /etc/cwa.env
```
Fill in at least `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CONTACT_EMAIL`, `WHATSAPP`, `PAYSTACK_SECRET`, one email key and `MAIL_FROM`. `APP_SECRET`, `BASE_URL`, `TRUST_PROXY` and a private `ADMIN_PATH` are already filled in. Then:
```
sudo systemctl start cwa
sudo journalctl -u cwa -n 20
```
The log shows **the secret admin address**. Save it in your password manager. Open `https://academy.yourdomain.org`.

## 6. Paystack in US dollars
1. Ask Paystack to switch on **USD payments** for your business (from the dashboard settings, or through Paystack support). They will ask for a USD (domiciliary) bank account for your payouts. Until USD is on, payments fail with a currency error, so do this first.
2. **Settings > API Keys & Webhooks**: copy the live **secret key** into `PAYSTACK_SECRET`. Set the webhook URL to `https://academy.yourdomain.org/api/paystack/webhook`.
3. `sudo systemctl restart cwa`, then make one small real payment yourself and check that the classes open and the receipt email arrives.

Students pay in dollars with a card from almost any country, and their bank converts from their own currency. The Fees page, the pay page and the Terms say so.

## 7. Email
Make an account at Resend or Brevo, add your domain there, and copy the DNS records they give you (SPF, DKIM, and a DMARC record) into **Cloudflare DNS** with the cloud **grey** (DNS only). Put the key in `/etc/cwa.env` and restart. Register with a Gmail address to check the email does not go to spam.

## 8. Backups off the server
1. Make a bucket at Backblaze B2 or Cloudflare R2 (both cheap; R2 has no download fees).
2. Fill the `BACKUP_*` lines in `/etc/cwa.env`. Choose a long `BACKUP_PASSPHRASE` and keep it in two safe places away from the server. Without it a backup cannot be opened.
3. Restart, then Admin > Backups > **Back up and test restore** must show OK.

The server also keeps a plain copy of the database for each of the last 7 days in `/var/backups/cwa/`.

## 9. Installing a new version
Every change goes to GitHub first, where the tests run by themselves (the **Actions** tab shows a green tick when they pass). When the tick is green, on the server:
```
cd /root/cwa-src && git pull && sudo bash deploy/update.sh
```
It saves a copy of the database, starts the new version, checks that it answers, and goes back to the old version by itself if it does not.

## Useful commands
| What | Command |
|---|---|
| Is it running? | `systemctl status cwa` |
| Recent log | `journalctl -u cwa -n 50` |
| Restart after changing settings | `sudo systemctl restart cwa` |
| Web server log | `tail -f /var/log/caddy/cwa.log` |
| Disk space | `df -h /` |

## Last checks before you announce the site
- [ ] An uptime monitor (UptimeRobot, free) on `https://academy.yourdomain.org/healthz`.
- [ ] Sign in as admin, change the password, turn on 2-step login.
- [ ] Admin > Programmes: check the **fees in US dollars**: Certificate $25, Diploma $45, Advanced Diploma $70, Executive Diploma $120.
- [ ] Admin > Site: upload the logo, signature and a real home page photograph.
- [ ] Read Privacy, Terms and Refunds with a lawyer (see `LAUNCH.md`).
- [ ] Submit `https://academy.yourdomain.org/sitemap.xml` to Google Search Console.
- [ ] Open the site on two or three phones, including one outside Nigeria if you can (or ask a friend abroad).
