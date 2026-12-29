// The Academy's message, in one place: what each programme does for a person, and the once-only update that brings the
// written pages (About, For Pastors, Admissions, FAQ...) in line with it. Each programme answers three questions:
// what will I learn, what will I be ready to do, and who is it for. Every line follows the programme's own courses.
const W = (learn, ready, who) => ({learn, ready, who});
export const PITCH = {
  'Certificate in Ministry Operations': W('Understand how God’s house works, and how to serve in it with a right heart, order and teamwork.', 'Serve faithfully and on time, work well with your Pastor and your team, treat people well, and handle correction without offence.', 'Every Church worker, new or long serving, in any department.'),
  'Diploma in Specialized Ministry': W('Move from general volunteering to one skilled area of service, and learn to measure your own contribution.', 'Carry a specific role well, keep your walk with God strong, and serve in line with the vision of your Church.', 'Trained workers in areas such as media, music, hospitality, evangelism or follow-up.'),
  'Advanced Diploma in Ministry Practice': W('Learn to lead a department: delegate, choose and place people, and run Sunday services with order.', 'Lead a team that is accountable, and build systems that invite people and keep them.', 'Department heads, assistant heads and workers about to be appointed.'),
  'Certificate in Christian Leadership Foundations': W('Learn to lead yourself, follow your Pastor well and communicate clearly before you lead others.', 'Lead with discipline and emotional maturity, and settle small conflicts early.', 'New cell, unit and team leaders, and leaders who were never formally trained.'),
  'Diploma in Strategic Ministry Leadership': W('Learn to plan events and projects, manage a budget, handle team conflict and carry vision through to the end.', 'Turn plans into finished work, account for money with integrity, and lead difficult people with wisdom.', 'Department leaders, programme coordinators and Church administrators.'),
  'Advanced Diploma in Organizational Leadership': W('Learn to see the whole Church, design clear structures and bring many departments behind one vision.', 'Build ministries that do not depend on one person, plan succession and protect leaders from burnout.', 'Elders, deacons, administrators, cell Pastors, branch leaders and senior department heads.'),
  'Certificate in Pastoral Ministry Foundations': W('Learn the work a Pastor cannot skip: shepherding, preaching and teaching the Word, and caring for people.', 'Know your people, teach the Bible clearly, pray and counsel with care, and refer wisely.', 'New, assistant and associate Pastors, and leaders preparing for pastoral work.'),
  'Diploma in Pastoral Leadership and Care': W('Learn to raise leaders, make disciples and lead people through conflict and crisis.', 'Release leaders, run discipleship that lasts, and plan services with order.', 'Pastors who lead other leaders or care for a growing Church.'),
  'Advanced Diploma in Pastoral Administration': W('Learn to run the working structure of a Church: its team, policies, records, finance and branches.', 'Write the policies your Church needs, keep its money accountable and plan a new branch.', 'Serving Pastors, assistant Pastors and overseers.'),
  'Executive Diploma in Pastoral Governance': W('Learn to govern a Church: legal structure, an accountable board, sound finance, succession and vision.', 'Protect the Church you lead and prepare it to outlive its founder.', 'Senior Pastors, general overseers and founders.'),
  'Executive Diploma in Church Growth': W('Learn to win souls, welcome and keep new people, make disciples and remove what stops a Church from growing.', 'Make soul winning and discipleship the steady work of your Church, not an occasional event.', 'Pastors, overseers and senior leaders who carry the growth of a Church.'),
  'Introduction to Serving in the Local Church': W('Discover why God calls ordinary people to serve, and find your place in your local Church.', 'Begin serving with understanding, teamwork and commitment.', 'Anyone who serves or wants to serve. It is also a free first step a Pastor can give to every worker.')
};
export const pitch = title => PITCH[String(title || '').trim()] || null;
// The same message in an email: what this programme does for the student. '' for a programme that has no pitch, so nothing is invented.
export const pitchMail = title => { const p = pitch(title); return p ? `\n\nWhat you will learn:\n${p.learn}\n\nWhat it prepares you to do:\n${p.ready}` : ''; };

// "church" and "pastor" are written Church and Pastor. Scripture quotations, links and addresses are left as they are.
export const honour = s => String(s || '').split('\n').map(l => /^\s*>/.test(l) ? l : l.split(/(\]\([^)]*\)|https?:\/\/\S+)/).map((x, i) => i % 2 ? x : x.replace(/\bchurch(es)?\b/g, 'Church$1').replace(/\bpastor(s)?\b/g, 'Pastor$1')).join('')).join('\n');

