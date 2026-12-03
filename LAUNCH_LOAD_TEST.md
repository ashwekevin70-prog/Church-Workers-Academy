# Launch load test: 2,000-student intake with Facebook ads

Run this on a STAGING server the same size as production. Never on the live school (it creates real accounts).

## 1. Staging setup
- Same CPU, RAM and disk as production. Recommended start: 4 to 8 vCPU, 8 GB RAM, SSD.
- Behind Cloudflare with `TRUST_PROXY=1`, `NODE_ENV=production`, one copy of the app.
- Payments in test mode. Email on a test sender.
- Set `MAIL_PER_SEC=10` (only on Brevo or a paid Resend plan).
- Set `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET`. For the load test, leave Turnstile off on staging, since scripts cannot pass it.

## 2. Tests (run from a separate machine, not the server)
| Test | Command | Pass mark |
|---|---|---|
| Warm-up | `BASE_URL=https://staging.example.org N=200 CONC=50 node tests/load.mjs` | no errors, p95 under 3 s |
| Signup/login rush | `BASE_URL=https://staging.example.org N=1000 CONC=200 node tests/load.mjs` | no errors, p95 under 5 s |
| Launch size | `BASE_URL=https://staging.example.org N=2000 CONC=300 P95_MS=8000 node tests/load.mjs` | no errors, p95 under 8 s |

While each test runs, watch the server: CPU, memory, and `docker logs` or the app log for errors.

## 3. Also check by hand
- 20 phones on one Wi-Fi register and log in within 10 minutes: nobody sees "Too many attempts."
- Registration emails arrive within 2 minutes during the 1,000-student test.
- A test payment succeeds and the student gets access.
- Public pages load fast through Cloudflare. No `/api` or student page is cached.
- Restore from a backup once (`DISASTER_RECOVERY.md`).

## 4. Launch day
- Start with a small ad budget (about 100 signups), check the logs, then raise it in steps over several days.
- Keep one person watching the server and email queue during the first hours.
- If logins feel slow, the cause is CPU: add vCPUs. If emails are late, raise `MAIL_PER_SEC` or change plan.

## 5. When to move to PostgreSQL
Only if the tests above fail because of database waits (errors mentioning `SQLITE_BUSY`) after adding CPU. Not needed for 2,000 students if the tests pass.
