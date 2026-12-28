// The blog: the admin writes posts (draft or published) with a cover picture and pictures in the text. Anyone can read published posts.
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, tx, ROOT} from '../lib/db.js';
import {bad, v, saveStream, sniff, rid, Raw, audit, setting, setSetting, isEmail, throttle, botCheck, mailOk, esc, BASE, toCsv} from '../lib/core.js';
import {notify, layout} from '../lib/mail.js';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import {cached, bust} from './auth.js';
import {announce} from './seo.js';

const ADMIN = ['admin'], DIR = path.join(ROOT, 'storage', 'blog'), PER = 12;
export const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
// a short plain summary taken from the text when the writer leaves the summary empty
export const plain = s => String(s || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*>_`-]+/g, ' ').replace(/\s+/g, ' ').trim();
// the opening paragraphs only: headings, lists, quotes and pictures are left out
const prose = s => plain(String(s || '').split('\n').filter(l => l.trim() && !/^(#|- |\d+\. |> |!\[)/.test(l.trim())).join(' '));
export const summary = x => { const t = x.excerpt || prose(x.body) || plain(x.body); return t.length > 220 ? t.slice(0, 217).replace(/\s+\S*$/, '') + '...' : t; };
const card = x => ({id: x.id, slug: x.slug, title: x.title, excerpt: summary(x), cover: x.cover ? `/api/blog/cover/${x.id}?v=${encodeURIComponent(x.cover)}` : '', author: x.author, author_slug: slugify(x.author || AUTHOR), published_at: x.published_at || x.created});
const LIST = "SELECT id,slug,title,excerpt,body,cover,author,published_at,created,updated FROM posts WHERE status='published'";
// an author's page: name, role and bio (written in Admin > Blog) and every article they published
export function authorOf(slug) {
  const posts = publishedPosts(500).filter(x => slugify(x.author || AUTHOR) === slug), row = get('SELECT * FROM authors WHERE slug=?', slug);
  if (!posts.length && !row) return null;
  return {slug, name: (posts[0] && (posts[0].author || AUTHOR)) || row.name, role: row ? row.role : '', bio: row ? row.bio : '', posts};
}
export const authorList = () => {
  const names = new Map(); for (const x of publishedPosts(500)) { const n = x.author || AUTHOR; names.set(slugify(n), n); }
  return [...names].map(([slug, name]) => ({slug, name}));
};
// ---- new articles by email ----
// A reader gives their email and confirms it from the email we send (so nobody can sign up someone else).
// About 20 minutes after an article is first published, every confirmed reader gets it once. Each email has a one-click stop link.
export const subLink = (kind, t) => `${BASE}/subscribe/${kind}?t=${t}`;
export const SUB_WHY = 'You get this because you asked for new articles from the Church Workers Academy blog.';
// Subscribers get at most one article email a day, oldest first, however many articles are published at once.
// This keeps them from being flooded and keeps the daily sending limit free for students' own emails.
export function mailNewPosts() {
  if (get("SELECT 1 AS ok FROM posts WHERE mailed_at > datetime('now','-20 hours')")) return;
  for (const x of all("SELECT * FROM posts WHERE status='published' AND mailed_at IS NULL AND published_at<=datetime('now','-20 minutes') ORDER BY published_at,id LIMIT 1")) {
    run('UPDATE posts SET mailed_at=CURRENT_TIMESTAMP WHERE id=?', x.id);
    const subs = all('SELECT email,name,token FROM subscribers WHERE confirmed_at IS NOT NULL AND stopped_at IS NULL'), url = BASE + '/blog/' + x.slug;
    const body = `${x.cover ? `<p><img src="${esc(BASE + '/api/blog/cover/' + x.id)}" alt="" style="width:100%;border-radius:8px"></p>` : ''}<p>${esc(summary(x))}</p><p style="color:#6b7280">By ${esc(x.author || AUTHOR)}</p>`;
    tx(() => { for (const s of subs) { const un = subLink('stop', s.token); run('INSERT INTO mail_outbox(to_email,to_name,subject,html,unsub) VALUES(?,?,?,?,?)', s.email, s.name || '', x.title, layout(x.title, body, {text: 'Read the article', url}, un, SUB_WHY), un); } });
  }
}
export const subscriberByToken = t => /^[a-f0-9]{32}$/.test(String(t || '')) ? get('SELECT * FROM subscribers WHERE token=?', t) : null;
export const publishedPosts = (n = 200) => all(`${LIST} ORDER BY published_at DESC,id DESC LIMIT ?`, n);

function uniqueSlug(want, id) {
  let base = slugify(want) || 'post', s = base, i = 2;
  while (get('SELECT id FROM posts WHERE slug=? AND id<>?', s, id || 0)) s = `${base}-${i++}`;
  return s;
}
async function saveImage(req, prefix) {
  const tmp = path.join(DIR, `${prefix}-${rid(4)}.tmp`); await saveStream(req, tmp, 3 * 1024 * 1024);
  const t = sniff(tmp); if (t !== 'png' && t !== 'jpg') { fs.unlinkSync(tmp); bad('Please upload a PNG or JPG picture under 3 MB'); }
  const name = `${prefix}-${rid(6)}.${t}`; fs.renameSync(tmp, path.join(DIR, name)); return name;
}
const serve = name => {
  const f = path.join(DIR, path.basename(String(name || ''))); if (!name || !fs.existsSync(f)) bad('Not found', 404);
  return new Raw({type: f.endsWith('.png') ? 'image/png' : 'image/jpeg', stream: fs.createReadStream(f), headers: {'Cache-Control': 'public, max-age=86400'}});
};
const post = c => get('SELECT * FROM posts WHERE id=?', Number(c.p[0])) || bad('Post not found', 404);

// The Academy's own articles, each published once when the school's site first runs a version that has it.
// If the admin later edits or deletes one, it is never put back.
// every article is by Kevin Ashwe unless the admin types another name in "Written by"
export const AUTHOR = 'Kevin Ashwe';
const FIRST = {slug: 'a-church-is-only-as-strong-as-its-workers', title: 'A Church Is Only as Strong as Its Workers', author: AUTHOR,
  excerpt: 'Most visitors meet your workers long before they meet your pastor. Here is why training the people who serve matters, and where to begin.', flag: 'first_post_done'};
const SEEDS = [FIRST,
  {slug: 'from-volunteer-to-faithful-servant', title: 'From Volunteer to Faithful Servant: What God Looks For in a Church Worker', author: AUTHOR,
    excerpt: 'Every church has volunteers. Fewer have servants. What Elisha, Joshua and Timothy teach us about faithful service, and how to grow from one to the other.', flag: 'post_seed_2'},
  {slug: 'is-church-attendance-compulsory', title: 'Is Church Attendance Compulsory? What the Bible Really Says', author: AUTHOR,
    excerpt: 'Going to church does not save anyone. So is attendance compulsory? An honest look at what Scripture says, what you miss when you are absent, and why it matters even more for church workers.', flag: 'post_seed_3'},
  {slug: 'know-your-church-and-pastor-1-doctrines', title: 'Know His Doctrines: Know Your Church and Pastor, Part 1', author: AUTHOR, status: 'draft',
    excerpt: "Every worker must know the set man of the ministry. Part 1: why you must master your pastor's doctrine and pass it on, adding or removing nothing.", flag: 'post_kycp_1'},
  {slug: 'know-your-church-and-pastor-2-traditions', title: 'Know His Traditions: Know Your Church and Pastor, Part 2', author: AUTHOR, status: 'draft',
    excerpt: 'Part 2: paradosis, the traditions of the house. Why order means walking by the traditions of the church you attend, not importing another.', flag: 'post_kycp_2'},
  {slug: 'know-your-church-and-pastor-3-ways', title: 'Know His Ways: Know Your Church and Pastor, Part 3', author: AUTHOR, status: 'draft',
    excerpt: 'Part 3: hodos, the ways of your church. The course, conduct and actions your church takes to reach its goals and vision, and why you must walk in them.', flag: 'post_kycp_3'},
  {slug: 'know-your-church-and-pastor-4-commandments', title: 'Know His Commandments: Know Your Church and Pastor, Part 4', author: AUTHOR, status: 'draft',
    excerpt: 'Part 4: diatasso, the commands that set a church in order. From Jesus to Paul to Titus, why workers must know and keep the commands of the house.', flag: 'post_kycp_4'},
  {slug: 'know-your-church-and-pastor-5-judgments', title: 'Know His Judgments: Know Your Church and Pastor, Part 5', author: AUTHOR, status: 'draft',
    excerpt: "Part 5: gnome, your pastor's judgment where the Bible gives no command. Why unity comes when the whole church follows one judgment, not its own.", flag: 'post_kycp_5'},
  {slug: 'know-your-church-and-pastor-6-steps', title: 'Know His Steps: Know Your Church and Pastor, Part 6', author: AUTHOR, status: 'draft',
    excerpt: "Part 6: ichnos, the footprints of your pastor. Don't just listen to his words. Follow his steps, his way of life and his walk with God.", flag: 'post_kycp_6'},
  {slug: 'know-your-church-and-pastor-7-rules', title: 'Know His Rules: Know Your Church and Pastor, Part 7', author: AUTHOR, status: 'draft',
    excerpt: 'Part 7: kanon, the rule of the house and the sphere God has placed you in. Why we mark the loyal as examples and work within our own boundaries.', flag: 'post_kycp_7'},
  {slug: 'why-gifted-workers-burn-out', title: 'Why Gifted Workers Burn Out (And How Pastors Can Stop It)', author: AUTHOR,
    excerpt: 'Many churches lose their best workers to weariness, not sin. What Moses, Jethro and Elijah teach us about carrying the load, rest and sharing the work.', flag: 'post_seed_burnout'},
  {slug: 'first-timers-dont-come-back-by-accident', title: "First-Timers Don't Come Back by Accident", author: AUTHOR,
    excerpt: 'Every Sunday someone visits your church for the first time. Why many never return, and how to receive them, follow them up and help them belong.', flag: 'post_seed_firsttimers'},
  {slug: 'every-pastor-needs-a-timothy', title: 'Every Pastor Needs a Timothy: Raising Leaders Who Can Carry the Vision', author: AUTHOR,
    excerpt: 'Paul could send Timothy and it was as if Paul had come. Five steps to spot, keep close, prove, teach and release the leaders your church needs.', flag: 'post_seed_timothy'},
  {slug: 'when-workers-clash', title: 'When Workers Clash: Handling Conflict Without Splitting the Church', author: AUTHOR,
    excerpt: 'Paul and Barnabas disagreed. So did Euodias and Syntyche. Conflict will come. How to handle it biblically so the house stays together and people are restored.', flag: 'post_seed_conflict'},
  {slug: 'faithful-in-little-church-money-needs-records', title: 'Faithful in Little: Why Church Money Needs Records, Not Just Trust', author: AUTHOR,
    excerpt: 'Paul would not carry an offering alone. Ezra wrote down every weight. Why careful records protect the pastor, the workers and the giving of the church.', flag: 'post_seed_money'},
  {slug: "your-ushers-preach-before-your-pastor-does", title: "Your Ushers Preach Before Your Pastor Does", author: AUTHOR,
    excerpt: "The visitor hears a sermon at the gate before the Pastor speaks. What the Bible says about gatekeepers, and a practical guide for ushers from before service to after.", flag: 'post_seed_ushers'},
  {slug: "who-pastors-the-pastor", title: "Who Pastors the Pastor? Guarding the Shepherd’s Own Soul", author: AUTHOR,
    excerpt: "Your Pastor carries everyone’s burdens. Who carries his? What Scripture says about the shepherd’s own soul, and what every pastor and church can do about it.", flag: 'post_seed_pastor'},
  {slug: "soul-winning-is-not-only-the-evangelism-teams-job", title: "Soul Winning Is Not Only the Evangelism Team’s Job", author: AUTHOR,
    excerpt: "The apostles stayed in Jerusalem. Ordinary believers carried the gospel everywhere. Why every worker is a soul winner, and a simple way to share the gospel.", flag: 'post_seed_souls'},
  {slug: "offended-in-the-house", title: "Offended in the House: How Workers Lose Their Place", author: AUTHOR,
    excerpt: "Most workers who leave were hurt, not misled. Why offence is so dangerous, what Naaman teaches us, and six steps to take when you are offended in church.", flag: 'post_seed_offended'},
  {slug: "the-church-needs-elders-not-just-a-pastor", title: "The Church Needs Elders, Not Just a Pastor", author: AUTHOR,
    excerpt: "Paul ordained elders in every church. Moses had seventy. Why no pastor should carry a church alone, what elders do, and how to build a leadership team.", flag: 'post_seed_elders'},
  {slug: "serving-without-being-seen", title: "Serving Without Being Seen: The Reward of the Hidden Worker", author: AUTHOR,
    excerpt: "God set helps in the church. Phebe, Onesiphorus and the man with the pitcher show that hidden service is seen and rewarded by the Father.", flag: 'post_seed_helps'},
  {slug: "why-god-rejects-some-service", title: "Why God Rejects Some Service: Cain, Uzzah and Acceptable Work", author: AUTHOR,
    excerpt: "You can be busy in God’s house and still not please Him. What Cain, Uzzah, Nadab and Saul teach us about service God accepts.", flag: 'post_seed_rejects'},
  {slug: "find-your-place-every-member-a-worker", title: "Find Your Place: Every Member a Worker", author: AUTHOR,
    excerpt: "God set every member in the body. How to find where you fit in your church, and how leaders can help the people in the pews start serving.", flag: 'post_seed_place'},
  {slug: "lead-yourself-before-you-lead-others", title: "Lead Yourself Before You Lead Others", author: AUTHOR,
    excerpt: "The hardest person you will ever lead is yourself. Paul, Daniel and Samson on self-discipline, and the areas every leader must rule first.", flag: 'post_seed_selflead'},
  {slug: "the-leader-who-cant-control-his-mouth", title: "The Leader Who Can’t Control His Mouth", author: AUTHOR,
    excerpt: "Moses lost the promised land and Rehoboam lost a kingdom over their words. How leaders can speak in a way that builds people instead of driving them away.", flag: 'post_seed_mouth'},
  {slug: "nehemiahs-method-planning-gods-work-well", title: "Nehemiah’s Method: Planning God’s Work Well", author: AUTHOR,
    excerpt: "Nehemiah rebuilt the wall in fifty-two days. Eight lessons from his book, and a simple planning checklist for church events and projects.", flag: 'post_seed_nehemiah'},
  {slug: "what-happens-to-your-department-when-you-leave", title: "What Happens to Your Department When You Leave?", author: AUTHOR,
    excerpt: "If you left for a month, would your unit carry on? Lessons from Moses, Elijah and David on preparing the next leader before you need one.", flag: 'post_seed_succession'},
  {slug: "one-house-many-departments-one-vision", title: "One House, Many Departments, One Vision", author: AUTHOR,
    excerpt: "When the trumpeters and singers were as one, the glory came. How to stop departments drifting into rivalry and build one church with one vision.", flag: 'post_seed_onehouse'},
  {slug: "church-discipline-done-right", title: "Church Discipline Done Right: Firm, Fair and Restorative", author: AUTHOR,
    excerpt: "Ignoring sin is not love, and harshness is not holiness. What Scripture teaches about discipline, and a simple process that protects the church and restores people.", flag: 'post_seed_discipline'},
  {slug: "before-they-say-i-do", title: "Before They Say “I Do”: Why Every Church Needs Premarital Counselling", author: AUTHOR,
    excerpt: "Couples plan the wedding and forget the marriage. What the Bible says about building a home, what counselling should cover, and how to build a pathway.", flag: 'post_seed_premarital'},
  {slug: "qualities-of-a-faithful-church-worker", title: "12 Qualities of a Faithful Church Worker", author: AUTHOR,
    excerpt: "The apostles gave a standard for serving tables. Twelve qualities every church worker should grow in, from faithfulness to a servant's heart.", flag: 'post_seed_qualities'},
  {slug: "every-church-worker-must-know-the-bible", title: "Why Every Church Worker Must Know the Bible", author: AUTHOR,
    excerpt: "Two tentmakers taught an eloquent preacher. Why workers need the word, and a simple Bible reading plan for busy people who serve.", flag: 'post_seed_bible'},
  {slug: "the-church-media-team-is-a-pulpit-too", title: "The Church Media Team Is a Pulpit Too", author: AUTHOR,
    excerpt: "Your sound desk and live stream may reach more people than the pulpit. Guidelines for a media team that ministers, not only operates.", flag: 'post_seed_media'},
  {slug: "ministering-to-children-is-not-babysitting", title: "Ministering to Children Is Not Babysitting", author: AUTHOR,
    excerpt: "Jesus was much displeased when children were pushed aside. What good children's ministry looks like, including how to keep children safe.", flag: 'post_seed_children'},
  {slug: "a-code-of-conduct-for-church-workers", title: "A Code of Conduct for Church Workers", author: AUTHOR,
    excerpt: "Many church problems start with something nobody wrote down. What a workers' code of conduct should cover, and how to introduce it well.", flag: 'post_seed_conduct'},
  {slug: "how-to-train-church-workers", title: "How to Train Church Workers: A Practical Guide for Pastors", author: AUTHOR,
    excerpt: "Recruiting is not training. How Jesus trained the twelve and the seventy, and a simple method any pastor can use to train workers.", flag: 'post_seed_training'},
  {slug: "what-gets-counted-gets-cared-for", title: "What Gets Counted Gets Cared For", author: AUTHOR,
    excerpt: "God counted Israel by name. Seven things to measure in your church workforce, and how to start without complicated software.", flag: 'post_seed_counted'},
  {slug: "write-the-vision", title: "Write the Vision: Turning the Pastor's Burden into the Church's Direction", author: AUTHOR,
    excerpt: "A vision that only lives in the pastor's heart can't be followed. How Nehemiah shared his, and how to write and keep your church's vision alive.", flag: 'post_seed_vision'},
  {slug: "when-the-structure-is-the-problem", title: "When the Structure Is the Problem", author: AUTHOR,
    excerpt: "Moses was faithful and anointed, and it wasn't working. Signs your church has outgrown its structure, and how to diagnose and fix it.", flag: 'post_seed_structure'},
  {slug: "growing-without-breaking", title: "Growing Without Breaking: Scaling a Ministry Well", author: AUTHOR,
    excerpt: "Lengthen your cords, but strengthen your stakes. Why ministries break as they grow, and seven principles for growing well.", flag: 'post_seed_scaling'},
  {slug: "the-pastor-as-shepherd", title: "The Pastor as Shepherd", author: AUTHOR,
    excerpt: "The word pastor means shepherd. What Psalm 23, John 10 and Ezekiel 34 teach about knowing, feeding and protecting God's flock.", flag: 'post_seed_shepherd'},
  {slug: "how-to-prepare-a-sermon", title: "Preach the Word: How to Prepare a Sermon That Feeds the People", author: AUTHOR,
    excerpt: "They read distinctly and gave the sense. A ten-step way to prepare a sermon from the text, and the common mistakes to avoid.", flag: 'post_seed_sermon'},
  {slug: "the-ministry-of-visitation", title: "The Ministry of Visitation", author: AUTHOR,
    excerpt: "Many people leave a church because nobody noticed them when they were hurting. Who to visit, how to visit well, and how to build a care team.", flag: 'post_seed_visitation'},
  {slug: "order-in-worship", title: "Order in Worship: Let All Things Be Done Decently", author: AUTHOR,
    excerpt: "God is not the author of confusion. How David and Hezekiah ordered worship, and nine steps to bring order to your services without quenching the Spirit.", flag: 'post_seed_order'},
  {slug: "every-church-needs-records", title: "Every Church Needs Records", author: AUTHOR,
    excerpt: "The priests without a register couldn't serve. What records a church should keep, and simple principles for keeping them safe and honest.", flag: 'post_seed_records'},
  {slug: "planting-branches-without-losing-the-vision", title: "Planting Branches Without Losing the Vision", author: AUTHOR,
    excerpt: "Paul planted, returned and ordained elders. Why branches drift from the mother church, and how to plant branches that stay strong.", flag: 'post_seed_branches'},
  {slug: "your-church-needs-to-exist-on-paper-too", title: "Your Church Needs to Exist on Paper Too", author: AUTHOR,
    excerpt: "Strong in the Spirit, weak on paper. Ten questions every church leadership should answer about registration, property, trustees and succession.", flag: 'post_seed_paper'},
  {slug: "why-churches-stop-growing", title: "Why Churches Stop Growing: Seven Barriers", author: AUTHOR,
    excerpt: "God gives the increase, but we remove the stones. Seven common barriers that stall church growth, and how to find yours.", flag: 'post_seed_barriers'},
  {slug: "new-converts-need-more-than-an-altar-call", title: "New Converts Need More Than an Altar Call", author: AUTHOR,
    excerpt: "The altar is the door; discipleship is the house. An eight-step pathway that takes new believers from decision to disciple.", flag: 'post_seed_converts'},
  {slug: "god-wants-his-church-to-grow", title: "God Wants His Church to Grow", author: AUTHOR,
    excerpt: "The Lord added to the church daily. What the Bible says about church growth, the difference between healthy and unhealthy growth, and our part.", flag: 'post_seed_growth'},
  {slug: "late-again-punctuality-is-a-spiritual-matter", title: "Late Again: Why Punctuality Is a Spiritual Matter", author: AUTHOR,
    excerpt: "God is never late. What lateness says, what it does to the service, and how workers and department heads can keep time.", flag: 'post_seed_punctual'},
  {slug: "delegation-is-not-dumping", title: "Delegation Is Not Dumping: How Department Heads Share the Work", author: AUTHOR,
    excerpt: "Moses was wearing out until Jethro gave him a plan. How to delegate with clear results, real authority and follow-up.", flag: 'post_seed_delegation'},
  {slug: "right-people-in-the-right-places", title: "Put the Right People in the Right Places", author: AUTHOR,
    excerpt: "God called Bezaleel by name for the work. Four questions before you place a worker, and a simple placement process.", flag: 'post_seed_placement'},
  {slug: "the-first-ten-minutes-sunday-morning", title: "The First Ten Minutes: Getting Sunday Morning Right", author: AUTHOR,
    excerpt: "Visitors often decide before the sermon starts. Walk through a Sunday like a visitor, with a checklist for every frontline team.", flag: 'post_seed_sunday'},
  {slug: "invite-them-then-keep-them", title: "Invite Them, Then Keep Them", author: AUTHOR,
    excerpt: "Come and see. How to build a culture of invitation, then close the back door so the people you reach stay.", flag: 'post_seed_invite'},
  {slug: "the-choir-is-not-a-concert", title: "The Choir Is Not a Concert", author: AUTHOR,
    excerpt: "The glory came when the singers were as one. Signs a music team has become a performance, and what a ministering team looks like.", flag: 'post_seed_choir'},
  {slug: "a-praying-workforce", title: "A Praying Workforce: Why Prayer Is Part of the Job", author: AUTHOR,
    excerpt: "Prayer is not a department. It is the foundation of every department. How workers and teams can grow in prayer.", flag: 'post_seed_prayer'},
  {slug: "lead-with-a-cool-spirit", title: "Lead With a Cool Spirit: Managing Your Emotions in Ministry", author: AUTHOR,
    excerpt: "He that ruleth his spirit is better than he that taketh a city. Eight practical steps for leaders to manage anger, offence and fear.", flag: 'post_seed_emotions'},
  {slug: "church-events-that-dont-end-in-chaos", title: "Church Events That Don't End in Chaos", author: AUTHOR,
    excerpt: "Most church events fail because nobody planned. A twelve-step way to plan conferences and programmes that honour God.", flag: 'post_seed_events'},
  {slug: "your-department-needs-a-budget", title: "Your Department Needs a Budget", author: AUTHOR,
    excerpt: "Count the cost before you build. Why every department needs a budget, how to build one, and rules for handling the money.", flag: 'post_seed_budget'},
  {slug: "church-culture-this-is-how-we-do-things-here", title: "Church Culture: “This Is How We Do Things Here”", author: AUTHOR,
    excerpt: "Every church has a culture, chosen or not. What the first church was like, how leaders build culture, and how to stop departments drifting apart.", flag: 'post_seed_culture'},
  {slug: "when-crisis-hits-the-church", title: "When Crisis Hits the Church", author: AUTHOR,
    excerpt: "When Peter was in prison, the church prayed without ceasing. Ten principles for leading through a crisis, and how workers should behave.", flag: 'post_seed_crisis'},
  {slug: "called-not-just-gifted", title: "Called, Not Just Gifted: Ordination and the Pastor's Calling", author: AUTHOR,
    excerpt: "Lay hands suddenly on no man. Signs of a genuine call, warning signs, and a healthy process for setting leaders apart.", flag: 'post_seed_ordination'},
  {slug: "the-pastors-home-comes-first", title: "The Pastor's Home Comes First", author: AUTHOR,
    excerpt: "If a man know not how to rule his own house, how shall he take care of the church? Practical steps for the pastor's marriage and children.", flag: 'post_seed_pastorhome'},
  {slug: "leading-change-without-dividing-the-church", title: "Leading Change Without Dividing the Church", author: AUTHOR,
    excerpt: "Acts 15 could have split the church. It ended in rejoicing. Ten steps for leading change without losing your people.", flag: 'post_seed_change'},
  {slug: "your-labour-is-not-in-vain", title: "Your Labour Is Not in Vain", author: AUTHOR,
    excerpt: "God is not unrighteous to forget your work. Why faithful service is never wasted, and how to keep going when nobody notices.", flag: 'post_seed_labour'},
  {slug: "the-ministry-of-helps", title: "The Ministry of Helps", author: AUTHOR,
    excerpt: "God set helps in the church. How helpers freed the apostles, held up Moses' hands, and why the church grows when they are released.", flag: 'post_seed_helpsministry'},
  {slug: "learn-ministry-by-doing-it", title: "Learn Ministry by Doing It", author: AUTHOR,
    excerpt: "Jesus taught, sent, heard the report and corrected. Why workers must serve, not only study, and what a good practicum looks like.", flag: 'post_seed_practicum'},
  {slug: "difficult-people-in-your-department", title: "Difficult People in Your Department", author: AUTHOR,
    excerpt: "The complainer, the proud, the power seeker. How to lead difficult personalities with gentleness, patience and Matthew 18.", flag: 'post_seed_difficult'},
  {slug: "loyal-without-flattery", title: "Loyal Without Flattery", author: AUTHOR,
    excerpt: "Faithful are the wounds of a friend. What real loyalty to your pastor looks like, how disloyalty starts, and how to disagree loyally.", flag: 'post_seed_loyal'},
  {slug: "say-it-so-they-understand", title: "Say It So They Understand", author: AUTHOR,
    excerpt: "If the trumpet gives an uncertain sound, who will prepare? Clear communication habits for church leaders.", flag: 'post_seed_communicate'},
  {slug: "making-disciples-not-just-members", title: "Making Disciples, Not Just Members", author: AUTHOR,
    excerpt: "Jesus told us to make disciples. How to build a pathway from first visit to serving worker, and how to measure church health.", flag: 'post_seed_disciples'},
  {slug: "small-groups-hold-a-growing-church-together", title: "Small Groups Hold a Growing Church Together", author: AUTHOR,
    excerpt: "The early church met in the temple and from house to house. Why a growing church needs small groups, and how to start them well.", flag: 'post_seed_smallgroups'},
  {slug: "the-pastor-cannot-do-it-alone", title: "The Pastor Cannot Do It Alone", author: AUTHOR,
    excerpt: "Moses said, I am not able to bear all this people alone. How to build a pastoral team that carries the burden with you.", flag: 'post_seed_team'},
  {slug: "the-labourer-is-worthy-of-his-hire", title: "The Labourer Is Worthy of His Hire", author: AUTHOR,
    excerpt: "How a church pays its staff says a lot about its integrity. Paying on time, in writing and with records.", flag: 'post_seed_hire'},
  {slug: "two-signatures-guarding-the-church-treasury", title: "Two Signatures: Guarding the Church Treasury", author: AUTHOR,
    excerpt: "Even Jesus' treasurer stole. Biblical and practical controls for counting, banking and spending church money.", flag: 'post_seed_treasury'},
  {slug: "build-a-church-that-outlives-you", title: "Build a Church That Outlives You", author: AUTHOR,
    excerpt: "After Joshua died, a generation arose that knew not the Lord. How to prepare your church for the day you leave.", flag: 'post_seed_legacy'},
  {slug: "audit-your-church-before-trouble-does", title: "Audit Your Church Before Trouble Does", author: AUTHOR,
    excerpt: "Jesus examined the seven churches. What to check in your church, and how to turn an honest audit into a plan.", flag: 'post_seed_audit'},
  {slug: "win-your-own-house-first", title: "Win Your Own House First", author: AUTHOR,
    excerpt: "Andrew first found his own brother. Personal soul winning starts with your family, friends and neighbours.", flag: 'post_seed_house'},
  {slug: "rest-is-not-rebellion", title: "Rest Is Not Rebellion", author: AUTHOR,
    excerpt: "Jesus told His disciples to rest a while. Signs you need rest, and practical rest for pastors.", flag: 'post_seed_rest'},
  {slug: "counselling-church-members-with-wisdom", title: "Counselling Church Members With Wisdom", author: AUTHOR,
    excerpt: "Listen before you answer. How to counsel with wisdom, keep confidences, know when to refer and keep safe boundaries.", flag: 'post_seed_counsel'},
  {slug: "hospitality-is-a-ministry", title: "Hospitality Is a Ministry", author: AUTHOR,
    excerpt: "Abraham ran to meet his guests. What a church hospitality team does, and how to plan it properly.", flag: 'post_seed_hospitality'},
  {slug: "marriages-need-care-after-the-wedding", title: "Marriages Need Care After the Wedding", author: AUTHOR,
    excerpt: "A wedding lasts a day. A marriage lasts a lifetime. The little foxes, and what the church can do for married couples.", flag: 'post_seed_marriage'},
  {slug: "how-we-behave-in-the-house-of-god", title: "How We Behave in the House of God", author: AUTHOR,
    excerpt: "Paul wrote so we would know how to behave in the house of God. Simple standards for members, and why workers set the example.", flag: 'post_seed_behave'},
  {slug: "young-people-are-workers-now", title: "Young People Are Workers Now", author: AUTHOR,
    excerpt: "Samuel ministered as a child. Why young people should serve today, not only tomorrow, and how to train them well.", flag: 'post_seed_youth'},
  {slug: "filled-with-the-spirit-for-practical-work", title: "Filled With the Spirit for Practical Work: What Bezaleel Teaches Church Workers", author: AUTHOR,
    excerpt: "The first man the Bible calls filled with the Spirit of God was a craftsman. Why ushers, cleaners and technicians need the Holy Spirit too.", flag: 'post_seed_filled_with_the_spirit_for_practical_wor'},
  {slug: "the-anointing-on-practical-service", title: "The Anointing on Practical Service", author: AUTHOR,
    excerpt: "The apostles chose men full of the Holy Ghost to serve tables. Why practical service in the church needs the anointing, and how workers carry it.", flag: 'post_seed_the_anointing_on_practical_service'},
  {slug: "spiritual-warfare-for-church-workers", title: "Standing Guard: Spiritual Warfare for Church Workers", author: AUTHOR,
    excerpt: "The enemy sows while men sleep. How church workers watch and pray over services, programmes and departments, like Nehemiah's builders.", flag: 'post_seed_spiritual_warfare_for_church_workers'},
  {slug: "discernment-in-church-services", title: "Discernment in Church Services: What Workers Should Do When Something Feels Wrong", author: AUTHOR,
    excerpt: "How ushers, technicians and altar workers grow in discernment, test what they see, and report it in order instead of acting alone.", flag: 'post_seed_discernment_in_church_services'},
  {slug: "how-to-pray-for-your-church-department", title: "How to Pray for Your Church Department", author: AUTHOR,
    excerpt: "Samuel called it a sin to stop praying for his people. A simple prayer plan every head of department can keep.", flag: 'post_seed_how_to_pray_for_your_church_department'},
  {slug: "loyal-is-not-enough-grow-your-capacity", title: "Loyal Is Not Enough: Church Workers Must Grow in Capacity", author: AUTHOR,
    excerpt: "A loyal worker can still be unable to carry what a growing church needs. How church workers grow in capacity, and how Pastors can help.", flag: 'post_seed_loyal_is_not_enough_grow_your_capacity'},
  {slug: "initiative-for-church-workers", title: "Don't Wait to Be Told: Initiative for Church Workers", author: AUTHOR,
    excerpt: "Go to the ant. How church workers see what needs doing and act, without going ahead of their leaders.", flag: 'post_seed_initiative_for_church_workers'},
  {slug: "self-evaluation-for-church-workers", title: "Measure Your Own Work: A Self-Evaluation for Church Workers", author: AUTHOR,
    excerpt: "Let every man prove his own work. A simple scorecard church workers can use every three months to see where they are growing.", flag: 'post_seed_self_evaluation_for_church_workers'},
  {slug: "when-the-church-grows-past-you", title: "When the Church Grows Past You", author: AUTHOR,
    excerpt: "Your church has grown and someone new leads the team you started. Three godly paths forward: retrain, serve a new leader, or move lanes.", flag: 'post_seed_when_the_church_grows_past_you'},
  {slug: "run-with-the-vision-of-your-local-church", title: "Run With the Vision of Your Local Church", author: AUTHOR,
    excerpt: "Write the vision, that he may run that readeth it. Why church workers must know their church's vision and mandate, and how to run with it.", flag: 'post_seed_run_with_the_vision_of_your_local_church'},
  {slug: "how-to-study-the-bible-as-a-church-worker", title: "How to Study the Bible as a Church Worker", author: AUTHOR,
    excerpt: "A simple Bible study method for busy church workers: observe, interpret, apply and pray, with a journal to keep you going.", flag: 'post_seed_how_to_study_the_bible_as_a_church_worke'},
  {slug: "giving-is-part-of-serving", title: "Giving Is Part of Serving: Church Workers and Stewardship", author: AUTHOR,
    excerpt: "Some workers say their time is their giving. What the Bible teaches about workers, tithes, offerings and giving that costs something.", flag: 'post_seed_giving_is_part_of_serving'},
  {slug: "character-flaws-that-sabotage-the-anointing", title: "Character Flaws That Sabotage the Anointing", author: AUTHOR,
    excerpt: "Samson and Saul were gifted and anointed, but their weaknesses won. Common flaws that destroy church workers, and how to deal with them.", flag: 'post_seed_character_flaws_that_sabotage_the_anoint'},
  {slug: "catch-the-grace-of-the-house", title: "Catch the Grace of the House", author: AUTHOR,
    excerpt: "Elisha poured water on Elijah's hands and caught a double portion. How church workers catch the grace on their local church and Pastor.", flag: 'post_seed_catch_the_grace_of_the_house'},
  {slug: "why-intensive-church-worker-training-works", title: "Why Intensive Church Worker Training Works", author: AUTHOR,
    excerpt: "Why our church worker training programmes run for 21 focused days, and how to prepare to study every day of your intake.", flag: 'post_seed_why_intensive_church_worker_training_wor'}];
const postFile = slug => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'posts', slug + '.md');
export function ensureFirstPost() {
  updateFirstPost();
  if (process.env.SEED_SAMPLE === '1') return;
  for (const x of SEEDS) {
    if (setting(x.flag, '') === '1') continue;
    const f = postFile(x.slug);
    if (!get('SELECT id FROM posts WHERE slug=?', x.slug) && fs.existsSync(f)) {
      // a draft waits for the admin to publish it, so nothing is emailed to subscribers until they choose
      const draft = x.status === 'draft';
      run(`INSERT INTO posts(title,slug,excerpt,body,status,author,published_at) VALUES(?,?,?,?,?,?,${draft ? 'NULL' : 'CURRENT_TIMESTAMP'})`, x.title, x.slug, x.excerpt, fs.readFileSync(f, 'utf8').trim(), draft ? 'draft' : 'published', x.author);
      if (!draft) announce(['/blog/' + x.slug, '/blog']);
    }
    setSetting(x.flag, '1'); bust();
  }
}
// earlier versions of seeded articles: a copy still in one of these words is brought up to date; a copy the admin edited is left alone
const OLD = {
  // these named the old CWS 113 Church Order and Attendance Discipline, now CWS 115
  'how-we-behave-in-the-house-of-god': ['a93d81819df30c04b8dcea633b2f42d161053b029aaa070c34a5ee7f122f8483'],
  'is-church-attendance-compulsory': ['0fa1f64f5e38be5922a7f426b89370dbb9a31c12c94801cb9521cbb3076cc110'],
  'late-again-punctuality-is-a-spiritual-matter': ['0f281a8924b5b8598bfb2d5290ca890d449ed325a29fdf38a68fb1358df237f8'],
  // these named the first CMO courses by their old titles (before CWS 111 and CWS 112 were rewritten in December 2026)
  'young-people-are-workers-now': ['0eecff150b2947c609a93b70f9014da276397140520977d54ee8e778aa04628c'],
  'qualities-of-a-faithful-church-worker': ['a1994e998408b11bb350f97d05c29f6581483e7818fd29aa68d87da49f4baab7'],
  'why-god-rejects-some-service': ['94a9ad5b2653b7adeb09b47d086d7c24fd923cabee9c944d2fac7861a4fdaf26'],
  'your-labour-is-not-in-vain': ['c1f64dcf23e0dcd0da70100d4f9d5e2336a19ecb967423fa4a85519a14ec8f71'],
  'offended-in-the-house': ['233b0f5c371a9ede6e18d55df951f5b34b5efd2af7bfa7893bacab88a46ec22c'],
  'from-volunteer-to-faithful-servant': ['f7ff01ce9ba252da84f657d4da657e5e960a62c0708b6b83d99a15723ea6b003', 'bca1ef664be19102662d565caffa9eddaeeeb9703ac4f92801d260827a8381b7'],
  [FIRST.slug]: ['37c52ef631a90ff3896e4a7bda0b4d719e31107bf82f791f7e4f569f44faf70a'],
  // Know Your Church and Pastor before each part ended with the Academy advert, then before parts 2 to 7 had their own intro
  'know-your-church-and-pastor-1-doctrines': ['74bfd7719dbbd76d1e6ebe0629f2f9d0194d2228c569d9207d2ce2503d40f6d2'],
  'know-your-church-and-pastor-2-traditions': ['b5f25b849472074df73eec708845055faba9f6cff613873cff426e4819bf2615', '12b92ac3a5b08aa3d00783affdb07b67469b90b90b5f2fb70a4feb7df0a64748'],
  'know-your-church-and-pastor-3-ways': ['f8da5b7af1c0a02260cdbf310dd661ae8e4f157ead0c08647ad63648e1ec5db4', '72c4444589e48a6f14cd072285f451a177c88415b102efff23bad1353801c673'],
  'know-your-church-and-pastor-4-commandments': ['6193d27043c673423558e4f37ecf34d3834852bb6c571408d450190bace3ed4e', '9fa87eb9f36062cba6288bdce8a7868be2e3048877ae6433ec219db61abcf37b'],
  'know-your-church-and-pastor-5-judgments': ['cdb8157c295c68006be5a38481ade0dbaca0bd02d930a4b22aa819c017b6590e', 'd13305e241510283c4e4bf84c4beadec3d5e5ba91a3fb092d1442dedf2ed3633'],
  'know-your-church-and-pastor-6-steps': ['0d1e1ee7ae394701f8a5280600fcedf60b5bd781148a30798fc7a94549dba636', '2f3638d841da2060a3622d1ab62e7c8e329788ce124a3fb571c2a4e8a045cd7d'],
  'know-your-church-and-pastor-7-rules': ['db59e2334059fde38649a03e0ee21145caa37a71f1a96a40f8e448b59e935a89', '8422c29a82c4416333667ec89b5646a0650bc456adf0d5a81e39b0d8642ea981'],
};
export function updateFirstPost() {
  if (process.env.SEED_SAMPLE === '1') return;
  for (const [slug, hashes] of Object.entries(OLD)) {
    const x = get('SELECT id,body FROM posts WHERE slug=?', slug), f = postFile(slug);
    if (!x || !fs.existsSync(f) || !hashes.includes(crypto.createHash('sha256').update(String(x.body)).digest('hex'))) continue;
    run('UPDATE posts SET body=?,updated=CURRENT_TIMESTAMP WHERE id=?', fs.readFileSync(f, 'utf8').trim(), x.id); bust();
  }
  addSeriesAdvert();
}
// A part of Know Your Church and Pastor that was edited before the advert arrived keeps its edits: only its old closing line
// is swapped for the advert from the file. Runs once, so an admin who later removes the advert does not get it back.
function addSeriesAdvert() {
  if (setting('kycp_advert_v1', '') === '1') return;
  for (const x of all("SELECT id,slug,body FROM posts WHERE slug LIKE 'know-your-church-and-pastor-%'")) {
    const f = postFile(x.slug), body = String(x.body);
    if (!fs.existsSync(f) || body.includes('## Raise Workers Who Know Their Pastor')) continue;
    const ad = /\n## Raise Workers Who Know Their Pastor[\s\S]*?\[Apply for admission\]\(\/#apply\)/.exec(fs.readFileSync(f, 'utf8'));
    const end = /\r?\n\*Pastor, share this (?:series )?with your workers\.[^\n]*\*[ \t]*(?=\r?\n|$)/;
    if (ad && end.test(body)) { run('UPDATE posts SET body=?,updated=CURRENT_TIMESTAMP WHERE id=?', body.replace(end, () => ad[0]), x.id); bust(); }
  }
  setSetting('kycp_advert_v1', '1');
}

export default function (r) {
  // ---- readers ----
  r('GET', 'posts', null, c => {
    const page = Math.max(0, Math.min(500, Number(c.q.page) || 0));
    return cached('posts:' + page, 30000, () => {
      const l = all(`${LIST} ORDER BY published_at DESC,id DESC LIMIT ? OFFSET ?`, PER + 1, page * PER);
      return {posts: l.slice(0, PER).map(card), more: l.length > PER};
    });
  });
  r('GET', 'posts/:s', null, c => {
    const k = c.p[0], x = /^\d+$/.test(k) ? get(`${LIST} AND id=?`, Number(k)) : get(`${LIST} AND slug=?`, k);
    if (!x) bad('This post is not available', 404);
    const more = all(`${LIST} AND id<>? ORDER BY published_at DESC,id DESC LIMIT 3`, x.id).map(card);
    return {...card(x), body: x.body, more};
  });
  r('GET', 'authors/:s', null, c => { const a = authorOf(slugify(c.p[0])); if (!a) bad('This author has no articles yet', 404); return {...a, posts: a.posts.map(card)}; });
  r('GET', 'blog/cover/:id', null, c => serve((get("SELECT cover FROM posts WHERE id=? AND status='published'", Number(c.p[0])) || {}).cover));
  r('GET', 'blog/img/:s', null, c => { if (!/^img-[a-z0-9]+\.(png|jpg)$/.test(c.p[0])) bad('Not found', 404); return serve(c.p[0]); });

  // ---- the writer (admin) ----
  r('POST', 'subscribe', null, c => {
    throttle('sub:' + c.ip, 20, 3600e3); botCheck(c);
    const email = v(c.b.email, 200).toLowerCase(); if (!isEmail(email)) bad('Enter a valid email address');
    throttle('sube:' + email, 5, 3600e3);
    const x = get('SELECT * FROM subscribers WHERE email=?', email);
    if (x && x.confirmed_at && !x.stopped_at) return {ok: true, message: 'You are already signed up. New articles will come to your email.'};
    const t = x ? x.token : rid(16);
    if (x) run('UPDATE subscribers SET confirmed_at=NULL,stopped_at=NULL WHERE id=?', x.id); else run('INSERT INTO subscribers(email,token) VALUES(?,?)', email, t);
    if (mailOk(email)) notify({email, name: ''}, 'Please confirm: new articles by email', 'Someone, we hope you, asked to get new articles from the Church Workers Academy blog at this address. They are practical, biblical articles for people who serve the local Church.\n\nPress the button to confirm. If it was not you, ignore this email and you will not hear from us.', {text: 'Yes, send me new articles', url: subLink('confirm', t)});
    return {ok: true, message: 'Almost done. Check your email and press the button to confirm.'};
  });
  r('GET', 'admin/subscribers', ADMIN, () => get("SELECT SUM(confirmed_at IS NOT NULL AND stopped_at IS NULL) AS active,SUM(confirmed_at IS NULL AND stopped_at IS NULL) AS waiting,SUM(stopped_at IS NOT NULL) AS stopped FROM subscribers"));
  r('GET', 'admin/subscribers/csv', ADMIN, () => new Raw({type: 'text/csv; charset=utf-8', headers: {'Content-Disposition': 'attachment; filename="blog-subscribers.csv"'},
    body: toCsv(['email', 'signed up', 'confirmed'], all('SELECT email,created,confirmed_at FROM subscribers WHERE confirmed_at IS NOT NULL AND stopped_at IS NULL ORDER BY id').map(x => Object.values(x)))}));
  r('GET', 'admin/posts', ADMIN, () => all('SELECT id,slug,title,status,author,cover,published_at,created,updated FROM posts ORDER BY COALESCE(published_at,created) DESC,id DESC'));
  r('GET', 'admin/posts/:id', ADMIN, c => { const x = post(c); return {...x, cover: x.cover ? `/api/admin/posts/${x.id}/cover?v=${encodeURIComponent(x.cover)}` : ''}; });
  r('GET', 'admin/posts/:id/cover', ADMIN, c => serve(post(c).cover));
  const save = (c, x) => {
    const b = c.b, title = v(b.title, 160), body = v(b.body, 60000), status = b.status === 'draft' ? 'draft' : 'published';
    if (title.length < 2) bad('Give the post a title'); if (status === 'published' && body.length < 2) bad('Write the post before publishing it');
    const slug = uniqueSlug(v(b.slug, 80) || title, x && x.id), excerpt = v(b.excerpt, 300), author = v(b.author, 100) || AUTHOR;
    if (x) {
      const pub = status === 'published' && !x.published_at ? new Date().toISOString().slice(0, 19).replace('T', ' ') : x.published_at;
      run('UPDATE posts SET title=?,slug=?,excerpt=?,body=?,status=?,author=?,published_at=?,updated=CURRENT_TIMESTAMP WHERE id=?', title, slug, excerpt, body, status, author, pub, x.id);
      audit(c.u.id, 'post-edit', 'post:' + x.id, title); bust();
      if (status === 'published' || x.status === 'published') announce(['/blog/' + slug, '/blog', ...(x.slug !== slug && x.status === 'published' ? ['/blog/' + x.slug] : [])]);
      return {id: x.id, slug, status};
    }
    const id = Number(run(`INSERT INTO posts(title,slug,excerpt,body,status,author,published_at) VALUES(?,?,?,?,?,?,${status === 'published' ? 'CURRENT_TIMESTAMP' : 'NULL'})`, title, slug, excerpt, body, status, author).lastInsertRowid);
    audit(c.u.id, 'post-new', 'post:' + id, title); bust(); if (status === 'published') announce(['/blog/' + slug, '/blog']); return {id, slug, status};
  };
  r('POST', 'admin/posts', ADMIN, c => save(c, null));
  // authors' bios
  r('GET', 'admin/authors', ADMIN, () => {
    const rows = new Map(all('SELECT * FROM authors').map(x => [x.slug, x])), names = new Map(all('SELECT DISTINCT author FROM posts').map(x => [slugify(x.author || AUTHOR), x.author || AUTHOR]));
    if (!names.size) names.set(slugify(AUTHOR), AUTHOR);
    return [...names].map(([slug, name]) => ({slug, name, role: (rows.get(slug) || {}).role || '', bio: (rows.get(slug) || {}).bio || ''}));
  });
  r('PUT', 'admin/authors/:s', ADMIN, c => {
    const slug = slugify(c.p[0]), name = v(c.b.name, 100); if (!slug || !name) bad('Name the author');
    run(`INSERT INTO authors(slug,name,role,bio,updated) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,role=excluded.role,bio=excluded.bio,updated=CURRENT_TIMESTAMP`, slug, name, v(c.b.role, 120), v(c.b.bio, 4000));
    audit(c.u.id, 'author-bio', 'author:' + slug); bust(); announce(['/blog/author/' + slug]); return {ok: true};
  });
  r('PUT', 'admin/posts/:id', ADMIN, c => save(c, post(c)));
  r('DELETE', 'admin/posts/:id', ADMIN, c => {
    const x = post(c); if (x.cover) fs.unlink(path.join(DIR, path.basename(x.cover)), () => {});
    run('DELETE FROM posts WHERE id=?', x.id); audit(c.u.id, 'post-delete', 'post:' + x.id, x.title); bust(); if (x.status === 'published') announce(['/blog/' + x.slug, '/blog']); return {deleted: true};
  });
  r('PUT', 'admin/posts/:id/cover', ADMIN, async c => {
    const x = post(c), name = await saveImage(c.req, 'cover' + x.id);
    if (x.cover) fs.unlink(path.join(DIR, path.basename(x.cover)), () => {});
    run('UPDATE posts SET cover=? WHERE id=?', name, x.id); bust(); return {ok: true};
  }, {raw: true});
  r('DELETE', 'admin/posts/:id/cover', ADMIN, c => {
    const x = post(c); if (x.cover) fs.unlink(path.join(DIR, path.basename(x.cover)), () => {});
    run("UPDATE posts SET cover='' WHERE id=?", x.id); bust(); return {ok: true};
  });
  // a picture to place inside the text of a post
  r('PUT', 'admin/blog/images', ADMIN, async c => ({url: '/api/blog/img/' + await saveImage(c.req, 'img')}), {raw: true});
}