export const DIFFERENT = [
  ['Rooted in Scripture', 'Every course is taught from the Bible and applied to the work of ministry.'],
  ['Practical', 'We deal with the real duties, people and problems you meet in a local Church.'],
  ['A clear path', 'Five levels, from new worker to senior Pastor. You always know the next step.'],
  ['Assessed', 'Assignments and exams test what you have learned. You pass a course at 85%.'],
  ['Online, around your life', 'Study on your phone or computer without leaving your ministry or your job.'],
  ['Built for the local Church', 'Our one concern is the health, order and growth of the local Church.']
];
// [page, the words as they stand, the new words]. Only a passage that is still word for word is changed, so an edit made in Admin stays.
export const PAGE_WORDS = [
  ['for-pastors', 'Your church workers and leaders will not automatically become all you want them to be. You have to train them on purpose. Church Workers Academy does that training with you, online, so your workers can study wherever they are.', `Pastor, your workers need more than a chance to serve. They need to be equipped.

You cannot expect people to do well what they were never trained to do. Many Churches have willing workers who lack the knowledge, skill and understanding their work needs. They will not become all you want them to be by accident. You have to train them on purpose.

Church Workers Academy does that training with you, online, so your workers can study wherever they are. You can grow in your own work as a Pastor, train one leader, or equip your whole workforce.

**Equip your workers. Strengthen your team. Build a more effective Church.** [Register my Church](/#group)`],
  ['for-pastors', '## More than information\n', '## What each person needs\n- **Your workers** need to understand the duties and expectations of serving in God\'s house.\n- **Your department leaders** need to learn how to lead people, not only tasks.\n- **Your assistant Pastors** need practical training for ministry.\n- **You** need a team you can trust with the work.\n\n## More than information\n'],
  ['admissions', '## Who may apply\n', 'You are willing to serve. This is where you prepare to serve well. Admission is simple: one form, a decision by email, and a clear date to begin.\n\n## Who may apply\n'],
  ['faq', '## Who can enrol?\n', '## I already serve in my church. Why should I train?\nBeing willing does not by itself make a person effective. Most workers are given a task but never taught how to do it. Training helps you understand your responsibility, serve with the right attitude and do the work well.\n\n## What will I gain?\nYou gain sound biblical teaching on service, practical skill for your role, and a marked record of what you have learned. Each programme page says what you will learn, what you will be ready to do and who it is for.\n\n## Can I train all my workers together?\nYes. Register your church once and you get one link to share. Each worker registers on their own phone, and you follow their progress if they agree. See [For Pastors](/#page/for-pastors).\n\n## Who can enrol?\n'],
  ['faq', 'The Academy is fully online and students join from many countries.', 'The Academy is fully online and open to students in every country.'],
  ['calendar', 'Students join from many countries. Each day', 'The Academy is open to students in every country. Each day'],
  ['accreditation', '## What they are not\n', '## What your certificate stands for\nYou earn it. In every main course your written assignments and your exam are marked, and you pass at 85%. So the certificate tells your Pastor and your Church that you studied the work of ministry, were tested on it and met the standard. Each programme page lists what you study and how you are assessed.\n\n## What they are not\n'],
  ['scholarship', 'We want no church worker turned away by cost. Scholarships are funded by gifts from partners and alumni.', 'A willing worker should not miss training because of money. We want no church worker turned away by cost. Scholarships are funded by gifts from partners and alumni. [Give to the scholarship fund](/#donate).'],
  ['pathway', 'The Academy is one continuous path from the new convert to the senior pastor.', 'The Academy is one continuous path from the new convert to the senior pastor. You never have to guess the next step. Begin where you serve today, finish one programme, and it prepares you for the next.'],
  ['payments', 'Every programme is paid, except the free course, Introduction to Serving in the Local Church. Anyone may take the free course at no cost.', 'Not sure yet? Start with the free course, [Introduction to Serving in the Local Church](/#free). It costs nothing, now or later. Every other programme is paid.'],
  ['faculty', 'Every lecturer is bound by the same syllabus, grading scheme and standards.', 'Our lecturers teach people who serve, so they teach for the real work of the local Church. Every lecturer is bound by the same syllabus, grading scheme and standards.']
];
const ABOUT = `The usher at the door. The children's teacher. The choir leader. The person who counts the offering. Most of them love God and gave themselves freely to the work. Many were never taught how to do it.

We exist to change that.

## When nobody is trained
Good people get tired. Small offences grow. A department depends on one person. The Pastor carries work that others should be carrying.

It is rarely because people do not care. Nobody showed them how.

## What training gives
- **To the worker:** a reason for the work, a right heart in it, and the skill to do it well.
- **To the leader:** the ability to guide people, not only to give instructions.
- **To the Pastor:** a team that is learning to carry the work with you.

Being willing is where service begins. Do not settle for holding a position. Be equipped for the responsibility.

## How we teach
${DIFFERENT.map(([t, d]) => `- **${t}.** ${d}`).join('\n')}

## Who we are
**The School of the Local Church** is an educational and training institution that equips the local Church: its workers, its leaders and its Pastors.

**Church Workers Academy** is its flagship online campus, where the School's programmes are taught, studied, assessed and certified. Online study is how we teach. Equipping people to serve and lead in the local Church is why we are here.

## Our mission
To train Church workers, leaders and Pastors in the character, skill and structure needed to serve the local Church with excellence, so that every house of God is well ordered, well led and fruitful.

## Our vision
A trained worker in every department, a trained leader over every team and a trained shepherd in every pulpit.

## What we value
**Faithfulness. Order. Excellence. Loyalty and unity. Integrity. Fruitfulness.**

## What you receive
You earn a Certificate, Diploma, Advanced Diploma or Executive Diploma, across five levels: Church Workers (Level 100), Church Leaders (Level 200), Pastors (Level 300), Executive Leadership (Level 400) and Church Growth (Level 500).

These are our own institutional qualifications. We do not claim outside accreditation, and we say so plainly on the [Recognition page](/#page/accreditation). Our academic rules are public too. Read the [Academic structure](/#academics) and the [policies](/#policies).

## Where to begin
- **I want to grow in my own service.** [Find your programme](/#finder), or [start with the free course](/#free) and see if it is for you.
- **I want to train my Church workers.** [See how it works for Pastors](/#page/for-pastors).`;
const PAGES = ['about', 'for-pastors', 'admissions', 'faq', 'calendar', 'accreditation', 'scholarship', 'pathway', 'payments', 'faculty', 'academic-structure', 'study-groups'];

