// The written pages of the Academy: About, Recognition, the twelve institutional policies and the academic structure.
// Numbers that must agree with the software (marks, pass mark, grade bands, attempts, repeat fee, refund window) are written as
// {{tokens}} and filled in from the same settings the software uses, so a policy page can never disagree with the system.
// An administrator can edit any page in Admin > Content; a page that has been edited is never overwritten by an update.
import {setting} from './core.js';
import {POLICY} from './domain.js';

export const SCHOOL = 'The School of the Local Church';
export const CAMPUS = 'Church Workers Academy';

const intSet = (k, d) => { const n = parseInt(setting(k, String(d)), 10); return Number.isFinite(n) && n > 0 ? n : d; };
export const tokens = () => ({
  school: SCHOOL, campus: CAMPUS,
  assignment_marks: POLICY.assignments, exam_marks: POLICY.exam, pass_default: POLICY.pass, distinction: POLICY.distinction, credit: POLICY.credit,
  free_distinction: POLICY.attendance_bands.distinction, free_credit: POLICY.attendance_bands.credit, free_pass: POLICY.attendance_bands.pass,
  exam_attempts: intSet('quiz_attempts', 3), assignment_attempts: intSet('assignment_attempts', 2), repeat_percent: intSet('repeat_percent', 75),
  refund_hours: intSet('refund_hours', 24), pace_days: intSet('pace_days', 14), retention_years: 2,
});
export const fill = body => { const t = tokens(); return String(body ?? '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in t ? String(t[k]) : m)); };

// the twelve institutional policies, in the order shown on the Policies page
export const POLICIES = [
  ['academic-regulations', 'Academic Regulations', 'How studies are organised: structure, 21-day intakes, progress, integrity, probation and deferment.'],
  ['admission-policy', 'Admission Policy', 'Who may apply, how applications are decided and what the Academy needs from you.'],
  ['examination-policy', 'Examination Policy', 'How exams are set, taken, marked, deferred and appealed.'],
  ['assessment-grading-policy', 'Assessment and Grading Policy', 'The one official way every course, GPA and classification is calculated.'],
  ['graduation-requirements', 'Graduation Requirements', 'What you must complete before a qualification is awarded.'],
  ['certificate-issuance-policy', 'Certificate Issuance Policy', 'How certificates are issued, verified, denied or revoked.'],
  ['student-code-of-conduct', 'Student Code of Conduct', 'What the Academy expects of every student.'],
  ['lecturer-code-of-conduct', 'Lecturer Code of Conduct', 'What the Academy expects of every lecturer and staff member.'],
  ['refunds', 'Refund Policy', 'When tuition and other payments are refunded and how to ask.'],
  ['privacy', 'Privacy Policy', 'What we collect, why, how long we keep it and who can see it.'],
  ['terms', 'Terms and Conditions', 'The terms on which you use the Academy.'],
  ['discipline-process', 'Discipline Process', 'How a breach of the rules is handled: three levels, written notice, your reply and your right of appeal.'],
  ['complaints-appeals-policy', 'Complaints and Appeals Policy', 'How to complain, and how to appeal a result or a decision.']
];

// questions added to the FAQ after it was first written; on a live site only the missing ones are added (see db.js)
export const FAQ_MORE = [["How long is each programme?","Every paid programme lasts 21 days. The free course lasts 7 days. The Academy opens six intakes each year. You join one intake when you apply, and your lessons open on its first day. If you need more time, ask on the portal before the end of Day 21 for one extension of 5 days. No reason is needed."],["Can I pay in instalments?","No. Tuition is paid in full online before you can enter the student portal. A discount, scholarship or sponsorship code can lower the fee. See the Scholarship page, or ask your pastor or church to sponsor you."],["Can I get my money back?","Yes, if you ask within {{refund_hours}} hours of your registration. Your tuition is then refunded in full and your place is withdrawn. Read the Refund Policy for the details."],["Do I need a letter from my pastor?","You must be a born-again member of a local church, active in that church and recommended by your pastor. A leader who asks to skip an earlier programme sends a letter from their pastor or overseer (Recognition of Prior Learning)."],["Do I need any training before I apply?","No. The first programme of the Church Workers track needs no earlier training. Each higher programme needs the programme before it, or a review of your earlier training (Recognition of Prior Learning)."],["How many times can I take an exam?","Up to {{exam_attempts}} times, each at least 2 hours after the last, with a fresh draw of questions. Your best attempt counts. You see your result as soon as you finish."],["How many times can I send an assignment?","You send it once, and you may send it once more after your tutor's feedback, within 7 days and before your intake closes. Your better mark counts."],["What if I am sick on the day of my exam?","Ask for the exam to be deferred. Open your dashboard, press Ask to defer an exam, and give the reason and any proof. The school replies by email with a new date. A deferred exam does not use up one of your tries."],["What happens if I fall behind?","Your dashboard shows your progress and the date to finish each course. Handouts that are already open wait for you, and you may catch up at up to four handouts a day. If you fall behind, you get a reminder, and your class leader may contact you."],["What happens when my intake ends?","Your lessons, assignments and exams close when the intake ends, or at the end of your 5-day extension. Work sent in after its due day but before then is marked in full. If illness, bereavement or an emergency stopped you, write to the school on the Contact page and ask to move to the next intake. You keep the work you have done and pay no repeat fee."],["What must I do to graduate?","1. Pass every course of your programme.\n2. Accept the Student Rules and keep them.\n3. Record a short, honest video review of the programme (every programme except the free course).\n\nRead Graduation Requirements for the full list."],["What is the video review?","Before you graduate, you record a short, honest video about the programme, in the student portal. The Academy must accept it before your certificate is issued. The free course does not need one."],["Do I get a printed certificate?","Your certificate is kept in your account. You can print it or save it as a PDF at any time. Anyone can check it by scanning its QR code or by entering its serial number on the Verify a certificate page."],["Can I still see my courses after I graduate?","Yes. You keep access to all your course materials. Your transcript and certificate stay in your account."],["What can I study after this programme?","Each programme leads to the next one in its track. When you graduate, your dashboard shows the next programme you can apply for."],["Does the free course give a certificate?","Yes, a certificate of attendance. It says so on its face. It is not a qualification."],["What is the school's WhatsApp number?","It is on the [Contact page](/#contact). For a quick answer at any time, press Ask at the bottom of any page."]];
// added later still, with its own one-time flag, so a question the administrator deleted from the first set is never put back
export const FAQ_MORE2 = [["Who founded the school?", "Kevin Ashwe, Senior Pastor of Gracedale Church, Abuja, Nigeria, founded the school."],
  ["Are there live classes?", "No, not for now. There is no set class time. During your 21-day intake you study online at the times that suit you: your lessons, handouts, assignments and exams are all on your course page. Your dashboard shows the date to finish each course."]];
// the rules settled on 30 December 2026: questions added to the FAQ once
export const FAQ_MORE3 = [["What if I am ill or have an emergency?", "Write to the school on the Contact page and ask to defer. You move to the next intake and keep the work you have done, without paying the repeat fee."], ["What happens if I break a rule?", "The Academy follows its Discipline Process. You are told in writing what is said, you have 5 working days to answer, and you may appeal any decision. Its first aim is that you are restored. Read the Discipline Process on the Policies page."], ["What does a credit unit mean?", "One credit unit is 10 hours of study, practice and assessment. Each programme page shows its credit units."]];
export const PAGES = {
  calendar: ['When you can start', `## Six intakes a year
Every programme (Certificate, Diploma, Advanced Diploma and Executive Diploma) lasts 21 days, and the Academy opens six intakes each year. Apply, choose the intake you want to join, and pay your tuition. Your lessons open on the first day of your intake.

## Studying inside your intake
Your lessons, assignments and exam are open from the first day of your intake to its last day. Take each exam when you are ready and you will see your result immediately after it. Finish every course before your intake ends. Any student may ask on the portal, before the end of Day 21, for one extension of 5 days. No reason is needed. Work sent in after its due day but before the end of the intake, or of the extension, is marked in full. Work not in by then cannot be marked in that intake. A student who defers for illness, bereavement or an emergency moves to the next intake and keeps their progress, without the repeat fee. A student who repeats a programme, by choice or after failing, pays {{repeat_percent}}% of the tuition fee.

## When each day opens
Students join from many countries. Each day opens at 5:00 a.m. Lagos time (West Africa Time), for every student. If you live in another country, the portal shows you that time in your own zone. Day 1 of your intake opens at that hour, and so does every day after it.

## Joining late
You may still join an intake for a few days after it starts. The dates of the intakes open to you are shown below.`],
  admissions: ['Admissions', `## Who may apply
Church workers, ministry leaders and pastors, and anyone who is called to serve the local church. Each programme page says who it is for and whether it asks for credentials or a recommendation from your pastor.

## How to apply
1. **Choose your programme.** Each lasts 21 days. If you are not sure, use **Find my course**.
2. **Check the entry requirements** on the programme page.
3. **Choose your intake and apply.** The Academy opens six intakes a year. Complete the application form. You do not need an account to apply. Our prospectus comes to your email as soon as you send it.
4. **Receive your admission decision.** Our admissions team reviews your application and emails you the decision, usually within a few working days. Some programmes ask for documents or for a pastor's recommendation first.
5. **Pay your tuition** securely online, from the private link in your admission email. Your place in the intake is confirmed when payment is received, and your login details for the student portal come to your email straight away.
6. **Your lessons open on the first day of your intake.** You study in the student portal.
7. **Finish all your courses inside the 21 days.** Your lessons, assignments and exams close when the intake ends. When every course is passed, your certificate is issued.

## What you need
- A phone, tablet or computer with an internet connection. Lecture notes are read online and audio uses very little data.
- A valid email address, because that is where we send your receipt and your notices.
- Enough English to read the lecture notes, write your assignments and sit your exams. All teaching, materials, exams and support are in English.
- For any programme except the free course, a debit or credit card, or a bank account, that can make an online payment. Fees are set in US dollars and are currently paid in Nigerian naira at the rate shown on the payment page. If your account is in another currency, your bank converts the amount.
- For programmes above the Certificate level, the earlier programme or equivalent experience (see the programme page).

## Fees and refunds
Fees are set in **US dollars** and are on each programme page and under **Fees and how to pay**. If you change your mind, tuition is refunded in full when you ask within **{{refund_hours}} hours of your registration**. See the Refund Policy.

## Help with fees
A scholarship may cover part or all of your tuition, and a church or sponsor may pay for you. See **Scholarships** and **Sponsor a worker**.

## Handouts are view only
All handouts are read on the Academy portal. They cannot be downloaded, printed, copied or shared.

## How you are assessed
In every main course your assignments carry **{{assignment_marks}} marks** and your exam carries **{{exam_marks}} marks**. The pass mark is **{{pass_default}}%**. Read the Assessment and Grading Policy for the full details, and the Admission Policy for the rules we apply to every applicant.`],
  about: ['About us', `## Who we are
**{{school}}** is an educational and training institution that equips the local church: its workers, its leaders and its pastors.

**{{campus}}** is the flagship online campus of {{school}}. It is a subsidiary of {{school}}, and it is the learning platform where the School's programmes are taught, studied, assessed and certified.

## Mission
To train church workers, leaders and pastors in the character, skill and structure needed to serve the local church with excellence, so that every house of God is well ordered, well led and fruitful.

## Vision
A trained worker in every department, a trained leader over every team and a trained shepherd in every pulpit.

## Core values
**Faithfulness. Order. Excellence. Loyalty and unity. Integrity. Fruitfulness.**

## What we award
{{campus}} awards its own institutional qualifications: the Certificate, the Diploma, the Advanced Diploma and the Executive Diploma, across five levels: Church Workers (Level 100), Church Leaders (Level 200), Pastors (Level 300), Executive Leadership (Level 400) and Church Growth (Level 500). Read what that means, and what it does not mean, on the Recognition page.

## How we are run
Our academic rules are public. See the Academic structure and the twelve institutional policies, including the Assessment and Grading Policy, the Examination Policy and the Complaints and Appeals Policy.`],

  accreditation: ['Recognition and accreditation', `## What our qualifications are
{{campus}} awards its own institutional qualifications on behalf of {{school}}: the Certificate, the Diploma, the Advanced Diploma and the Executive Diploma. They are ministry training qualifications, awarded for completed training in church work, church leadership and pastoral governance.

## What they are not
Our qualifications are awarded by the institution itself. They are not accredited or recognised by a government body or by an external accrediting authority, and they are not university qualifications. We make no such claim anywhere on this site.

If the Academy later receives accreditation or recognition from an external body, this page will name the body, what it covers and the date. Until it does, none is claimed.

## Using your results elsewhere
A student who wishes to use Academy results towards study at another institution should first confirm with that institution whether it will accept them.

## Checking a certificate
Every certificate carries a serial number and a QR code. Scanning the code, or entering the serial number on the Verify a certificate page, shows the holder's full name, the qualification, the date of issue, the serial number and whether the certificate is currently valid or has been revoked.`],

  faith: ['Statement of Faith', "This is what Church Workers Academy believes and teaches. Every lecturer teaches in line with it. Students come from many churches, and we welcome every student who is born again and serves in a Bible-believing local church.\n\n## The Bible\nWe believe the Bible, the Old and New Testaments, is the inspired Word of God. It is true, it has full authority, and it is enough for faith and for life. Everything we teach is measured by it.\n\n> \"All scripture is given by inspiration of God, and is profitable for doctrine, for reproof, for correction, for instruction in righteousness: that the man of God may be perfect, throughly furnished unto all good works.\" 2 Timothy 3:16-17\n\n## God\nWe believe in one God, eternal, who exists as three persons: the Father, the Son and the Holy Spirit. He created all things, He rules over all things, and He is holy, just and full of love.\n\n> \"Hear, O Israel: The LORD our God is one LORD.\" Deuteronomy 6:4\n\n## Jesus Christ\nWe believe Jesus Christ is the Son of God, fully God and fully man. He was born of the virgin Mary, lived without sin, died on the cross for our sins, and rose bodily from the dead on the third day. He ascended to heaven, where He sits at the right hand of the Father, and He is the only way to God.\n\n> \"Jesus saith unto him, I am the way, the truth, and the life: no man cometh unto the Father, but by me.\" John 14:6\n\n## The Holy Spirit\nWe believe the Holy Spirit convicts the world of sin, gives new birth to those who believe, and lives in every believer. We believe in the baptism of the Holy Spirit and that His gifts are for the church today. He gives power to witness, to serve and to live a holy life.\n\n> \"But ye shall receive power, after that the Holy Ghost is come upon you: and ye shall be witnesses unto me.\" Acts 1:8\n\n## Sin and salvation\nWe believe every person has sinned and needs a Saviour. Salvation is a free gift of God's grace. It is received by repentance and faith in Jesus Christ, not earned by works. Everyone who believes is born again and becomes a child of God.\n\n> \"For by grace are ye saved through faith; and that not of yourselves: it is the gift of God: not of works, lest any man should boast.\" Ephesians 2:8-9\n\n## Holy living\nWe believe that those who are saved are called to live holy lives, to be faithful in prayer and the Word, and to walk in love, honesty and humility. Grace does not excuse sin. It teaches us to say no to it.\n\n> \"Follow peace with all men, and holiness, without which no man shall see the Lord.\" Hebrews 12:14\n\n## The church\nWe believe the church is the body of Christ, and Christ is its head. Every believer belongs to it. We believe in the local church as God's plan for every believer: a family that gathers, worships, learns, serves and grows together, under the care of pastors God has given.\n\n> \"Not forsaking the assembling of ourselves together, as the manner of some is.\" Hebrews 10:25\n\nWe believe in water baptism by immersion for those who have believed, and in the Lord's Supper as a remembrance of Christ's death until He comes.\n\n## Service in the house of God\nWe believe every believer is called to serve. The usher, the choir member, the media worker, the cleaner and the pastor all serve the same Lord. God gives gifts to every member, and each one is to be used faithfully for the good of the body. Serving is ministry, and faithful service is rewarded by God.\n\n> \"As every man hath received the gift, even so minister the same one to another, as good stewards of the manifold grace of God.\" 1 Peter 4:10\n\nWe believe in order in the house of God, in loyalty, and in honouring those God has placed over us in the Lord.\n\n## Soul winning\nWe believe the church is sent to the world. Every believer is called to share the gospel, win souls and make disciples. A healthy church is a church that grows, by bringing people to Christ and building them up in Him.\n\n> \"Go ye therefore, and teach all nations, baptizing them in the name of the Father, and of the Son, and of the Holy Ghost.\" Matthew 28:19\n\n## Prayer and healing\nWe believe in the power of prayer. We believe God still heals the sick, delivers the oppressed and answers those who call on Him in faith.\n\n> \"And the prayer of faith shall save the sick, and the Lord shall raise him up.\" James 5:15\n\n## Giving\nWe believe in giving to God and to His work, cheerfully and faithfully, as an act of worship and partnership in the gospel.\n\n## The return of Christ\nWe believe Jesus Christ will come again, personally and visibly. The dead will be raised. God will judge all people. Those who belong to Christ will live with Him forever, and those who reject Him will be separated from Him forever.\n\n> \"For the Lord himself shall descend from heaven with a shout, with the voice of the archangel, and with the trump of God: and the dead in Christ shall rise first.\" 1 Thessalonians 4:16\n\n## What this means for our students\nYou do not have to belong to a particular church or denomination to study with us. You must be born again and serving, or ready to serve, in a local church, with the support of your pastor. We teach from the beliefs above, and we honour your pastor and your church. Where churches differ on smaller matters, we teach the principle and leave the practice to your local church.\n\nQuestions about what we believe are welcome. [Contact us](/#contact)."],

  faq: ['FAQ', `## Who can enrol?
Any born-again church member recommended by their pastor. Higher programmes need the programme before them, or a credential review (Recognition of Prior Learning).

## How do I start?
Apply with one form and our prospectus comes to your email. When you are admitted, pay your tuition from the private link we send. Your login details follow, and your lessons open on the first day of your intake.

## Can I study from any country?
Yes. The Academy is fully online and students join from many countries. Lectures, handouts, exams and support are all in English.

## What currency are the fees in?
Fees are set in US dollars, and at the moment they are paid in Nigerian naira at the exchange rate shown on the payment page. You see the exact naira amount before you pay. Cards from most countries work: if your card is in another currency, your bank converts the amount and may add a small fee. Every programme is paid except the free course, which costs nothing.

## What time zone are the intake dates in?
Each day of an intake opens at 5:00 a.m. Lagos time (West Africa Time), for every student. If you live in another country, the portal shows you that time in your own zone.

## Can I download the lectures?
No. Handouts are view only. You read them on the Academy's pages, and they cannot be downloaded, printed, copied or shared. The Academy does not offer audio or video lectures: it teaches through written handouts. This protects the Academy's teaching and your fellow students.

## How are courses marked?
Every main course is marked out of 100: {{assignment_marks}} marks for written assignments and {{exam_marks}} marks for the examination. The pass mark is {{pass_default}}% unless the programme page says otherwise. See the Assessment and Grading Policy.

## What if I fail or am denied a certificate?
You may repeat the programme at {{repeat_percent}}% of the tuition fee.

## Is the qualification accredited?
No external accreditation is claimed. See the Recognition page for exactly what our qualifications are.

## How can someone check my certificate?
They scan the QR code on it, or enter its serial number on the Verify a certificate page.

` + [...FAQ_MORE2, ...FAQ_MORE, ...FAQ_MORE3].map(([h, t]) => `## ${h}\n${t}`).join('\n\n')],

  privacy: ['Privacy Policy', `## Who we are
{{campus}}, a subsidiary of {{school}}, runs this website and is responsible for the personal information described here (the "data controller"). We are based in Nigeria and our students live in many countries. This policy is written to meet the Nigeria Data Protection Act 2023 and the main laws that protect our students elsewhere, including the EU and UK General Data Protection Regulation (GDPR), South Africa's POPIA, Kenya's Data Protection Act 2019, Ghana's Data Protection Act 2012, Brazil's LGPD and the privacy laws of US states such as California. You can reach us, and our data protection contact, through the Contact page (choose **Data request**).

## What we collect
- **Your account:** your full name, the name you like to be called, email address, password (stored only as a one-way hash), phone or WhatsApp number, country, church and a short bio if you add one.
- **Your application:** your pastor's name and phone, years in ministry, education, the programme and intake you choose, your reason for studying and any credential files you upload.
- **Your studies:** the courses you open and complete, exam attempts and scores, written assignments and your lecturers' feedback, grades, GPA, certificates and questions you post.
- **Your payments:** the amount, currency, date, reference and status of each payment. Card and bank details are handled by our payment provider (Paystack) and are never stored on our servers.
- **How you use the site:** when you sign in, your IP address and browser or device details, the courses and handouts you open, the time you spend studying (counted only while a page is open and you are active), your exams, assignments, payments and certificate events.
- **Messages and posts:** the messages you send us, your questions and replies, and any forum posts you write.
- **Notifications:** if you turn them on, the address your browser gives us so we can send phone and laptop pop-ups.
- **Visitor counts:** to see how people find us and which pages help them, we keep our own records, without cookies and without any outside company. We keep the pages opened, the time spent on them, the buttons pressed, the forms completed (never what you type in them), the website or search that sent you, your country (from your device's time zone) and the kind of device and browser. They are joined by a code made from your connection that changes every day and cannot be turned back into your address. We do not do this while you are signed in, we do not sell or share it, and it is deleted after 400 days.
- **Cookies:** one cookie that keeps you signed in. We use no advertising or tracking cookies, so we do not ask for cookie consent.

We do not ask for sensitive information such as health or ethnic origin. Your church and your application show your Christian faith; we use this only to run your studies and do not share it except as this policy says.

## Why we use it, and our legal basis
- **To provide your studies** (teach, mark, keep records, issue and verify certificates, take payment and send receipts). Basis: our contract with you.
- **To support and protect students and the Academy** (see who is falling behind, prevent cheating and misuse, keep accounts secure). Basis: our legitimate interests, balanced against your rights.
- **To keep accounts and meet legal duties** (tax, accounting, answering lawful requests). Basis: legal obligation.
- **Announcement emails and phone pop-ups.** Basis: your consent, which you can withdraw at any time with the unsubscribe link or on your Profile page.
- **Showing a certificate to someone who checks it.** Basis: our legitimate interest, and yours, in proving that a certificate is genuine.

## Decisions made by the computer
Multiple-choice and short-answer exams are marked automatically. Written assignments, admissions that need documents, and decisions to deny or revoke a certificate are made by people. If you think an automatic mark is wrong, ask for a person to review it under the Complaints and Appeals Policy.

## Who can see it
- **You** can see your own records and download them from your Profile page.
- **Lecturers** see the progress, results and activity summary (without IP addresses) of students in their own programmes.
- **The Director** sees activity and results across the Academy, without IP addresses.
- **Administrators** see everything, including IP addresses, so they can protect accounts and investigate misuse.
- **Sponsors:** if a church or sponsor paid for your place and you agreed to share your progress with them, they see whether you are studying, behind or finished.
- **The public** can see only what a certificate verification page shows: the holder's full name, the qualification, the date of issue, the serial number and the certificate's status.
- **Service providers** that help us run the site, only for that purpose and under contract: Hostinger (our server), Paystack (payments), our email provider, our backup storage provider, Cloudflare (network protection and, if switched on, the bot check) and Vimeo or YouTube (lecture videos). If the optional AI exam writer is switched on, the text of a course handout (never student information) is sent to the AI provider. If the help assistant uses AI, the question you type is sent to the AI provider (Anthropic) to write the answer, with the page you are on and, for a signed-in student, also their first name, student number, programme, progress, results, and the state of their application and payments, so the answer fits them. If you press Send this to the school, your message goes to our staff, who reply by email. Questions asked in the help assistant are kept for 90 days so we can improve the help we give.
- We do not sell or rent your information, and we do not use it for advertising. In the words of California law: we do not sell or share personal information.

## Where your information is kept
Our website and database run on a server in the **United States**. Payments are processed by Paystack in Nigeria, and our other providers may work in other countries. This means your information leaves the country where you live. We protect it by choosing providers that are bound by contract to keep it secure and confidential, using standard contractual clauses or other safeguards the law of your country recognises where they are required, encrypting connections, and encrypting our backups before they leave the server. You can ask us for details of these safeguards.

## How long we keep it
- Sign-in, activity and study-time records: {{retention_years}} years, then deleted automatically.
- Your account, results, certificates and payment records: for as long as you are a student or alumnus, and afterwards for as long as we need them to verify certificates, answer questions about your results and meet legal and accounting duties (normally at least 6 years for payment records).
- If you ask us to delete your account we will do so, except for the minimum we must keep to verify a certificate we issued and to meet legal duties.

## Your rights
Wherever you live, you may ask us to:
- give you a copy of your information (use **Download my data** on your Profile page),
- correct information that is wrong (most of it you can change yourself on your Profile page),
- delete your information (use **Request account deletion**),
- stop or limit some uses of it, or object to uses based on our legitimate interests,
- send your information to you or another organisation in a common format,
- withdraw your consent to announcements and pop-ups at any time,
- have a person review a decision made automatically.

We reply within one month, and we will not treat you differently for using these rights. We may ask you to prove who you are first.

## If you want to complain
Please tell us first through the Contact page so we can put it right. You may also complain to the data protection authority where you live or where you think the problem happened, for example: the Nigeria Data Protection Commission (NDPC), your national authority in the European Union, the Information Commissioner's Office in the United Kingdom, the Information Regulator in South Africa, the Office of the Data Protection Commissioner in Kenya, the Data Protection Commission in Ghana, or the ANPD in Brazil.

## Students of any age
The Academy has no age limit. Anyone may apply and study, whatever their age. We collect and protect the same information for every student, as this policy describes.

## How we protect it
Passwords are hashed. Staff accounts need two-step sign-in. Sign-in attempts are limited and accounts lock after repeated failures. Connections are encrypted. Backups of the database and uploaded files are encrypted before they leave the server. Only the people who need access to do their work are given it. If a breach puts your information at risk, we will tell the regulator within 72 hours where the law requires it, and tell you without delay.

## Changes
If we change this policy in a way that matters, we will say so on this page and, where we can, tell students by email or on the notice board. This policy is written in English, which is the language of the Academy.`],

  terms: ['Terms and Conditions', `## Using the Academy
By creating an account you agree to these terms, the Privacy Policy and the other policies listed on the Policies page. You must give true information and keep your sign-in details private. One account belongs to one person.

## Fees and refunds
Every programme is paid, except the free course. Fees are set in US dollars and are currently charged in Nigerian naira at the exchange rate shown on the payment page at the time you pay. That rate may change from time to time, and the amount you pay is the one shown when you pay. If you pay from an account in another currency, your bank or card provider converts the amount at its own rate and may charge a fee; the Academy does not control or refund those differences. Tuition is paid in full online before you can enter the student portal. Discount, scholarship and sponsorship codes lower the fee. A student who must repeat a programme pays {{repeat_percent}}% of the fee. Refunds follow the Refund Policy.

## Language
All teaching, course materials, assignments, exams and student support are in English. By enrolling you confirm that you can study in English.

## Course materials
Handouts are for viewing on the Academy's pages for your own study. They cannot be downloaded. You must not copy, photograph, screen-record, share or redistribute handouts, videos, audio or exams. All course materials remain the property of {{school}} or its authors.

## Your conduct
You must follow the Student Code of Conduct. The Academy may revoke an admission, deny a certificate or revoke an issued certificate for cheating, false information, misuse of materials, non-payment or serious misconduct. You will be told the reason by email and may appeal under the Complaints and Appeals Policy.

## Recognition
Our qualifications are institutional. They are not accredited or recognised by an external authority. See the Recognition page.

## Availability and responsibility
We work to keep the site available but cannot promise it will never be interrupted. We are not responsible for losses caused by things outside our control, such as network failures. Nothing here limits any right you have under Nigerian law, or under the consumer law of the country where you live, that cannot be limited.

## Changes and law
We may update these terms and will say so on this page. These terms are governed by the laws of the Federal Republic of Nigeria. If you live outside Nigeria, you keep any protection that the law of your own country gives you and that cannot be set aside by agreement.`],

  refunds: ['Refund Policy', `## When tuition is refunded
Tuition is refunded in full when the request is made within **{{refund_hours}} hours of your registration**. Registration is complete when your tuition is paid, so the {{refund_hours}} hours are counted from the time your payment was confirmed.

After the {{refund_hours}} hours, a refund is a matter of the Academy's discretion. It may be given for a payment made in error, a duplicate payment, or exceptional circumstances. In that case the administrator may refund all or part of the payment and records the reason.

## Other payments
- **Sponsorship codes:** codes that have not been used can be refunded to the sponsor. A code that a worker has already used cannot be refunded.
- **Donations:** gifts are voluntary and are not normally refunded. A gift made in error can be returned if you tell us promptly.
- **Scholarship and discount codes:** a code that lowered your fee has no cash value. If you are refunded, you are refunded what you actually paid.

## How to ask
Use the Contact page, choose **Refund request**, and give the payment reference from your receipt email. We reply within 7 working days.

## What happens next
An administrator checks the request against this policy and records the decision. If it is approved, the refund goes back to the original payment method, in the same currency and for the same amount you were charged, normally within 14 days, and you are emailed a confirmation. If your account is in another currency, the amount you see may differ slightly from what you paid because of your bank's exchange rate. When tuition is refunded in full, your place is withdrawn. You may apply again later.

## If you disagree
You may appeal under the Complaints and Appeals Policy.`],

  'academic-regulations': ['Academic Regulations', `## 1. The academic structure
The Academy is organised as a Faculty, Departments, Programmes, Courses and Modules. The Academic structure page describes each level and lists the programmes. A Programme is the qualification you are working for; a Course is one subject within it; a Module is a unit of instruction within a course.

## 2. Intakes and study
Every programme lasts 21 days, and the Academy opens six intakes a year. You join one intake when you apply. Your lessons, assignments and exam are open from the first day of your intake to its last day, and you take each exam when you have finished the course work for it. There are no semesters. Any student may ask on the portal, before the end of Day 21, for one extension of 5 days. No reason is needed. Work sent in after its due day but before the end of the intake, or of the extension, is marked in full. Work not in by then cannot be marked in that intake. A student who defers for illness, bereavement or an emergency moves to the next intake and keeps their progress, without the repeat fee. A student who repeats a programme, by choice or after failing, pays {{repeat_percent}}% of the tuition fee.

## 3. Course registration
Registration is automatic. When your place is active you are registered for every course of your programme and may study them in any order that the programme allows. You do not need to register again.

## 4. Pace and progress
Each programme page and your dashboard show the day each handout opens and each assignment is due. Handouts already open wait for a student who falls behind. A student who falls behind is reminded and may be contacted by their class leader.

## 5. Progression
A programme may require an earlier programme. Recognition of Prior Learning may replace the prerequisite, but every course of the new programme must still be completed.

## 6. Assessment
Every course is assessed under the Assessment and Grading Policy and examined under the Examination Policy.

## 7. Academic integrity
All work you submit must be your own. Students may study together, but each writes alone: answers that match another student's word for word are treated as copying. Work written by a computer program or writing tool is not your own. Help with spelling, or translating your own words, is allowed. Letting another person take an exam for you, and sharing exam questions or answers, are academic offences. Breaches are handled under the Discipline Process and may lead to a zero for the work, revocation of admission, denial of a certificate or revocation of an issued certificate.

## 8. Academic probation
A student may be placed on academic probation by the administrator when their progress or conduct puts their qualification at risk, for example repeated failure to reach the pass mark, long inactivity or an unresolved integrity concern. You are told in writing why, what you must do and by when. While on probation you keep your place and your access. Probation is lifted when the conditions are met. A student who does not meet them may be asked to repeat, or have their admission reviewed.

## 9. Deferred examinations
If illness, bereavement, an emergency or a serious problem outside your control stops you from taking an exam, you may ask for it to be deferred. See the Examination Policy.

## 10. Repeating
A student who is ordered to repeat a programme, or who chooses to start it again, applies again and pays {{repeat_percent}}% of the tuition fee.

## 11. Withdrawal
You may withdraw at any time by telling the school. Refunds are governed by the Refund Policy. Withdrawing does not cancel results already earned.

## 12. Records
The Academy keeps your academic record, which you can see as a transcript. The Privacy Policy explains how long records are kept.

## 13. Changes
The Academy may improve these regulations. A change that affects results already earned is not applied backwards.`],

  'admission-policy': ['Admission Policy', `## 1. Who may apply
The Academy admits born-again members of a local church who are active in that church and are recommended by their pastor. No previous training is needed for the first programme of the Church Workers track. The entry requirement for each programme is shown on its page.

## 2. The free course
Anyone may apply for the free course. There is nothing to pay. It carries a certificate of attendance, not a qualification.

## 3. How to apply
You do not need an account to apply. Complete the application form: your contact details, your church and pastor, your ministry service, your education, the programme and intake you want, your credentials where required, and a confirmation that what you have written is true.

## 4. How applications are decided
- **Reviewed by the admissions team:** your application is reviewed and the decision is emailed to you. The Academy may choose to admit applicants who meet every entry requirement automatically: you have completed the programme before this one (or this is a first programme), the programme asks for no credentials, and no earlier admission of yours was revoked.
- **After admission:** we email you a private link to pay your tuition. Your place is confirmed when payment is received (or a code covers it). Your login details for the student portal are then emailed to you, and your lessons open on the first day of your intake.
- **The free course** is by application too, with nothing to pay. It follows the same approval as other programmes. When you are admitted, your login details are emailed to you, and your study days start on the day you choose your password.
- **Group sign-up:** a pastor may put forward several workers at once. Each worker receives a private invitation by email, applies from it, and chooses whether the pastor may follow their progress. Marks and messages stay private.

## 5. Recognition of Prior Learning
A leader or pastor without the earlier programme may apply through Recognition of Prior Learning. The Academy reviews your credentials, a letter from your pastor or overseer and a placement assessment. The prerequisite programme may be waived, but every course of the programme you enter must still be completed.

## 6. Honesty
Giving false information, or false credentials, is grounds for refusing an application, revoking an admission or revoking a certificate.

## 7. Fees, scholarships and sponsorship
Tuition is paid in full before you can enter the student portal and begin your studies. A church or pastor may sponsor places, and the Academy awards scholarships from its scholarship fund. See Fees and the Scholarships page.

## 8. If you are not admitted
You will be told. You may correct the gap and apply again, or appeal under the Complaints and Appeals Policy.

## 9. Repeat admission
A student ordered to repeat a programme, or a student who applies again after a place was withdrawn, may be admitted again. A repeat attempt costs {{repeat_percent}}% of the tuition fee.

## 10. Equal treatment
Applications are decided on the published requirements, without favour.`],

  'discipline-process': ['Discipline Process', `The Academy exists to form faithful, honest and teachable workers for the house of God. Discipline serves that aim. It corrects so that the student is restored, protects other students and the Academy's name, and keeps every certificate trustworthy.

> "Brethren, if a man be overtaken in a fault, ye which are spiritual, restore such an one in the spirit of meekness; considering thyself, lest thou also be tempted." Galatians 6:1 (KJV)

## 1. Seven principles
1. **Restoration first.** The first purpose of every step is that the student learns and is restored.
2. **Told before decided.** No penalty above a warning is given until the student has been told in writing what is said and has had time to answer.
3. **The penalty fits the breach.** Small faults are met with guidance, grave ones with grave measures.
4. **One rule for all.** The same breach receives the same response, whoever the student, their Church or their Pastor.
5. **Privacy.** Discipline matters are known only to those who must know.
6. **The Pastor is involved.** The student's Pastor is told of serious matters, because the Academy serves the Local Church and does not replace it.
7. **Every decision can be appealed.**

## 2. Three levels of breach
| Level | Examples | Response |
| --- | --- | --- |
| **Level 1: a fault to correct** | A short or careless daily response. A checkpoint answer copied from the handout or another student. Discourteous words to a tutor or another student. A first breach of the privacy rules, such as a member's name in an assignment | Guidance from the tutor and a written warning. The work is redone. No marks are lost if it is redone well |
| **Level 2: a serious breach** | An assignment or written answer copied from another student, a book or the internet. Work written by a tool for the student. Sharing quiz questions or answers. Sharing or posting handouts. Repeated Level 1 faults after a warning. Abusive conduct | A zero for that piece of work, and probation with written conditions. A conduct hold stops graduation until the conditions are met |
| **Level 3: a grave breach** | Someone else doing the student's work or sitting a quiz. Sharing an account for that purpose. Selling or reselling Academy materials. Forging a signature or comment from a head of department, Pastor or service mentor. A false application or false credentials. Serious misconduct that brings the Church or the Academy into disrepute. Harm or threat to another person | Admission revoked, or the certificate denied. A certificate already issued may be revoked and shown as revoked on the Verify page |

**What is never a breach:** an honest low score, an honest log that shows lateness or missed days, an honest "not yet" from a head of department, or a complaint or appeal made in good faith.

## 3. The steps
| Step | What happens | Time |
| --- | --- | --- |
| 1. Concern noted | A tutor, lecturer, administrator or head of department records the concern and the evidence | As soon as it arises |
| 2. Level 1 | The tutor speaks or writes to the student, explains the fault and asks for the work to be redone. A note is kept on the record | Within 3 working days |
| 3. Written notice (Levels 2 and 3) | The Academy writes to the student: what is said, the evidence, the level it may fall under, and how to reply | Within 5 working days of the concern |
| 4. The student's reply | The student answers in writing or asks for a call. Silence is not taken as guilt, but a decision is then made on the evidence | 5 working days from the notice |
| 5. Decision | Level 2: the Administrator decides. Level 3: the Provost decides. The decision is given in writing with reasons, and states the conditions to be met and how to appeal | Within 7 working days of the reply |
| 6. The Pastor is told | For Levels 2 and 3 the student's Pastor receives a short letter with the decision, so that the Church can walk with the student | With the decision |
| 7. Appeal | The student may appeal on the Contact page (choose Appeal). Level 1 and 2 decisions are heard by the Provost. Where the Provost made the decision, two people who had no part in it hear the appeal. Their decision is final within the Academy | Appeal within 14 days (Levels 1 and 2) or 30 days (Level 3). Answer within 14 days |
| 8. Restoration | When probation conditions are met, the hold is lifted and the record is marked restored. A Level 1 note is removed from the record after 12 months with no further breach | When conditions are met |

During an appeal the penalty is held and the student keeps access, except where another person's safety is at risk. Then access may be paused until the appeal is decided.

## 4. Coming back after a Level 3 decision
A student whose admission was revoked may apply again after one full intake has passed, with a new letter from their Pastor, and repeats at {{repeat_percent}}% of the tuition fee. A student who sold Academy materials or harmed a person may apply again only with the Provost's written approval.

## 5. Records
Discipline records are kept confidential, used only for the student's case, and kept under the Privacy Policy.`],

  'examination-policy': ['Examination Policy', `## 1. How exams are made
Each course has one exam, worth **{{exam_marks}} marks**. The system writes it from the course handout. Only the administrator and the Director can read, change or rebuild an exam. Lecturers and students cannot see the answers, and a course cannot be completed until it has an exam.

## 2. Taking an exam
Exams are taken online, on the Academy's course page, by the registered student alone. You may take an exam up to **{{exam_attempts}} times**, each at least 2 hours after the last, with a fresh draw of questions. Your best attempt counts. After an attempt you are told which questions to review, never the answers. In the Certificate in Ministry Operations, the Diploma in Specialized Ministry and the Advanced Diploma in Ministry Practice, each quiz also has **2 short written answers**, drawn for you from the course and marked by a tutor.

CWS 137 Ministry Practicum has no quiz. It is marked on the practicum report (60 percent), the recorded presentation (25 percent) and the supervisor's sign-off (15 percent).

CHL 235 Organizational Leadership Capstone has no quiz. It is marked on the capstone report (60 percent), and on the defence with the Pastor's sign-off (40 percent).

## 3. When you may take an exam
There is no examination timetable. An exam opens as soon as your place is active and you may take it when you have finished the course work.

## 4. Rules
- The exam must be your own unaided work.
- You must not share, copy, photograph or record exam questions or answers.
- You must not let another person sit an exam for you or use your account.
- You must not use software to automate answers.

Breaking these rules is examination malpractice. It is handled under the Discipline Process and may lead to a zero for the exam, revocation of admission, denial of a certificate or revocation of an issued certificate.

## 5. Technical problems
If a fault on the site or a failure of your connection interrupts an exam, tell the school at once, with the course and the time. A lecturer or the administrator may allow an extra attempt.

## 6. Deferred examinations
If you cannot take an exam because of illness, bereavement, an emergency or another serious reason outside your control, you may ask for more time. Make the request from your student dashboard, give the reason and any evidence, and the administrator will approve or decline it and tell you the new date by email. A deferred exam does not use up an attempt and does not count against you.

## 7. Results
Your result for the questions the system marks is shown **immediately after each exam**. Where a quiz has written answers, a tutor marks them within 5 working days, and your full result shows on your course page and comes to you by email. Until then the written answers count as 0, so the quiz is not yet passed. Your course grades and your transcript update at once. Until a course is complete, your best attempt counts.

## 8. Re-marking and appeals
Exams are marked by the system and the same questions and answer key apply to every student. If you believe a question or its key is wrong, or that your result is wrong, appeal under the Complaints and Appeals Policy within 14 days of the result.`],

  'assessment-grading-policy': ['Assessment and Grading Policy', `This is the one official grading policy of the Academy. Every course result, every GPA, every transcript, every graduation classification and every screen of the website follows it.

## 1. How every main course is marked
Every main course is marked out of **100**:
- **Continuous assessment: {{assignment_marks}} marks.** Written assignments, including the course's final project. A course has up to six assignments and their marks add up to {{assignment_marks}}. Lecturers mark them online and give feedback. CWS 137 Ministry Practicum and CHL 235 Organizational Leadership Capstone have no exam: their parts carry all 100 marks, as the Examination Policy says.
- **Final examination: {{exam_marks}} marks.** An online exam marked by the system.

The course score is the assignment marks plus the exam marks, out of 100.

## 2. Attempts
You may sit the exam up to {{exam_attempts}} times, each at least 2 hours after the last. You send each assignment once, and you may send it once more after your tutor's feedback, within 7 days and before your intake closes. For each assignment and for the exam, your best mark counts.

Handouts, learning checks and daily responses must all be done to finish each course. They are marked done or not done and carry no marks.

## 3. The pass mark
The pass mark is **{{pass_default}}%** of the course score unless the programme page states a different pass mark. You cannot complete a course until you have passed it.

## 4. Grades and grade points
- **Distinction:** {{distinction}}% and above, 5 grade points.
- **Credit:** {{credit}}% and above, 4 grade points.
- **Pass:** from the pass mark up to the Credit mark, 3 grade points.
- **Not yet passed:** below the pass mark, 0 grade points. The course is not complete and you may retake the exam or resubmit assignments.

The grade is decided from your exact score. Scores are rounded to a whole number only for display, so a score is never rounded up into a higher grade.

## 5. Credit units
Each course carries credit units, shown on its programme page. One credit unit is 10 hours of study, practice and assessment. The Certificate in Ministry Operations carries 12 credit units, 1 for each course. The Diploma in Specialized Ministry carries 15: CWS 125 has 2, CWS 126 has 2, CWS 127 has 3, CWS 128 has 6 and CWS 129 has 2. A course with no score yet carries no grade and does not count towards the GPA.

## 6. Grade point average
The **GPA** of a programme is the average of the grade points of its graded courses, weighted by their credit units, on a scale of 0 to 5. The **cumulative GPA** counts only the qualifications you have completed.

## 7. Graduation classification
When a qualification is completed, its GPA gives the classification: **Distinction** for a GPA of 4.5 or more, **Credit** for 3.5 or more, otherwise **Pass**.

## 8. Worked example
A student scores 36 out of {{assignment_marks}} on assignments and 54 out of {{exam_marks}} on the exam. The course score is 90 out of 100, which is a Pass (3 grade points). With 3 credit units this course adds 9 grade-point credits.

## 9. The free course
The free course has no written assignments. Each of its courses ends with a digital exam, marked out of 100 at once. The pass mark is 85 percent. A student who does not pass may try again, with at least 2 hours between attempts, within the 7 days of the programme. The free course has no grades. It earns a certificate of attendance, not a qualification, and does not count towards any qualification.

## 10. Results and appeals
Results are shown on your transcript. Concerns about a mark go to the Complaints and Appeals Policy.`],

  'graduation-requirements': ['Graduation Requirements', `## 1. What you must complete
To graduate from a programme you must:
- complete **every course** of the programme, which means passing each course at the pass mark under the Assessment and Grading Policy;
- have **paid your tuition in full**, or have it covered by a scholarship, sponsorship or discount code;
- have **no open penalty**: your admission has not been revoked and no certificate has been denied for the programme;
- have no unresolved academic integrity matter and not be on academic probation unless the conditions have been met;
- have **read and accepted the Student Rules and Regulations**, and be in good standing under them, with no conduct hold;
- be in **good standing in your Local Church**. Your Pastor confirms your good standing, in one line, before your certificate is issued;
- for every programme except the free course, have **given your honest feedback** on the programme, by short video or in writing. Any honest feedback is accepted. It does not need to be praise.

## 2. Graduation eligibility
Your student dashboard shows exactly what is still needed: the courses you have not completed, any assignment waiting to be graded, any balance owing and any hold. When every requirement is met you are eligible to graduate.

## 3. The award
When you are eligible, your certificate is issued automatically (or after the administrator approves it, where the programme is set that way). You are emailed, your certificate and its QR code appear in your account, and you join the alumni forum.

## 4. Classification
Your qualification is classified under the Assessment and Grading Policy: Distinction, Credit or Pass.

## 5. The pathway
Each programme is the prerequisite for the next one in its track. After you graduate your dashboard shows the next programme you can apply for.

## 6. Attendance certificates
The free course earns a certificate of attendance once all its courses are done. It is not a qualification.

## 7. After graduation
You keep access to all your course materials. Your transcript and certificate stay available to you, and anyone may verify the certificate.`],

  'certificate-issuance-policy': ['Certificate Issuance Policy', `## 1. When a certificate is issued
A certificate is issued when you meet the Graduation Requirements for the programme, including acceptance of the Student Rules and Regulations, good standing under them and your honest feedback on the programme, by short video or in writing. It is issued automatically, or after the administrator's approval where the programme is set that way.

## 2. What a certificate shows
Your full name as registered, your student number, the qualification and its level, the number of courses completed, the date of issue, a unique serial number (for example CWA-2026-XXXXXXXX), the signer's name and title, and a QR code. Check that your name is spelled correctly on your profile before you graduate. A correction after issue is made by revoking and re-issuing the certificate.

## 3. Verification
Anyone can check a certificate by scanning its QR code or by entering its serial number on the Verify a certificate page. The page shows the holder's full name, the qualification, the date of issue, the serial number and the current status of the certificate. By enrolling you agree that this information is public so that churches and other institutions can check your certificate. No other personal information is shown.

## 4. Status
A certificate is **Valid** or **Revoked**. Verification always shows the current status.

## 5. Digital badge
Every valid certificate has a shareable digital badge. A badge is shown only while the certificate is valid.

## 6. Denial
A certificate may be denied before issue for cheating, false information, misuse of materials, non-payment or serious misconduct. You are told the reason by email. A student may be ordered to repeat the programme at {{repeat_percent}}% of the tuition fee.

## 7. Revocation
An issued certificate may be revoked for the same reasons if they come to light afterwards. You are told the reason by email, the verification page then shows the certificate as revoked and the badge stops working.

## 8. Appeals
A decision to deny or revoke may be appealed under the Complaints and Appeals Policy.

## 9. Certificates of attendance
The free course earns a certificate of attendance. It says so on its face and it is not a qualification.

## 10. Lost certificates
Your certificate is always available from your account. You can print it or save it as a PDF at any time.`],

  'student-rules': ['Student Rules and Regulations', `These rules are part of your training. A church worker is formed by what they learn and by how they live, and the Academy certifies both.

**Accepting these rules is a requirement for graduation. Keeping them is a requirement for receiving, and keeping, your certificate.** You accept them in the student portal, under **Rules**. If they change, you will be asked to accept the new version.

> "Let all things be done decently and in order." 1 Corinthians 14:40

## 1. Your commitment
- You are born again and active in a local church.
- You study to serve. Your training is for the house of God, not for a title.
- You stay under the spiritual covering of your local church and your pastor. The Academy trains you. It does not replace your church.

## 2. Studying and your intake
- Every programme runs for 21 days inside an intake. Finish every course before your intake ends.
- Log in regularly. Keep pace with the "Finish by" dates on your dashboard.
- Read every lesson and handout, submit every assignment and take every exam yourself.
- Where the Academy holds a live session, be on time.
- If you need more time, ask for the 5-day extension on the portal before the end of Day 21.

## 3. Honesty and academic integrity
- Give true information in your application, your profile and your work.
- Do your own work. Do not copy, buy work, use another person's words as your own, or submit work written for you by someone else or by a computer program.
- Never let anyone else sign in as you or take an exam for you.
- Do not share exam questions or answers, during or after your intake.
- Study together if you wish, but write alone.
- Help with spelling, or translating your own words, is allowed. A tool that writes your answer is not.

## 4. Conduct and character
- Treat lecturers, staff and fellow students with honour and respect, in every message, forum, question and live class.
- Speak with grace. No abuse, insults, gossip, slander, crude jokes or quarrelling over doctrine or politics.
- Do not advertise, sell, ask for money or recruit students into any other group or ministry.
- Live in a way that agrees with what you are being trained to do. Serious misconduct outside the Academy that brings the school or the church into disrepute is also a breach of these rules.

## 5. Relationships and safeguarding
- Keep every contact with students and staff appropriate. No romantic or sexual advances, and no private pressure of any kind.
- Never ask a fellow student or a lecturer for money or favours.
- If anyone makes you feel unsafe, tell the Academy at once. You will be heard, and you will not be penalised for speaking up.

## 6. Your account and the Academy's materials
- Keep your password private. Your account is yours alone.
- Read handouts on the Academy's pages only. Do not download, copy, photograph, record or share handouts, videos, audio or exams.
- Never sell, resell or pass on Academy handouts, quizzes, forms or toolkit, in whole or in part.
- Do not try to get around the site's security or automate your answers.

## 7. Communication
- Read the emails the Academy sends you and reply when you are asked to.
- Keep your name, email and phone number up to date. Your certificate shows your name exactly as it is on your profile.

## 8. Fees
- Your tuition must be paid in full, or covered by a scholarship, sponsorship or discount code, before you can enter the student portal.
- A scholarship is a trust. A scholarship student is held to the same standards as every other student.

## 9. Your feedback on the programme
Before you graduate, every student of a certificate or diploma programme gives honest feedback on the programme, in the student portal. You may record a short video or write it. Any honest feedback is accepted. It does not need to be praise.
- Say what you learned, how it has changed the way you serve, and what could be better. Honest is better than polished. Criticism is welcome.
- Give it yourself, in your own words. Nobody may write it for you or tell you what to say.
- You decide whether the Academy may share your feedback publicly. If you say no, it is seen only by the Academy's staff.
- The Academy reads or watches each one. If it cannot be accepted (for example, it is not yours, it cannot be heard, or it is not about the programme) you will be told why and asked to send a new one.

## 10. Graduation and certification
You graduate, and your certificate is issued, only when all of the following are true:
1. Every course of the programme is passed.
2. Your tuition is paid in full or covered.
3. You have accepted these rules and are in good standing under them, with no conduct hold. Your Pastor confirms your good standing before your certificate is issued.
4. You are not on academic probation, and there is no unresolved integrity matter.
5. Your feedback on the programme, by short video or in writing, has been accepted (every programme except the free course).

Your dashboard shows each requirement and whether it is met.

## 11. When a rule is broken
Breaches are handled under the Academy's [Discipline Process](/#page/discipline-process). It sets three levels of breach, written notice, 5 working days to reply, a written decision with reasons, and the right of appeal. Its first aim is that you are restored.

Depending on how serious the matter is, the Academy may give guidance and a written warning, give a zero for a piece of work, place you on probation with a **conduct hold** that stops graduation until the conditions are met, revoke your admission, or deny or revoke a certificate.

Your Pastor is told of serious matters. A student who must repeat a programme pays {{repeat_percent}}% of the tuition fee.

## 12. Changes to these rules
The Academy may update these rules. When it does, you will be asked to read and accept the new version before you graduate.

## Your declaration
When you accept these rules you declare: "I have read the Student Rules and Regulations of Church Workers Academy. I understand them, I accept them, and by the grace of God I will keep them. I understand that keeping them is part of what qualifies me to graduate and to keep my certificate."`],

  'student-code-of-conduct': ['Student Code of Conduct', `As a student of the Academy you agree to the following.

## 1. Honesty
- Give true information in your application and profile.
- Do your own work. Do not copy, cheat, buy work or let someone else take an exam for you.
- Do not share exam questions or answers.

## 2. Respect and character
- Treat lecturers, staff and fellow students with respect, online and offline, in forums, questions and messages.
- Keep discussions kind, relevant and free of abuse, harassment, slander and unwanted advances.
- Respect the faith and the standards of the local church and of this Academy.

## 3. Your account
- Keep your password private and do not let anyone else use your account.
- Tell us at once if you think your account has been used by someone else.

## 4. The Academy's materials
- Read handouts on the Academy's pages only. Do not try to download, copy, photograph, record or share handouts, videos, audio or exams.
- Do not try to get around the site's security.

## 5. Fair use of the site
- Do not use software to automate answers or attack the site.
- Do not post advertising, links to unrelated sites or anything unlawful.

## 6. Consequences
Depending on how serious the offence is, the Academy may warn you, give a zero for the work, place you on academic probation, revoke your admission, deny your certificate or revoke an issued certificate. You will be told the reason by email and may appeal under the Complaints and Appeals Policy. Serious matters may be reported to your pastor or to the authorities.`],

  'lecturer-code-of-conduct': ['Lecturer Code of Conduct', `Lecturers and staff are trusted with students' work and information. They agree to the following.

## 1. Integrity and fairness
- Mark every student's work by the same standard, against the assignment instructions, and give feedback that helps the student improve.
- Do not favour or disadvantage anyone, and do not mark the work of a relative or a person with whom you have a conflict of interest. Tell the administrator and the work will be reassigned.
- Mark work promptly so that students are not kept waiting.

## 2. Confidentiality
- Use students' personal information, results and activity records only to teach, mark and support them.
- Do not share them outside the Academy or discuss them where others can hear.
- Exams are confidential. Only the administrator and the Director may read them, and nobody may share them.

## 3. Account and security
- Turn on two-step sign-in and keep your password private.
- Do not let anyone else use your account.
- Sign out on shared computers.

## 4. Students and conduct
- Answer student questions courteously and in good time.
- Keep every contact with students professional and appropriate. Never exploit a student's trust, money or position.
- Never ask a student for money or favours.
- Report any safeguarding or conduct concern to the administrator at once.

## 5. Teaching standards
- Follow the approved syllabus, grading scheme and standards of the Academy.
- Do not copy or redistribute the Academy's materials outside the Academy.

## 6. Consequences
A breach may lead to a warning, removal of access to students or programmes, or ending of the lecturer's account, and in serious cases a report to the proper authorities.`],

  'complaints-appeals-policy': ['Complaints and Appeals Policy', `## 1. Our promise
Every complaint and appeal is taken seriously, handled fairly and answered in writing. Nobody is penalised for making one in good faith.

## 2. Ask first
Many problems are quickly solved by asking: use the Questions and answers page for a course question, or the Contact page for anything else.

## 3. Making a complaint
If that does not solve it, use the Contact page, choose **Complaint**, and say what happened, when, and what you would like us to do. You will be emailed a reference number straight away.

## 4. What happens
- We acknowledge your complaint within 3 working days.
- The administrator looks into it. Where it concerns a person, that person is told and may reply. Where it concerns marking, a lecturer who did not do the marking may review it.
- You receive a written answer within 14 days, with the reasons. If more time is needed, we tell you why and when to expect it.

## 5. Appealing a result or a decision
You may appeal against:
- a mark or grade, within 14 days of the result;
- a refusal of admission, within 30 days of the decision;
- the denial or revocation of a certificate, or the revocation of an admission, within 30 days of the decision;
- a decision on a deferred examination, refund, probation or another penalty, within 30 days of the decision.

Use the Contact page, choose **Appeal**, and give the reference or the course, the decision you are appealing and your reasons with any evidence. An appeal is decided by the administrator, who may consult the Director and a lecturer who took no part in the original decision. You are told the outcome in writing with the reasons. The decision on an appeal is final within the Academy.

Appeals against a discipline decision are heard by the Provost. Where the Provost made the decision, two people who had no part in it hear the appeal. A penalty is held while an appeal is heard, except where another person's safety is at risk.

## 6. Data and privacy concerns
Concerns about your personal information go to the Contact page too (choose **Data request**). You may also complain to the Nigeria Data Protection Commission.

## 7. Records
We keep a record of each complaint and appeal and use what we learn to improve.`],

  'academic-structure': ['Academic structure', `The Academy is organised in seven levels. Each has a clear job.

## The levels
- **Faculty:** a broad academic discipline. The Academy has one faculty, the Faculty of Ministry and Church Leadership.
- **Department:** a specialised field of study within a faculty. The Academy's departments are its five levels: Church Workers (Level 100), Church Leaders (Level 200), Pastors (Level 300), Executive Leadership (Level 400) and Church Growth (Level 500).
- **Programme:** the qualification you are working for, for example the Diploma in Strategic Ministry Leadership.
- **Course:** one subject within a programme, with its own code, for example CHL 221.
- **Module:** a unit of instruction within a course. Each course has four sessions, studied online at your own times during your intake, with its core reading and Scripture study.

## Where to see it
The programmes, with their departments and course counts, are listed below. Every programme lasts 21 days, and the Academy opens six intakes a year. There are no semesters.`]
};

// v3.23 wording for naira payments. Only these exact sentences are swapped in pages already on the site, so an
// administrator's own edits elsewhere on a page are kept; a sentence the administrator has changed is left alone.
export const NAIRA_WORDING = [
[
"admissions",
"A debit or credit card, or a bank account, that can pay in US dollars. Fees are set in US dollars and your bank converts from your own currency.",
"For any programme except the free course, a debit or credit card, or a bank account, that can make an online payment. Fees are set in US dollars and are currently paid in Nigerian naira at the rate shown on the payment page. If your account is in another currency, your bank converts the amount."
],
[
"faq",
"US dollars. You can pay with a card from almost any country; your bank converts the amount from your own currency and may add a small fee.",
"Fees are set in US dollars, and at the moment they are paid in Nigerian naira at the exchange rate shown on the payment page. You see the exact naira amount before you pay. Cards from most countries work: if your card is in another currency, your bank converts the amount and may add a small fee. Every programme is paid except the free course, which costs nothing."
],
[
"terms",
"Fees are set and charged in US dollars. If you pay from an account in another currency, your bank or card provider converts the amount at its own rate and may charge a fee; the Academy does not control or refund those differences.",
"Every programme is paid, except the free course. Fees are set in US dollars and are currently charged in Nigerian naira at the exchange rate shown on the payment page at the time you pay. That rate may change from time to time, and the amount you pay is the one shown when you pay. If you pay from an account in another currency, your bank or card provider converts the amount at its own rate and may charge a fee; the Academy does not control or refund those differences."
],
[
"refunds",
"If it is approved, the refund goes back to the original payment method in US dollars, normally within 14 days, and you are emailed a confirmation.",
"If it is approved, the refund goes back to the original payment method, in the same currency and for the same amount you were charged, normally within 14 days, and you are emailed a confirmation."
]
];
export const PAYMENTS_PAGE = {old: "Tuition for each programme is shown on its page. You may pay by card or bank transfer through Paystack. Tuition is paid in full before you can enter the student portal and begin your studies. If you have a discount, scholarship or sponsorship code, enter it on the payment page and the fee is reduced by its percentage.\n\nFor direct bank transfer, use the contact form or WhatsApp and we will record your payment once confirmed.", new: "Every programme is paid, except the free course, Introduction to Serving in the Local Church. Anyone may take the free course at no cost.\n\nTuition for each programme is shown on its page in US dollars. Tuition is paid in full online before you can enter the student portal.\n\n## How you pay\nPayments are made securely through Paystack, by card or bank. At the moment payment is taken in Nigerian naira. The naira amount is the dollar price multiplied by the exchange rate shown on the payment page, and you see the exact amount before you pay.\n\nIf your card or account is in another currency, your bank converts the naira amount at its own rate and may add a small fee. Cards from most countries work.\n\n## Discounts, scholarships and sponsorship\nIf you have a discount, scholarship or sponsorship code, enter it on the payment page and the fee is reduced by its percentage.\n\n## Paying by bank transfer\nFor a direct bank transfer, use the contact form or WhatsApp and we will record your payment once it is confirmed."};

// approved by Pastor Kevin Ashwe, 1 January 2027: added to the Privacy Policy by lib/db.js
export const PRIVACY_LEADS = `## Churches and Pastors we contact
We look for Churches that may want training for their workers. We keep the contact details a Church makes public, such as its name, city, website, office email and phone number, and the name and role of its Pastor. We find these on Church websites, public maps and directories, and public search results, including LinkedIn. Sometimes a person gives us a list. We also keep the messages we send, whether the link in a message was opened, and whether the Church answered or has workers studying with us.

We use this only to tell Churches about our training. Basis: our legitimate interests, balanced against your rights. Where the law of your country asks for your permission first, we ask for it. Our AI provider (Anthropic) may help us to search and to write, and for this it may receive the Church's public details and the Pastor's name and role.

If you do not want to hear from us, tell us and we will not write again. We then keep only what we need to remember your choice. You may also ask us where we found your details, or ask us to correct or delete them. If you do not answer us, we delete your details 12 months after our last message.`;
