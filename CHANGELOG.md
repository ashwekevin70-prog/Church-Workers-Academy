# Changelog

## v3.5.0: a school for every country, ready for Hostinger

### Leads: add all Churches at once
- Find > Whole country can add every Church with an email to My list in one step. Each website is then read just before its message is written. A Church whose website is not in English goes to Removed at that moment.

### Leads: Churches with only a social media page, and email only
- Find > Whole country has a new choice: Churches with a Facebook page and an email, but no website.
- Before a message is written, AI checks public search results for the Pastor's name and a few facts, also for Facebook, Instagram, YouTube and LinkedIn pages. Those pages are never opened. A name or a fact is kept only with words from the result, and only when the result is clearly about this Church. Each Church is checked once. The last fifth of the month's limit is kept for writing messages.
- Words about a Church can be pasted on its page. The Pastor's name and up to three facts are kept, and the message is written again.
- Messages go out by email only. Churches with no working email wait in My list.

### Leads: the Pastor's name
- When a Church website is read, the name of its Pastor is taken only when it stands beside a title such as Senior Pastor and one person has it. When it is less clear, AI checks a short extract once, and its answer counts only with the exact words from the website.
- The page shows where the name was found. A name you typed is never changed.

### Leads: Today, and a page for Pastors
- Admin > Leads opens on Today. It shows one Church at a time, 10 a day, with the message already written. Follow-ups come first. Countries with strict rules about first messages stay in My list.
- The link in a message opens a page for Pastors with the Church's name on it. One form gives the Pastor his Church link. The Church is then marked Enrolled. "Please do not write to us again" marks it Do not contact.
- /pastors is a short address for the same page, to share anywhere.

### Leads: a whole country at once, and messages that know the Church
- Find has Whole country. It reads the free, open Overture Maps list for any country and keeps it apart. The admin then adds 10, 25 or 50 Churches at a time, by city, kind and contact. No AI and no cost.
- Before a Church is added, its own website is read, so the message can mention something true. "Find out about this Church" uses AI for the ones without a website. A fact is kept only when its words are on a page about that very Church.
- Details of Churches that do not answer are deleted after 12 months. The Privacy Policy has a new section, Churches and Pastors we contact.
- lib/vendor/hyparquet is an unchanged copy of an MIT library that reads the list. Jehovah's Witnesses, Latter-day Saints, schools and hospitals are left out of the list.

### Leads: find Churches and write to their Pastors
- Admin has a Leads page with My list, Find and Results. The site sends nothing: the admin reads each message and sends it from their own email or WhatsApp.
- Find has three ways. Church websites: AI searches the web. Free map list: OpenStreetMap, then each Church's own website, at no cost. Pastors on LinkedIn: AI reads public search results, then looks for the Church's own contact. Any country, several cities in a queue, and only Churches with English pages.
- An email or phone number is kept only when it is on a page that was opened. Private addresses are never taken from LinkedIn. Every address is checked to see if it can receive mail.
- Upload a CSV list with name, title, church_name, country, email and linkedin_bio. Repeats and students are left out.
- The first message offers the free course and never asks for a link. One follow-up is ready after 6 days with no answer. A request to list the academy on the Church's website opens only after the Church replies or registers.
- Each message has its own link (/go/...), which counts when it is opened. A worker who registers with the Church's email address marks the Church as Enrolled.
- Countries with strict rules show a reminder. "Do not contact" deletes what is not needed and is never undone by a search.
- It needs ANTHROPIC_API_KEY, except for the free map list. AI searches stop at a monthly limit in US dollars, 10 at first. LEADS_MODEL changes the AI model.

### CWS 128 Specialization Elective, taught in tracks
- Every student studies Handouts 22 to 27 and the handouts of one track. The student chooses the track on the course page and can change it until its first handout is opened. After that only an admin can change it, on the student's page. All 15 tracks (A to O) are in.
- Each quiz has 30 questions: 12 from the shared bank and 18 from the student's own track.
- An assignment can ask for files (PDF, JPG or PNG). Only the student and the staff of the programme can open them. CWS 128 is marked out of 100 and the site turns that into the 40 course marks.
- Any Diploma student can add 5 extra days to an intake, once, in its last 7 days. After the intake has ended, an admin can give them.
- The grading page now asks for a mark out of the assignment's own marks. It said "Score %" before, which refused anything above 40.

### The quiz of each track can be edited
- Exams, CWS 128 now lists the 15 tracks. The admin and the director can open a track, show one handout at a time, and change, add or remove its questions. Each handout must keep enough questions for a sitting and at least one scenario question.
- In any quiz sorted by handout, each question now shows its handout, and a new question can be given one.

### Long quizzes can be edited
- The exam editor takes up to 200 questions (it was 100), so the quizzes of CWS 126 and CWS 127 can be changed in the admin. Saving also keeps how many questions each sitting takes from each handout.

### New questions in four Diploma quizzes
- The quizzes of CWS 125, 126, 127 and 129 now use the question banks of 29 December 2026, put in the same way as the Certificate ones: once, with past results kept. Stars no longer show around Greek and Hebrew words.

### New questions in the 12 Certificate quizzes
- The quizzes of CWS 111 to CWS 122 now use the question banks of 29 December 2026. The live site changes over by itself on its next start. Past results stay as they are, and a student in the middle of a quiz finishes the one they started.
- The short written answers in the Google Docs are not on the site: its quizzes are marked automatically.

### WhatsApp
- The school's WhatsApp number is on the Contact page only, so visitors meet the help assistant first. Change it in Admin > Settings.

### A warmer answer for visitors
- A visitor who asks the help assistant to teach a lesson or a Bible passage is pointed to the free course and their Pastor, not to a handout they do not have.

### A word from the founder
- The About page has the founder's photo and why the Academy was started.

### One message for visitors, Google and link previews
- What Google, AI tools and link previews read now says the same as the home page, and no longer calls the Academy an online Bible school.
- The two boxes are for a person who serves or leads, and for a Pastor who trains workers.
- The free course comes before the programmes, and one line explains the steps from certificate to executive diploma.

### A clearer start on the home page
- "Where do you want to begin?" has two boxes: a worker finds a programme, a Pastor or leader trains the workers. Each says what happens next.
- The programmes section is now headed "See the programmes for your role".

### The help assistant works like a support team
- It helps a visitor choose a programme, asks one short question when it needs to, and knows a student's application, payments, results and what is left before graduation.
- When a person is needed, it prepares the message; the visitor or student reads it, changes it if they want and presses Send this to the school. It arrives in the Inbox and by email to the admins.
- "Did this help?" under each answer. Admin > Help assistant shows the answers that did not help.
- The privacy policy says what is sent to the AI provider.

### The line under the headline is in two parts
- "You love God. Now learn to serve well." stands on its own, with what the Academy offers below it. In Admin, a new line in the introduction starts a new part.

### The emails carry the same message as the site
- Emails to applicants, students, invited workers, sponsors and givers say what the training does for the person. Links, dates, amounts and steps are unchanged.
- A long link in an email no longer runs off the edge on a phone.

### The line under the headline speaks to the visitor
- It now begins: You love God. Now learn to serve well.

### The free course keeps its first day
- A student who starts the free course between midnight and 1 am, Nigerian time, now gets all 7 days. The start was counted as the day before.

