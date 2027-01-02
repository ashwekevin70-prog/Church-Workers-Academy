import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

process.umask(0o077); // the database, uploads and backups are readable by the app's own user only
export const ROOT = path.resolve(process.env.DATA_DIR || '.');
for (const d of ['storage/handouts', 'storage/docs', 'storage/brand', 'storage/pages', 'storage/blog', 'backups']) fs.mkdirSync(path.join(ROOT, d), {recursive: true});
export const db = new DatabaseSync(process.env.DB_FILE || path.join(ROOT, 'academy.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA cache_size=-65536; PRAGMA temp_store=MEMORY; PRAGMA trusted_schema=OFF;');

const cache = new Map();
const st = s => { let p = cache.get(s); if (!p) { p = db.prepare(s); cache.set(s, p); } return p; };
export const get = (s, ...a) => st(s).get(...a);
export const all = (s, ...a) => st(s).all(...a);
export const run = (s, ...a) => st(s).run(...a);
// A consistent copy of the database. SQLite's online backup copies in small steps off the main thread, so students keep being
// served while it runs (Node 22.16+). Older Node falls back to VACUUM INTO, which holds the server until the copy is done.
export async function snapshot(dest) {
  const sqlite = await import('node:sqlite');
  if (typeof sqlite.backup === 'function') { await sqlite.backup(db, dest, {rate: 200}); return; }
  db.exec(`VACUUM INTO '${String(dest).replace(/'/g, "''")}'`);
}
export const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,pass TEXT,role TEXT NOT NULL DEFAULT 'student',email_verified INTEGER DEFAULT 0,token_ver INTEGER DEFAULT 0,phone TEXT DEFAULT '',country TEXT DEFAULT '',church TEXT DEFAULT '',bio TEXT DEFAULT '',email_optin INTEGER DEFAULT 1,board_seen INTEGER DEFAULT 0,totp_secret TEXT DEFAULT '',totp_on INTEGER DEFAULT 0,active INTEGER DEFAULT 1,consent_at TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tokens(id INTEGER PRIMARY KEY,user_id INTEGER,kind TEXT,hash TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS programs(id INTEGER PRIMARY KEY,level TEXT,title TEXT,duration TEXT DEFAULT '',fee INTEGER DEFAULT 0,about TEXT DEFAULT '',active INTEGER DEFAULT 1,auto_admit INTEGER DEFAULT 1,prereq_id INTEGER,require_docs INTEGER DEFAULT 0,pass_mark INTEGER DEFAULT 85,auto_cert INTEGER DEFAULT 1,pos INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS modules(id INTEGER PRIMARY KEY,program_id INTEGER,pos INTEGER,title TEXT,handout_file TEXT DEFAULT '',handout_url TEXT DEFAULT '',video_url TEXT DEFAULT '',audio_url TEXT DEFAULT '',live_url TEXT DEFAULT '',quiz TEXT DEFAULT '',needs_work INTEGER DEFAULT 0,notes TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS ix_mod_prog ON modules(program_id,pos);
CREATE TABLE IF NOT EXISTS staff_programs(user_id INTEGER,program_id INTEGER,PRIMARY KEY(user_id,program_id));
CREATE TABLE IF NOT EXISTS user_docs(id INTEGER PRIMARY KEY,user_id INTEGER,file TEXT,orig TEXT,mime TEXT,size INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_docs_user ON user_docs(user_id);
CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY,user_id INTEGER,program_id INTEGER,intake TEXT,church TEXT,role_text TEXT,testimony TEXT,docs TEXT DEFAULT '[]',status TEXT DEFAULT 'submitted',reason TEXT DEFAULT '',enrollment_id INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_app_user ON applications(user_id);
CREATE INDEX IF NOT EXISTS ix_app_status ON applications(status,id);
CREATE TABLE IF NOT EXISTS enrollments(id INTEGER PRIMARY KEY,user_id INTEGER,program_id INTEGER,attempt INTEGER DEFAULT 1,status TEXT,amount_due INTEGER DEFAULT 0,amount_paid INTEGER DEFAULT 0,note TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,activated TEXT,finished TEXT,UNIQUE(user_id,program_id,attempt));
CREATE INDEX IF NOT EXISTS ix_enr_prog ON enrollments(program_id,status);
CREATE INDEX IF NOT EXISTS ix_enr_user ON enrollments(user_id,status);
CREATE TABLE IF NOT EXISTS progress(enrollment_id INTEGER,module_id INTEGER,done_at TEXT,PRIMARY KEY(enrollment_id,module_id));
CREATE TABLE IF NOT EXISTS quiz_attempts(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,pct INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_quiz ON quiz_attempts(enrollment_id,module_id);
CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,body TEXT,score INTEGER,feedback TEXT DEFAULT '',graded_by INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,graded_at TEXT);
CREATE INDEX IF NOT EXISTS ix_sub_enr ON submissions(enrollment_id,module_id);
CREATE INDEX IF NOT EXISTS ix_sub_pending ON submissions(score,module_id);
CREATE TABLE IF NOT EXISTS certificates(id INTEGER PRIMARY KEY,enrollment_id INTEGER UNIQUE,user_id INTEGER,program_id INTEGER,serial TEXT UNIQUE,issued TEXT,status TEXT,reason TEXT DEFAULT '',by_user INTEGER);
CREATE INDEX IF NOT EXISTS ix_cert_user ON certificates(user_id,status);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY,user_id INTEGER,enrollment_id INTEGER,kind TEXT,name TEXT DEFAULT '',email TEXT DEFAULT '',purpose TEXT DEFAULT '',amount INTEGER,ref TEXT UNIQUE,status TEXT DEFAULT 'pending',provider TEXT DEFAULT 'paystack',note TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,paid_at TEXT);
CREATE INDEX IF NOT EXISTS ix_pay_user ON payments(user_id);
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY,title TEXT,body TEXT,audience TEXT,program_id INTEGER,author_id INTEGER,pinned INTEGER DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS forum(id INTEGER PRIMARY KEY,user_id INTEGER,parent_id INTEGER,title TEXT DEFAULT '',body TEXT,pinned INTEGER DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP,last_activity TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_forum_parent ON forum(parent_id,id);
CREATE INDEX IF NOT EXISTS ix_forum_act ON forum(parent_id,pinned,last_activity);
CREATE TABLE IF NOT EXISTS mail_outbox(id INTEGER PRIMARY KEY,to_email TEXT,to_name TEXT,subject TEXT,html TEXT,status TEXT DEFAULT 'pending',tries INTEGER DEFAULT 0,next_at INTEGER DEFAULT 0,err TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_mail ON mail_outbox(status,next_at);
CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY,user_id INTEGER,endpoint TEXT UNIQUE,p256dh TEXT,auth TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_push_user ON push_subs(user_id);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY,title TEXT,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS pages(slug TEXT PRIMARY KEY,title TEXT,body TEXT);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,name TEXT,email TEXT,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS vouchers(id INTEGER PRIMARY KEY,code TEXT UNIQUE,program_id INTEGER,sponsor_id INTEGER,email TEXT DEFAULT '',label TEXT DEFAULT '',percent INTEGER DEFAULT 100,status TEXT DEFAULT 'unused',payment_ref TEXT DEFAULT '',used_by INTEGER,enrollment_id INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,used_at TEXT);
CREATE INDEX IF NOT EXISTS ix_vou_sponsor ON vouchers(sponsor_id);
CREATE INDEX IF NOT EXISTS ix_vou_pay ON vouchers(payment_ref);
CREATE TABLE IF NOT EXISTS qa(id INTEGER PRIMARY KEY,module_id INTEGER,user_id INTEGER,parent_id INTEGER,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_qa_mod ON qa(module_id,parent_id,id);
CREATE INDEX IF NOT EXISTS ix_qa_parent ON qa(parent_id,id);
CREATE TABLE IF NOT EXISTS scholarship_requests(id INTEGER PRIMARY KEY,user_id INTEGER,program_id INTEGER,reason TEXT,status TEXT DEFAULT 'pending',note TEXT DEFAULT '',voucher_id INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,decided_at TEXT);
CREATE INDEX IF NOT EXISTS ix_sch_status ON scholarship_requests(status,id);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT,target TEXT,detail TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
`);

// ---------- versioned migrations ----------
// The CREATE TABLE statements above build a fresh database. For any later change to an
// existing database, add ONE function to this list (never edit old ones). They run once,
// in order, after an automatic backup. Example:
//   db => db.exec("ALTER TABLE users ADD COLUMN nickname TEXT DEFAULT ''"),
const MIGRATIONS = [
  db => db.exec("ALTER TABLE modules ADD COLUMN term TEXT DEFAULT ''"),
  db => db.exec('ALTER TABLE modules ADD COLUMN credits INTEGER DEFAULT 0'),
  db => db.exec('ALTER TABLE users ADD COLUMN student_no TEXT'),
  db => db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_users_sno ON users(student_no)'),
  db => db.exec("ALTER TABLE mail_outbox ADD COLUMN unsub TEXT DEFAULT ''"),
  db => db.exec('ALTER TABLE users ADD COLUMN fail_count INTEGER DEFAULT 0'),
  db => db.exec('ALTER TABLE users ADD COLUMN locked_until INTEGER DEFAULT 0'),
  db => db.exec("ALTER TABLE applications ADD COLUMN details TEXT DEFAULT '{}'"),
  db => db.exec('ALTER TABLE modules ADD COLUMN preview INTEGER DEFAULT 0'),
  db => db.exec('UPDATE modules SET preview=1 WHERE pos=1'),
  db => db.exec('ALTER TABLE enrollments ADD COLUMN mentor_id INTEGER'),
  db => db.exec('ALTER TABLE enrollments ADD COLUMN nudged_at INTEGER DEFAULT 0'),
  db => db.exec("CREATE TABLE IF NOT EXISTS testimonies(id INTEGER PRIMARY KEY,user_id INTEGER DEFAULT 0,name TEXT,role_text TEXT DEFAULT '',church TEXT DEFAULT '',quote TEXT,status TEXT DEFAULT 'pending',created TEXT DEFAULT CURRENT_TIMESTAMP,approved_at TEXT)"),
  // every course gets written assignments (40 marks) and an exam (60 marks), and the pass mark is 90%
  db => db.exec("ALTER TABLE modules ADD COLUMN assignments TEXT DEFAULT ''"),
  db => db.exec('UPDATE modules SET needs_work=1'),
  db => db.exec('UPDATE programs SET pass_mark=90'),
  // the book store
  db => db.exec("CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,title TEXT NOT NULL,author TEXT DEFAULT '',description TEXT DEFAULT '',price INTEGER DEFAULT 0,kind TEXT DEFAULT 'digital',cover TEXT DEFAULT '',file TEXT DEFAULT '',link TEXT DEFAULT '',stock INTEGER DEFAULT -1,active INTEGER DEFAULT 1,pos INTEGER DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP)"),
  db => db.exec("CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,ref TEXT UNIQUE,user_id INTEGER DEFAULT 0,name TEXT,email TEXT,phone TEXT DEFAULT '',address TEXT DEFAULT '',note TEXT DEFAULT '',subtotal INTEGER DEFAULT 0,shipping INTEGER DEFAULT 0,total INTEGER DEFAULT 0,status TEXT DEFAULT 'pending',token TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,paid_at TEXT,shipped_at TEXT)"),
  db => db.exec("CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY,order_id INTEGER,product_id INTEGER,title TEXT,price INTEGER,qty INTEGER DEFAULT 1,kind TEXT)"),
  // exams made from the handout text; certificates of attendance; marks per assignment
  db => db.exec("ALTER TABLE modules ADD COLUMN handout_text TEXT DEFAULT ''"),
  db => db.exec("ALTER TABLE modules ADD COLUMN exam_src TEXT DEFAULT ''"),
  db => db.exec("ALTER TABLE modules ADD COLUMN exam_note TEXT DEFAULT ''"),
  db => db.exec("UPDATE modules SET exam_src='manual' WHERE quiz<>''"),
  db => db.exec("ALTER TABLE programs ADD COLUMN cert_kind TEXT DEFAULT 'completion'"),
  db => db.exec("ALTER TABLE programs ADD COLUMN grading TEXT DEFAULT 'full'"),
  db => db.exec('ALTER TABLE submissions ADD COLUMN assignment_no INTEGER DEFAULT 1'),
  // what each user did, when they signed in and how long they studied
  db => db.exec("CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,user_id INTEGER,at TEXT DEFAULT CURRENT_TIMESTAMP,kind TEXT,ref TEXT DEFAULT '',detail TEXT DEFAULT '',ip TEXT DEFAULT '',ua TEXT DEFAULT ''); CREATE INDEX IF NOT EXISTS activity_user ON activity(user_id,id); CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY,user_id INTEGER,started TEXT DEFAULT CURRENT_TIMESTAMP,last_seen TEXT DEFAULT CURRENT_TIMESTAMP,ip TEXT DEFAULT '',ua TEXT DEFAULT ''); CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id,id); CREATE TABLE IF NOT EXISTS time_spent(user_id INTEGER,day TEXT,program_id INTEGER DEFAULT 0,module_id INTEGER DEFAULT 0,seconds INTEGER DEFAULT 0,PRIMARY KEY(user_id,day,program_id,module_id)); CREATE TABLE IF NOT EXISTS presence(user_id INTEGER PRIMARY KEY,last_ms INTEGER)"),
  // academic structure: faculty > department > programme; academic sessions and semesters; course registration; exam timetable;
  // deferred examinations; probation; lecturer allocation; refunds
  db => db.exec("CREATE TABLE IF NOT EXISTS faculties(id INTEGER PRIMARY KEY,name TEXT NOT NULL,description TEXT DEFAULT '',pos INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS departments(id INTEGER PRIMARY KEY,faculty_id INTEGER,name TEXT NOT NULL,description TEXT DEFAULT '',pos INTEGER DEFAULT 0); ALTER TABLE programs ADD COLUMN department_id INTEGER"),
  db => db.exec("CREATE TABLE IF NOT EXISTS academic_sessions(id INTEGER PRIMARY KEY,name TEXT NOT NULL,starts TEXT,ends TEXT,current INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS semesters(id INTEGER PRIMARY KEY,session_id INTEGER,name TEXT NOT NULL,starts TEXT,ends TEXT,reg_opens TEXT,reg_closes TEXT,results_published_at TEXT,current INTEGER DEFAULT 0)"),
  db => db.exec("CREATE TABLE IF NOT EXISTS registrations(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,semester_id INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(enrollment_id,module_id)); CREATE INDEX IF NOT EXISTS ix_reg_sem ON registrations(semester_id); CREATE TABLE IF NOT EXISTS exam_slots(id INTEGER PRIMARY KEY,semester_id INTEGER,module_id INTEGER,opens TEXT,closes TEXT,note TEXT DEFAULT '')"),
  db => db.exec("CREATE TABLE IF NOT EXISTS deferments(id INTEGER PRIMARY KEY,user_id INTEGER,enrollment_id INTEGER,module_id INTEGER,reason TEXT,status TEXT DEFAULT 'pending',new_date TEXT DEFAULT '',note TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,decided_at TEXT); ALTER TABLE enrollments ADD COLUMN probation INTEGER DEFAULT 0; ALTER TABLE enrollments ADD COLUMN probation_note TEXT DEFAULT ''; CREATE TABLE IF NOT EXISTS course_lecturers(module_id INTEGER,user_id INTEGER,PRIMARY KEY(module_id,user_id))"),
  db => db.exec("CREATE TABLE IF NOT EXISTS refunds(id INTEGER PRIMARY KEY,payment_id INTEGER,amount INTEGER,reason TEXT,mode TEXT DEFAULT 'manual',by_user INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP); ALTER TABLE payments ADD COLUMN refunded INTEGER DEFAULT 0"),
  // one grading policy: the course notes now describe the real 40 / 60 marking
  db => db.exec("UPDATE modules SET notes=replace(notes,'Grade: 20% attendance and forum, 30% mid-term online assessment, 50% final project.','Assessment: 40 marks for the written assignments (including the final project) and 60 marks for the final examination. See the Assessment and Grading Policy.')"),
  db => db.exec("CREATE TABLE IF NOT EXISTS backup_log(id INTEGER PRIMARY KEY,at TEXT DEFAULT CURRENT_TIMESTAMP,kind TEXT,ok INTEGER,detail TEXT DEFAULT '')"),
  // v3.2: a machine-written exam must be approved by the admin or the director before students can take it. Existing live exams stay live.
  db => db.exec("ALTER TABLE modules ADD COLUMN exam_ok INTEGER DEFAULT 0; UPDATE modules SET exam_ok=1 WHERE quiz<>''"),
  // v3.2: the Academy is self-paced (no semesters, sessions, registration periods or exam timetable); pass mark 85; catalogue wording matches
  db => db.exec("DROP TABLE IF EXISTS semesters; DROP TABLE IF EXISTS academic_sessions; DROP TABLE IF EXISTS registrations; DROP TABLE IF EXISTS exam_slots; DELETE FROM settings WHERE key IN ('reg_mode','hold_results','refund_days'); UPDATE programs SET pass_mark=85 WHERE pass_mark=90; UPDATE programs SET about=replace(about,'A cumulative grade of at least 60 percent','A grade of at least 85 percent in every course')"),
  // v3.3: an administrator can remove a student and keep the whole record (grades, payments, certificates) in case the person returns
  db => db.exec("ALTER TABLE users ADD COLUMN removed_at TEXT; ALTER TABLE users ADD COLUMN removed_reason TEXT DEFAULT ''"),
  // v3.3: the Resource centre and the Digital library are gone
  db => db.exec("DROP TABLE IF EXISTS library"),
  // v3.3: every programme is taught in a 30-day run; a student joins one of six runs a year
  db => { db.exec("ALTER TABLE enrollments ADD COLUMN run_start TEXT; ALTER TABLE enrollments ADD COLUMN run_end TEXT; CREATE INDEX IF NOT EXISTS enr_run ON enrollments(status,run_end)");
    db.exec("UPDATE programs SET duration='30 days, '||duration WHERE fee>0 AND duration GLOB '[0-9]* courses, [0-9]* credit units'"); },
  // v3.4: a reminder 7, 3 and 1 day before an intake ends is sent once each (99 = none sent yet)
  db => db.exec("ALTER TABLE enrollments ADD COLUMN remind_at INTEGER DEFAULT 99"),
  // v3.4: a worker who uses a sponsor's code chooses whether the sponsor may see their progress (never their marks or messages)
  db => db.exec("ALTER TABLE vouchers ADD COLUMN share INTEGER DEFAULT 0"),
  // v3.4: a person signs off each review (academic, biblical, practical) of a course before it is taught
  db => db.exec("CREATE TABLE IF NOT EXISTS module_signoffs(module_id INTEGER,kind TEXT,by_user INTEGER,note TEXT DEFAULT '',at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(module_id,kind))"),
  db => db.exec("ALTER TABLE users ADD COLUMN known_as TEXT DEFAULT ''"),
  db => db.exec(`CREATE TABLE IF NOT EXISTS intake_awards(id INTEGER PRIMARY KEY,run_start TEXT NOT NULL,program_id INTEGER,percent INTEGER NOT NULL,places INTEGER,mode TEXT DEFAULT 'all',label TEXT DEFAULT 'Scholarship',note TEXT DEFAULT '',status TEXT DEFAULT 'active',created_by INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS intake_award_uses(id INTEGER PRIMARY KEY,award_id INTEGER NOT NULL,enrollment_id INTEGER NOT NULL UNIQUE,covered INTEGER NOT NULL,at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS ix_award_run ON intake_awards(run_start,status);
    CREATE INDEX IF NOT EXISTS ix_award_use ON intake_award_uses(award_id);`),
  // v3.6: the private payment link an approved applicant (who has no password yet) pays from
  db => db.exec("ALTER TABLE enrollments ADD COLUMN pay_key TEXT; CREATE INDEX IF NOT EXISTS ix_enr_paykey ON enrollments(pay_key)"),
  // v3.8: the blog. Posts get a web address (slug), a summary, a cover picture, an author and a draft or published state.
  db => {
    db.exec("ALTER TABLE posts ADD COLUMN slug TEXT; ALTER TABLE posts ADD COLUMN excerpt TEXT DEFAULT ''; ALTER TABLE posts ADD COLUMN cover TEXT DEFAULT ''; ALTER TABLE posts ADD COLUMN status TEXT DEFAULT 'published'; ALTER TABLE posts ADD COLUMN author TEXT DEFAULT ''; ALTER TABLE posts ADD COLUMN updated TEXT; ALTER TABLE posts ADD COLUMN published_at TEXT");
    const used = new Set();
    for (const x of db.prepare('SELECT id,title FROM posts ORDER BY id').all()) {
      let s = String(x.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'post'; if (used.has(s)) s += '-' + x.id; used.add(s);
      db.prepare('UPDATE posts SET slug=?,published_at=created WHERE id=?').run(s, x.id);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_posts_slug ON posts(slug); CREATE INDEX IF NOT EXISTS ix_posts_pub ON posts(status,published_at)');
  },
  // v3.9: each programme is open for applications, or closed with a waiting list. The school launches with Church Workers only.
  db => {
    db.exec("ALTER TABLE programs ADD COLUMN admission TEXT DEFAULT 'open'; ALTER TABLE programs ADD COLUMN closed_note TEXT DEFAULT ''; CREATE TABLE IF NOT EXISTS waitlist(id INTEGER PRIMARY KEY,program_id INTEGER NOT NULL,name TEXT,email TEXT NOT NULL,phone TEXT DEFAULT '',country TEXT DEFAULT '',church TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,notified_at TEXT,UNIQUE(program_id,email)); CREATE INDEX IF NOT EXISTS ix_wait_prog ON waitlist(program_id,notified_at)");
    const cw = db.prepare("SELECT id FROM departments WHERE name='Church Workers'").get();
    if (cw) db.prepare("UPDATE programs SET admission='waitlist' WHERE fee>0 AND COALESCE(department_id,0)<>?").run(cw.id);
  },
  // v3.9: the school opens with one programme, the Certificate in Ministry Operations. Every other paid programme takes a waiting list.
  db => db.exec("UPDATE programs SET admission='waitlist' WHERE fee>0 AND title<>'Certificate in Ministry Operations'"),
  // v3.9: automatic approval is switched on or off per programme (Academics > Open and closed). Programmes keep what they had,
  // and the Certificate in Ministry Operations approves automatically. It asks for no credentials: no previous training is required.
  db => {
    const on = (db.prepare("SELECT value FROM settings WHERE key='admissions_auto'").get() || {}).value === '1';
    if (!on) db.exec('UPDATE programs SET auto_admit=0 WHERE fee>0');
    db.exec("UPDATE programs SET auto_admit=1,require_docs=0 WHERE title='Certificate in Ministry Operations'; INSERT INTO settings(key,value) VALUES('admissions_auto','1') ON CONFLICT(key) DO UPDATE SET value='1'");
  },  // v3.9: for the sake of excellence the admissions team approves every application, scholarship or paid. The switch stays in Open and closed.
  db => db.exec("UPDATE programs SET auto_admit=0,require_docs=1 WHERE title='Certificate in Ministry Operations'"),
  // v3.10: the Student Rules and Regulations (accepted by each student), the conduct hold, and the video review before graduation
  db => db.exec(`CREATE TABLE IF NOT EXISTS rules_accept(user_id INTEGER,version INTEGER,ip TEXT DEFAULT '',at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,version));
    CREATE TABLE IF NOT EXISTS video_reviews(id INTEGER PRIMARY KEY,enrollment_id INTEGER UNIQUE,user_id INTEGER,file TEXT,mime TEXT,size INTEGER,consent INTEGER DEFAULT 0,status TEXT DEFAULT 'submitted',note TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT,reviewed_by INTEGER);
    ALTER TABLE enrollments ADD COLUMN conduct_hold TEXT DEFAULT ''`),
  // v3.11: how many videos a student has sent since the Academy last asked for one (the recorder is for the review only)
  db => db.exec('ALTER TABLE video_reviews ADD COLUMN sends INTEGER DEFAULT 0'),
  // v3.12: students send the Academy their suggestions for improvement
  db => db.exec("CREATE TABLE IF NOT EXISTS suggestions(id INTEGER PRIMARY KEY,user_id INTEGER,body TEXT,status TEXT DEFAULT 'new',created TEXT DEFAULT CURRENT_TIMESTAMP)"),
  // v3.13: an admin picks accepted video reviews (shared with the student's consent) to show on the testimonies page
  db => db.exec('ALTER TABLE video_reviews ADD COLUMN published_at TEXT'),
  // v3.14: Kevin Ashwe is the author of every article that still has the default byline
  db => db.exec("UPDATE posts SET author='Kevin Ashwe' WHERE author IS NULL OR trim(author) IN ('','The School of the Local Church','Church Workers Academy','Admin')"),
  // v3.15: each author has a page with a short bio and their articles
  db => db.exec("CREATE TABLE IF NOT EXISTS authors(slug TEXT PRIMARY KEY,name TEXT,role TEXT DEFAULT '',bio TEXT DEFAULT '',updated TEXT DEFAULT CURRENT_TIMESTAMP)"),
  // v3.16: Kevin Ashwe's bio, as he wrote it (he can change it in Admin > Blog > Authors)
  db => db.prepare("INSERT INTO authors(slug,name,role,bio) VALUES('kevin-ashwe','Kevin Ashwe',?,?) ON CONFLICT(slug) DO UPDATE SET role=excluded.role,bio=excluded.bio,updated=CURRENT_TIMESTAMP").run(
    'Founder and Director, The School of the Local Church',
    'Kevin Ashwe is the founder and director of The School of the Local Church, the umbrella body of Church Workers Academy. He is known for his passion to see an efficient and effective Church Workforce. He has written tens of books for training the Church Workforce.\n\nHe is also the founder and senior pastor of Gracedale Church with his wife, Franca Ashwe.'),
  // v3.17: no page is left marked as a draft or a sample: the note at the top is removed, the text is kept
  db => { for (const x of db.prepare("SELECT slug,body FROM pages WHERE body LIKE 'DRAFT:%' OR body LIKE 'SAMPLE:%'").all()) { const rest = x.body.replace(/^(DRAFT|SAMPLE):[^\n]*\n*/, '').trim(); db.prepare('UPDATE pages SET body=? WHERE slug=?').run(rest || 'Testimonies from our students and graduates will appear here.', x.slug); } },
  // v3.18: readers can sign up to get new blog articles by email. Articles already out are never sent.
  db => { db.exec("CREATE TABLE IF NOT EXISTS subscribers(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT DEFAULT '',token TEXT UNIQUE,confirmed_at TEXT,stopped_at TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)"); db.exec('ALTER TABLE posts ADD COLUMN mailed_at TEXT'); db.exec("UPDATE posts SET mailed_at=CURRENT_TIMESTAMP WHERE status='published'"); },
  // v3.19: visitor numbers kept by the site itself (no cookies), and the privacy policy says so
  db => { db.exec("CREATE TABLE IF NOT EXISTS visits(day TEXT,page TEXT,src TEXT DEFAULT '',country TEXT DEFAULT '',vid TEXT,n INTEGER DEFAULT 1,PRIMARY KEY(day,page,src,country,vid)) WITHOUT ROWID"); db.prepare("UPDATE pages SET body=replace(body,'- **Cookies:** one cookie','- **Visitor counts:** to see how many people visit and which pages help them, we count page visits without cookies. We keep the page, the day, the website that sent you and your country, with a code made from your connection that changes every day and cannot be turned back into your address. Signed-in users are not counted, and these records are deleted after 400 days.\n- **Cookies:** one cookie') WHERE slug='privacy' AND body NOT LIKE '%Visitor counts%'").run(); },
  // v3.20: each programme page can say who it is for, what students will learn, how they are assessed and what they receive
  db => db.exec("ALTER TABLE programs ADD COLUMN audience TEXT DEFAULT ''; ALTER TABLE programs ADD COLUMN outcomes TEXT DEFAULT ''; ALTER TABLE programs ADD COLUMN assessment TEXT DEFAULT ''; ALTER TABLE programs ADD COLUMN award TEXT DEFAULT ''"),
  // v3.21: applicants follow their application from a private link
  db => db.exec('ALTER TABLE applications ADD COLUMN track_key TEXT; CREATE INDEX IF NOT EXISTS ix_app_track ON applications(track_key)'),
  // v3.22: an entry requirements box for each programme (filled at start-up by tidyProgrammes), and a page for pastors
  // who want to train their workers.
  db => {
    db.exec("ALTER TABLE programs ADD COLUMN entry TEXT DEFAULT ''");
    db.prepare('INSERT OR IGNORE INTO pages(slug,title,body) VALUES(?,?,?)').run('for-pastors', 'For pastors: train your workers', "Your church workers and leaders will not automatically become all you want them to be. You have to train them on purpose. Church Workers Academy does that training with you, online, so your workers can study wherever they are.\n\n## What your workers gain\n- The right principles for serving in the local church.\n- The materials and tools to train others to serve as they do.\n- Right attitudes and character towards God's work, and a better place to serve from.\n- A clear understanding of their role under you, their pastor, and in the house of God.\n- A fresh fire to do more for the house of God, and to inspire others to do the same.\n\n## More than information\nOur curriculum is prepared to correct wrong practices and to build the right attitude and mindset towards the things of God. It does not stop at teaching. Every course ends in assignments and an exam that ask the worker to act, so that commitment, punctuality, service, accountability and loyalty become habits.\n\n## One pathway for your whole church\nYour workers start at Level 100, your leaders continue at Level 200, and your pastors at Level 300. Level 400 serves senior pastors and overseers, and Level 500 is for church growth. Each programme lasts 21 days, and each one prepares for the next. [See the pathway](/#page/pathway) or [see all programmes](/programmes).\n\n## How to send your workers\n1. **Start free.** The free course costs nothing. It is a simple first step for your whole workforce. [See the free course](/#free)\n2. **Sign them up together.** Put forward your workers in one list, with a name and email for each. Each one gets a private invitation, applies in a few minutes and names you as their pastor. You then follow each worker's progress, if they agree. [Sign up your workers](/#group) Level 100 asks that the worker is born again, active in your church and recommended by you.\n3. **Pay for them if you wish.** You can pay for several workers at once. You receive a code for each place to give to a worker, who enters it on the payment page. [Sponsor workers](/#sponsor)\n4. **Watch them grow.** Your workers study on a phone or computer, finish with assessed work, and receive a certificate that anyone can check on our [Verify page](/#verify).\n\nHave a question about training your team? [Contact us](/#contact).");
  },
  // v3.23: Paystack may charge in naira while prices stay in US dollars. Each payment keeps the currency and the
  // amount (in kobo or cents) actually charged, so it is checked against what was asked for. The first rate is
  // the director's; it is set once here and changed afterwards in Admin > Settings.
  db => {
    db.exec("ALTER TABLE payments ADD COLUMN pay_currency TEXT DEFAULT ''");
    db.exec('ALTER TABLE payments ADD COLUMN pay_minor INTEGER');
    db.exec("INSERT OR IGNORE INTO settings(key,value) VALUES('pay_currency','NGN'),('ngn_rate','1550')");
  },
  // v3.24: the time step of the last 2-step code that worked, so the same code cannot be used a second time
  db => { db.exec('ALTER TABLE users ADD COLUMN totp_last INTEGER DEFAULT 0'); },
  // v3.25: every programme now lasts 21 days, not 30. Each intake ends on its 21st day. Students already placed in an
  // intake that has not begun move to the 21-day dates; the intake running now keeps its dates, so nobody loses days
  // midway. The wording on programme records, policy pages and blog posts changes where it gives the length; other uses
  // of "30 days" (the appeal window, the statistics) are left alone.
  db => {
    const md = (s, n) => { const d = new Date(Date.UTC(2001, +s.slice(0, 2) - 1, +s.slice(3, 5) + n)); return d.toISOString().slice(5, 10); };
    const cur = db.prepare("SELECT value FROM settings WHERE key='runs'").get();
    if (cur) { try { const a = JSON.parse(cur.value); if (Array.isArray(a) && a.every(r => Array.isArray(r) && /^\d\d-\d\d$/.test(r[0]))) db.prepare("UPDATE settings SET value=? WHERE key='runs'").run(JSON.stringify(a.map(r => [r[0], md(r[0], 20)]))); } catch {} }
    db.exec("UPDATE enrollments SET run_end=date(run_start,'+20 days') WHERE run_start IS NOT NULL AND run_start > date('now','+1 hour') AND julianday(run_end)-julianday(run_start) > 20");
    const W = [['30 days, fully online', '21 days, fully online'], ['takes 30 days', 'takes 21 days'], ['lasts 30 days', 'lasts 21 days'], ['30-day intake', '21-day intake'], ['30-day online', '21-day online'],
      ['inside the 30 days', 'inside the 21 days'], ['runs for 30 days', 'runs for 21 days'], ['In 30 days, studying', 'In 21 days, studying'], ['30 days per programme', '21 days per programme']];
    const Q = ['UPDATE pages SET body=REPLACE(body,?,?) WHERE instr(body,?)>0', 'UPDATE posts SET body=REPLACE(body,?,?) WHERE instr(body,?)>0', 'UPDATE posts SET excerpt=REPLACE(excerpt,?,?) WHERE instr(excerpt,?)>0', 'UPDATE programs SET about=REPLACE(about,?,?) WHERE instr(about,?)>0'];
    for (const q of Q) { const st = db.prepare(q); for (const [a, b] of W) st.run(a, b, a); }
    db.exec("UPDATE programs SET duration=REPLACE(duration,'30 days','21 days') WHERE instr(duration,'30 days')>0");
    // final projects that asked for four or eight weeks of practice now fit inside the 21 days
    const P = [['four-week attendance and punctuality log', 'three-week attendance and punctuality log'], ['four-week Word and prayer journal', 'three-week Word and prayer journal'], ['eight weeks of supervised service', 'three weeks of supervised service'], ['outreach for four weeks', 'outreach for three weeks']];
    const pm = db.prepare('UPDATE modules SET notes=REPLACE(notes,?,?) WHERE instr(notes,?)>0'), pp = db.prepare('UPDATE posts SET body=REPLACE(body,?,?) WHERE instr(body,?)>0'), pa = db.prepare('UPDATE programs SET about=REPLACE(about,?,?) WHERE instr(about,?)>0');
    for (const [a, b] of P) { pm.run(a, b, a); pp.run(a, b, a); pa.run(a, b, a); }
  },
  // v3.26: learning checks. A programme can teach each course as handouts read in sections, with checkpoint questions,
  // a daily response after each handout, a timed scenario quiz drawn from a bank, and a voice or written reflection
  // at the end of the course. Off for every programme until the admin switches it on.
  db => {
    db.exec('ALTER TABLE programs ADD COLUMN lc INTEGER DEFAULT 0');
    db.exec('ALTER TABLE modules ADD COLUMN quiz_draw INTEGER DEFAULT 0');
    db.exec('ALTER TABLE modules ADD COLUMN quiz_minutes INTEGER DEFAULT 0');
    db.exec("ALTER TABLE modules ADD COLUMN reflect_prompt TEXT DEFAULT ''");
    db.exec(`CREATE TABLE IF NOT EXISTS handouts(id INTEGER PRIMARY KEY,module_id INTEGER,pos INTEGER DEFAULT 0,title TEXT,body TEXT DEFAULT '',reflect_q TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE INDEX IF NOT EXISTS handouts_mod ON handouts(module_id,pos);
      CREATE TABLE IF NOT EXISTS checkpoints(id INTEGER PRIMARY KEY,handout_id INTEGER,after INTEGER DEFAULT 1,pos INTEGER DEFAULT 0,kind TEXT DEFAULT 'choice',q TEXT,options TEXT DEFAULT '[]',answer INTEGER DEFAULT -1,created TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE INDEX IF NOT EXISTS checkpoints_h ON checkpoints(handout_id,after,pos);
      CREATE TABLE IF NOT EXISTS handout_state(enrollment_id INTEGER,handout_id INTEGER,opened_at TEXT,opened_day TEXT,finished_at TEXT,PRIMARY KEY(enrollment_id,handout_id));
      CREATE TABLE IF NOT EXISTS cp_answers(enrollment_id INTEGER,checkpoint_id INTEGER,answer TEXT,correct INTEGER,tries INTEGER DEFAULT 1,at TEXT,PRIMARY KEY(enrollment_id,checkpoint_id));
      CREATE TABLE IF NOT EXISTS daily_responses(id INTEGER PRIMARY KEY,enrollment_id INTEGER,handout_id INTEGER,body TEXT,words INTEGER,status TEXT DEFAULT 'pending',sampled INTEGER DEFAULT 1,note TEXT DEFAULT '',reviewed_by INTEGER,reviewed_at TEXT,created TEXT,UNIQUE(enrollment_id,handout_id));
      CREATE TABLE IF NOT EXISTS quiz_sessions(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,items TEXT,started TEXT,deadline INTEGER DEFAULT 0,finished INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS quiz_sessions_e ON quiz_sessions(enrollment_id,module_id);
      CREATE TABLE IF NOT EXISTS reflections(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,kind TEXT,file TEXT DEFAULT '',mime TEXT DEFAULT '',size INTEGER DEFAULT 0,seconds INTEGER DEFAULT 0,body TEXT DEFAULT '',words INTEGER DEFAULT 0,status TEXT DEFAULT 'pending',sampled INTEGER DEFAULT 1,note TEXT DEFAULT '',reviewed_by INTEGER,reviewed_at TEXT,created TEXT,UNIQUE(enrollment_id,module_id));
      CREATE TABLE IF NOT EXISTS pastor_links(enrollment_id INTEGER PRIMARY KEY,token TEXT UNIQUE,show_reflections INTEGER DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP);`);
  },  // v3.27: the help assistant's log of questions (kept 90 days), the written reflection needs 120 words not 250,
  // learning checks switched on for every programme,
  // and the privacy policy says what the assistant sends to the AI provider (only if the page still has the original sentence)
  db => {
    db.exec("CREATE TABLE IF NOT EXISTS assist_log(id INTEGER PRIMARY KEY,user_id INTEGER,who TEXT DEFAULT '',q TEXT,a TEXT,src TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS assist_log_c ON assist_log(created)");
    db.prepare("UPDATE settings SET value='120' WHERE key='lc_written_words' AND value='250'").run();
    // learning checks for every programme (the admin can still switch a programme off in Learning checks > Settings)
    db.exec('UPDATE programs SET lc=1');
    db.prepare("UPDATE pages SET body=replace(body,?,?) WHERE slug='privacy' AND body NOT LIKE '%help assistant%'").run("If the optional AI exam writer is switched on, the text of a course handout (never student information) is sent to the AI provider.", "If the optional AI exam writer is switched on, the text of a course handout (never student information) is sent to the AI provider. If the help assistant uses AI, the question you type is sent to the AI provider (Anthropic) to write the answer, and for a signed-in student also their first name, programme and progress, so the answer fits them. Questions asked in the help assistant are kept for 90 days so we can improve the help we give.");
  },
  // v3.28: the help assistant marks the questions it could not answer, so the admin can see what to add to the FAQ
  db => {
    db.exec('ALTER TABLE assist_log ADD COLUMN missed INTEGER DEFAULT 0');
    db.exec("UPDATE assist_log SET missed=1 WHERE a LIKE 'Sorry, I do not have an answer%' OR a LIKE 'I am not sure what you mean%' OR a LIKE 'I am not sure about that%'");
  },  // v3.29: a programme may have its own learning-check rules (JSON); empty means the school-wide settings
  db => { db.exec("ALTER TABLE programs ADD COLUMN lc_rules TEXT DEFAULT ''"); },
  // v3.30: group sign-up. A Pastor puts forward a list of workers for a programme; each worker gets a private invitation,
  // applies from it, and chooses whether the Pastor may follow their progress.
  db => {
    db.exec(`CREATE TABLE IF NOT EXISTS pastor_groups(id INTEGER PRIMARY KEY,pastor_id INTEGER,program_id INTEGER,church TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS ix_pg_pastor ON pastor_groups(pastor_id);
CREATE TABLE IF NOT EXISTS group_members(id INTEGER PRIMARY KEY,group_id INTEGER,name TEXT,email TEXT,invite_key TEXT,status TEXT DEFAULT 'invited',share INTEGER DEFAULT 0,application_id INTEGER,user_id INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,answered TEXT);
CREATE INDEX IF NOT EXISTS ix_gm_group ON group_members(group_id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_gm_key ON group_members(invite_key);`);
    // the free course is now by application: change the old sentences only where the admin has not edited them
    const swap = (slug, from, to) => { const cur = db.prepare('SELECT body FROM pages WHERE slug=?').get(slug); if (cur && cur.body.includes(from)) db.prepare('UPDATE pages SET body=? WHERE slug=?').run(cur.body.replace(from, to), slug); };
    swap('admission-policy', "Anyone with an account may take the free course. It carries a certificate of attendance, not a qualification.", "Anyone may apply for the free course. There is nothing to pay. It carries a certificate of attendance, not a qualification.");
    swap('admission-policy', "- **The free course** needs no application. Anyone may create a free account and start it.", "- **The free course** is by application too, with nothing to pay. It follows the same approval as other programmes. When you are admitted, your login details are emailed to you, and your study days start on the day you choose your password.\n- **Group sign-up:** a pastor may put forward several workers at once. Each worker receives a private invitation by email, applies from it, and chooses whether the pastor may follow their progress. Marks and messages stay private.");
    swap('for-pastors', "1. **Start free.** Anyone can begin the free course today, at no cost. It is a simple first step for your whole workforce. [Start the free course](/#free)\n2. **Recommend them.** Each worker applies online and names you as their pastor.", "1. **Start free.** The free course costs nothing. It is a simple first step for your whole workforce. [See the free course](/#free)\n2. **Sign them up together.** Put forward your workers in one list, with a name and email for each. Each one gets a private invitation, applies in a few minutes and names you as their pastor. You then follow each worker's progress, if they agree. [Sign up your workers](/#group)");
  },
  // v3.31: the free course gives a certificate of attendance; Handout 21 says so (only where the sentence is still unedited)
  db => db.prepare("UPDATE handouts SET body=replace(body,'your certificate of completion will be issued on the portal','your certificate of attendance will be issued on the portal') WHERE body LIKE '%your certificate of completion will be issued on the portal%'").run(),
  // v3.32: one certificate design, signed by Kevin Ashwe with his own signature (kept in lib/brand). The old certificate
  // background and any signature uploaded before are removed, as are the old title and wording that changed every
  // certificate at once (they could have called the free certificate one of completion).
  db => {
    const set = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v);
    set('cert_signer_name', 'Kevin Ashwe');
    const t = db.prepare("SELECT value FROM settings WHERE key='cert_signer_title'").get(); if (!t || !String(t.value || '').trim()) set('cert_signer_title', 'Founder');
    for (const k of ['brand_signature', 'brand_certbg', 'cert_title', 'cert_text']) db.prepare('DELETE FROM settings WHERE key=?').run(k);
    for (const f of ['signature', 'certbg']) try { fs.rmSync(path.join(ROOT, 'storage', 'brand', f), {force: true}); } catch {}
  },
  // v3.33: the free course has a pass mark of 85 percent and no grades; the old grade bands (60, 70, 80) are taken off the policy page,
  // only where the sentence is still word for word
  db => db.prepare('UPDATE pages SET body=replace(body,?,?) WHERE body LIKE ?').run("The free course has no written assignments. Its digital exam is marked out of 100 and graded at once: Distinction {{free_distinction}}% and above, Credit {{free_credit}}% and above, Pass {{free_pass}}% and above. It earns a certificate of attendance, not a qualification, and does not count towards any qualification.", "The free course has no written assignments. Each of its courses ends with a digital exam, marked out of 100 at once. The pass mark is 85 percent. A student who does not pass may try again, with at least 2 hours between attempts, within the 7 days of the programme. The free course has no grades. It earns a certificate of attendance, not a qualification, and does not count towards any qualification.", '%' + "The free course has no written assignments. Its digital exam" + '%'),
  // v3.33: the FREE 101 exam note gives the time limit and the retake rule like the other four courses (only where it is unedited)
  db => db.prepare('UPDATE handouts SET body=replace(body,?,?) WHERE body LIKE ?').run("It has 20 questions drawn from all four handouts, about a third of them real church situations, and the pass mark is 85 percent. Review your memory verses", "It has 20 questions drawn from all four handouts, about a third of them real church situations. You have 25 minutes, and the pass mark is 85 percent. If you do not pass the first time, you may make two more attempts, each at least 2 hours after the last, all within the seven days of the programme. Review your memory verses", '%' + "It has 20 questions drawn from all four handouts, about a third of the" + '%'),
  // v3.34: programme pages. Hidden blank characters come off the lists; every paid programme lists the Student Rules and the video review
  // among its graduation requirements; "lecture ... forum discussion" and "classes" give way to how study really works (online, no live
  // classes); the Certificate in Ministry Operations needs no documents, since it asks for no earlier training. Edited text is left alone.
  db => {
    db.exec("UPDATE programs SET about=replace(replace(about, char(8203)||' ', ''), char(8203), '') WHERE instr(about, char(8203)) > 0");
    const more = ['Acceptance of the Student Rules and Regulations', 'An honest video review of the programme, accepted by the Academy'];
    for (const p of db.prepare("SELECT id,about FROM programs WHERE fee>0 AND instr(about, '## Graduation requirements') > 0").all()) {
      if (/Student Rules/.test(p.about)) continue;
      const lines = p.about.split('\n'); let k = lines.findIndex(l => l.trim() === '## Graduation requirements'); if (k < 0) continue;
      k++; while (k < lines.length && /^\s*-\s/.test(lines[k])) k++;
      lines.splice(k, 0, ...more.map(t => '- ' + t));
      db.prepare('UPDATE programs SET about=? WHERE id=?').run(lines.join('\n'), p.id);
    }
    const swapNotes = db.prepare('UPDATE modules SET notes=replace(notes,?,?) WHERE instr(notes,?) > 0'), swapPage = db.prepare('UPDATE pages SET body=replace(body,?,?) WHERE instr(body,?) > 0');
    swapNotes.run("*Each course has four sessions: lecture, core reading, Scripture study and forum discussion. Assessment:", "*You study each course online, at the times that suit you during your intake: its four sessions, the core reading and the Scriptures. Questions go to your lecturer through Messages. Assessment:", "*Each course has four sessions: lecture, core reading, Scripture study and forum discussion. Assessment:"); swapPage.run("Each course has four teaching units: lecture, core reading, Scripture study and forum discussion.", "Each course has four sessions, studied online at your own times during your intake, with its core reading and Scripture study.", "Each course has four teaching units: lecture, core reading, Scripture study and forum discussion."); swapPage.run("Your classes, assignments and exam are open from the first day of your intake to its last day", "Your lessons, assignments and exam are open from the first day of your intake to its last day", "Your classes, assignments and exam are open from the first day of your intake to its last day");
    db.prepare("UPDATE programs SET require_docs=0 WHERE title='Certificate in Ministry Operations'").run();
  },
  // v3.35: "classes" becomes "lessons" in the policy and help pages, and tuition is paid before the student enters the portal.
  // Only these exact phrases change, so the rest of an edited page stays as it is.
  db => {
    const swap = db.prepare('UPDATE pages SET body=replace(body,?,?) WHERE instr(body,?) > 0');
    for (const [a, b] of [["paid in full before your classes open", "paid in full before you can enter the student portal and begin your studies"], ["paid in full before classes open", "paid in full before you can enter the student portal and begin your studies"], ["before your classes open", "before you can enter the student portal"], ["before classes open", "before you can enter the student portal"], ["Your classes open on the first", "Your lessons open on the first"], ["your classes open on the first", "your lessons open on the first"], ["your classes open on its first day", "your lessons open on its first day"], ["Your classes are open", "Your lessons are open"], ["Your classes, assignments and exam", "Your lessons, assignments and exam"], ["the classes are closed", "the lessons are closed"]]) swap.run(a, b, a);
  },
  // v3.36: a lecturer or admin can reply to a student's checkpoint answer, daily response or reflection, not only mark it
  db => db.exec(`CREATE TABLE IF NOT EXISTS lc_replies(id INTEGER PRIMARY KEY,enrollment_id INTEGER,kind TEXT,ref_id INTEGER,author_id INTEGER,as_role TEXT,body TEXT,created TEXT);
    CREATE INDEX IF NOT EXISTS ix_lc_replies ON lc_replies(enrollment_id,kind,ref_id);`),
  // v3.37: a lecturer or admin can see the portal as a student, through a practice student account that is theirs (preview_of)
  db => db.exec('ALTER TABLE users ADD COLUMN preview_of INTEGER'),
  // v3.38: a programme can run longer than the school's intake dates (run_days > 0: the intake ends that many days after it starts)
  db => db.exec('ALTER TABLE programs ADD COLUMN run_days INTEGER DEFAULT 0'),
  // a Church link: the Pastor registers the Church once and shares one link; each worker registers from it. The link is
  // a pastor_groups row with a key (no key: a typed list, as before).
  db => {
    db.exec("ALTER TABLE pastor_groups ADD COLUMN link_key TEXT; ALTER TABLE pastor_groups ADD COLUMN link_on INTEGER DEFAULT 0; CREATE UNIQUE INDEX IF NOT EXISTS ix_pg_link ON pastor_groups(link_key);");
    db.prepare('UPDATE pages SET body=replace(body,?,?) WHERE slug=?').run("2. **Sign them up together.** Put forward your workers in one list, with a name and email for each. Each one gets a private invitation, applies in a few minutes and names you as their pastor. You then follow each worker's progress, if they agree. [Sign up your workers](/#group)", "2. **Register your church.** Fill in one short form and you get one link for your church. Share it in your church WhatsApp group. Each worker opens it and registers in about two minutes. You see who has registered, and you follow each worker's progress, if they agree. [Register my church](/#group)", 'for-pastors');
  },
  // v3.39: the help assistant: did the answer help (1 yes, -1 no), and the privacy policy says what it sends now
  db => {
    db.exec('ALTER TABLE assist_log ADD COLUMN rating INTEGER DEFAULT 0');
    db.prepare("UPDATE pages SET body=replace(body,?,?) WHERE slug='privacy'").run('to write the answer, and for a signed-in student also their first name, programme and progress, so the answer fits them.', 'to write the answer, with the page you are on and, for a signed-in student, also their first name, student number, programme, progress, results, and the state of their application and payments, so the answer fits them. If you press Send this to the school, your message goes to our staff, who reply by email.');
  },
  // v3.40: the school's WhatsApp number (Admin > Settings can change it; a number already saved is kept)
  db => {
    db.exec("INSERT INTO settings(key,value) VALUES('whatsapp','2348062226124') ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value=''");
  },
  // v3.41: WhatsApp is on the Contact page only
  db => {
    db.prepare("UPDATE pages SET body=replace(body,?,?) WHERE slug='faq'").run('Press the WhatsApp button at the bottom of any page. If you do not see it, write to us on the Contact page and we will reply.', 'It is on the [Contact page](/#contact). For a quick answer at any time, press Ask at the bottom of any page.');
  },
  // v3.42: the school's email is shown on Contact again where it had been saved empty (Admin > Settings can change it)
  db => {
    db.exec("UPDATE settings SET value='admin@churchworkersacademy.com' WHERE key='contact_email' AND value=''");
  },
  // v3.43: a course taught in tracks (CWS 128): each student studies the shared handouts and one track. A handout with no track is
  // shared. module_tracks holds each track's name, practical task and quiz bank; enrollments.track is the student's own track.
  // Files sent with an assignment (work_files), and the extra days a student was given at the end of an intake.
  db => db.exec(`ALTER TABLE handouts ADD COLUMN track TEXT DEFAULT '';
    ALTER TABLE enrollments ADD COLUMN track TEXT DEFAULT '';
    ALTER TABLE enrollments ADD COLUMN extra_days INTEGER DEFAULT 0;
    CREATE TABLE IF NOT EXISTS module_tracks(module_id INTEGER,code TEXT,title TEXT,task TEXT DEFAULT '',quiz TEXT DEFAULT '',PRIMARY KEY(module_id,code));
    CREATE TABLE IF NOT EXISTS work_files(id INTEGER PRIMARY KEY,enrollment_id INTEGER,module_id INTEGER,assignment_no INTEGER DEFAULT 1,submission_id INTEGER,file TEXT,orig TEXT,mime TEXT,size INTEGER,created TEXT);
    CREATE INDEX IF NOT EXISTS ix_work_files ON work_files(enrollment_id,module_id);`),
  // v3.44: the lead finder (Admin > Leads): Churches found on the public web or through the Request information form, and each search made
  db => db.exec(`CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY,church TEXT DEFAULT '',pastor TEXT DEFAULT '',city TEXT DEFAULT '',country TEXT DEFAULT '',email TEXT DEFAULT '',phone TEXT DEFAULT '',website TEXT DEFAULT '',source_url TEXT DEFAULT '',about TEXT DEFAULT '',
      origin TEXT DEFAULT 'search',search_id INTEGER,status TEXT DEFAULT 'new',program_id INTEGER,subject TEXT DEFAULT '',message TEXT DEFAULT '',note TEXT DEFAULT '',contacted_at TEXT,created TEXT,updated TEXT,
      role TEXT DEFAULT '',profile TEXT DEFAULT '',page TEXT DEFAULT '',email_ok TEXT DEFAULT '',stage TEXT DEFAULT 'first',sent TEXT DEFAULT '[]',token TEXT,clicks INTEGER DEFAULT 0,clicked_at TEXT,followed_at TEXT,replied_at TEXT,enrolled_at TEXT,invited_at TEXT,student_id INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS ix_leads_token ON leads(token);
    CREATE INDEX IF NOT EXISTS ix_leads_status ON leads(status);
    CREATE TABLE IF NOT EXISTS lead_searches(id INTEGER PRIMARY KEY,query TEXT,kind TEXT DEFAULT 'web',city TEXT DEFAULT '',country TEXT DEFAULT '',status TEXT DEFAULT 'queued',found INTEGER DEFAULT 0,note TEXT DEFAULT '',created_by INTEGER,created TEXT,finished TEXT);`),
  // v3.45: the whole-country list of Churches, kept apart from the leads, and what we learned about a Church with the page it came from
  db => db.exec(`CREATE TABLE IF NOT EXISTS church_list(id INTEGER PRIMARY KEY,code TEXT,name TEXT,city TEXT DEFAULT '',kind TEXT DEFAULT '',email TEXT DEFAULT '',phone TEXT DEFAULT '',website TEXT DEFAULT '',social TEXT DEFAULT '',score INTEGER DEFAULT 0,taken INTEGER DEFAULT 0,loaded TEXT);
    CREATE INDEX IF NOT EXISTS ix_church_list ON church_list(code,taken,score);
    ALTER TABLE leads ADD COLUMN kind TEXT DEFAULT '';
    ALTER TABLE leads ADD COLUMN facts_url TEXT DEFAULT '';
    ALTER TABLE lead_searches ADD COLUMN opts TEXT DEFAULT '{}';`),
  // v3.46: the Today page (a Church left for another day) and a Church that registered from the link in its message
  db => db.exec('ALTER TABLE leads ADD COLUMN skipped_at TEXT; ALTER TABLE leads ADD COLUMN group_id INTEGER;'),
  // v3.47: the page where the Pastor's name was found, and the lines about Pastors when the name is not yet clear
  db => db.exec("ALTER TABLE leads ADD COLUMN pastor_url TEXT DEFAULT ''; ALTER TABLE leads ADD COLUMN people TEXT DEFAULT '';"),
  // v3.48: when public search results were last checked for a Church, so that it is paid for once
  db => db.exec("ALTER TABLE leads ADD COLUMN looked_at TEXT DEFAULT ''"),
  // v3.50: our own analytics (lib/analytics.js) and the search words from Google and Bing (lib/searchdata.js)
  db => db.exec(`CREATE TABLE IF NOT EXISTS an_visits(id INTEGER PRIMARY KEY,vid TEXT,day TEXT,start INTEGER,last INTEGER,chan TEXT DEFAULT '',src TEXT DEFAULT '',kw TEXT DEFAULT '',camp TEXT DEFAULT '',land TEXT DEFAULT '',exit TEXT DEFAULT '',country TEXT DEFAULT '',dev TEXT DEFAULT '',br TEXT DEFAULT '',os TEXT DEFAULT '',lang TEXT DEFAULT '',views INTEGER DEFAULT 0,secs INTEGER DEFAULT 0,goals TEXT DEFAULT '');
    CREATE INDEX IF NOT EXISTS an_v_day ON an_visits(day); CREATE INDEX IF NOT EXISTS an_v_vid ON an_visits(vid,last);
    CREATE TABLE IF NOT EXISTS an_events(id INTEGER PRIMARY KEY,visit INTEGER,at INTEGER,kind TEXT,page TEXT DEFAULT '',label TEXT DEFAULT '',pid TEXT DEFAULT '',secs INTEGER DEFAULT 0,scroll INTEGER DEFAULT 0,ms INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS an_e_visit ON an_events(visit); CREATE INDEX IF NOT EXISTS an_e_at ON an_events(at);
    CREATE TABLE IF NOT EXISTS an_bots(day TEXT,bot TEXT,page TEXT,status INTEGER,n INTEGER DEFAULT 1,last INTEGER,PRIMARY KEY(day,bot,page,status)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS an_search(engine TEXT,day TEXT,query TEXT,page TEXT,country TEXT,device TEXT,clicks INTEGER,impr INTEGER,pos REAL,PRIMARY KEY(engine,day,query,page,country,device)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS an_index(page TEXT PRIMARY KEY,verdict TEXT,state TEXT,crawled TEXT,checked INTEGER);`),
  // the Day 1 orientation sheet: the leader the student named, and when the student finished the sheet
  db => db.exec("ALTER TABLE enrollments ADD COLUMN mentor_name TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN mentor_contact TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN oriented_at TEXT DEFAULT ''"),
  // feedback on the programme may be written in place of the video
  db => db.exec("ALTER TABLE video_reviews ADD COLUMN text TEXT DEFAULT ''"),
  // the Pastor's one-line confirmation of good standing, asked for before a certificate is issued
  db => db.exec("ALTER TABLE enrollments ADD COLUMN pastor_key TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN pastor_email TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN pastor_ok_at TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN pastor_ok_name TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN pastor_ok_line TEXT DEFAULT ''; ALTER TABLE enrollments ADD COLUMN pastor_ok_by TEXT DEFAULT ''"),
  // two short written answers at the end of a course quiz, marked by a tutor: the questions a sitting drew, what the student
  // wrote, and the marks. Until they are marked an attempt's pct counts the written marks as 0.
  db => db.exec("ALTER TABLE modules ADD COLUMN quiz_written TEXT DEFAULT ''; ALTER TABLE quiz_sessions ADD COLUMN written TEXT DEFAULT ''; ALTER TABLE quiz_attempts ADD COLUMN obj INTEGER; ALTER TABLE quiz_attempts ADD COLUMN obj_n INTEGER; ALTER TABLE quiz_attempts ADD COLUMN written TEXT DEFAULT ''; ALTER TABLE quiz_attempts ADD COLUMN w_status TEXT DEFAULT ''; ALTER TABLE quiz_attempts ADD COLUMN w_note TEXT DEFAULT ''; ALTER TABLE quiz_attempts ADD COLUMN marked_by INTEGER; ALTER TABLE quiz_attempts ADD COLUMN marked_at TEXT; CREATE INDEX IF NOT EXISTS ix_quiz_w ON quiz_attempts(w_status)"),
  // the practicum (CWS 137): its guides open out of course order (rel = how many handouts of the main sequence come first), and the
  // project brief with the supervisor's answer, the practicum log and the recorded presentation are kept on the portal
  db => db.exec("ALTER TABLE handouts ADD COLUMN rel INTEGER DEFAULT 0; CREATE TABLE IF NOT EXISTS practicum(enrollment_id INTEGER PRIMARY KEY,brief TEXT DEFAULT '',saved_at TEXT,sup_name TEXT DEFAULT '',sup_role TEXT DEFAULT '',sup_email TEXT DEFAULT '',sup_key TEXT DEFAULT '',sent_at TEXT,answer TEXT DEFAULT '',answer_note TEXT DEFAULT '',answer_hold TEXT DEFAULT '',answer_name TEXT DEFAULT '',answer_at TEXT,log TEXT DEFAULT '[]',video_file TEXT DEFAULT '',video_mime TEXT DEFAULT '',video_size INTEGER DEFAULT 0,video_at TEXT); CREATE INDEX IF NOT EXISTS ix_practicum_key ON practicum(sup_key)"),
  // the capstone (CHL 235) uses the same page, with its design page, halfway page, One Table and defence booking kept as JSON
  db => db.exec("ALTER TABLE practicum ADD COLUMN papers TEXT DEFAULT '{}'"),
];
{
  const ver = db.prepare('PRAGMA user_version').get().user_version;
  if (ver < MIGRATIONS.length) {
    try { db.exec(`VACUUM INTO '${path.join(ROOT, 'backups', 'pre-migration-' + Date.now() + '.db').replace(/'/g, "''")}'`); } catch {}
    for (let i = ver; i < MIGRATIONS.length; i++) {
      db.exec('BEGIN');
      try { MIGRATIONS[i](db); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  }
}

// ---------- first-run seed ----------
import { PROGRAMS, courseNotes, courseOutline, programAbout, unitsOf, unitsIn } from './catalog.js';
import { FREE_COURSE, freeAbout, readExam } from './free-course.js';
import { CMO_TITLE, CMO_RULES, CMO_COURSES, stripForum, DUE_21 } from './cmo-course.js';
import { DIP_TITLE, DIP_RULES, DIP_COURSES } from './dip-course.js';
import { ADV_TITLE, ADV_RULES, ADV_COURSES } from './adv-course.js';
import { CHL_TITLE, CHL_RULES, CHL_GROW, CHL_COURSES } from './chl-course.js';
import { SML_TITLE, SML_RULES, SML_GROW, SML_COURSES } from './sml-course.js';
import { ADO_TITLE, ADO_RULES, ADO_GROW, ADO_COURSES } from './ado-course.js';
import { EXL_TITLE, EXL_RULES, EXL_GROW, EXL_COURSES } from './exl-course.js';
// The free public course is added once, on a new or an existing school, if it is not there yet.
// Each programme's entry requirement and outcomes live in their own boxes, so the page shows them once. Text still in the
// catalogue's original shape ("**Entry requirement:** ..." and "## Programme outcomes") is moved out of the description into
// an empty box. It runs at every start, after the catalogue is set up, so a fresh install gets the same layout. "Who it is
// for" is written once only, so an admin who clears or changes it is never overridden.
const AUD = {"Certificate in Ministry Operations": "Every church worker, new or long serving: ushers, greeters, choir, media, protocol, children's, sanitation and follow-up teams. It is for the worker who serves but has never been trained, and for anyone whose zeal has cooled or whose attitude to God's work needs to be set right. You come recommended by your pastor.", "Diploma in Specialized Ministry": "Workers who have finished the Certificate in Ministry Operations and now serve, or want to serve, in one area such as media, hospitality, music, evangelism or follow-up. It is for the worker ready to move from general volunteering to a skilled role that serves the vision of the church.", "Advanced Diploma in Ministry Practice": "Department heads and assistant heads, and workers about to be appointed. It is for those who must now organise people, run Sunday operations and train others to serve as they do.", "Certificate in Christian Leadership Foundations": "Workers stepping into leadership, such as new cell leaders, unit heads and team leaders, and experienced leaders who were never formally trained. It is for those who must learn to lead themselves and to follow their pastor well before they lead others.", "Diploma in Strategic Ministry Leadership": "Leaders who plan and run events, projects and budgets: unit and department leaders, programme coordinators and church administrators. It is for the leader who has vision but needs the discipline to carry plans through to the end.", "Advanced Diploma in Organizational Leadership": "Senior leaders and church staff: department heads, elders, deacons, cell pastors, administrators and branch leaders. It is for those who are responsible for the culture and systems that keep the whole church running.", "Certificate in Pastoral Ministry Foundations": "Those called to pastor: assistant and associate pastors, new pastors, and senior leaders preparing for pastoral work. Pastors already serving without formal training can enter through Recognition of Prior Learning.", "Diploma in Pastoral Leadership and Care": "Pastors who lead leaders and care for people: assistant, associate and cell pastors, and pastors of growing churches who must raise disciples and walk with members through conflict and crisis.", "Advanced Diploma in Pastoral Administration": "Serving pastors, assistant pastors and overseers who are responsible for the structure, policies and finances of a church, and for planting and multiplying churches.", "Executive Diploma in Pastoral Governance": "Senior pastors, general overseers and founders who carry the legal and spiritual oversight of a church or a group of churches.", "Executive Diploma in Church Growth": "Pastors, overseers and senior leaders who want their church to grow in a healthy way, and graduates of any Advanced Diploma. It is for leaders who want soul winning and growth to become the steady work of the church, not an occasional event.", "Introduction to Serving in the Local Church": "Anyone who serves, or wants to serve, in a local church. It is also a free first step a pastor can give to the whole workforce."};
// A course whose written lecture notes arrive in an update gets them, but only where the stored notes are still the untouched outline:
// notes a lecturer or administrator has edited are never replaced.
export function ensureCourseNotes() {
  for (const c of PROGRAMS.flatMap(p => p.courses)) {
    const outline = courseOutline(c), full = courseNotes(c);
    if (full !== outline) run('UPDATE modules SET notes=? WHERE title=? AND notes=?', full, `${c.code} ${c.title}`, outline);
  }
}

export function tidyProgrammes() {
  const first = !get("SELECT 1 AS ok FROM settings WHERE key='audience_v1'");
  for (const p of all('SELECT id,title,about,audience,entry,outcomes FROM programs')) {
    let about = p.about || '', entry = p.entry || '', outcomes = p.outcomes || '', audience = p.audience || '';
    const e = /^\*\*Entry requirement:\*\*[ \t]*(.+)$/m.exec(about);
    if (e && !entry.trim()) { entry = e[1].trim(); about = about.replace(e[0], ''); }
    const o = /^## Programme outcomes[ \t]*\n((?:- .*(?:\n|$))+)/m.exec(about);
    if (o && !outcomes.trim()) { outcomes = o[1].split('\n').map(x => x.replace(/^- /, '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').trim()).filter(Boolean).join('\n'); about = about.replace(o[0], ''); }
    about = about.replace(/\n{3,}/g, '\n\n').trim();
    if (first && !audience.trim()) audience = AUD[p.title] || '';
    if (about !== (p.about || '').trim() || entry !== (p.entry || '') || outcomes !== (p.outcomes || '') || audience !== (p.audience || '')) run('UPDATE programs SET about=?,entry=?,outcomes=?,audience=? WHERE id=?', about, entry, outcomes, audience, p.id);
  }
  if (first && get('SELECT 1 AS ok FROM programs LIMIT 1')) run("INSERT OR REPLACE INTO settings(key,value) VALUES('audience_v1','1')");
}

// Learning checks for the free course (once): each course's own text becomes its handout, so the student reads it,
// sends a daily response, then takes the exam and gives the end-of-course reflection. Nothing is added to a course
// that already has handouts, and the admin can still switch the checks off for this programme afterwards.
export function freeChecksOn() {
  if (get("SELECT 1 AS ok FROM settings WHERE key='lc_free_v1'")) return false;
  const p = get('SELECT id FROM programs WHERE title=?', FREE_COURSE.title);
  if (p) {
    run('UPDATE programs SET lc=1 WHERE id=?', p.id);
    for (const m of all('SELECT id,title,notes FROM modules WHERE program_id=? ORDER BY pos', p.id))
      if (String(m.notes || '').trim() && !get('SELECT 1 AS ok FROM handouts WHERE module_id=?', m.id))
        run('INSERT INTO handouts(module_id,pos,title,body) VALUES(?,1,?,?)', m.id, m.title.replace(/^FREE \d+\s+/, ''), m.notes);
  }
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('lc_free_v1','1')");
  return !!p;
}

// The free course's checkpoint questions (once): added to each free handout that has no checkpoints yet, at the end of its reading.
export function freeCheckpointsOn() {
  if (get("SELECT 1 AS ok FROM settings WHERE key='lc_free_cp_v1'")) return 0;
  const p = get('SELECT id FROM programs WHERE title=?', FREE_COURSE.title); let n = 0;
  if (p) for (const fm of FREE_COURSE.modules) {
    const m = get('SELECT id FROM modules WHERE program_id=? AND title=?', p.id, fm.title); if (!m || !fm.checkpoints) continue;
    const hs = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m.id); if (hs.length !== 1 || get('SELECT 1 AS ok FROM checkpoints WHERE handout_id=?', hs[0].id)) continue;
    (fm.checkpoints || []).forEach((c, i) => { run('INSERT INTO checkpoints(handout_id,after,pos,kind,q,options,answer) VALUES(?,1,?,?,?,?,?)', hs[0].id, i + 1, c.kind, c.q, JSON.stringify(c.options), c.answer); n++; });
  }
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('lc_free_cp_v1','1')");
  return n;
}

// a free course's handouts and their checkpoint questions, from lib/free/
function freeHandoutsInto(moduleId, mod, track = '', from = 0) {
  (mod.handouts || []).forEach((h, n) => {
    const hid = Number(run('INSERT INTO handouts(module_id,pos,title,body,reflect_q,track) VALUES(?,?,?,?,?,?)', moduleId, from + n + 1 + (h.after_tracks ? 90 - mod.handouts.findIndex(x => x.after_tracks) : 0), h.title, h.body, h.reflect_q, track).lastInsertRowid);
    h.checkpoints.forEach((c, i) => run('INSERT INTO checkpoints(handout_id,after,pos,kind,q,options,answer) VALUES(?,?,?,?,?,?,?)', hid, c.after, i + 1, c.kind, c.q, JSON.stringify(c.options), c.answer));
  });
}
const freeModuleInto = (pid, mod, pos) => {
  const id = Number(run("INSERT INTO modules(program_id,pos,title,notes,credits,quiz,quiz_draw,quiz_minutes,needs_work,exam_src,preview) VALUES(?,?,?,?,1,?,?,?,0,'manual',1)",
    pid, pos, mod.title, mod.notes || '', JSON.stringify(mod.quiz), mod.quiz_draw || 0, mod.quiz_minutes || 0).lastInsertRowid);
  freeHandoutsInto(id, mod); return id;
};
export function ensureFreeCourse() {
  if (get('SELECT id FROM programs WHERE title=?', FREE_COURSE.title)) return;
  const pos = (get('SELECT MAX(pos) AS p FROM programs').p || 0) + 1;
  const id = Number(run("INSERT INTO programs(level,title,duration,fee,about,auto_admit,require_docs,pass_mark,auto_cert,pos,cert_kind,grading,lc,lc_rules) VALUES(?,?,?,0,?,1,0,85,1,?,'attendance','exam_only',1,?)", FREE_COURSE.level, FREE_COURSE.title, FREE_COURSE.duration, FREE_COURSE.about, pos, JSON.stringify(FREE_COURSE.rules)).lastInsertRowid);
  FREE_COURSE.modules.forEach((m, n) => freeModuleInto(id, m, n + 1));
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('free_v2','1')");
  FREE_COURSE.modules.forEach(m => run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', freeFlag(m), '1'));
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('free_groups_v1','1')");
}
const freeFlag = m => 'free_course_' + ((m.title.match(/FREE (\d+)/) || [])[1] || m.title);
// Each time a new free course (FREE 102, 103 ...) is added to lib/free-course.js, a live school gets it once on the next start.
// Students already studying keep their days. A course the admin has removed is not put back (each course has its own flag).
// The programme description moves to the new wording only if nobody has edited it, and new programme rules are added
// without changing the ones already there.
export function freeAddCourses() {
  const p = get('SELECT * FROM programs WHERE title=?', FREE_COURSE.title); if (!p) return 0;
  let added = 0;
  FREE_COURSE.modules.forEach((fm, n) => {
    if (get('SELECT value FROM settings WHERE key=?', freeFlag(fm))) return;
    if (!get('SELECT id FROM modules WHERE program_id=? AND title=?', p.id, fm.title)) { freeModuleInto(p.id, fm, n + 1); added++; }
    run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', freeFlag(fm), '1');
  });
  let rules = {}; try { rules = JSON.parse(p.lc_rules || '{}') || {}; } catch {}
  const about = FREE_COURSE.modules.some((_, k) => k && p.about === freeAbout(k)) ? freeAbout(FREE_COURSE.modules.length) : p.about;
  run('UPDATE programs SET lc_rules=?,about=? WHERE id=?', JSON.stringify({...FREE_COURSE.rules, ...rules}), about, p.id);
  // the exam banks now say which handout each question is from, so each sitting takes the same number from each handout:
  // a bank the admin has not edited is brought up to date once
  if (!get("SELECT value FROM settings WHERE key='free_groups_v1'")) {
    const bare = qs => JSON.stringify((qs || []).map(q => [q.q, q.options, q.answer]));
    for (const fm of FREE_COURSE.modules) {
      const m = get('SELECT id,quiz FROM modules WHERE program_id=? AND title=?', p.id, fm.title); let cur = null; try { cur = JSON.parse(m && m.quiz); } catch {}
      if (m && bare(cur) === bare(fm.quiz)) run('UPDATE modules SET quiz=? WHERE id=?', JSON.stringify(fm.quiz), m.id);
    }
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('free_groups_v1','1')");
  }
  return added;
}
// One time on a school made before December 2026: the free programme becomes the 7-day plan with the new FREE 101.
// Nothing is deleted. The old handouts and the old FREE 102 and FREE 103 are set aside (a negative id, so they no longer show)
// with every student record kept, and students already in the free course get a fresh 7 days for the new material.
export function freeV2() {
  if (get("SELECT value FROM settings WHERE key='free_v2'")) return 0;
  const p = get('SELECT * FROM programs WHERE title=?', FREE_COURSE.title); if (!p) return 0;
  const seeded = /^A free introduction for anyone who serves/.test(p.about || '');
  run('UPDATE programs SET lc=1,lc_rules=?,duration=?,about=CASE WHEN ? THEN ? ELSE about END WHERE id=?', JSON.stringify(FREE_COURSE.rules), FREE_COURSE.duration, seeded ? 1 : 0, FREE_COURSE.about, p.id);
  const live = new Set(FREE_COURSE.modules.map(m => m.title));
  for (const m of all('SELECT * FROM modules WHERE program_id=?', p.id)) {
    run('UPDATE handouts SET module_id=? WHERE module_id=?', -m.id, m.id);
    if (!live.has(m.title)) run('UPDATE modules SET program_id=? WHERE id=?', -p.id, m.id);
  }
  FREE_COURSE.modules.forEach((fm, n) => {
    const m = get('SELECT id FROM modules WHERE program_id=? AND title=?', p.id, fm.title);
    if (!m) return freeModuleInto(p.id, fm, n + 1);
    run('UPDATE modules SET pos=?,notes=?,quiz=?,quiz_draw=?,quiz_minutes=? WHERE id=?', n + 1, fm.notes || '', JSON.stringify(fm.quiz), fm.quiz_draw || 0, fm.quiz_minutes || 0, m.id);
    freeHandoutsInto(m.id, fm);
  });
  const fresh = run("UPDATE enrollments SET activated=? WHERE program_id=? AND status='active' AND activated IS NOT NULL AND activated<>''", new Date().toISOString(), p.id).changes;
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('free_v2','1')");
  return Number(fresh);
}
// Each Certificate in Ministry Operations course whose handouts arrive in an update is loaded once on the next start (one
// settings flag per course, so a course the admin later changes or removes is never put back). The course keeps its place and
// its id, so marks already given stay. Only what is still as seeded is replaced: the title and outline if nobody has edited
// them, a quiz nobody wrote by hand, an empty assignment list and an empty voice note prompt. Handouts are added only to a
// course that has none. The first time, the programme's learning checks are turned on with the CMO Plan's rules, keeping
// any rule the admin has already set.
const fp = t => crypto.createHash('sha256').update(String(t ?? '')).digest('hex').slice(0, 24);
const cpPrint = l => fp(JSON.stringify(l.map(c => [c.after, c.kind, c.q, c.options, c.answer])));
function cmo54(p) {
  let seed = {}; try { seed = JSON.parse(fs.readFileSync(new URL('./cmo/seeded-v1.json', import.meta.url), 'utf8')); } catch { return; }
  const cat = PROGRAMS.find(x => x.title === CMO_TITLE);
  for (const c of CMO_COURSES) {
    const sd = seed[c.code], m = sd && get('SELECT * FROM modules WHERE program_id=? AND title=?', p.id, c.title); if (!m) continue;
    const rows = () => all('SELECT * FROM handouts WHERE module_id=? ORDER BY pos,id', m.id);
    if (!rows().length) continue; // a course with no handouts is loaded whole by cmoAddCourses
    tx(() => {
      let prev = null;
      for (const h of c.handouts) {
        const old = sd.handouts[h.title], hs = rows();
        let row = hs.find(x => x.title === h.title) || (old && hs.find(x => x.title === old.was));
        if (row && old) {
          if (old.body.includes(fp(row.body)) && (row.title === old.was || row.title === h.title)) {
            run('UPDATE handouts SET title=?,body=? WHERE id=?', h.title, h.body, row.id);
            if (fp(row.reflect_q) === old.reflect_q) run('UPDATE handouts SET reflect_q=? WHERE id=?', h.reflect_q, row.id);
            const cs = all('SELECT * FROM checkpoints WHERE handout_id=? ORDER BY pos,id', row.id);
            if (cpPrint(cs.map(x => ({...x, options: JSON.parse(x.options || '[]')}))) === old.checkpoints && cs.length === h.checkpoints.length)
              h.checkpoints.forEach((k, i) => run('UPDATE checkpoints SET after=?,kind=?,q=?,options=?,answer=? WHERE id=?', k.after, k.kind, k.q, JSON.stringify(k.options), k.answer, cs[i].id));
          }
        } else if (!row && !old) { // a new handout: it goes in straight after the one before it
          const at = prev ? prev.pos + 1 : 1;
          run('UPDATE handouts SET pos=pos+1 WHERE module_id=? AND pos>=?', m.id, at);
          const hid = Number(run('INSERT INTO handouts(module_id,pos,title,body,reflect_q) VALUES(?,?,?,?,?)', m.id, at, h.title, h.body, h.reflect_q).lastInsertRowid);
          h.checkpoints.forEach((k, i) => run('INSERT INTO checkpoints(handout_id,after,pos,kind,q,options,answer) VALUES(?,?,?,?,?,?,?)', hid, k.after, i + 1, k.kind, k.q, JSON.stringify(k.options), k.answer));
          row = get('SELECT * FROM handouts WHERE id=?', hid);
        }
        if (row) prev = get('SELECT * FROM handouts WHERE id=?', row.id);
      }
      if (sd.quiz.includes(fp(m.quiz))) run('UPDATE modules SET quiz=?,quiz_draw=?,quiz_minutes=? WHERE id=?', JSON.stringify(c.quiz), c.quiz_draw, c.quiz_minutes, m.id);
      if (sd.assignments.includes(fp(m.assignments))) run('UPDATE modules SET assignments=? WHERE id=?', JSON.stringify(c.assignments), m.id);
      const cc = cat && cat.courses.find(x => x.code === c.code);
      if (cc && sd.notes.includes(fp(m.notes))) run('UPDATE modules SET notes=? WHERE id=?', courseNotes(cc), m.id);
    });
  }
}
// Puts rewritten quiz banks into the courses a school already has, once (flag). See the note where it is called for the CMO.
// prints is a file of fingerprints of the banks the site itself loaded before, to tell them from one edited in the admin.
function newBanks(p, courses, flag, copy, prints) {
  if (get('SELECT value FROM settings WHERE key=?', flag)) return;
  let known = {}; try { known = JSON.parse(fs.readFileSync(new URL(prints, import.meta.url), 'utf8')); } catch {}
  tx(() => {
    for (const c of courses) {
      const m = get('SELECT id,quiz FROM modules WHERE program_id=? AND title=?', p.id, c.title)
        || get('SELECT id,quiz FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1', p.id, c.code + ' %');
      const bank = JSON.stringify(c.quiz); if (!m || !m.quiz || m.quiz === bank) continue;
      if (!(known[c.code] || []).includes(fp(m.quiz))) run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', copy + c.code, m.quiz);
      run("UPDATE modules SET quiz=?,exam_src='manual',exam_note='' WHERE id=?", bank, m.id);
    }
    run("INSERT OR REPLACE INTO settings(key,value) VALUES(?,'1')", flag);
  });
}
export function cmoAddCourses() {
  const p = get('SELECT * FROM programs WHERE title=?', CMO_TITLE); if (!p) return 0;
  let added = 0;
  // the CMO grew to CWS 122, so the Diploma in Specialized Ministry moved from CWS 121-124 to CWS 125-128 (once)
  if (!get("SELECT value FROM settings WHERE key='dip_codes_125'")) {
    const dp = PROGRAMS.find(x => x.title === 'Diploma in Specialized Ministry'), d = dp && get('SELECT id FROM programs WHERE title=?', dp.title);
    if (d) {
      for (const c of dp.courses) { const old = 'CWS ' + (Number(c.code.slice(4)) - 4); run('UPDATE modules SET title=? WHERE program_id=? AND title=?', `${c.code} ${c.title}`, d.id, `${old} ${c.title}`); }
      run("UPDATE programs SET about=replace(about,'CWS 121-124','CWS 125-128') WHERE id=?", d.id);
    }
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('dip_codes_125','1')");
  }
  for (const c of CMO_COURSES) {
    const flag = 'cmo_course_' + c.code, cat = PROGRAMS.find(x => x.title === CMO_TITLE), cc = cat && cat.courses.find(x => x.code === c.code);
    if (c.stale && cc) run('UPDATE modules SET notes=? WHERE program_id=? AND title=? AND instr(notes,?)>0', courseNotes(cc), p.id, c.title, c.stale);
    if (c.staleBrief) run('UPDATE modules SET assignments=? WHERE program_id=? AND title=? AND instr(assignments,?)>0', JSON.stringify(c.assignments), p.id, c.title, c.staleBrief);
    if (get('SELECT value FROM settings WHERE key=?', flag)) continue;
    let m = get('SELECT * FROM modules WHERE program_id=? AND (title=? OR title=?)', p.id, c.title, c.was || c.title)
      || get("SELECT * FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1", p.id, c.code + ' %');
    if (!m) m = get('SELECT * FROM modules WHERE id=?', Number(run('INSERT INTO modules(program_id,pos,title,credits,needs_work) VALUES(?,?,?,3,1)', p.id, (get('SELECT MAX(pos) AS n FROM modules WHERE program_id=?', p.id).n || 0) + 1, c.title).lastInsertRowid));
    if (m.title === c.was) run('UPDATE modules SET title=? WHERE id=?', c.title, m.id);
    if (cc && (!m.notes || (c.wasSessions && m.notes.includes(c.wasSessions)))) run('UPDATE modules SET notes=? WHERE id=?', courseNotes(cc), m.id);
    if (!m.quiz || m.exam_src !== 'manual') run("UPDATE modules SET quiz=?,quiz_draw=?,quiz_minutes=?,exam_src='manual',exam_note='' WHERE id=?", JSON.stringify(c.quiz), c.quiz_draw, c.quiz_minutes, m.id);
    if (!m.assignments) run('UPDATE modules SET assignments=? WHERE id=?', JSON.stringify(c.assignments), m.id);
    if (!m.reflect_prompt) run('UPDATE modules SET reflect_prompt=? WHERE id=?', c.reflect_prompt, m.id);
    if (!get('SELECT id FROM handouts WHERE module_id=? LIMIT 1', m.id)) { freeHandoutsInto(m.id, c); added++; }
    run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', flag, '1');
  }
  // each new course makes the programme longer: bring its stored length and description up to date where they still give an earlier count
  const n = all('SELECT id FROM modules WHERE program_id=?', p.id).length, cflag = 'cmo_courses_' + n;
  if (n > 3 && !get('SELECT value FROM settings WHERE key=?', cflag)) {
    for (let k = 3; k < n; k++) {
      run('UPDATE programs SET duration=? WHERE id=? AND duration=?', `21 days, ${n} courses, ${n * 3} credit units`, p.id, `21 days, ${k} courses, ${k * 3} credit units`);
      run('UPDATE programs SET about=replace(replace(about,?,?),?,?) WHERE id=?', `CWS 111-${110 + k}`, `CWS 111-${110 + n}`, `Completion of all ${k} courses (${k * 3} credit units)`, `Completion of all ${n} courses (${n * 3} credit units)`, p.id);
    }
    run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', cflag, '1');
  }
  // the old "due 14 days after this handout" lines no longer match the assignments, which are now due by the last day of the intake;
  // change them once, and only where the handout still has the original sentence, so no edit by staff is overwritten
  if (!get("SELECT value FROM settings WHERE key='cmo_due_intake'")) {
    // (the new CWS 116 and 118 handouts word these differently; lib/cmo/due-21.json changes them, so only the CWS 120 sentence is here)
    for (const [a, b] of [["Because you need three separate service days, it is due 14 days after this handout.", "Your three service days can be any days you serve from the day Handout 43 opened, and it is due by the last day of your intake."]])
      run('UPDATE handouts SET body=replace(body,?,?) WHERE instr(body,?)>0 AND module_id IN (SELECT id FROM modules WHERE program_id=?)', a, b, a, p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_due_intake','1')");
  }
  if (!get("SELECT value FROM settings WHERE key='cmo_checks_v1'")) {
    let rules = {}; try { rules = JSON.parse(p.lc_rules || '{}') || {}; } catch {}
    run('UPDATE programs SET lc=1,lc_rules=? WHERE id=?', JSON.stringify({...CMO_RULES, ...rules}), p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_checks_v1','1')");
  }
  // the school has no course forum: take its mentions out of the CMO handouts and course pages already loaded, and nothing else
  if (!get("SELECT value FROM settings WHERE key='cmo_no_forum'")) {
    for (const h of all('SELECT h.id,h.body FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.program_id=?', p.id)) { const b = stripForum(h.body); if (b !== h.body) run('UPDATE handouts SET body=? WHERE id=?', b, h.id); }
    for (const m of all('SELECT id,notes FROM modules WHERE program_id=?', p.id)) { const b = stripForum(m.notes); if (b !== (m.notes || '')) run('UPDATE modules SET notes=? WHERE id=?', b, m.id); }
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_no_forum','1')");
  }
  // Programme 1 grew to 54 handouts (14A, 24A, 29A and 49A were added, and CWS 114, 116, 118 and 122 changed). Bring a school
  // loaded before that up to date once. Only what is still exactly as first loaded is replaced (seeded-v1.json holds a fingerprint
  // of each old text), so anything a lecturer or admin has edited stays as it is. Checkpoints are changed in place, so students'
  // answers stay linked; the new handouts go in after the one they follow.
  if (!get("SELECT value FROM settings WHERE key='cmo_54'")) { cmo54(p); run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_54','1')"); }
  // Programme 1 runs in the 21-day intake again (it was briefly set to 11 weeks): three handouts a day, every day, all open by
  // day 18. Once, and only where a value is still what the site itself set: the 77-day length, the students moved to 77 days,
  // the "11 weeks" in the stated length and the Monday to Saturday study days. The due sentences change to "by the last day of
  // your intake" (lib/cmo/due-21.json) wherever the old sentence is still there, so nothing staff wrote is overwritten.
  if (!get("SELECT value FROM settings WHERE key='cmo_21d'")) {
    const cur = get('SELECT run_days,duration,lc_rules FROM programs WHERE id=?', p.id);
    if (Number(cur.run_days) === 77) {
      run('UPDATE programs SET run_days=0 WHERE id=?', p.id);
      run("UPDATE enrollments SET run_end=date(run_start,'+20 days') WHERE program_id=? AND run_start IS NOT NULL AND julianday(run_end)-julianday(run_start)=76", p.id);
    }
    if (String(cur.duration || '').startsWith('11 weeks, ')) run('UPDATE programs SET duration=? WHERE id=?', '21 days, ' + cur.duration.slice(10), p.id);
    let r = {}; try { r = JSON.parse(cur.lc_rules || '{}') || {}; } catch {}
    if (JSON.stringify(r.days) === '[1,2,3,4,5,6]') run('UPDATE programs SET lc_rules=? WHERE id=?', JSON.stringify({...r, days: CMO_RULES.days}), p.id);
    // a daily limit of 1 came from the site (the plan's pace, or the 11-week version), unless the site had last set another value
    const auto = get("SELECT value FROM settings WHERE key='cmo_auto_per_day'");
    if (r.per_day === 1 && (!auto || auto.value === '1')) run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_auto_per_day','1')");
    for (const [a, b] of DUE_21.handouts) run('UPDATE handouts SET body=replace(body,?,?) WHERE instr(body,?)>0 AND module_id IN (SELECT id FROM modules WHERE program_id=?)', a, b, a, p.id);
    for (const [a, b] of DUE_21.pages) run('UPDATE modules SET notes=replace(notes,?,?) WHERE instr(notes,?)>0 AND program_id=?', a, b, a, p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_21d','1')");
  }
  // The twelve quiz banks were rewritten on 29 December 2026: put the new ones into the courses already loaded, once. Only the
  // bank changes. Marks already given, and a quiz a student has started, are kept in their own tables and are not touched. A bank
  // the site did not write (someone edited it in the admin) is replaced too, with a copy kept in the settings table. A course
  // whose quiz was taken away stays without one.
  newBanks(p, CMO_COURSES, 'cmo_quiz_2026_12_29', 'cmo_quiz_before_2026_12_29_', './cmo/quiz-prints.json');
  // Every handout must be open by day 18 of the 21-day intake, leaving the last days for the last quiz and assignment, so the
  // daily limit is the number of handouts over 18. A limit the admin has set is left alone: it changes only while it still
  // holds the value the site itself last set.
  const hn = get('SELECT COUNT(*) n FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.program_id=?', p.id).n;
  const need = Math.min(20, Math.max(1, Math.ceil(hn / 18)));
  let lr = {}; try { lr = JSON.parse((get('SELECT lc_rules FROM programs WHERE id=?', p.id) || {}).lc_rules || '{}') || {}; } catch {}
  const autoSet = get("SELECT value FROM settings WHERE key='cmo_auto_per_day'"), last = autoSet ? Number(autoSet.value) : CMO_RULES.per_day;
  if ((lr.per_day ?? CMO_RULES.per_day) === last && need !== last) {
    run('UPDATE programs SET lc_rules=? WHERE id=?', JSON.stringify({...lr, per_day: need}), p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('cmo_auto_per_day',?)", String(need));
  }
  return added;
}
// The Diploma in Specialized Ministry, course by course (lib/dip-course.js). Each course is loaded once (a settings flag per
// course): its handouts go into a course that has none, its quiz bank, assignment and voice note prompt fill what is empty or
// was made by the site, and its course page replaces the old outline only while that outline is exactly as the site wrote it
// (lib/dip/seeded-v0.json holds a fingerprint of each outline the site ever wrote), so a page an admin edited is left alone.
// CWS 127 takes its new name, and CWS 129 is added after CWS 128. The first time, the programme's learning checks are turned on
// with the Diploma's rules (two handouts a day), keeping any rule the admin has already set.
// CWS 128 is taught in tracks: each track in lib/dip-course.js that the school does not have yet goes in once, with its handouts.
// Every track's handouts sit between the opening shared handouts and the closing ones (pos 11 onwards; the closing ones are 91 onwards).
function addTracks(p) {
  for (const c of DIP_COURSES) if (c.tracks) {
    const m = get('SELECT id FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1', p.id, c.code + ' %'); if (!m) continue;
    for (const t of c.tracks) if (!get('SELECT 1 AS ok FROM module_tracks WHERE module_id=? AND code=?', m.id, t.code)) tx(() => {
      run('INSERT INTO module_tracks(module_id,code,title,task,quiz) VALUES(?,?,?,?,?)', m.id, t.code, t.title, t.task, JSON.stringify(t.quiz));
      freeHandoutsInto(m.id, {handouts: t.handouts}, t.code, 10);
    });
  }
}
export function dipAddCourses() {
  const p = get('SELECT * FROM programs WHERE title=?', DIP_TITLE); if (!p) return 0;
  const cat = PROGRAMS.find(x => x.title === DIP_TITLE);
  let added = 0, seeded = {}; try { seeded = JSON.parse(fs.readFileSync(new URL('./dip/seeded-v0.json', import.meta.url), 'utf8')); } catch {}
  for (const c of DIP_COURSES) {
    const flag = 'dip_course_' + c.code, cc = cat && cat.courses.find(x => x.code === c.code);
    if (get('SELECT value FROM settings WHERE key=?', flag)) continue;
    let m = get('SELECT * FROM modules WHERE program_id=? AND (title=? OR title=?)', p.id, c.title, c.was || c.title)
      || get("SELECT * FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1", p.id, c.code + ' %');
    if (!m) m = get('SELECT * FROM modules WHERE id=?', Number(run('INSERT INTO modules(program_id,pos,title,credits,needs_work) VALUES(?,?,?,3,1)', p.id, (get('SELECT MAX(pos) AS n FROM modules WHERE program_id=?', p.id).n || 0) + 1, c.title).lastInsertRowid));
    if (c.was && m.title === c.was) run('UPDATE modules SET title=? WHERE id=?', c.title, m.id);
    if (cc && (!m.notes || (seeded[c.code] || []).includes(fp(m.notes)))) run('UPDATE modules SET notes=? WHERE id=?', courseNotes(cc), m.id);
    if (!m.quiz || m.exam_src !== 'manual') run("UPDATE modules SET quiz=?,quiz_draw=?,quiz_minutes=?,exam_src='manual',exam_note='' WHERE id=?", JSON.stringify(c.quiz), c.quiz_draw, c.quiz_minutes, m.id);
    if (!m.assignments) run('UPDATE modules SET assignments=? WHERE id=?', JSON.stringify(c.assignments), m.id);
    if (!m.reflect_prompt) run('UPDATE modules SET reflect_prompt=? WHERE id=?', c.reflect_prompt, m.id);
    if (!get('SELECT id FROM handouts WHERE module_id=? LIMIT 1', m.id)) { freeHandoutsInto(m.id, c); added++; }
    run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', flag, '1');
  }
  addTracks(p);
  // with CWS 129 the programme has five courses: bring its stated length, codes and graduation line up to date where they still
  // give the four-course wording, once
  if (!get("SELECT value FROM settings WHERE key='dip_courses_5'")) {
    run('UPDATE programs SET duration=? WHERE id=? AND duration=?', '21 days, 5 courses, 15 credit units', p.id, '21 days, 4 courses, 12 credit units');
    const four = ['CWS 125-128', 'CWS 125-129', 'Completion of all 4 courses (12 credit units)', 'Completion of all 5 courses (15 credit units)'];
    run('UPDATE programs SET about=replace(replace(about,?,?),?,?) WHERE id=?', ...four, p.id);
    run('UPDATE programs SET outcomes=replace(replace(outcomes,?,?),?,?) WHERE id=?', ...four, p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('dip_courses_5','1')");
  }
  if (!get("SELECT value FROM settings WHERE key='dip_checks_v1'")) {
    let rules = {}; try { rules = JSON.parse(p.lc_rules || '{}') || {}; } catch {}
    run('UPDATE programs SET lc=1,lc_rules=? WHERE id=?', JSON.stringify({...DIP_RULES, ...rules}), p.id);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('dip_checks_v1','1')");
  }
  // the banks of CWS 125, 126, 127 and 129 were rewritten on 29 December 2026 too, and go in the same way
  newBanks(p, DIP_COURSES, 'dip_quiz_2026_12_29', 'dip_quiz_before_2026_12_29_', './dip/quiz-prints.json');
  return added;
}
// The Advanced Diploma's courses, added the same way, each once. On 1 January 2027 the programme went from five courses and 15 units
// to seven and 24: CWS 135 is now the course on spiritual leadership, CWS 136 is new, and the practicum moved from CWS 135 to CWS 137.
// A course page is replaced only while it still holds the old session list; the old page is kept in the settings.
export function advAddCourses() {
  const p = get('SELECT * FROM programs WHERE title=?', ADV_TITLE); if (!p) return 0;
  const cat = PROGRAMS.find(x => x.title === ADV_TITLE), by = code => get('SELECT * FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1', p.id, code + ' %');
  const flagged = f => get('SELECT 1 AS ok FROM settings WHERE key=?', f), flag = f => run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', f, '1');
  if (!flagged('adv_courses_7')) tx(() => {
    for (const c of ADV_COURSES) if (c.was) run('UPDATE modules SET title=? WHERE program_id=? AND title=?', c.title, p.id, c.was);
    for (const c of cat.courses) if (!by(c.code)) run('INSERT INTO modules(program_id,pos,title,notes,credits,needs_work) VALUES(?,?,?,?,?,1)', p.id, get('SELECT COALESCE(MAX(pos),0)+1 AS n FROM modules WHERE program_id=?', p.id).n, `${c.code} ${c.title}`, courseNotes(c), unitsOf(c));
    run('UPDATE programs SET duration=? WHERE id=? AND duration=?', '21 days, 7 courses, 24 credit units', p.id, '21 days, 5 courses, 15 credit units');
    for (const [a, b] of [['CWS 131-135', 'CWS 131-137'], ['Completion of all 5 courses (15 credit units)', 'Completion of all 7 courses (24 credit units)'], ['Submission of every final project', 'Submission of every assignment and the practicum report']]) run('UPDATE programs SET about=replace(about,?,?) WHERE id=?', a, b, p.id);
    const last = 'Complete a supervised practicum that improves a real department', more = 'Carry a team in prayer and keep it strong and united\nStart a new department, or turn a troubled team around\n';
    run('UPDATE programs SET outcomes=replace(outcomes,?,?) WHERE id=? AND instr(outcomes,?)=0', last, more + last, p.id, more);
    flag('adv_courses_7');
  });
  return loadCourses(p, cat, ADV_COURSES, 'adv', ADV_RULES);
}
// The Certificate in Christian Leadership Foundations went from three courses and 9 units to six and 18 on 2 January 2027
// (the Academy's course plan of 31 December 2026). Its courses are loaded as their handouts arrive. It is not opened for payment.
export const chlAddCourses = () => growAndLoad(CHL_TITLE, 'chl', CHL_GROW, CHL_COURSES, CHL_RULES);
// The Diploma in Strategic Ministry Leadership went from four courses and 12 units to nine and 27 on 2 January 2027
// (the Academy's course plan, settled on 31 December 2026), and is loaded the same way. It is not opened for payment.
export const smlAddCourses = () => growAndLoad(SML_TITLE, 'sml', SML_GROW, SML_COURSES, SML_RULES);
// The Advanced Diploma in Organizational Leadership went from five courses and 15 units to ten and 33 the same way. It is not opened for payment.
export const adoAddCourses = () => growAndLoad(ADO_TITLE, 'ado', ADO_GROW, ADO_COURSES, ADO_RULES);
// The Executive Diploma in Pastoral Governance went from six courses and 18 units to ten and 36 the same way. It is not opened for payment.
export const exlAddCourses = () => growAndLoad(EXL_TITLE, 'exl', EXL_GROW, EXL_COURSES, EXL_RULES);
// Grows a programme to its settled plan once (new courses, outlines nobody has edited, duration, units and outcomes), then
// loads the courses whose handouts are in. g.was: the first lines of each course's old outline; g.swap: old and new words.
function growAndLoad(title, key, g, courses, rules) {
  const p = get('SELECT * FROM programs WHERE title=?', title); if (!p) return 0;
  const cat = PROGRAMS.find(x => x.title === title), by = code => get('SELECT * FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1', p.id, code + ' %');
  if (!get('SELECT 1 AS ok FROM settings WHERE key=?', g.flag)) tx(() => {
    for (const c of cat.courses) {
      const m = by(c.code), old = String((m && m.notes) || '');
      if (!m) run('INSERT INTO modules(program_id,pos,title,notes,credits,needs_work) VALUES(?,?,?,?,?,1)', p.id, get('SELECT COALESCE(MAX(pos),0)+1 AS n FROM modules WHERE program_id=?', p.id).n, `${c.code} ${c.title}`, courseNotes(c), unitsOf(c));
      else if (g.was[c.code] && old.toLowerCase().includes(g.was[c.code].toLowerCase())) { run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', key + '_page_before_' + c.code, old); run('UPDATE modules SET notes=? WHERE id=?', courseNotes(c), m.id); }
      if (m && unitsOf(c) !== 3 && m.credits === 3) run('UPDATE modules SET credits=? WHERE id=?', unitsOf(c), m.id); // a capstone carries more
    }
    if (g.end && by(g.end)) run('UPDATE modules SET pos=(SELECT MAX(pos)+1 FROM modules WHERE program_id=?) WHERE id=?', p.id, by(g.end).id); // the capstone stays last
    run('UPDATE programs SET duration=? WHERE id=? AND duration=?', g.duration[1], p.id, g.duration[0]);
    for (const [x, y] of g.swap) run('UPDATE programs SET about=replace(about,?,?) WHERE id=?', x, y, p.id);
    run('UPDATE programs SET about=replace(about,?,?) WHERE id=? AND instr(about,?)=0', '- ' + g.last, '- ' + g.last + '\n- ' + g.more.join('\n- '), p.id, g.more[0]);
    run('UPDATE programs SET outcomes=replace(outcomes,?,?) WHERE id=? AND instr(outcomes,?)=0', g.last, g.last + '\n' + g.more.join('\n'), p.id, g.more[0]);
    run("INSERT OR REPLACE INTO settings(key,value) VALUES(?,'1')", g.flag);
  });
  return loadCourses(p, cat, courses, key, rules);
}
// Puts each course of a programme in place once: its page, quiz, assignments, voice note prompt and handouts. Anything staff have
// written is kept. A project course has no quiz.
function loadCourses(p, cat, courses, key, courseRules) {
  const by = code => get('SELECT * FROM modules WHERE program_id=? AND title LIKE ? ORDER BY pos LIMIT 1', p.id, code + ' %');
  const flagged = f => get('SELECT 1 AS ok FROM settings WHERE key=?', f), flag = f => run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', f, '1');
  let added = 0;
  for (const c of courses) {
    if (flagged(key + '_course_' + c.code)) continue;
    const m = by(c.code), cc = cat.courses.find(x => x.code === c.code); if (!m) continue;
    tx(() => {
      const old = String(m.notes || '');
      if (!old || [].concat(c.wasSessions).some(w => old.toLowerCase().includes(w.toLowerCase()))) {
        if (old) run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', key + '_page_before_' + c.code, old);
        run('UPDATE modules SET notes=? WHERE id=?', courseNotes(cc), m.id);
      }
      if (c.quiz && (!m.quiz || m.exam_src !== 'manual')) run("UPDATE modules SET quiz=?,quiz_draw=?,quiz_minutes=?,exam_src='manual',exam_note='' WHERE id=?", JSON.stringify(c.quiz), c.quiz_draw, c.quiz_minutes, m.id);
      if (!m.assignments) run('UPDATE modules SET assignments=? WHERE id=?', JSON.stringify(c.assignments), m.id);
      if (c.reflect_prompt && !m.reflect_prompt) run('UPDATE modules SET reflect_prompt=? WHERE id=?', c.reflect_prompt, m.id);
      if (!get('SELECT id FROM handouts WHERE module_id=? LIMIT 1', m.id)) { freeHandoutsInto(m.id, c); added++; }
      flag(key + '_course_' + c.code);
    });
  }
  if (!flagged(key + '_checks_v1')) {
    let rules = {}; try { rules = JSON.parse(p.lc_rules || '{}') || {}; } catch {}
    run('UPDATE programs SET lc=1,lc_rules=? WHERE id=?', JSON.stringify({...courseRules, ...rules}), p.id);
    flag(key + '_checks_v1');
  }
  return added;
}
// The course updates written in the Academy's documents on 1 January 2027: a "Go deeper" line in the first handout of each course,
// corrected due days and wording on the assignment pages, and the five free exams with better wrong choices. Each change goes in
// once, and only where the old words still stand, so anything staff have edited is kept. Student work and marks are not touched.
// once: the live privacy page says what the new analytics keep (an edited line is left alone)
export async function privacyAnalytics() {
  if (get("SELECT 1 AS ok FROM settings WHERE key='privacy_analytics_v1'")) return;
  const {PAGES} = await import('./content.js');
  const now = (/^- \*\*Visitor counts:\*\*.*$/m.exec(PAGES.privacy[1]) || [])[0]; if (!now) return;
  const cur = get("SELECT body FROM pages WHERE slug='privacy'");
  if (cur) run("UPDATE pages SET body=? WHERE slug='privacy'", cur.body.replace(/^- \*\*Visitor counts:\*\* to see how many people visit and which pages help them, we count page visits without cookies\..*$/m, () => now));
  run("INSERT OR REPLACE INTO settings(key,value) VALUES('privacy_analytics_v1','1')");
}
export function updates2027() {
  if (get("SELECT 1 AS ok FROM settings WHERE key='updates_2027_01'")) return 0;
  const U = JSON.parse(fs.readFileSync(new URL('./updates-2027-01.json', import.meta.url), 'utf8')), inJson = s => JSON.stringify(s).slice(1, -1);
  let n = 0;
  tx(() => {
    const hit = r => { n += Number(r.changes); };
    for (const [code, a, b] of U.handouts) hit(run('UPDATE handouts SET body=replace(body,?,?) WHERE instr(body,?)>0 AND instr(body,?)=0 AND module_id IN (SELECT id FROM modules WHERE title LIKE ?)', a, b, a, b, code + ' %'));
    for (const [code, a, b] of U.pages) hit(run('UPDATE modules SET notes=replace(notes,?,?) WHERE instr(notes,?)>0 AND instr(notes,?)=0 AND title LIKE ?', a, b, a, b, code + ' %'));
    for (const [code, a, b] of U.briefs) { const x = inJson(a), y = inJson(b); hit(run('UPDATE modules SET assignments=replace(assignments,?,?) WHERE instr(assignments,?)>0 AND instr(assignments,?)=0 AND title LIKE ?', x, y, x, y, code + ' %')); }
    const p = get('SELECT id FROM programs WHERE title=?', FREE_COURSE.title), words = q => (q || []).map(x => [x.q, x.answer]);
    for (const fm of p ? FREE_COURSE.modules : []) {
      const m = get('SELECT id,quiz FROM modules WHERE program_id=? AND title=?', p.id, fm.title); let cur = null; try { cur = JSON.parse(m.quiz); } catch {}
      // the questions and right answers are the same as before: a bank where staff changed either is left alone
      if (!cur || JSON.stringify(words(cur)) !== JSON.stringify(words(fm.quiz)) || JSON.stringify(cur) === JSON.stringify(fm.quiz)) continue;
      run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', 'free_quiz_before_2027_01_' + fm.title.slice(0, 8), m.quiz);
      run('UPDATE modules SET quiz=? WHERE id=?', JSON.stringify(fm.quiz), m.id); n++;
    }
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('updates_2027_01','1')");
  });
  return n;
}
// The Academic Rules settled on 30 December 2026, applied once: the new wording on each policy page (only where the old
// sentence is still word for word), one resubmission of an assignment, 2 hours between quiz attempts, and the credit
// units of the Certificate in Ministry Operations (1 for each course) and the Diploma in Specialized Ministry (2, 2, 3, 6, 2).
export function rules2026() {
  if (get("SELECT 1 AS ok FROM settings WHERE key='rules_2026_12_30'")) return 0;
  const R = JSON.parse(fs.readFileSync(new URL('./rules-2026-12-30.json', import.meta.url), 'utf8')); let n = 0;
  tx(() => {
    for (const [slug, a, b] of R.swaps) n += Number(run('UPDATE pages SET body=replace(body,?,?) WHERE slug=? AND instr(body,?)>0 AND instr(body,?)=0', a, b, slug, a, b).changes);
    const att = get("SELECT value FROM settings WHERE key='assignment_attempts'"); if (!att || att.value === '3') run("INSERT OR REPLACE INTO settings(key,value) VALUES('assignment_attempts','2')");
    for (const p of all("SELECT id,lc_rules FROM programs WHERE lc=1 AND fee>0")) { let r = null; try { r = JSON.parse(p.lc_rules || ''); } catch {} if (r && !r.exam_gap_hours) run('UPDATE programs SET lc_rules=? WHERE id=?', JSON.stringify({...r, exam_gap_hours: 2}), p.id); }
    for (const p of PROGRAMS.filter(x => x.title === CMO_TITLE || x.title === DIP_TITLE)) {
      const row = get('SELECT id FROM programs WHERE title=?', p.title); if (!row) continue;
      for (const c of p.courses) run('UPDATE modules SET credits=? WHERE program_id=? AND title LIKE ? AND credits=3', unitsOf(c), row.id, c.code + ' %');
    }
    const one = get('SELECT id FROM programs WHERE title=?', CMO_TITLE);
    if (one) { run("UPDATE programs SET duration='21 days, 12 courses, 12 credit units' WHERE id=? AND duration='21 days, 12 courses, 36 credit units'", one.id); run("UPDATE programs SET about=replace(about,'Completion of all 12 courses (36 credit units)','Completion of all 12 courses (12 credit units)') WHERE id=?", one.id); }
    // the Student Rules changed, so each student is asked to read and accept the new version before graduating
    const v = get("SELECT value FROM settings WHERE key='rules_version'"); if (get('SELECT 1 AS ok FROM rules_accept LIMIT 1')) run("INSERT OR REPLACE INTO settings(key,value) VALUES('rules_version',?)", String((parseInt(v && v.value, 10) || 1) + 1));
    run("INSERT OR REPLACE INTO settings(key,value) VALUES('rules_2026_12_30','1')");
  });
  return n;
}
// Small corrections and openings the Academy asked for, each applied once (lib/text-fixes.json, one entry per day of changes):
// words replaced in handouts already in the database, and programmes moved from the waiting list to open for applications.
// The written questions of each course quiz (lib/written.json, from the Academy's quiz documents), kept on the course.
export function loadWritten() {
  const W = JSON.parse(fs.readFileSync(new URL('./written.json', import.meta.url), 'utf8')); let n = 0;
  for (const [code, w] of Object.entries(W)) { const j = JSON.stringify(w); n += Number(run('UPDATE modules SET quiz_written=? WHERE title LIKE ? AND quiz_written<>?', j, code + ' %', j).changes); }
  return n;
}
export function textFixes() {
  const F = JSON.parse(fs.readFileSync(new URL('./text-fixes.json', import.meta.url), 'utf8')); let n = 0;
  for (const [key, f] of Object.entries(F)) {
    if (get('SELECT 1 AS ok FROM settings WHERE key=?', key)) continue;
    tx(() => {
      for (const [code, a, b] of f.handouts || []) n += Number(run('UPDATE handouts SET body=replace(body,?,?) WHERE instr(body,?)>0 AND module_id IN (SELECT id FROM modules WHERE title LIKE ?)', a, b, a, code + ' %').changes);
      for (const [code, a, b] of f.pages || []) n += Number(run('UPDATE modules SET notes=replace(notes,?,?) WHERE instr(notes,?)>0 AND title LIKE ?', a, b, a, code + ' %').changes);
      for (const [code, a, b] of f.quiz || []) n += Number(run('UPDATE modules SET quiz=replace(quiz,?,?) WHERE instr(quiz,?)>0 AND title LIKE ?', a, b, a, code + ' %').changes);
      for (const [slug, a, b] of f.site || []) n += Number(run('UPDATE pages SET body=replace(body,?,?) WHERE slug=? AND instr(body,?)>0', a, b, slug, a).changes);
      // a question bank that has grown in its document: put in only where every question now on the site still stands in it
      for (const [code, file] of f.banks || []) {
        const bank = readExam(file), qs = new Set(bank.map(q => q.q));
        for (const m of all('SELECT id,quiz FROM modules WHERE title LIKE ?', code + ' %')) { let was = []; try { was = JSON.parse(m.quiz || '[]'); } catch {} if (was.length && was.length < bank.length && was.every(q => qs.has(q.q))) { run('UPDATE modules SET quiz=? WHERE id=?', JSON.stringify(bank), m.id); n++; } }
      }
      // a course revised in its documents before anybody studied it: its handouts, checkpoints and quiz are put in afresh
      for (const code of f.reload || []) {
        const c = [...CHL_COURSES, ...SML_COURSES, ...ADO_COURSES, ...EXL_COURSES].find(x => x.code === code);
        for (const m of c ? all('SELECT id FROM modules WHERE title LIKE ?', code + ' %') : []) {
          if (get('SELECT 1 AS ok FROM handout_state WHERE handout_id IN (SELECT id FROM handouts WHERE module_id=?)', m.id)) continue;
          run('DELETE FROM checkpoints WHERE handout_id IN (SELECT id FROM handouts WHERE module_id=?)', m.id); run('DELETE FROM handouts WHERE module_id=?', m.id);
          freeHandoutsInto(m.id, c); run('UPDATE modules SET quiz=? WHERE id=?', JSON.stringify(c.quiz), m.id); n++;
          if (c.reflect_prompt) run("UPDATE modules SET reflect_prompt=? WHERE id=? AND COALESCE(reflect_prompt,'')=''", c.reflect_prompt, m.id);
        }
      }
      for (const [a, b] of f.about || []) n += Number(run('UPDATE programs SET about=replace(about,?,?) WHERE instr(about,?)>0', a, b, a).changes);
      for (const t of f.open || []) n += Number(run("UPDATE programs SET admission='open' WHERE title=? AND admission='waitlist'", t).changes);
      run("INSERT OR REPLACE INTO settings(key,value) VALUES(?,'1')", key);
    });
  }
  return n;
}
// Upgrades a school made before the Pastors track had its own Certificate, Diploma and Advanced Diploma. Safe to run on every start:
// it does nothing once the three programmes exist, and nothing on a school without the Executive Diploma (the automated-test sample data).
export function ensurePastorTrack() {
  // the Advanced Diploma was first named 'Advanced Diploma in Pastoral Governance', which clashed with the Executive Diploma's name: rename it in place
  run("UPDATE programs SET title=? WHERE title=?", 'Advanced Diploma in Pastoral Administration', 'Advanced Diploma in Pastoral Governance');
  run("UPDATE pages SET body=replace(body,?,?) WHERE slug='pathway'", 'Advanced Diploma in Pastoral Governance', 'Advanced Diploma in Pastoral Administration');
  const exec = get("SELECT * FROM programs WHERE title='Executive Diploma in Pastoral Governance'");
  if (!exec || get("SELECT id FROM programs WHERE title='Certificate in Pastoral Ministry Foundations'")) return;
  const idOf = t => (get('SELECT id FROM programs WHERE title=?', t) || {}).id;
  const base = PROGRAMS.findIndex(p => p.title === 'Certificate in Pastoral Ministry Foundations'), made = [];
  for (let k = base; k < base + 3; k++) {
    const p = PROGRAMS[k], pre = idOf(PROGRAMS[p.prereq].title);
    const id = Number(run('INSERT INTO programs(level,title,duration,fee,about,auto_admit,require_docs,prereq_id,pass_mark,pos) VALUES(?,?,?,?,?,1,1,?,85,?)', p.level, p.title, `21 days, ${p.courses.length} courses, ${p.courses.length * 3} credit units`, p.fee, programAbout(p), pre || null, exec.pos).lastInsertRowid);
    p.courses.forEach((c, n) => run('INSERT INTO modules(program_id,pos,title,notes,credits,needs_work) VALUES(?,?,?,?,3,1)', id, n + 1, `${c.code} ${c.title}`, courseNotes(c)));
    made.push(id);
  }
  // the Executive Diploma now sits on top of the Advanced Diploma, and its courses follow the PAS 341-346 numbering
  run('UPDATE programs SET prereq_id=?,pos=pos+3 WHERE id=?', made[2], exec.id);
  run("UPDATE programs SET pos=pos+3 WHERE pos>?  AND id<>? AND id NOT IN (?,?,?)", exec.pos, exec.id, ...made);
  for (const m of all("SELECT id,title FROM modules WHERE program_id=? AND title LIKE 'PAS 31%'", exec.id)) run('UPDATE modules SET title=? WHERE id=?', m.title.replace(/^PAS 31/, 'PAS 34'), m.id);
  const ex = PROGRAMS.find(p => p.title === exec.title); if (ex) run('UPDATE programs SET about=? WHERE id=? AND about LIKE ?', programAbout(ex), exec.id, '%PAS 311-316%');
  const pw = get("SELECT body FROM pages WHERE slug='pathway'");
  if (pw && pw.body.includes('## Pastors Track (Level 300)\nExecutive Diploma in Pastoral Governance.')) run("UPDATE pages SET body=replace(body,'## Pastors Track (Level 300)\nExecutive Diploma in Pastoral Governance.',?) WHERE slug='pathway'", PASTOR_PATH);
}
// Level 400 and Level 500: the Executive Diploma in Pastoral Governance moves from the Pastors track to its own level
// (its courses become EXL 411-416), and the Executive Diploma in Church Growth is added as Level 500. Safe to run on every
// start, and it does nothing on a school without the Executive Diploma (the automated-test sample data).
export const LEVEL_PATH = '## Pastors Track (Level 300)\nCertificate in Pastoral Ministry Foundations, then Diploma in Pastoral Leadership and Care, then Advanced Diploma in Pastoral Administration.\n\n## Executive Leadership (Level 400)\nOne programme: the Executive Diploma in Pastoral Governance, for senior pastors and overseers. It follows the Advanced Diploma in Pastoral Administration.\n\n## Church Growth (Level 500)\nOne programme: the Executive Diploma in Church Growth. It covers soul winning and the practical issues of growing a healthy church. It is open to holders of an Advanced Diploma from any track, and to serving pastors and senior leaders through Recognition of Prior Learning.';
export function ensureLevels() {
  const exec = get("SELECT * FROM programs WHERE title='Executive Diploma in Pastoral Governance'");
  if (!exec) return;
  for (const m of all("SELECT id,title FROM modules WHERE program_id=? AND title LIKE 'PAS 34%'", exec.id)) run('UPDATE modules SET title=? WHERE id=?', m.title.replace(/^PAS 34/, 'EXL 41'), m.id);
  const ex = PROGRAMS.find(p => p.title === exec.title);
  if (ex && String(exec.about || '').includes('| Pastors (Level 300) | PAS 341-346')) run('UPDATE programs SET about=? WHERE id=?', programAbout(ex), exec.id);
  const cg = PROGRAMS.find(p => p.title === 'Executive Diploma in Church Growth');
  if (cg && !get('SELECT id FROM programs WHERE title=?', cg.title)) {
    run('UPDATE programs SET pos=pos+1 WHERE pos>?', exec.pos);
    const id = Number(run('INSERT INTO programs(level,title,duration,fee,about,auto_admit,require_docs,prereq_id,pass_mark,pos) VALUES(?,?,?,?,?,1,1,NULL,85,?)', cg.level, cg.title, `21 days, ${cg.courses.length} courses, ${cg.courses.length * 3} credit units`, cg.fee, programAbout(cg), exec.pos + 1).lastInsertRowid);
    cg.courses.forEach((c, n) => run('INSERT INTO modules(program_id,pos,title,notes,credits,needs_work,preview) VALUES(?,?,?,?,3,1,?)', id, n + 1, `${c.code} ${c.title}`, courseNotes(c), n === 0 ? 1 : 0));
  }
  const pw = get("SELECT body FROM pages WHERE slug='pathway'");
  if (pw && pw.body.includes(PASTOR_PATH)) run("UPDATE pages SET body=replace(body,?,?) WHERE slug='pathway'", PASTOR_PATH, LEVEL_PATH);
}
export const PASTOR_PATH = '## Pastors Track (Level 300)\nCertificate in Pastoral Ministry Foundations, then Diploma in Pastoral Leadership and Care, then Advanced Diploma in Pastoral Administration, then the Executive Diploma in Pastoral Governance.';
export async function seed(hashPw, PROD) {
  if (!get('SELECT id FROM programs')) {
    if (process.env.SEED_SAMPLE === '1') {
      db.exec("INSERT OR IGNORE INTO settings(key,value) VALUES('runs_on','0')"); // the automated tests use sample data that has no runs
      // Sample data used only by the automated tests.
    const P = [
      ['certificate', 'Foundations of Church Work', '6 modules', 15000, 1, 0, null],
      ['certificate', 'Ushering and Hospitality', '6 modules', 15000, 1, 0, null],
      ['certificate', 'Children\u2019s Ministry', '6 modules', 15000, 1, 0, null],
      ['certificate', 'Evangelism and Follow-up', '6 modules', 15000, 1, 0, null],
      ['certificate', 'Media Team Ministry', '6 modules', 15000, 1, 0, null],
      ['diploma', 'Diploma in Church Leadership', '6 modules', 60000, 1, 0, 1],
      ['diploma', 'Diploma in Ministry Administration', '6 modules', 60000, 1, 0, 1],
      ['degree', 'Bachelor\u2019s in Christian Ministry', '4 years', 150000, 0, 1, null],
      ['degree', 'Postgraduate Diploma in Pastoral Leadership', '1 year', 180000, 0, 1, null],
      ['degree', 'Master\u2019s in Church Leadership', '2 years', 220000, 0, 1, null]];
    P.forEach((p, i) => {
      const id = Number(run('INSERT INTO programs(level,title,duration,fee,auto_admit,require_docs,prereq_id,pos) VALUES(?,?,?,?,?,?,?,?)', p[0], p[1], p[2], p[3], p[4], p[5], p[6], i).lastInsertRowid);
      for (let n = 1; n <= 6; n++) run('INSERT INTO modules(program_id,pos,title) VALUES(?,?,?)', id, n, `Module ${n}`);
    });
    } else {
    const ids = [];
    PROGRAMS.forEach((p, i) => {
      const id = Number(run('INSERT INTO programs(level,title,duration,fee,about,auto_admit,require_docs,prereq_id,pass_mark,pos) VALUES(?,?,?,?,?,1,?,?,85,?)', p.level, p.title, `21 days, ${p.courses.length} courses, ${unitsIn(p)} credit units`, p.fee, programAbout(p), p.title === 'Certificate in Ministry Operations' ? 0 : 1, p.prereq === null ? null : ids[p.prereq], i).lastInsertRowid);
      ids.push(id);
      p.courses.forEach((c, n) => run('INSERT INTO modules(program_id,pos,title,notes,credits,needs_work) VALUES(?,?,?,?,?,1)', id, n + 1, `${c.code} ${c.title}`, courseNotes(c), unitsOf(c)));
    });
    run('UPDATE modules SET preview=1 WHERE pos=1'); // the first course of each programme is a free public preview
    }
    run("INSERT INTO posts(title,body,slug,excerpt,status,author,published_at) VALUES('Welcome to Church Workers Academy','Training for those who serve. Applications are open.','welcome-to-church-workers-academy','Training for those who serve. Applications are open.','published','Kevin Ashwe',CURRENT_TIMESTAMP)");
    run("INSERT OR IGNORE INTO settings(key,value) VALUES('intake_open','1'),('repeat_percent','75')");
  }
  const extra = [
        ['scholarship', 'Scholarships', 'We want no church worker turned away by cost. Scholarships are funded by gifts from partners and alumni.\n\n## Who can apply\nChurch workers and leaders who cannot afford tuition and are committed to serving.\n\n## How to apply\nLog in, open the Scholarships form from your account, choose your programme and tell us your need. We reply by email. An approved scholarship gives you a code that covers part or all of your tuition.'],
    ['pathway', 'Your pathway', 'The Academy is one continuous path from the new convert to the senior pastor.\n\n## Church Workers Track (Level 100)\nCertificate in Ministry Operations, then Diploma in Specialized Ministry, then Advanced Diploma in Ministry Practice.\n\n## Church Leaders Track (Level 200)\nCertificate in Christian Leadership Foundations, then Diploma in Strategic Ministry Leadership, then Advanced Diploma in Organizational Leadership.\n\n## Pastors Track (Level 300)\nCertificate in Pastoral Ministry Foundations, then Diploma in Pastoral Leadership and Care, then Advanced Diploma in Pastoral Administration.\n\n## Executive Leadership (Level 400)\nOne programme: the Executive Diploma in Pastoral Governance, for senior pastors and overseers. It follows the Advanced Diploma in Pastoral Administration.\n\n## Church Growth (Level 500)\nOne programme: the Executive Diploma in Church Growth. It covers soul winning and the practical issues of growing a healthy church. It is open to holders of an Advanced Diploma from any track, and to serving pastors and senior leaders through Recognition of Prior Learning.\n\nAlready experienced but without a certificate? Apply through Recognition of Prior Learning: you submit a short portfolio and a letter from your pastor, and sit a placement assessment. Prerequisites may be waived, but every course in the programme is still required.'],
    ['study-groups', 'Study groups for churches', 'A church can train its whole workforce together. Workers study online while the church provides a facilitator and a weekly meeting to discuss the lessons.\n\n## How it works\n1. The pastor or administrator picks a programme and sponsors places (see Sponsor a worker).\n2. Each worker applies and enters their study group or church code.\n3. The facilitator meets the group weekly and encourages everyone to finish.\n\nContact us to set up a group for your church.'],
    ['faculty', 'Faculty', 'Every lecturer is bound by the same syllabus, grading scheme and standards.'],
    ['testimonies', 'Student testimonies', 'Testimonies from our students and graduates will appear here.'],
    ['payments', 'Fees and how to pay', "Every programme is paid, except the free course, Introduction to Serving in the Local Church. Anyone may take the free course at no cost.\n\nTuition for each programme is shown on its page in US dollars. Tuition is paid in full online before you can enter the student portal.\n\n## How you pay\nPayments are made securely through Paystack, by card or bank. At the moment payment is taken in Nigerian naira. The naira amount is the dollar price multiplied by the exchange rate shown on the payment page, and you see the exact amount before you pay.\n\nIf your card or account is in another currency, your bank converts the naira amount at its own rate and may add a small fee. Cards from most countries work.\n\n## Discounts, scholarships and sponsorship\nIf you have a discount, scholarship or sponsorship code, enter it on the payment page and the fee is reduced by its percentage.\n\n## Paying by bank transfer\nFor a direct bank transfer, use the contact form or WhatsApp and we will record your payment once it is confirmed."],
];  // the refund policy comes from content.js
  for (const p of extra) run('INSERT OR IGNORE INTO pages(slug,title,body) VALUES(?,?,?)', ...p);
  // The Academy's written pages (About, Recognition, the twelve policies...). A new page is added; a page that is still the
  // unedited text of an earlier version is upgraded; a page an administrator has edited is never touched.
  {
    const {PAGES} = await import('./content.js'), sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
    const LEGACY = {"calendar": "d632ee566c0805710a4afcf9dd1b96a0cbf1820056b753cee6436fbd5da89222", "about": "71433a867bdf17698b635b528d17e462e3d80c3896ee8b549dfdd983983f92d2", "accreditation": "9614bdc9f981a662f482183fcd28c27ed0034612a45e38f9d33ea5e05dbf984d", "faq": "d7f7de58a17847fe8c7c6afda6ad76431d0c5950076a462e05d530fddcaea12c", "privacy": "dc87413c77a942c6feeff2d1d75d296395c4989137345b6c74de068e6c9c6173", "terms": "8ce8509c2df945e4d42955ec53744fdc7df762bf5ee0fa90a43e00e267e7862a", "refunds": "b66c744cd8cdedeec1101c366e0ed48ab8a2716174e72c7d44c1324a19a9ce3a"};
    const LEGACY33 = {"admissions":"55616921559a86cb77b3a03b93dae691bbeaa0bd8b41bdba5907d09f34699d27","calendar":"dbfcdeb9abea2676a11b2d64198ee286c0c3353a85586330eb084093ea687888","faq":"dffef89d7f526f1d5b93694003ee4072bb7e7a2029c0c4978929abb540773365","admission-policy":"9a96a1c2d6b6a34dd7e90df00f2fd2633a57e972da659a5ecbcb42b3a9a93e81","academic-regulations":"0bd56ee98dc6ca16c78ce78aeb6792c9f91a116616eb0021146bf3c5c7709806","academic-structure":"859194463cd73e97a4ca61527515b373abba370d08934f38ffcca684f5e97016"}; // the v3.3 wording that called the 30-day periods 'runs'; they are called 'intakes' on screen
    const LEGACY32 = {"calendar":"77a1345699db6e4752edd81d2681d4edc057e00dd78273d601dd0e7f1f0cb1d5","faq":"c3bd53f8d38e403031e09a6d14949a10d4fd6fd2ce882871bef6d9d25f0e4359","admission-policy":"9ffe08f098fbb692a99c8416d5ea32d4433f320c5030d0670c76528d85797f87","academic-regulations":"affc995acfcafe48ac6e678d799bf15d30b75c3c1211058190691bd590b4d7df","academic-structure":"8cc68c7558244c8659bce65eb1590a7e3d5da42b15652abedb9e3d2a14197649"}; // the v3.2 wording (self-paced) that v3.3 replaces with the 30-day runs
    const LEGACY36 = {"admissions":"3fc04ee787f0756fbb6a69c9d7e7fbb66d2a2f28c5fec7e17e57d2a2c59130c9","admission-policy":"a5509318a7028672e445b16e2ddf7ad98c6da439d050ef5bccbf11dfe061c079","faq":"c807dc745b1a10d2f1b4eedf2ec362241337aad2a5baf5014f8cd54d49b51723"}; // before applicants waited for approval
    const LEGACY37 = {"privacy":"648652908be07739458079cf8613eae9623ab73c87c3bb718387c86c014aadd1","about":"604a6063042c4a2937b2f7e3c38e423042bbc42481660bd75d146c4bdc701cd5","academic-structure":"57fed1c5dc15aa0a54abdb2e62cb4764b6c7f4df21177bc64098677bf99d47cf"}; // before Level 400 and Level 500
    const LEGACY38 = {"graduation-requirements":"5dfb078d17bdc5db2ee386315ce3048d092c8ac2d952faa30116b314a9f55adf","certificate-issuance-policy":"381efddf94a9fab5850e798cb7faca5b54da12eed4cac5850955251f7325d3de"}; // before the Student Rules and the video review were part of graduation
    const LEGACY40 = {"refunds": "25934d5b5333d7c896e663647a6730c5ce698cb9c82f3f5cbd21e66d47f73e7f"}; // before the store was removed
    const LEGACY39 = {faith: '35e6a76e45d7c15be8f23df5edfe5e47a08e6fe99ce0080b70b4220a33da73b3'}; // the placeholder before the statement of faith was written
    for (const [slug, [title, body]] of Object.entries(PAGES)) {
      const cur = get('SELECT body FROM pages WHERE slug=?', slug);
      if (!cur) run('INSERT INTO pages(slug,title,body) VALUES(?,?,?)', slug, title, body);
      else if ((LEGACY[slug] && sha(cur.body) === LEGACY[slug]) || (LEGACY32[slug] && sha(cur.body) === LEGACY32[slug]) || (LEGACY33[slug] && sha(cur.body) === LEGACY33[slug]) || (LEGACY36[slug] && sha(cur.body) === LEGACY36[slug]) || (LEGACY37[slug] && sha(cur.body) === LEGACY37[slug]) || (LEGACY38[slug] && sha(cur.body) === LEGACY38[slug]) || (LEGACY39[slug] && sha(cur.body) === LEGACY39[slug]) || (LEGACY40[slug] && sha(cur.body) === LEGACY40[slug])) run('UPDATE pages SET title=?,body=? WHERE slug=?', title, body, slug);
      else if (/\{\{refund_days\}\}|results publication date|Academic session and semesters|each semester's dates/.test(cur.body)) run('UPDATE pages SET title=?,body=? WHERE slug=?', title, body, slug); // v3.1/v3.2 wording that mentioned semesters
    }
    // naira payments: swap the old dollar-only sentences once, only where they are still word for word
    if (!get("SELECT 1 AS ok FROM settings WHERE key='policy_naira_v1'")) {
      const {NAIRA_WORDING, PAYMENTS_PAGE} = await import('./content.js');
      for (const [slug, from, to] of NAIRA_WORDING) { const cur = get('SELECT body FROM pages WHERE slug=?', slug); if (cur && cur.body.includes(from)) run('UPDATE pages SET body=? WHERE slug=?', cur.body.replace(from, to), slug); }
      const pay = get("SELECT body FROM pages WHERE slug='payments'"); if (pay && pay.body === PAYMENTS_PAGE.old) run("UPDATE pages SET body=? WHERE slug='payments'", PAYMENTS_PAGE.new);
      run("INSERT INTO settings(key,value) VALUES('policy_naira_v1','1')");
    }
  }
  // the Academy serves every country, so this question no longer names one: changed once, only where it is still word for word
  if (!get("SELECT 1 AS ok FROM settings WHERE key='faq_any_country_v1'")) {
    run("UPDATE pages SET body=REPLACE(body,'## I do not live in Nigeria. Can I study here?','## Can I study from any country?') WHERE slug='faq'");
    run("INSERT INTO settings(key,value) VALUES('faq_any_country_v1','1')");
  }
  // the Privacy Policy says how Churches we write to are found and kept (Admin > Leads): added once, before "Who can see it"
  if (!get("SELECT 1 AS ok FROM settings WHERE key='privacy_leads_v1'")) {
    const cur = get("SELECT body FROM pages WHERE slug='privacy'"), {PRIVACY_LEADS} = await import('./content.js');
    if (cur) { if (!cur.body.includes('## Churches and Pastors we contact')) run("UPDATE pages SET body=? WHERE slug='privacy'", /^## Who can see it/m.test(cur.body) ? cur.body.replace(/^## Who can see it/m, () => PRIVACY_LEADS + '\n\n## Who can see it') : cur.body.trimEnd() + '\n\n' + PRIVACY_LEADS); run("INSERT INTO settings(key,value) VALUES('privacy_leads_v1','1')"); }
  }
  // more Help questions: added once to the live FAQ, each only if the FAQ does not already have that question
  for (const [flag, name] of [['faq_more_v1', 'FAQ_MORE'], ['faq_more_v2', 'FAQ_MORE2'], ['faq_more_v3', 'FAQ_MORE3']]) if (!get('SELECT 1 AS ok FROM settings WHERE key=?', flag)) {
    const FAQ_MORE = (await import('./content.js'))[name], cur = get("SELECT body FROM pages WHERE slug='faq'");
    if (cur) { const add = FAQ_MORE.filter(([h]) => !cur.body.toLowerCase().includes('## ' + h.toLowerCase())); if (add.length) run("UPDATE pages SET body=? WHERE slug='faq'", cur.body.trimEnd() + '\n\n' + add.map(([h, t]) => `## ${h}\n${t}`).join('\n\n')); }
    run("INSERT INTO settings(key,value) VALUES(?,'1')", flag);
  }
  (await import('./words.js')).freshWords({get, all, run});
  if (!get("SELECT id FROM users WHERE role='admin'")) {
    if (PROD && !process.env.ADMIN_PASSWORD) { console.error('Set ADMIN_PASSWORD for the first run in production.'); process.exit(1); }
    const e = (process.env.ADMIN_EMAIL || 'admin@example.org').toLowerCase(), pw = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
    run("INSERT INTO users(name,email,pass,role,email_verified,consent_at) VALUES('Admin',?,?,'admin',1,CURRENT_TIMESTAMP)", e, await hashPw(pw));
    console.log(`Admin created: ${e}. Change the password after first login.`);
  }
}
