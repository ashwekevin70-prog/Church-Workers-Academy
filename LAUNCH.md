# Launch checklist

Putting the site on Hostinger: follow `DEPLOY_HOSTINGER.md` first, then this list.

Do these before real students pay. Tick each one.

## Test with real keys (about an hour)
- [ ] Ask Paystack to switch on USD (prices are in US dollars). Add PAYSTACK_SECRET, set the webhook, then make one real small payment as a student. Check the classes open and the receipt email arrives.
- [ ] Add RESEND_API_KEY or BREVO_API_KEY and verify your sending domain (SPF and DKIM). Register with a Gmail address and check the confirmation email is not in spam.
- [ ] On your own phone: log in, Profile > turn on notifications, then post a test announcement. Confirm the pop-up appears. On iPhone, add the site to the Home Screen first.
- [ ] Test the unsubscribe link in a received announcement.
- [ ] Optional: create the Turnstile widget and add its two keys.

## Your content
- [ ] Settings: WhatsApp number and group link, contact email, certificate signer, logo and signature.
- [ ] Programmes: check the fees (Certificate $25, Diploma $45, Advanced Diploma $70, Executive Diploma $120), pass marks, prerequisites, credit units and terms for degrees.
- [ ] Modules: PDF handouts, Vimeo or YouTube links, audio, quizzes, assignments.
- [ ] Content pages: About, Admissions, FAQ, When you can start, scholarships, statement of faith, accreditation (say only what is true).
- [ ] Have a lawyer review Privacy, Terms and Refunds. Students come from many countries and the server is in the USA. Ask them: must you register with Nigeria's NDPC and appoint a Data Protection Officer; do you need a representative in the EU or UK once you have many students there; and are standard contractual clauses needed with Hostinger and your other providers.

## Videos
- [ ] On Vimeo choose "Hide from Vimeo", limit playback to your domain and turn downloads off. These domain controls need a paid Vimeo plan.

## Safety
- [ ] HTTPS in front (Caddy or Cloudflare), NODE_ENV=production, a long APP_SECRET, TRUST_PROXY=1.
- [ ] Set ADMIN_PATH to your own long secret (or note the random one), bookmark it, and never share or link it.
- [ ] Change the admin password and turn on 2-step login for the admin and each lecturer (required in production).
- [ ] Optional but strong: restrict the admin address to your own IP or put it behind Cloudflare Access.
- [ ] Set up encrypted off-site backups (BACKUP_PASSPHRASE and BACKUP_S3_* in `.env.example`), then Admin > Backups > "Back up and test restore" must show OK twice. Store the passphrase in two safe places. Read `DISASTER_RECOVERY.md`.
- [ ] Review all 12 policies under Admin > Content with your leadership (and a lawyer for Privacy, Terms and Refund). Set the refund window under Admin > Academic.
- [ ] Open Admin > Academic and check the **Course readiness** list. Do not open a programme to students until its courses have a teaching handout, objectives, a practical assignment and an approved exam. Set the refund window (default 24 hours after registration).
- [ ] Open Admin > Exams and read every machine-written exam question by question (biblical accuracy, the right answer, ambiguity, difficulty, coverage of the course objectives), then press **Approve**. Students cannot take an exam until it is approved.
- [ ] Video lectures: host them on Vimeo or YouTube as private or unlisted, with downloads switched off and embedding limited to your site. Audio and videos are stream-only inside the Academy; handouts are view-only. Nothing can fully stop a determined person recording their own screen.
- [ ] Never send `academy.db`, `backups/` or `storage/` with the source code. Use `npm run pack` to build the distributable zip. If a database from a test machine was ever used live, change the secret admin address and the push-notification keys.
- [ ] Live test with real money (smallest amount): success, a closed checkout, a repeated webhook, and one refund through Admin > Payments. Send a real email to yourself and to a Gmail and a mobile-network address.
- [ ] Open the site on two or three real Android phones (small and large) and walk through: apply, pay, dashboard, a lesson, transcript, certificate verification by QR.
- [ ] Add an uptime monitor (UptimeRobot or similar) on `https://YOUR-DOMAIN/healthz`.
- [ ] Submit `https://YOUR-DOMAIN/sitemap.xml` to Google Search Console.

## After launch
- [ ] Watch the dashboard for the email queue (waiting or failed) and the daily backup note.
- [ ] Answer student questions quickly. It is the best retention tool you have.

## Before the new term (v3)
1. Upload a PDF handout for every course (Admin > Programmes > Edit module). The exam is written from it. Open Admin > Exams to check the questions, and fix any you do not like. Until a course has an exam, students cannot finish it.
2. Add a lecturer bio for each lecturer and write the assignment instructions (marks add up to 40) for the courses that need more than the standard one.
3. Admin > Site: upload the logo, signature and certificate background; check the home page text, add your social media handles, and set the donation purposes, bank details and the delivery fee for books.
4. Admin > Director view: invite the Director (Admin > Director view lists directors; the invitation email lets them choose a password).
5. Admin > Store admin: add your books. Digital books need a PDF; printed books need a stock number.
6. Edit the Fees and Privacy pages in Admin > Content if your site already existed: fees are paid in full, and the Privacy page should mention that sign-ins, study time and results are recorded.
7. If you do not use Docker, install `poppler-utils` so handouts show as page pictures.
8. Optional: set `ANTHROPIC_API_KEY` to let AI write the exams.
