# Church Workers Academy (v3.5.0)

An online Bible school: apply, qualify, pay, study, graduate, join the alumni forum.
Zero dependencies. Needs **Node 22.13 or newer**. Data lives in one SQLite file plus a `storage` folder.

## Run it
    ADMIN_EMAIL=you@yourdomain.org ADMIN_PASSWORD='strong-password' node server.js
Open http://localhost:3000. The server prints your **secret admin sign-in address** when it starts (see below). Without a Paystack or email key emails are logged, not sent. To try simulated payments on your own computer, also set `DEV_PAY=1` (it is ignored when `NODE_ENV=production`, and it must never be set on a public server). Without it, and without a Paystack key, payment is simply unavailable.

## Go live checklist
**On Hostinger:** follow `DEPLOY_HOSTINGER.md`. Route A deploys automatically from GitHub with Docker after the tests pass; Route B is by hand. It sets up everything below with one script (`deploy/hostinger-setup.sh`) and updates with `deploy/update.sh`.

0. Start from a clean copy: never deploy a folder that holds an `academy.db` or `backups/` from testing. `ADMIN_EMAIL` and `ADMIN_PASSWORD` are used only on an empty database, and in production the server refuses to start while any admin still has the built-in first-run password. Build the zip you share with `npm run pack`.
1. Copy `.env.example`, fill it in (APP_SECRET, BASE_URL, ADMIN_*, PAYSTACK_SECRET, RESEND_API_KEY or BREVO_API_KEY, MAIL_FROM) and set NODE_ENV=production.
2. Put it behind HTTPS. Easiest: Caddy (`academy.yourdomain.org { reverse_proxy localhost:3000 }`) or Cloudflare. Set TRUST_PROXY=1 behind Caddy or nginx (use 2 if there are two proxies), or TRUST_PROXY=cloudflare behind Cloudflare with the server firewalled to Cloudflare only.
3. Paystack dashboard: set the webhook URL to `https://YOUR-DOMAIN/api/paystack/webhook`.
4. Email: verify your sending domain with Resend or Brevo (SPF/DKIM) so mail reaches inboxes.
5. Mount a persistent disk for DATA_DIR (database, uploaded PDFs, nightly backups). Docker: `docker build -t cwa . && docker run -p 3000:3000 -v cwa-data:/data --env-file .env cwa`.
6. In Admin > Content, replace the draft Privacy Policy and Terms (have a lawyer review), add your statement of faith and accreditation.
7. In Admin > Programmes, set real tuition fees in US dollars (the seeded fees are samples) and add your modules. Paystack must have USD switched on for your business.

## Three sign-in doors
- **Students**: `Student login` on the site. Students only.
- **Lecturers and the Director**: `Staff login` in the footer. The admin invites a director under Admin > Director view.
- **Admin**: a secret address that is not linked anywhere (printed at start-up, shown in Admin > Settings, changeable there, or fixed with `ADMIN_PATH`). It is a separate page, marked noindex, never in the sitemap. The admin API is also behind the secret, so scanners that find `/admin` or `/wp-admin` see only the normal website.
- A wrong door gives the same answer as a wrong password, so nobody can tell which emails belong to staff.
- Brute-force defence: per-address and per-email limits, accounts lock for 15 to 30 minutes after 8 wrong passwords, and an address that keeps hammering the admin door starts getting "not found". Admin sessions last 8 hours, lecturers 24 hours, students 7 days. Every admin sign-in is logged and emailed to the admin, and failed attempts are logged.
- Staff must turn on 2-step login (authenticator app) before using staff tools. This is on by default in production (`REQUIRE_2FA=0` to turn it off).
- For even stronger protection put the secret address behind Cloudflare Access or an IP allow-list.