// runs once, at start
export function freshWords({get, all, run}) {
  if (get("SELECT 1 AS ok FROM settings WHERE key='site_words_v1'")) return;
  for (const [slug, from, to] of PAGE_WORDS) { const p = get('SELECT body FROM pages WHERE slug=?', slug); if (p && p.body.includes(from)) run('UPDATE pages SET body=? WHERE slug=?', p.body.replace(from, () => to), slug); }
  // About is rewritten as a whole, only where it is still the school's own earlier text
  const about = get("SELECT body FROM pages WHERE slug='about'");
  if (about && /^## Who we are\n[\s\S]*## Mission\n[\s\S]*twelve institutional policies, including the Assessment and Grading Policy/.test(about.body)) run("UPDATE pages SET body=? WHERE slug='about'", ABOUT);
  for (const slug of PAGES) { const p = get('SELECT title,body FROM pages WHERE slug=?', slug); if (p) run('UPDATE pages SET title=?,body=? WHERE slug=?', honour(p.title), honour(p.body), slug); }
  for (const p of all('SELECT id,about,audience,outcomes,entry FROM programs')) run('UPDATE programs SET about=?,audience=?,outcomes=?,entry=? WHERE id=?', honour(p.about), honour(p.audience), honour(p.outcomes), honour(p.entry), p.id);
  // a saved home page that still holds the school's own first wording (with its 30-day intake) takes the new wording
  const row = get("SELECT value FROM settings WHERE key='home_json'");
  if (row) try {
    const h = JSON.parse(row.value);
    if (/^Church Workers Academy is the flagship online campus of The School of the Local Church\. We exist because a church is only as well served/.test(h.about || '')) delete h.about;
    if (h.statement === 'Trained workers. Strong leaders. Healthy churches.') delete h.statement;
    if (Array.isArray(h.tracks) && /^Training for pastoral leadership, governance and oversight\./.test((h.tracks[2] || {}).text || '')) delete h.tracks;
    if (Array.isArray(h.steps) && JSON.stringify(h.steps).includes('30-day intake')) delete h.steps;
    run("UPDATE settings SET value=? WHERE key='home_json'", JSON.stringify(h));
  } catch {}
  run("INSERT INTO settings(key,value) VALUES('site_words_v1','1')");
}

// the founder's words on the About page that search engines read (public/app.js shows the same words)
export const FOUNDER = '<h2>Why I started the Academy</h2><p>In 19 years of teaching and training Church workers and leaders, I have met passionate people who did not have the skill, and people who love God but were never taught how to serve Him well.</p><p>I have also met people who only attended Church and did not want to get involved. After training, they saw the need to serve, and to do it well.</p><p>I have seen what training can do. That is why I started Church Workers Academy. I want every Pastor to have workers who are trained, faithful and ready.</p>';
export const FOUNDER_BY = '<b>Kevin Ashwe</b>Founder, Church Workers Academy<br>Senior Pastor, Gracedale Church';
