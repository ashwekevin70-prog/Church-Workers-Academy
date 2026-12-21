# Going live on Hostinger

There are two ways. **Route A** is the one to use: every change pushed to GitHub is tested and then deployed to the VPS by itself. Route B (further down) is the manual way, kept as a fallback.

# Route A: automatic deploys from GitHub (Docker)

How it works: you (or Claude) push to `main` on GitHub. GitHub runs all the tests. If they pass, it asks Hostinger to build and start the new version on the VPS from `docker-compose.yml`. Caddy, inside the same project, gets the HTTPS certificate for churchworkersacademy.com by itself. Your database and uploads sit in a Docker volume (`cwa-data`) that every new version keeps.

## A1. Prepare the VPS (once)
- In hPanel open **VPS > Docker Manager** and let it install Docker if it asks.
- Ports **80** and **443** must be free for this project. Do not add another web server or a Traefik template on the same VPS.
- Other websites on the same VPS (for example Lead Engine on kevinashwe.com) go through the Academy's Caddy: each puts a `*.caddy` settings file in `/opt/caddy-sites` on the server, and Caddy reads it. An empty or missing folder is fine.
- If hPanel has a firewall for the VPS, allow ports 80 and 443 (and keep 22 for SSH).
- The repository is private. When Docker Manager asks for access to it, it shows a **deploy key**. Add that key on GitHub under the repository's **Settings > Deploy keys**, with **Allow write access** off. (The Hostinger Agent can do this step with you.)
- In hPanel turn on the weekly **VPS backups**.

## A2. The secrets on GitHub (once)
Open the repository on GitHub > **Settings > Secrets and variables > Actions**. Type each value there, never in a chat. Use only letters, numbers and `- _ . @ ! # %` in them: no spaces, commas, quotes or dollar signs.

**Secrets** (tab "Secrets", button "New repository secret"):

| Name | What to put |
|---|---|
| `HOSTINGER_API_KEY` | hPanel > your profile > **API** (hpanel.hostinger.com/profile/api) > generate a key |
| `APP_SECRET` | a long random string of letters and numbers, 40 or more characters (a password manager can make one). Never change it later: it signs everyone's sign-ins. |
| `ADMIN_PASSWORD` | the first admin password, 12 or more characters. Used only on the very first start. Change it after you sign in. |
| `ADMIN_PATH` | your secret admin address word, 8 to 60 letters, numbers, `-` or `_`, for example `staff-door-7Hq2xP9w`. You sign in at `https://churchworkersacademy.com/<that word>`. |
| `PAYSTACK_SECRET` | Paystack dashboard > Settings > API Keys & Webhooks > **live secret key** (`sk_live_...`). Can wait: without it the site runs but takes no payments. |
| `BREVO_API_KEY` | Brevo > your name (top right) > **SMTP & API** > **API keys** > Generate. Can wait: without it the site runs but sends no emails. |
| `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` | Amazon SES. In AWS, IAM > Users > create a user with only the `ses:SendEmail` permission, then Security credentials > Create access key. When these are set, emails go through SES and Brevo becomes the backup. The region is the repository variable `SES_REGION` (default `us-east-1`). |

Later, for off-site backups: `BACKUP_PASSPHRASE`, `BACKUP_S3_KEY`, `BACKUP_S3_SECRET` (and the variables `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`). For the sign-up bot check: secret `TURNSTILE_SECRET` and variable `TURNSTILE_SITEKEY`.

**Variables** (tab "Variables", button "New repository variable"):

| Name | What to put |
|---|---|
| `WHATSAPP` | the school's WhatsApp number with country code, digits only (optional) |
| `HOSTINGER_VM_ID` | **add this one last.** It switches deploys on. It is the number in the hPanel address of your VPS: `hpanel.hostinger.com/vps/123456/overview` means `123456`. |

The email address `admin@churchworkersacademy.com` and the domain `churchworkersacademy.com` are already the defaults. Add the variables `ADMIN_EMAIL`, `CONTACT_EMAIL` or `DOMAIN` only to change them.

## A3. Brevo (email)
1. Brevo > **Senders, Domains & Dedicated IPs > Domains > Add a domain**: `churchworkersacademy.com`.
2. Brevo shows a few DNS records (a `brevo-code` TXT, DKIM and DMARC). Add them in hPanel > **Domains > churchworkersacademy.com > DNS**. The Hostinger Agent can do this for you.
3. Keep **one** SPF record. If one already exists for Hostinger Email, add Brevo to it instead of making a second one, for example: `v=spf1 include:_spf.mail.hostinger.com include:spf.brevo.com ~all`.
4. Press **Authenticate** in Brevo. Emails go out from `no-reply@churchworkersacademy.com`. Your Hostinger mailbox `admin@churchworkersacademy.com` keeps working for replies.

## A4. Paystack
1. USD must be switched on for your business (you have asked Paystack).
2. Settings > API Keys & Webhooks: webhook URL `https://churchworkersacademy.com/api/paystack/webhook`.
3. The secret key goes in the GitHub secret `PAYSTACK_SECRET` (step A2). Until it is added the site runs but nobody can pay online. The deploy warns when it is missing or is a test key.

## A5. Deploy
- After `HOSTINGER_VM_ID` is added: GitHub > **Actions** > the latest "Test and deploy" run > **Re-run all jobs**. From then on every push to `main` deploys by itself.
- The run shows a green tick when the site answers at https://churchworkersacademy.com. The first deploy takes about 5 minutes.
- If a secret is missing, the run stops before touching the server and names the missing secret.
- Logs: hPanel > VPS > **Docker Manager** > church-workers-academy > `app` (the Academy) or `caddy` (HTTPS).

## A6. First sign-in
Open `https://churchworkersacademy.com/<your ADMIN_PATH>`, sign in with `admin@churchworkersacademy.com` and your `ADMIN_PASSWORD`, then **change the password and turn on 2-step login** (required for staff in production). Then work through the checklist at the end of this file.

# Route B: by hand on the server (fallback)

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

## Last checks before you announce the site (both routes)
- [ ] An uptime monitor (UptimeRobot, free) on `https://academy.yourdomain.org/healthz`.
- [ ] Sign in as admin, change the password, turn on 2-step login.
- [ ] Admin > Programmes: check the **fees in US dollars**: Certificate $25, Diploma $45, Advanced Diploma $70, Executive Diploma $120.
- [ ] Admin > Site: upload the logo, signature and a real home page photograph.
- [ ] Read Privacy, Terms and Refunds with a lawyer (see `LAUNCH.md`).
- [ ] Submit `https://academy.yourdomain.org/sitemap.xml` to Google Search Console.
- [ ] Open the site on two or three phones, including one outside Nigeria if you can (or ask a friend abroad).