### A clearer message on every page
- Every programme now says what you will learn, what you will be ready to do and who it is for: on the home page, the Programmes page, its own page, the course finder, the prospectus and in search results.
- The home page has two ways to begin (grow in my own service, or train my Church workers), what the local Church needs, why the Academy is different, and the School of the Local Church behind it.
- About, For Pastors, Admissions, FAQ, Recognition, Pathway, Fees, Scholarships, Faculty, Contact, Help, Blog and the giving page speak to why training matters. Text an administrator has edited is not replaced.
- The prospectus no longer mentions a 30-day intake, and no page says that students join from many countries.

### Stronger words on the home page
- The Academy's vision takes the place of the verse. The line under the headline, the section after the vision, the free course, the certificate and the last heading are reworded to say why training matters. The second link at the top opens the free course.

### One link for a whole Church
- A Pastor registers the Church once, on one form, and gets one link. The Pastor shares it on WhatsApp (or shows a code to scan) and each worker registers on their own phone in about two minutes. Nobody types a list. Inviting by email is still there, folded away.
- The page shows who has registered, and progress for each worker who agrees. The Pastor can stop the link, get a new one, or take a person off the list.
- When a Pastor pays for a worker who is already admitted, that place is confirmed at once, with no code to type.

### The home page is shorter on phones
- About 8 screens instead of 14. The empty space above the headline box is gone, and headings and gaps are smaller.
- The footer groups open with a tap and the questions start closed. The later intakes, the free course lesson titles, the portal picture, the blog list and some longer text show on wider screens only. The computer page is the same.
- The home page has a finer finish: buttons with some depth, a light paper texture on the coloured parts, and gentle movement as each part comes into view. None of the movement plays for people whose device asks for less motion.
- The sample certificate has moved from the home page to the Verify page. The home page keeps a short note about it.
- The part for Pastors now says plainly what the Pastor does, what happens next and what it costs.
- The home page and the FAQ now ask "Can I study from any country?" and no longer name one.
- The line "The online school of the local Church" is taken out of the headline box.

### A new home page
- The home page has a new design (public/home.js and public/home.css): an open Bible, the next intake with a countdown, Matthew 4:19 in red letters, "Where do you serve?" with the programmes and prices for each level, the free course, how to join, a sample certificate with the verify form, a part for Pastors, questions, the blog and a new footer.
- Prices, intakes, scholarships, waiting lists, the free course, blog posts and testimonies are read from the site. A programme on a waiting list says so, and its button opens the waiting list.
- Visitors see a navy menu bar on every public page. Signed-in people keep the portal's own bar. The portal, the staff pages and the certificate are not changed.
- The headline and introduction can still be edited in Admin > Site. The boxes there for the statement, the About paragraph, the levels, the steps and the features no longer show on the home page.

### The Diploma in Specialized Ministry is loaded (CWS 125, 126, 127 and 129)
- 26 handouts from the Academy's Google Docs: CWS 125 The Ministry of Helps (Handouts 1 to 6), CWS 126 Workforce Metrics (7 to 13), CWS 127 The Worker and the Word (14 to 21, the course's new name) and the new CWS 129 The Spirit-Filled Worker (28 to 32). Each has three checkpoints and a daily response, and each course has its quiz bank (90, 105, 120 and 75 questions), assignment and course page.
- The Diploma runs in the 21-day intake, two handouts a day, every day of the week. The plan's "Day 24" became Day 21. Each quiz draws 30 questions in 45 minutes, taking from each handout exactly the number its quiz settings give (a new "@take:" line in the bank).
- CWS 128, the Specialization Elective, keeps its outline until its track handouts, quiz bank and assignment are written. Until then a student goes from CWS 127 straight to CWS 129.
- On a running school each course is loaded once. A course page is replaced only if it is still exactly the outline the site wrote, so a page an admin has edited stays as it is.

### The front page says the programmes are intensive
- Under the headline: "Intensive 21-day programmes. Plan to study every day of your intake." The headline and text the admin edits are not touched. The search engine description now reads "intensive 21-day online certificate and diploma programmes".

### Applicants are told the programmes are intensive
- The application forms, the programmes and fees list, How to join, the academic structure page, each programme page and the help assistant now say: "Our programmes are intensive. Plan to study every day of your intake."

### Programme 1 fits the 21-day intake again
- The Certificate in Ministry Operations runs in the 21-day intake: three handouts a day, every day of the week, so all 54 are open by day 18 and the last days are left for the last quiz and assignment.
- CWS 114, 116, 118 and 122 assignments are due by the last day of the intake. The practical days that do not fit (the second duty report in CWS 116, the rest of the two-week record in CWS 118) continue after the course and go to the head of department; they are not marked. The CWS 118 record starts the day Handout 29 opens.
- The due sentences in Handouts 16, 24A, 32 and 50 and on the four course pages are changed on the site (lib/cmo/due-21.json); the Google Docs are unchanged. On the live site they change only where the old sentence is still there.
- The intake length setting per programme stays (Admin > Programmes > edit), set to 0 for the CMO, so it uses the intake dates.

### Programme 1 has 54 handouts (briefly set to 11 weeks)
- Four new handouts, each with three checkpoints and a daily response: 14A The Nine Manifestations of the Spirit (CWS 114), 24A Working Under Other Leaders and Raising Concerns the Right Way (CWS 116, now its last handout), 29A The Worker Who Feeds on the Word (CWS 118; Handout 29 is now The Worker Who Prays) and 49A Caring for Church Property, Equipment and Safety on Duty (CWS 122).
- The changed Handouts 14, 15, 16, 24, 29 to 32, 47, 49 and 50 are loaded. The four quiz banks now have 75 questions each: still 20 a sitting in 30 minutes, 4 from each handout and exactly 7 scenario questions.
- The CWS 114, 116, 118 and 122 course pages, sessions, Scriptures and outcomes follow the new assignment sheets. CWS 114 is due 7 days after Handout 16; CWS 116, 118 and 122 are due 14 days after Handouts 24A, 32 and 50.
- A programme can now have its own intake length (Admin > Programmes > edit). The Certificate in Ministry Operations is set to 77 days (11 weeks): 9 weeks of handouts, one a day from Monday to Saturday, then the last quizzes and assignments. It still starts on the usual intake days. Students already in a CMO intake that has not ended get the longer dates.
- The daily handout limit goes back to 1 where it still holds the value the site set (5). A limit the admin set is left alone.
- On a school loaded before this change, only text still exactly as first loaded is replaced. Handouts, checkpoints, quizzes, assignments and course pages that staff edited are kept. Checkpoints are changed in place, so students' answers stay linked.
- The site no longer says every programme lasts 21 days. The intake picker shows the day each intake starts.

### CWS 122 How to Serve in God's House is loaded: the CMO is complete
- The twelfth and last course of the Certificate in Ministry Operations: Handouts 47 to 50 (Preparing for Duty; Taking and Carrying Out Instructions; Reporting, Handover and Teamwork on Duty; Finishing Tasks Well), each with three checkpoints and a daily response question.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (My Duty Portfolio, 40 marks) is due by the last day of the intake, not 14 days after Handout 50. Its "took part in the forum" checklist line is left out, and so is "forum participation" in the programme weighting in Handout 50.
- Handouts 24, 32 and 46 still said their assignments were "due 14 days after this handout". They now match their assignment pages, on the site too, wherever staff have not edited the sentence.
- The programme now reads CWS 111-122, 12 courses and 36 credit units, with 5 handouts a day.