## How it works
- **Apply**: a student registers, confirms email and fills in the application form (contact, church and pastor, ministry years, education, programme, the intake to join, credentials, and a confirmation that it is true). If they meet the programme's rules (prerequisite done, credentials uploaded if required, no earlier revocation, programme set to instant admission) they are approved on the spot. Otherwise the application waits for staff review.
- **Pay and go**: approved students pay through Paystack. The webhook (or the return page) confirms the payment and opens the classes automatically. Safe to repeat: money is never counted twice.
- **Learn**: handouts are view-only (shown as page pictures with the student's name across them; there is no download). Videos are embedded streams (Vimeo or YouTube) with no file link. Each course has written assignments marked by lecturers and a final exam that the system marks at once (3 attempts each by default; answers are never sent to the browser). Lessons, assignments and exams are open only during the student's 30-day intake.
- **Graduate**: when every module is done and passed, the certificate is issued automatically (or after admin approval if you turn that off per programme). It has a serial number anyone can check at `/#verify`.
- **Alumni**: graduates keep their materials and gain the alumni forum.
- **Penalties**: Admin can revoke admission, deny a certificate (with or without a repeat order), or revoke an issued certificate. A student ordered to repeat pays the repeat fee (75% by default, change in Settings) when they apply again. Every action is emailed to the student and written to the activity log.
- **Announcements**: appear on the board, are emailed to the audience, and pop up on phones and laptops that turned notifications on.
- **More lecturers**: Admin > Lecturers. Each lecturer is limited to the programmes you choose and sees only those students and submissions.
- **Q&A page**: students have a Q&A page with three tabs: ask a question about any module, see their own questions and the answers, and search everyone's questions in their programmes. The same questions also appear inside each module.
- **Student questions**: every module has a Questions and answers box. Staff are emailed new questions; the student is emailed the answer; classmates can read the answers. Staff see all unanswered questions under Questions.
- **Sponsorship**: a pastor or church pays for many workers at once (Sponsor a worker). They get one code per place, optionally locked to a worker's email and emailed to that worker. The worker applies, then enters the code on the payment page and classes open. Admin can also create free code batches (Codes).
- **Scholarships**: students ask from the Scholarships page; the admin approves a share of the tuition (25 to 100 percent) and the student gets a code by email. Part-covered students pay the rest online.
- **Student numbers, grades and GPA**: each student gets a number (CWA-26-00001) on their first activation. Every course carries 3 credit units. Each course is marked out of 100: 40 marks for the written assignments and 60 for the final exam. The default pass mark is 85%; the transcript shows Credit (92+), Distinction (95+) or Not yet passed. The free course is different: one exam out of 100 graded Distinction (80+), Credit (70+) or Pass (60+). Courses with credits but no exam or assignment have no score and do not count toward GPA.
- **Certificates**: add your logo, a signature image and signer name under Settings.
- **Search engines**: public pages at `/programmes`, `/p/ID` (one per programme) and `/info/...` are real server-rendered pages with titles, descriptions, share previews, a sitemap and robots.txt. Share `/p/ID` links on WhatsApp and social media.
- **Bulk-mail rules**: announcement emails carry a one-click unsubscribe (required by Gmail and Yahoo). Receipts and password resets are not affected.
- **Staff safety**: optional 2-step login (Profile), activity log, CSV exports, suspend accounts.
- **Removing a student (v3.3)**: Admin > Students > the student > *Remove from school* (a reason is required). Nothing is deleted: the account is blocked, emails stop, active studies are put on hold, and grades, payments and certificates are kept. Use the *Removed students* filter to find them and *Restore student* to reopen the account and the studies. Suspending an account is different: it blocks login only and does not hide the student.

## Intake scholarships (v3.5)
Admin > Intakes > **Give a scholarship**: a share of tuition (1 to 100%) for everyone in an intake, the first N students, or students you tick. It applies at once to students waiting to pay (a full one opens their classes), and to new students while places last. One discount per place.

## 30-day intakes (v3.3)
Every programme (Certificate, Diploma, Advanced Diploma, Executive Diploma) lasts 30 days, and the school opens six intakes a year. The default dates are Feb 1 to Mar 2, Apr 1 to 30, Jun 1 to 30, Aug 1 to 30, Oct 1 to 30 and Dec 1 to 30. Change them in **Admin > Academics > Intakes** (written month-day, for example 04-01). A student chooses an intake when applying (and may still join up to 7 days after it starts, a setting on the same page). Lessons, assignments and exams are open only from the first to the last day of the student's run; a graduate keeps their materials; the free course has no run. When an intake ends and the programme is unfinished, the student moves to *repeat* (the repeat fee applies) and an administrator can instead use **Move to another intake** on the student file to keep their progress. Runs can be switched off in the same page, which returns the school to open, self-paced study. Dates are Nigerian dates (UTC+1). Each programme has its own fee.

## Quality control, pace and church overview (v3.4)
- **Readiness** (Admin or Director > Academics > Readiness): per course, the teaching material, the approved exam, the question mix (K knowledge, U understanding, A application) and three sign-offs: academic, biblical and practical. Each sign-off keeps the reviewer's name and date. The switch *Closed for any programme until every course is ready* is off by default.
- **Pace**: courses are spread evenly across the student's 30-day intake. The dashboard shows a *Your next action* box and a *Finish by* date per course. Reminders go out 7, 3 and 1 day before the intake ends.
- **Church overview** (Sponsor a worker page): places, use and progress of sponsored workers. A worker sees a tick box when entering a sponsor's code and chooses whether the sponsor may see their progress.

## Scale notes
- Reads are cached and gzip-compressed; the database runs in WAL mode with indexes; the email queue sends in the background at MAIL_PER_SEC (default 2, raise it on Brevo or a paid Resend plan).
- Heavy files never touch your server: video streams from Vimeo or YouTube. Keep PDFs under about 60 MB.
- Sign-ups and logins cost CPU on purpose (password hashing, scrypt N=2^15, r=8, p=3, about 0.2 second and 32 MB of memory each): roughly 5 per second per CPU core. When an intake opens and a few hundred students log in within minutes, they queue for a short time and then stay logged in; give the server at least 2 CPU cores and 1 GB of memory. Older, lighter hashes keep working and are upgraded at the student's next login.
- One server comfortably serves thousands of active students. **Run one copy of the app.** It keeps three things in memory: the login rate limits, a 10-second cache of signed-in users, and short response caches. With several copies, rate limits would be counted per copy, and a student you suspend or remove could stay signed in on another copy for up to 10 seconds. The scheduled jobs (closing ended intakes, intake reminders, weekly nudges) record what they did in the database, so running one twice does not send duplicates. The database is one SQLite file with automatic backups. If you ever outgrow this, move the database to Postgres and keep the rate limits and caches in a shared store before running several copies.

## Design notes (v3.4.3, v3.5)
- Colours: navy ink, burgundy for the step forward, and a forest-green rule (`--accent`) for frames and lines.
- One stylesheet, `public/style.css`, with the colours and fonts as variables at the top. Burgundy (`.btn.cta`) is for the single step forward on a page; ordinary buttons are navy (`.btn`) or outlined (`.btn alt`).
- Add a real photograph of your students in **Admin > Site > Home page photograph** (JPG, landscape, about 1600 pixels wide). It makes the biggest difference to how the school looks.
- Refresh the portal pictures after a big change with `python3 tests/e2e/make_screenshots.py`.

## Protecting course materials
Students can read and watch, but they are never given a file to download. Handouts are shown as pictures of the pages, and the PDF itself is never sent to the phone. The reader shows the student's name faintly across the page; this name is drawn by the browser on top of the pictures, not printed into them, so a page picture saved through the browser's developer tools has no name on it. Audio is streamed through the school, so its real address is never shown. Videos are embedded streams. Only enrolled students can open any of it.
No website can stop a screenshot, a screen recording or a photo of a screen, so this removes every download button and link and makes copying inconvenient. It does not make copying impossible. On Vimeo choose "Hide from Vimeo", restrict playback to your domain and turn downloads off.
Page pictures need the `poppler-utils` tools. The Docker image installs them. On a plain server run `apt install poppler-utils`. Without them the handout opens as a PDF inside the page instead (some phones will not show that).

## How courses are marked
- **Main courses**: written assignments add up to **40 marks** (marked online by the lecturer) and the exam is **60 marks** (marked automatically). The course is passed at **85%** (change it per programme). A student may retake the exam and resubmit an assignment; the best marks count.
- **The free course**: no written assignments. Each course ends with a digital exam that the system marks and grades at once. The certificate is a **certificate of attendance**.
- **Exams are written by the system from the uploaded handout.** Upload a PDF in Admin > Programmes > Edit module and the exam appears. Only the **admin and director** can read, change or rebuild an exam (Admin > Exams). Lecturers cannot see it. Students never see the answers.
- The built-in writer makes fill-the-gap multiple-choice questions from the handout's own sentences. For better questions set `ANTHROPIC_API_KEY` on the server: AI then writes the exam (the handout text is sent to Anthropic; switch it off in Admin > Exams). If AI fails the built-in writer is used, so an exam is always made.
- Scanned (picture) PDFs have no text to read. Paste the text of the handout in Admin > Exams, or type the questions yourself.
- Settings > Academy standard: when on (recommended), a course without an exam cannot be completed. Admin > Exams and the Director's dashboard show which courses still need an exam.

## What the system records
Sign-ins, the time each student spends studying (counted only while the page is open and the person is active), the courses and handouts they open, exams, assignments, payments and certificates. Teachers see this on a student's page under "Activity and time spent" and can download it as a spreadsheet; the Director sees totals. Records older than two years are deleted automatically. The seeded Privacy Policy says so; if you already edited your Privacy page in Admin > Content, add a sentence about it.

## Director, site editor, donations and store (v3)
- **Director**: a new role that sees the whole Academy (dashboard with growth, money, scholarship fund, pace, engagement, teaching load, course readiness and the store), reads students' activity and edits exams, and can change nothing else.
- **Site** (Admin > Site): logo (add or remove), signature, certificate background, school name, the home page text, social media handles, donation page, store delivery fee and certificate wording.
- **Donations** (`#donate`): choose what to support, suggested amounts, a message, bank-transfer details, and public figures for the scholarship fund. Admin > Donations lists gifts.
- **Store** (`#store`, manage in Admin > Store admin): digital books (PDF, downloaded after payment), printed books (address, stock, "posted" tracking) and links to buy elsewhere. Receipts are emailed.
- **Free course** (`#free`): anyone creates an account and starts at once.

## Learning from other online schools (v2.5)
Added after studying SNHU, WGU, ASU Online, Coursera, Penn State World Campus and Oregon State Ecampus.
- **Find my course** (`#finder`): three questions, then a recommended programme and the path after it.
- **Free preview**: the notes of the first course of each programme are public on its page. Admin > Programmes > Edit module > "Show the lesson notes as a free preview" turns it on or off for any course.
- **Cost and time guide** on every programme page: tuition (paid in full), the repeat fee and an estimated number of weeks.
- **Next intake banner**: computed from the intake dates (Admin > Academics > Intakes). The old Settings > Next intake date is used only if runs are switched off.
- **Pace tracker, class leaders and reminders**: students see On track, Ahead or Behind. An admin assigns a class leader from the student's page (the student is emailed). Staff see "My students" and "Falling behind" under Pace. A student two or more courses behind gets one kind email and phone notification a week. The suggested days per course is in Settings (default 14).
- **Sponsor progress**: the Sponsor page shows how each sponsored worker is doing.
- **Badges and sharing**: every valid certificate has a public badge (`/api/badge/SERIAL`), with WhatsApp, LinkedIn, copy-link and download buttons. Graduates also see their next programme on the pathway.
- **Help** (`#help`): searchable FAQ with WhatsApp and message buttons. **Ask us a question** (`#info`): the enquiry form goes to the admin inbox and the person gets a confirmation email.
- **Faculty** (`#faculty`): lecturers who have written a bio in their profile (admins are never listed). **Testimonies** (`#testimonies`): a student writes one with consent, an admin approves it under Admin > Testimonies. **Resources** (`#resources`): your news posts as articles.
Before you launch, fill in lecturer bios, check the intake dates (Admin > Academics > Intakes), assign class leaders and approve a few testimonies.

## Load test
`npm run load` simulates a rush of 300 students (sign up, log in, apply, pay, study) against a private test copy and prints speed per step. Try `N=1000 CONC=200 npm run load` for a bigger rush. Run it on the same kind of server you will use live, before each big intake. To test a staging server: `BASE_URL=https://staging.yourdomain.org N=200 node tests/load.mjs` (staging only, it creates real accounts; the staging server needs `TRUST_PROXY=1`).

## Tests
`npm test` runs the API tests (grading, academic administration, payments and refunds, backups included). `python3 tests/e2e/journey.py` walks a student through sign-up, application, a discount code, full payment, study and graduation in a real browser. `python3 tests/e2e/growth_smoke.py` and `python3 tests/e2e/growth_smoke2.py` open the new pages in a real browser and fail on any page error. The older `tests/e2e/run.py` is out of date with the current screens and is kept only for reference; it drives a real browser through 39 student and admin steps (needs Python with Playwright and Chromium). Backups: a plain copy of the database is saved every 6 hours in `backups/` (last 28 kept) and, once `BACKUP_PASSPHRASE` is set, a daily encrypted archive (database and uploads) is made, copied to your S3-compatible bucket and restore-tested weekly. See `DISASTER_RECOVERY.md`; restore with `node scripts/restore.mjs`.

## Known limits
- Push pop-ups carry a generic "new announcement" message; tapping opens the board. On iPhone the site must first be added to the Home Screen.
- Tuition is paid in full before classes open. Discount codes of any percentage (10, 25, 50, 100 and so on) lower the fee: create them under Admin > Codes. A student enters the code on the payment page, then pays what is left in full. Each code works once, for one programme, and only one code can be used on a place. Bank-transfer payments are recorded by the admin.
- Notifications, Turnstile and live Paystack/Resend/Brevo calls need real keys and could not be tested without internet; everything else was tested.
- WhatsApp alerts through the official WhatsApp Business API need a Meta or Twilio account and approved message templates, so they are not built in. Use the WhatsApp group link (Settings) and the share buttons instead.

## Developer notes
- There are no runtime dependencies, so there is no `package-lock.json` to maintain. If you use the optional linter, run `npm install` once and commit the `package-lock.json` it creates.
- `npm run check` (syntax check, no install needed), `npm test` (API tests), `npm run lint` (optional ESLint).
- Database: tables are created automatically on first start. Future schema changes go in the `MIGRATIONS` list in `lib/db.js`; they run once, in order, after an automatic backup.
- `.prettierrc` and `.editorconfig` are provided for new code. The existing code has not been reformatted.

## Optional bot protection
Create a free Cloudflare Turnstile widget, then set `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET`. The sign-up form then shows the human check.