### See it as a student
- Academics > Courses (Teaching > Courses for a lecturer) has a **See it as a student** button on each programme. It moves you into your own practice student account, enrolled free in that programme with no intake dates, so you meet the dashboard, the course path, the handouts, the locks, the daily limits, the checkpoints and the quiz exactly as a student does.
- A red bar stays at the top of every page while you are in it, with **Back to staff**, which returns you to your own account without signing in again.
- Each staff member has one practice account, kept between visits. It gets no email, and it is left out of the student list, the student counts and the home page figures.
- A lecturer can only open the programmes they teach.

### CWS 121 Serving People Well is loaded, and the Diploma moves to CWS 125-128
- An eleventh course in the Certificate in Ministry Operations: Handouts 43 to 46 (Every Person Is Someone God Sent; First Impressions and Courtesy; Patience and Handling Complaints; Difficult People, Grief and Joy), each with three checkpoints and a daily response question.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (My Service Day Record, 40 marks) now fits the intake: the three service days can be any days served from when Handout 43 opens, and it is due by the last day of the intake. Its "took part in the forum" checklist line is left out.
- The safeguarding rules, the "straight to a leader" list, the Complaint Response Card and the sample record show as proper lists.
- The Diploma in Specialized Ministry used CWS 121-124, so its courses are now CWS 125-128, on the site and in the catalogue, and CWS 121 and 122 belong to the CMO as planned.
- The programme now reads CWS 111-121, 11 courses and 33 credit units.

### Staff can open and edit every course
- A new Courses page (first under Academics, and under Teaching for lecturers) lists every programme, its courses and their handouts, with Open and Edit buttons. A lecturer sees only the programmes they teach.
- Open shows a handout as students read it, with the blue heading band, but with every section open, each checkpoint where students meet it, the right answer marked, and the daily response question. Previous and next buttons move through the programme, and Edit text changes the handout from there.
- The course editor now shows the course page students see (the guide, the assignment and the checklist), and staff can edit it there.
- A staff member who follows a student's handout link gets this view instead of an error.

### CWS 120 Handling Correction, Conflict and Offences is loaded
- A tenth course in the Certificate in Ministry Operations: Handouts 39 to 42 (Receiving Correction Well; Offence: The Bait of the Enemy; Settling Conflict the Bible Way; Forgiveness, Restoration and Staying Planted), with their checkpoints (Handout 40 has two, as written) and daily response questions.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (the Resolution Plan and Offence Check, 40 marks) is due 7 days after Handout 42, inside the intake. Its "took part in the forum" checklist line is left out.
- Safety boxes with inline bullets now show as proper lists.
- The programme now reads CWS 111-120, 10 courses and 30 credit units.

### CWS 119 The Character and Attitude of a Church Worker is loaded
- A ninth course in the Certificate in Ministry Operations, and the first with six handouts: 33 to 38 (Integrity and Purity; Honesty With Money and Church Property; The Tongue and Confidentiality; Commitment and Dedication; Diligence and Excellence Over Mediocrity; A Teachable Heart and a Right Attitude), each with three checkpoints and a daily response question.
- The 90-question quiz bank: 30 per sitting in 45 minutes, 5 from each handout, exactly 10 scenario questions.
- The assignment (the Self-Assessment and 30-Day Growth Plan, 40 marks) is due 7 days after Handout 38, inside the intake; the 30 days of living the plan come after and are not marked.
- The programme now reads CWS 111-119, 9 courses and 27 credit units. With 38 handouts, students may open 4 a day.

### CWS 118 The Worker's Altar is loaded
- An eighth course in the Certificate in Ministry Operations: Handouts 29 to 32 (The Worker Who Prays and Feeds on the Word; Fasting and Spiritual Preparation; Rekindling the Fire; Serving for Many Years Without Wearing Out), each with three checkpoints and a daily response question.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (the Worker's Altar Plan and Two-Week Record, 40 marks) now fits the intake: the record starts when Handout 29 opens, at least 7 days are sent by the last day of the intake, and the rest of the 14 days and the second check-in are kept after the course and are not marked.
- The handouts' own "Forum Question" sections are left out, as with the other courses.
- The programme now reads CWS 111-118, 8 courses and 24 credit units.

### CWS 117 Unity and Teamwork Among Church Workers is loaded
- A seventh course in the Certificate in Ministry Operations: Handouts 25 to 28 (One Body, Many Members; The Enemies of Unity; Building Together: How Church Teams Work; Being a Team Player), each with three checkpoints and a daily response question. The sample team covenant in Handout 28 shows as a numbered box.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (the Unity Mending Plan and Team Player Self-Check, 40 marks) is due 7 days after Handout 28, inside the intake.
- The programme now reads CWS 111-117, 7 courses and 21 credit units. With 28 handouts, students may open 3 a day.

### Replies to students' learning checks
- Learning checks has a new first tab, Checkpoint answers. It lists what students wrote at the written checkpoints, split into To reply and Replied.
- A lecturer or admin can reply to a checkpoint answer, a daily response or an end-of-course reflection, not only mark it Done or Not done. An admin chooses to reply as the Admin or as a Lecturer; a lecturer always replies as a lecturer.
- The student sees the reply under their answer in the handout and in their learning record, and gets it by email. A lecturer sees only the programmes they teach, and can remove their own replies; an admin can remove any.

### No course forum
- The school has no course forum, so the forum question boxes, the forum line in each course checklist, and the forum in the study and grading notes are gone from CWS 111 to 116. Copies already on the site lose those lines only.

### CWS 116 Working and Walking with Your Pastor and Leaders is loaded
- A sixth course in the Certificate in Ministry Operations: Handouts 21 to 24 (Honouring the Pastor God Gave You; Loyalty and Submission; Carrying the Vision with Your Pastor; Accountability to Leadership), with their checkpoints (Handout 23 has two) and daily response questions.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The assignment (the Honour and Support Plan and two duty reports, 40 marks) is due by the last day of the intake. A second duty that falls after the intake is reported after the course to the head of department.
- The programme now reads CWS 111-116, 6 courses and 18 credit units.

### Every CMO course fits the 21-day intake
- The daily handout limit rises with the number of handouts, so every handout opens within the first two weeks of school days and the third week is left for the last quizzes and assignments. With 24 handouts it is 2 a day. A limit the admin has set is left alone.

### CWS 115 assignment fits the 21-day intake
- The marked part (the Personal Punctuality Plan, the log so far, a short reflection and a line from the head of department) is due by the last day of the intake.
- Keeping the log for four full weeks is now the student's commitment after the course, reviewed with their head of department. It is not marked and does not hold up the certificate.

### CWS 115 Church Attendance, Order and Punctuality is loaded
- A fifth course in the Certificate in Ministry Operations, taking in the old CWS 113 Church Order and Attendance Discipline: Handouts 17 to 20 (God Is a God of Order; Why the Assembly Matters; Excuses Are Expensive; Punctuality, the Rota and Reliability), each with three checkpoints and a daily response question.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The course assignment is the Four-Week Attendance and Punctuality Log (40 marks), with the log, the sample reflection, the voice note guide and the checklist on the course page.
- The programme now reads CWS 111-115, 5 courses and 15 credit units. Three blog articles about order and attendance now name this course.

### CWS 114 Understanding Spiritual Gifts for Service is loaded
- A new fourth course in the Certificate in Ministry Operations: Handouts 13 to 16 (The Divine Source of Gifts; Kinds of Gifts and What They Are For; Discovering Your Gift and Your Place of Service; Stirring, Growing and Using Your Gift), each with three checkpoints and a daily response question.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The course assignment is the Gifts and Placement Worksheet (40 marks), with the full guide, the sample worksheet, the voice note guide and the checklist on the course page.
- The programme now reads CWS 111-114, 4 courses and 12 credit units, and its graduation requirements say all 4 courses.

### CWS 113 Understanding Your Local Church is loaded
- Handouts 9 to 12 (What the Church Is; No Christian Walks Alone; Heaven's Embassy: Oversight and the Pastor's Office; Vision, Structure and the Traditions of the House), each with three checkpoints and a daily response question, from the Academy's Google Docs.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The course assignment is My Local Church Profile (40 marks). The course page carries the full guide, the sample profile, how it is marked, the voice note guide and the checklist.
- It takes the place of the old CWS 113 Church Order and Attendance Discipline, which the twelve-course plan moves to CWS 115.

### CWS 112 Acceptable and Rewardable Service is loaded
- Handouts 5 to 8 (Not All Service Is Accepted; Exposing Wrong Motives; Hidden Labour and God's Reward; Be Not Weary in Well Doing), each with three checkpoints and a daily response question, from the Academy's Google Docs.
- The 60-question quiz bank: 20 per sitting in 30 minutes, 5 from each handout, exactly 7 scenario questions.
- The course assignment is the Motive Audit and Three Corrective Actions (40 marks). The course page carries the full guide, the sample audit, how it is marked, the voice note guide and the checklist.
- Boxes with a heading (a script for bringing a new idea, if you lead others, when you are carrying too much and the rest) show the heading in bold.
- The CWS 111 course page shows its sample covenant part by part.
- Six blog articles now name the first two courses by their new titles. Articles an admin has edited are left alone.

### CWS 111 Understanding Service in God's House is loaded
- The Certificate in Ministry Operations has its first full course, from the Academy's Google Docs: four handouts (Called to Serve; Stewards, Not Owners; Pillars in God's House; Learning from Faithful Assistants), each with three checkpoints and a daily response question.
- The quiz bank has 60 questions. Each student gets 20 in 30 minutes: 5 from each handout, with exactly 2 scenario questions from Handouts 1 to 3 and 1 from Handout 4. True or false questions are supported.
- The course assignment is the Personal Service Covenant (40 marks). The course page carries the full assignment guide, the sample covenant, how it is marked, the voice note guide and the completion checklist.
- The end-of-course voice note uses the course's own prompt.
- Learning checks are on for the programme with the CMO Plan's rules: one handout a day, Monday to Saturday, a daily response of at least 80 words, a voice note at the end of each course, and 85% in each quiz. Rules the admin has already set are kept.
- On a live school the old CWS 111 becomes the new course in place, so its id and any marks stay. A title, outline or quiz someone has edited is not replaced.
- Editing an exam in the admin now keeps which handout each question belongs to, so the draw still takes the same number from each handout. An exam can have up to 100 questions.
- The last "Classes open" messages in the portal now say "Lessons open".

### Lessons, not classes; pay before you enter the portal
- The policy and help pages, emails and portal say "lessons" instead of "classes".
- Every place that said tuition is paid "before classes open" now says it is paid before you can enter the student portal and begin your studies.
- "Class leader", the Student Rules for live classes, and the FAQ about live classes keep their wording.
- The live site's pages change only at these exact phrases, so edits made in Admin stay.

### Paid programmes: clearer emails from application to first login
- The application form tells paid applicants the tuition and that nothing is paid until they are admitted.
- An applicant admitted at once is told so in the first email, and told to look for the payment email, instead of "We will email you shortly".
- The admission email gives the intake dates, says how to use a scholarship or sponsorship code, and links the Refund Policy. The payment page links it too.
- The login email now explains how the programme works (online at your own times, the number of courses, the pass mark, finishing within the intake, questions through Messages) and what is needed before graduation (Student Rules and the video review).
- "Classes" is replaced with "lessons" in these messages, with the dates the lessons open and close. Before the intake starts, the dashboard suggests reading the Student Rules.

### Free course: a clearer way in
- The free course page opens with "At a glance": cost, length, what to do each day, exams, deadline, what you receive, the Student Rules, and what you need. The Apply button sits right under it. The figures come from the course's own settings.
- On the application form, choosing the free course hides the Pay step and the entry route, which do not apply to it.
- After applying, a free applicant sees three steps: open the login email, choose a password, start.
- A free applicant admitted at once gets "You are admitted to the free course" instead of "We will email you shortly".
- Choosing the first password now opens the portal at once, instead of asking the student to log in again.
- The dashboard counts today among the days left ("7 days left, including today").
- The login email reminds students to accept the Student Rules.

### Programme pages: graduation list, wording and small fixes
- Every paid programme's graduation list now includes accepting the Student Rules and an accepted video review, as the Graduation Requirements policy says.
- "Lecture ... forum discussion" and "classes" are replaced with how study really works: online, at the student's own times, with questions to the lecturer through Messages.
- Programme pages say "Courses" instead of "Modules".
- Hidden blank characters at the start of list items are removed.
- The Certificate in Ministry Operations no longer asks applicants to upload documents, since it needs no earlier training.

### The free course: pass mark and exam notes
- The free course's exam result now says "Passed" or "Not yet passed". Before, a student who scored 75% failed (85% is needed) but was told "Credit".
- The Assessment policy no longer lists grade bands of 60, 70 and 80 percent for the free course. It now gives the 85 percent pass mark, the retake rule and "no grades". The free course no longer adds to the cumulative GPA, since it counts towards no qualification.
- The FREE 101 exam note now gives the time limit and the retake rule, like the other four courses.

### Every certificate signed by Kevin Ashwe
- Every certificate now carries Kevin Ashwe's own signature, built into the site, above his name. It is there from the moment a certificate is issued, with nothing to upload.
- The new design is the only certificate design. The old layout, the certificate background upload and the old title and wording settings are removed, and any signature uploaded before is cleared. The free programme always gives a Certificate of Attendance and every other programme a Certificate of Completion.

### Handouts are easier to read on a phone
- Long paragraphs in handouts are now shown as shorter ones, broken at the end of a sentence. Not a word is changed, cut or moved. Headings, lists, Bible quotations and tables stay as they are, and a test checks every handout word for word.

### The school logo, and a new certificate of attendance
- The school logo (the house and cross in the blue circle) is now in the header, on handouts, on certificates, at the top of every email, in the browser tab, and as the phone home-screen icon. A logo uploaded in Admin still takes its place.
- Every programme's certificate now has the same design in the logo's blue. Paid programmes give a certificate of completion with the level (for example "Diploma programme") and, where earned, "with Distinction" or "with Credit". A background uploaded in Admin still uses the earlier layout.
- The free programme has its own certificate of attendance in the logo's blue: the logo, the student's name, the programme, the date, the signature and the QR code. It prints on one A4 landscape page.

### A cleaner student portal
- The dashboard shows one card for each programme: progress, days left, and one button for the next thing to do, such as "Start reading" for the next handout. Things still needed to graduate are listed under it.
- The free course no longer says "Take the exam first" while the handouts are unread. It sends the student to the next handout, then the daily response, then the exam.
- The programme page shows the courses as numbered steps: done, current or not started. Only the current course is open. Inside it: 1 read the handouts, 2 send the reflection (where the programme has one), then take the exam. "Finish this course" shows only when everything is in. The graduation checklist is at the bottom.
- The free course no longer lists "Tuition paid in full".
- The student menu is now Dashboard, My courses, Messages, Profile and More.
- Each handout opens with the school logo and a blue band (programme, course, session, handout number), with blue headings, as in the printed handouts.

### Only the school gives fresh study days
- The Start again button is gone. When a free-course student's 7 days end, the dashboard tells them their work is kept and to contact the school if they need more time.
- On the student's admin page, an ended free course shows "Give fresh study days". It starts a new 7 days from today, keeps what they finished, and emails the student.

### Handout 21 names the right certificate
- Handout 21 now says the free course gives a certificate of attendance, the same as the certificate itself. The live handout is changed only if nobody has edited that sentence.

### Pastors can sign up their workers together
- A new page, Sign up your workers (#group), for a Pastor who is signed in with a confirmed email. Choose the programme, write one worker a line (name, then email), and send. Up to 100 at a time. A worker already invited, or already holding a place, is skipped.
- Each worker gets a private invitation by email. The link opens a short form with their name, church and Pastor filled in. They need no account. The email comes from the invitation, so nobody can apply in another person's name.
- Each worker chooses whether their Pastor may see how far they have got and whether they are keeping up. The box starts unticked. Marks and messages are never shown.
- The same page lists every worker: invited, applied, admitted, studying or completed, with progress for those who agreed. The Pastor can send an invitation again while the worker has not applied.
- For a paid programme, the Pastor can pay for the same workers straight after. The paid place is used as soon as the worker is admitted, so the worker never sees a payment page.
- Admission follows the programme's own approval settings, like any other application.

### The free programme is by application
- The free course now goes through the same application form as every programme, with nothing to pay. It is in the programme list on the form.
- Approval follows the admin's settings: the programme's "approve automatically" box and the admissions setting. When both allow it, the applicant is admitted at once. Otherwise the admissions team decides.
- When admitted, the student receives their login details and the welcome with how the learning checks work. The 7 days start on the day they choose their password, so no day is lost waiting for the email.
- A signed-in student applies with one click on the free course page. The same approval rules apply.
- Buttons that said "Start free" now say "Apply free" or lead to the free course page. Waiting-list emails point to the application form. The Admission Policy, the For Pastors page and the help assistant now say the free course is by application. Pages an admin has edited are left alone.

### FREE 105 Commitment and Dedication to God's Work is live: the free programme is complete
- FREE 105 is now open in the free programme with its four handouts (Handouts 18 to 21: Waking Up from Shallow Service; The Cost of Half-Hearted Work; Staying Faithful When No One Sees; Recommitment: My Covenant of Commitment and Dedication), three checkpoint questions in each, and a daily response question for each. Handout 21 closes the whole programme and carries the Prayer of Recommitment, the Covenant (an invitation, not a requirement) and the 30-Day Dedication Plan.
- The FREE 105 exam draws 20 of its 53 questions, 5 from each handout with at least one scenario question from each, and gives 25 minutes. The pass mark is 85%. A retake waits 2 hours.
- All five courses are now in: 21 handouts at 3 a day, so a student who keeps up opens the last handout on Day 7.
- On the live site FREE 105 is added once on the next start. Students already in the free course keep their days. The programme description changes to "All five courses are open now" only if nobody has edited it.

### FREE 104 Finding Your Place in the Local Church is live
- FREE 104 is now open in the free programme with its four handouts (Handouts 14 to 17: God Gives Every Member a Place; Discovering Your Gifts; The Departments and What They Need; How to Start and Grow Where You Serve), three checkpoint questions in each, and a daily response question for each.
- The FREE 104 exam draws 20 of its 52 questions, 5 from each handout with at least one scenario question from each, and gives 25 minutes. The pass mark is 85%. A retake waits 2 hours.
- With 17 handouts now in the programme at 3 a day, a student who keeps up opens the last FREE 104 handout on Day 6.
- On the live site FREE 104 is added once on the next start. Students already in the free course keep their days. The programme description changes to "FREE 101, FREE 102, FREE 103 and FREE 104 are open now" only if nobody has edited it.

### FREE 103 Working Together as a Team is live
- FREE 103 is now open in the free programme with its four handouts (Handouts 10 to 13: One Body, Many Members; Being a Good Team Member; Working Under Leaders; Guarding Unity), three checkpoint questions in each, and a daily response question for each.
- The FREE 103 exam draws 20 of its 52 questions, 5 from each handout with at least one scenario question from each, and gives 25 minutes. The pass mark is 85%. A retake waits 2 hours, as in FREE 101 and FREE 102.
- With 13 handouts now in the programme at 3 a day, a student who keeps up finishes the FREE 103 handouts on Day 5.
- On the live site FREE 103 is added once on the next start. Students already in the free course keep their days. The programme description changes to "FREE 101, FREE 102 and FREE 103 are open now" only if nobody has edited it.

### FREE 102 Introduction to Christian Service is live
- FREE 102 is now open in the free programme with its five handouts (Handouts 5 to 9: Saved to Serve, Service as Worship, How to Serve, They Served, The Reward of Service), three checkpoint questions in each, and a daily response question for each.
- The FREE 102 exam draws 25 of its 65 questions and gives 30 minutes. The pass mark is 85%.
- Each sitting now takes the same number of questions from each handout: 5 from each in FREE 101 and in FREE 102. In FREE 102 at least one of the 5 is a scenario question.
- A retake now waits 2 hours after the last attempt, as the FREE 102 exam paper sets out. The student sees how long is left. A sitting that ran out of time counts from its end time. The number of attempts still comes from the quiz attempts setting (3: the first and two more).
- On the live site FREE 102 is added once on the next start. Students already in the free course keep their days and see FREE 102 straight away. The programme description changes to "FREE 101 and FREE 102 are open now" only if nobody has edited it. FREE 103 to 105 will be added the same way.

### The new free programme: 7 days, FREE 101 live
- The free programme now follows the plan "Introduction to Serving in the Local Church": five courses, FREE 101 to FREE 105. FREE 101 Why God Calls Ordinary People to Serve is live with its four handouts, three checkpoint questions in each, and a daily response question for each. FREE 102 to 105 open as they are added.
- The handouts and the exam bank are plain text files in lib/free/, so they are easy to read and correct.
- The FREE 101 exam draws 20 of the 52 questions, shuffles the choices, gives 25 minutes, and needs 85% to pass. The number of attempts still comes from the quiz attempts setting.
- A programme can now have its own learning-check rules. The free programme: 3 handouts a day, every day, 50-word daily responses, no end-of-course reflection, and everything closes at the end of Day 7. A missed day can be caught up within the 7 days. After Day 7 the dashboard says the days have ended and offers Start again for a fresh 7 days, keeping what was finished.
- The welcome email, the dashboard study plan and the course page all follow these rules.
- On the live site the switch happens once: the old free handouts and the old FREE 102 and 103 are set aside, not deleted, and every student record is kept. Students already in the free course get a fresh 7 days for the new material.
- Handouts and pages can now show tables (| a | b |) and *italics*. A wide table scrolls inside its own box on a phone.

### Welcome emails explain learning checks
- The login details email now has a "How you will study: learning checks" section when the programme uses them. The numbers (words, handouts a day, study days, voice note and reflection length) come from the Learning checks settings.
- Starting the free course now sends a welcome email: the student's 21-day study plan dates, the number of courses, the learning checks section, and a Start learning button.

### Learning checks and a study plan for the free course
- Learning checks are switched on for the free course. Each course's own text becomes its handout: the student reads it, sends a daily response, takes the exam, then gives the end-of-course reflection. Admin can switch it off in Learning checks.
- Each free handout has three checkpoint questions at the end of the reading: two short real-life situations with multiple choice, and one short answer in the student's own words. They can be edited in Admin > Learning checks.
- The free course has no intake, so each student gets their own 21-day study plan from the day they start: a finish-by date for each course, the pace tag for staff, and the kind reminder when they fall behind. The course stays open after the 21 days.

### Admin email for each new application
- Every admin now gets an email when someone applies, from the public form or the student portal: the name, email, programme, and whether it is waiting for review, with a button to Applications.
- Settings > "Email the admins about each new application" switches it off.

### Help assistant
- An **Ask** button on every page opens a chat box. It answers questions about the Academy only: programmes, admissions, fees, intakes, exams, certificates, policies, and where to find things in the portal. Anything outside the school gets a short reply saying so.
- For a signed-in student it also knows their own programme, progress and next step, and links straight to the right screen. It never sees other students.
- With `ANTHROPIC_API_KEY` set in GitHub Secrets, Claude writes the answers from the school's own pages. Without it, answers come from the Help questions and a built-in guide to the portal.
- Admin > Site > Help assistant: switch it on or off, set daily limits for students, visitors and the whole school, and read the questions people ask (kept 90 days).
- The privacy policy now says what the assistant sends to the AI provider.
- Admin > Site > Help assistant has an **All questions / Not answered** switch. Not answered lists every question the assistant could not answer, so the admin knows what to add to the FAQ. The questions now come before the settings.
- It writes in simple, basic English, and gives numbered steps for anything a person must do, with the exact button words in bold.
- Without an AI key it no longer guesses. It answers fees, lengths, course lists, entry rules, the programme list and intake dates straight from the school's records; searches every section of the school's pages; gives a signed-in student their own intake dates and courses left when they ask when they will graduate; and when it is not sure, it asks "Did you mean" with buttons to tap.
- It explains words and messages on the site (checkpoint, intake, defer, probation, GPA, Not done and more).
- It never answers questions about what a lesson, handout or Bible passage teaches, and never helps answer checkpoint, quiz, exam or assignment questions. It sends the student back to the handout and to their lecturer on Q&A.

### More Help questions
- 17 new questions on the FAQ page, written from the school's own policies: programme length, paying in instalments, refunds, the pastor's recommendation, earlier training, exam and assignment tries, being sick on exam day, falling behind, the end of an intake, what you need to graduate, the video review, printed certificates, access after graduating, what to study next, the free course certificate and the WhatsApp number.
- Two more: who founded the school (Kevin Ashwe, Senior Pastor of Gracedale Church, Abuja, Nigeria) and live classes (none for now).
- On a live site only the questions the FAQ does not already have are added, once, so the administrator's own edits stay.

### Learning checks for every programme
- Learning checks are now on for every programme, including new ones. A programme can still be switched off in Learning checks > Settings.
- A course with no handouts in sections yet still asks for the end-of-course reflection.
- A written reflection now needs 120 words, not 250.

### Learning checks
- Switch them on for a programme in Admin > Academics > Learning checks > Settings. Programmes that stay off work as before.
- **Handouts in sections.** Each course is taught in handouts that open in the portal. A line starting with "## " begins a new section. In Programmes, edit a course and choose "Handouts and checkpoints" to add, edit and reorder handouts. A course's PDF text can be copied in as a starting point.
- **Checkpoint questions.** Multiple choice or short answer, placed after the section you choose. The next section stays locked until the student answers. A wrong choice must be tried again. Every answer is kept with its date and time.
- **Daily response.** After the last section, one reflection question (each handout can have its own). There's a minimum length (80 words to start). The next handout opens only after the response is in, on the next school day: one handout a day, Monday to Saturday. The admin can change the number per day and the days.
- **Scenario quiz.** Each course can draw a set number of questions at random from its question bank, shuffle the answers for each student, and set a time limit. When the time is up the quiz is sent by itself. With learning checks on, the quiz opens only after every handout and daily response of the course is in.
- **End-of-course reflection.** A voice note recorded in the browser or uploaded from a phone (at least 90 seconds), or a written reflection (at least 120 words). The course stays incomplete until it is sent and marked Done.
- **Tutor review.** Lists of daily responses and reflections to mark Done or Not done. Not done needs a note, which the student gets by email, and the student can then redo the work. The admin sets what share of the work tutors review; the rest is marked Done at once. Lecturers see only their own programmes.
- **Progress record and flags.** For each student: handouts opened and finished, checkpoints, daily responses, quiz scores, reflections and their dates. A student who finishes a handout in under 5 minutes, or writes very short responses, is flagged.
- **Pastor's view.** A student can make a private read-only link for their Pastor. It shows the progress record. The written responses and reflections are shown only if the student ticks the box. The student can make a new link or turn it off at any time.
- Completing a course now needs, when learning checks are on: every handout read with its checkpoints answered, every daily response sent, the quiz passed, and the reflection marked Done.

### Every programme now lasts 21 days
- The six intakes a year now end on their 21st day: 1 to 21 February, April, June, August, October and December. A custom pattern set in Admin > Settings keeps its start dates and ends each intake on day 21.
- Students already placed in an intake that has not begun move to the 21-day dates. The intake running now keeps its dates, so nobody loses days midway.
- Programme lengths, the home page, the programme pages, the policy pages and the blog adverts now say 21 days.
- Final projects that asked for four or eight weeks of practice (the attendance log, the Word and prayer journal, supervised service, soul-winning outreach) now ask for three weeks, so they fit inside the intake.
- Not changed: the 30-day window for appeals and the "last 30 days" figures in Admin.

### Intake scholarships
- Admin > Intakes > **Give a scholarship** next to any intake that has not finished. Choose the programme (or all), the share of tuition (1 to 100%) and who gets it: everyone in the intake, a number of students (the first to join or already waiting), or students you tick.
- Students already waiting to pay get it at once and are emailed. A full scholarship confirms their place and opens their classes. Students who already paid are listed, not refunded.
- New students who join the intake get it automatically while places last. "Stop giving it" ends it for new students; those who have it keep it.
- One discount per place: a code cannot be added on top of an intake scholarship, and the other way round.
- The home page notice and the application form say when an intake has a whole-school scholarship. The Director's scholarship fund and the public impact figures count these places.

### Fees
- Certificate $25, Diploma $45, Advanced Diploma $70, Executive Diploma $120.

### GitHub and automatic deploys
- `.github/workflows/test.yml` runs every test on each push. On `main`, once the tests pass and the variable `HOSTINGER_VM_ID` is set, it deploys to the Hostinger VPS with Hostinger's own action (pinned to an exact commit).
- Before deploying it checks the production secrets are present and safe, and that Paystack has a live key. After deploying it waits for https://churchworkersacademy.com to answer.
- `docker-compose.yml`: the Academy plus Caddy for automatic HTTPS (www redirects to the main address). Data lives in the `cwa-data` volume and survives every deploy.
- The Docker image runs as an unprivileged user and includes sqlite3 for manual database copies.

### Money
- Prices are in US dollars everywhere: fees, store, gifts, sponsorship, emails, receipts and the search-engine pages. Paystack charges in USD and the student's bank converts from their own currency. The pay page, Fees, Terms and Refunds say so.
- Programme fees are set in US dollars (see Fees below). Change them any time in Admin > Programmes.
- The server warns at start-up if a programme fee still looks like naira.

### Students in every country
- "What should we call you?" is asked at sign-up as well as on the profile, with an example for names written family name first. Lecturers see it on the student's page.
- Intakes are fair in every time zone, including the hourly job that closes ended intakes.
- English is stated as the language of study on the home page, programme pages, Admissions, FAQ and Terms.
- The Privacy Policy is rewritten for an international school whose server is in the USA: legal bases, transfers abroad, rights under the NDPA, GDPR, POPIA, Kenya, Ghana, LGPD and US state law, the regulators to complain to, automated marking, children and breach notice. Sign-up asks students to confirm they are 18 or older (or have a parent's agreement).

### Look and speed
- Forest green (`--accent`) replaces gold.
- Code and styles are served as `/app.js?v=<hash>` and kept by browsers and Cloudflare for a year; fonts and pictures for 30 days. A new version is picked up at once.

### Deployment
- `DEPLOY_HOSTINGER.md`, `deploy/hostinger-setup.sh`, `deploy/update.sh` (with automatic roll-back), `deploy/cwa.service` and `deploy/Caddyfile`.
- `HOST=127.0.0.1` keeps the app behind Caddy.

## v3.4.3: fixes from a full code review, and a new design

### For students in every country
- The Director dashboard is kept for 5 minutes and shared by every director, with a "Refresh now" button.
- Students can say what they want to be called (My profile). Greetings and emails use it, so family-name-first names are no longer greeted by the family name.
- An intake now opens when its first day begins anywhere on earth and closes when its last day has ended everywhere. A student in America no longer loses the last afternoon, and one in Asia starts on their own first morning.
- All typed text is stored in one Unicode form (NFC), so the same name typed on an iPhone and on Windows matches in search.
- Names display correctly next to Arabic or Hebrew text, and Lora now covers Cyrillic letters.

### Design ("the prospectus")
- **One stylesheet instead of three stacked layers.** Every button, tag and panel is now defined once. White paper, navy ink, a fine gold rule; burgundy is kept for the one step forward on each page (apply, pay, start, continue). No more ALL-CAPS labels or Title Case buttons.
- **Home page as a title page**: the headline beside a printed-style notice of the current intake (dates, last day to join, starting fee, the free course). Upload a real photograph in Admin > Site > Home page photograph and it takes that place, with the notice running below it.
- **Student dashboard as a "today" page**: a greeting, then the student's next step with one Continue button, then progress figures, courses, assignments, exams and graduation. A new student sees three ways to begin instead of an empty box.
- **Phones**: a proper Menu button instead of a sideways-scrolling bar; a one-line header; footer groups fold away; signed-in people get a short footer. The phone home page is about a fifth shorter.
- **Lighter**: a first visit to the home page on a phone downloads about 125 KB instead of 872 KB. The portal pictures are new WebP files (123 KB for all three instead of 690 KB) and a phone loads only one; fonts are woff2, split by alphabet, and the body text uses the phone's own font (Inter removed).
- **Yoruba names and the naira sign**: Lora has no ṣ and no ₦. Names in headings are written as letter + accent mark, which Lora draws correctly, and money is set in the phone's own font.
- Versioned site pictures (logo, photograph) are cached by browsers for a year. `tests/e2e/make_screenshots.py` now writes WebP.

### Fixes
- **Shipped test database.** The v3.4.2 zip contained `academy.db` and `backups/` from testing, with an admin `admin@example.org` whose password is the built-in `ChangeMe123!`, the "secret" admin address and the push-notification private key. Run with a plain `node server.js` from that folder, the server used it and silently ignored `ADMIN_EMAIL` and `ADMIN_PASSWORD`. In production the server now refuses to start while any admin has that password, and warns when `ADMIN_EMAIL` does not match the admin in the database. Build shared zips with `npm run pack`.
- **Names with accented letters were corrupted** (for example Adéṣọlá saved as Adé���ọlá) when a request arrived in more than one network packet. Request bodies are now decoded once, as bytes. The same fault could make a genuine Paystack webhook fail its signature check.
- **Rate limits could be bypassed** behind a proxy by sending a made-up `X-Forwarded-For`. The address is now read from the right end, which only your own proxy writes. `TRUST_PROXY=cloudflare` reads Cloudflare's header (opt-in).
- **Login revealed which emails have accounts** through its timing (about 0.27 s for a real account, 0.004 s for an unknown email). An unknown email now costs the same password check.
- **2-step login could be switched off without a password or code** by calling set-up again. Set-up now refuses while 2-step login is on.
- **The handout reader froze the server**: every page a student turned ran `pdfinfo` synchronously. It now runs in the background once per handout and is remembered. With 60 page views the worst delay for other visitors fell from 827 ms to under 60 ms.
- **Uploading a long handout failed with an error** when the handout repeats a sentence (the exam writer made the same question twice and the check rejected it). Repeated sentences are skipped, a machine-written exam drops any repeat, and an exam problem no longer turns a saved upload into an error.
- **Backups held everything in memory.** The weekly restore test and the off-site upload and download loaded the whole archive, which runs a 1 GB server out of memory once uploads add up. They now stream through disk. The page-picture cache (`storage/pages`, rebuilt on demand) is no longer backed up. Database snapshots use SQLite's online backup, so the school stays online while they are taken (Node 22.16 or newer; older Node falls back to the previous method).
- **A background error could stop the server.** The mail worker had no error handler, and Node ends the process on an unhandled promise error. Both are now caught and logged.
- **Interrupted uploads** no longer leave a request waiting forever and a half-written file on disk.
- **The email outbox is pruned**: sent emails after 90 days, failed ones after a year. It kept the full text of every email forever.
- Passwords longer than 200 characters are refused on reset and change, as they already were at sign-up.
- **The home page, programme pages and admissions page showed "fdate is not defined" instead of the page** whenever intakes are switched on (the default). `more.js` used a date helper from `app.js` without importing it. A new test checks every shared helper is imported.
- New `tests/review.test.mjs` covers each fix; 8 of its 9 checks fail on v3.4.2.

## v3.4.2: ready for an ad-driven launch
- **Per-IP limits raised and configurable.** Sign-ups were capped at 15 per IP per hour and student logins at 40 per 15 minutes. Mobile carriers and shared church Wi-Fi put many real students behind one address, so they could be blocked. Defaults are now 150 and 200; set `REG_PER_IP_HOUR` and `LOGIN_PER_IP` to change them. Per-email limits and lockouts are unchanged.
- `.env.example` documents these, Turnstile and a higher `MAIL_PER_SEC` for launch.
- New `LAUNCH_LOAD_TEST.md`: staging test steps and pass marks for a 2,000-student intake.

## v3.4.1: hardening from a code review
- **Password hashing raised** from scrypt N=2^14, p=1 to N=2^15, r=8, p=3 (OWASP lists this as equal in strength to N=2^17, p=1, with a quarter of the memory: 32 MB per login instead of 128 MB, which matters when hundreds log in on the first day of an intake). The settings are stored with each hash, so they can be raised again later. Old hashes keep working and are upgraded at the student's next successful login. Hashes with out-of-range settings are refused rather than run.
- **SQL interpolation guard.** A new test lists all 24 places where the code builds SQL from a variable (each reviewed: fixed words, fixed column lists, numbers the code makes itself, or ids forced to whole numbers). Any new one fails the test until a person reviews it. The announcement audience query is also tested against hostile input. `scope()` now forces its ids to whole numbers itself.
- Header comment of `server.js` no longer carries a stale version number.
- README: the login-speed figure was wrong for the new hashing and is corrected, and the single-process design is now stated plainly (what is kept in memory, what that means, and what to change before running more than one copy).
- Tests run slower (the `api` test about 30 seconds on one core) because hashing now costs more.

## v3.4.0: an intensive school, measured and supported
The school stays intensive: every programme still lasts 30 days. This version makes the software fit that, and acts on an outside review of v3.3.
- **Pace follows the intake.** The old tracker expected one course every 14 days, which is wrong for a 30-day programme (it called students "on track" who could not possibly finish). Now a student's courses are spread evenly across their intake, and a student is *behind* when two courses behind the plan, one behind in the last 10 days, or unfinished in the last 3 days. Places with no intake keep the old rule.
- **Your next action and a study plan.** The student dashboard now opens with one box (pay, wait for the start, or the next thing to do in the next course) and each course shows a *Finish by* date.
- **Intake reminders.** Each student with unfinished courses is emailed (and notified) 7, 3 and 1 day before their intake ends, once each. The weekly "falling behind" email now names the intake end date.
- **Church overview, with consent.** The Sponsor page shows places bought, not yet used, studying, graduated and behind. A worker who uses a sponsor's code now chooses whether the sponsor may see their progress (courses finished and whether on track, never marks or messages). Without that choice the sponsor sees only that the code was used. Codes used before v3.4 count as *not shared*.
- **Course readiness (quality control).** Admin and Director: Academics > Readiness. A course is ready when it has teaching material, an approved exam, and a person has signed off an *academic*, a *biblical* and a *practical* review (name and date kept). An optional switch (off by default) holds applications for any programme until all its courses are ready.
- **Exam question mix.** In the exam editor each question can be tagged *knowledge*, *understanding* or *application*; the exam page and the readiness page show the mix, so an exam can be checked for more than recall. Tagging is by a person; the generator does not tag.
- **Accurate messages.** Every confirmation (payment, code, admission, enrolment, admissions page) now says classes open on the first day of the intake, instead of "right away".
- **Docs corrected.** The README said v3.2, an old grading scheme (attendance, mid-term, final project) and downloadable handouts. It now describes 40 marks assignments + 60 marks exam, an 85% pass mark, and view-only handouts. The admissions page lists the seven steps.
- Added `PILOT.md`, a checklist for a small real-world trial before public launch.
- Not done, by decision or because only the school can supply it: a founder message and institutional history (must be written by the founder), external accreditation (none is claimed), an automatic exam theology review (a person must do it), and a church account separate from a student account.

## v3.3.0: Pastors track, removing students, no Resource centre or Library
- **Pastors track completed.** Level 300 now has the same steps as the other levels: Certificate in Pastoral Ministry Foundations (PAS 311-313), Diploma in Pastoral Leadership and Care (PAS 321-324), Advanced Diploma in Pastoral Administration (PAS 331-335), and the Executive Diploma in Pastoral Governance on top (the Advanced Diploma was named 'Pastoral Governance' first, which clashed with the Executive Diploma, so it was renamed; a database made earlier is renamed in place). The Executive Diploma keeps its six courses, renumbered PAS 341-346, and now requires the Advanced Diploma. A school made on an older version is upgraded in place when it starts (nothing is lost, an existing student keeps their place). The catalogue is now 10 programmes and 42 courses. The fees (40,000, 55,000, 75,000) and the new course wording are drafts for the director to review.
- **Remove a student, keep the record.** Admin > Students > a student > Remove from school (with a reason) blocks the account and its emails, puts active studies on hold, and keeps every grade, payment and certificate. Removed students are hidden from the normal list (filter: Removed students, or Everyone). Restore student reopens the account and the studies exactly where they stopped. A removed student who logs in or registers again is told the account is closed and to contact the school. Finished programmes and certificates are untouched and still verify.
- **30-day intakes, six a year** (the code, settings and API keep the internal name "runs"; every screen, email and policy says "intake"). Every programme is taught in a 30-day run (default dates: Feb 1 to Mar 2, Apr 1 to 30, Jun 1 to 30, Aug 1 to 30, Oct 1 to 30, Dec 1 to 30, editable in Admin > Academics > Intakes). A student chooses an intake on the application form and may join up to 7 days late. Classes, assignments and exams are open only inside the run; a graduate keeps their materials; the free course has no run. An unfinished student moves to *repeat* when the run ends, or an administrator moves them to a later run and keeps their progress. The new Intakes page shows who is in each intake. Runs can be switched off. The calendar page, FAQ, admission and examination policies, home page and academic regulations now describe runs instead of self-paced study (an unedited older page upgrades by itself).
- **Resource centre and Digital library removed** (pages, menu items, footer links, admin form, API and database table). The Free course, Store, Donate and Help stay in the footer; the public menu now shows Free course in its place. News posts stay on the About page.

## v3.2.0: decisions after the second review
- **No semesters or sessions.** The Academy is self-paced. Semesters, academic sessions, exam timetable, registration periods and results publication are removed from the software, the policies and the screens (a safe migration drops the unused tables). Registration is automatic.
- **Results straight after the exam.** Nothing is held back for publication.
- **Pass mark 85%** (Credit 92, Distinction 95), with the 40/60 split unchanged. The programme descriptions now say the same thing, and a test checks every programme.
- **Refund window: 24 hours after registration** (a setting under Admin > Academic).
- **No downloads of lectures.** Handouts are view-only images; audio is stream-only for students; video is embedded from Vimeo or YouTube.
- **Machine-written exams must be approved** by the admin or the director before students can take them.
- **Course readiness list** in Admin > Academic shows what each course still needs.
- **New identity:** navy, ivory, burgundy and gold; Lora headings (Merriweather if installed) and Inter body text, self-hosted; new icons; wordmark header.
- **Simpler navigation:** Home, About, Programmes, Admissions, Resources, Contact, Student Portal; grouped menus in the student and staff portals; new Admissions and Resources pages; footer in five groups.
- **New home page** with real portal screenshots; testimonials appear only when real ones are added in Admin.
- **Release hygiene:** `npm run pack` builds a zip without the database, backups or uploads; production-catalogue test (7 programmes, 30 courses); version numbers agree.

## v3.1: first audit recommendations
- **One grading policy**: 40 marks assignments + 60 marks exam, pass 90, Credit 92, Distinction 95. The same numbers drive course grades, GPA, transcript, certificates and graduation class, and are filled into the policy pages automatically.
- **Wording**: no degree wording; certificates say what they are (an institutional qualification of the Academy) and the accreditation page separates institutional from externally accredited awards.
- **Student campus dashboard**: student number, programme, courses, progress "Completed x / Remaining y", pending assignments, upcoming exams, latest grades, GPA, graduation requirements.
- **Academic structure and administration** (Admin > Academic): faculty, departments, programmes, graduation eligibility, academic probation, deferred exams, lecturer workload (semesters were removed again in v3.2).
- **View-only handouts**: pages are shown as watermarked images; students cannot download the PDF.
- **Certificate verification**: QR code on every certificate; verification page shows full name, qualification, date, serial and current status.
- **12 institutional policies** on the public site and in the student portal.
- **Backups**: daily encrypted archive, off-site copy to an S3-compatible bucket, weekly restore test, Admin > Backups, `DISASTER_RECOVERY.md`, `scripts/restore.mjs`.
- **Refund procedure**: policy check, override with reason, Paystack refund or manual, student email, audit log.
- **Privacy policy** reflects what the software really stores; data export includes activity.
- **About page**: Church Workers Academy is a subsidiary of The School of the Local Church and its flagship online campus.
- Migrations are append-only; existing databases upgrade automatically after an automatic backup. Edited pages are never overwritten.
