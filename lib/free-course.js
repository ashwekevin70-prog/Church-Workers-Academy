// A free course for the public. It has no written assignments: each course ends with a digital exam that the system
// marks and grades automatically, and the certificate is a certificate of attendance.
// Only the admin or director can edit these exams (Admin > Exams).

// q(question, correct answer, wrong answers..., position of the correct answer among the choices)
const q = (text, right, wrong, at) => { const o = wrong.slice(); o.splice(at, 0, right); return {q: text, options: o, answer: right}; };

// ch(...) is a multiple-choice checkpoint; short(...) asks for a short answer in the student's own words (any answer counts)
const ch = (text, right, wrong, at) => { const o = wrong.slice(); o.splice(at, 0, right); return {kind: 'choice', q: text, options: o, answer: at}; };
const short = text => ({kind: 'short', q: text, options: [], answer: -1});

export const FREE_COURSE = {
  level: 'free',
  title: 'Introduction to Serving in the Local Church',
  duration: '3 short courses, free for everyone',
  about: 'A free introduction for anyone who serves, or wants to serve, in a local church. Three short courses on why we serve, the character of a faithful worker, and working as a team. There are no written assignments. Each course ends with a short digital exam, marked and graded automatically. When you finish you receive a certificate of attendance.',
  modules: [
    {
      title: 'FREE 101 Why God Calls Ordinary People to Serve',
      // checkpoints shown at the end of the handout (learning checks): ch(question, right answer, wrong answers, position) or short(question)
      checkpoints: [
        ch('Ada is asked to arrange chairs before service. It is a small task and nobody will notice. What does this lesson teach her to do?', 'Do it faithfully, because she serves where she is placed', ['Refuse and wait for a bigger role', 'Do it only when the pastor is watching'], 0),
        ch('The lesson says some parts of the body look weak. What does it say about them?', 'They are often the parts we cannot do without', ['They are not really needed', 'They should give way to the stronger parts'], 2),
        short('In one or two sentences, write why you want to serve in your church.')
      ],
      notes: `## Why God calls ordinary people to serve
Serving in church is not a performance. It is a response to what God has already done for us. Jesus said the Son of Man came "not to be served, but to serve, and to give his life as a ransom for many" (Mark 10:45). When we serve, we follow his example.

Paul tells us we are God's workmanship, "created in Christ Jesus for good works, which God prepared beforehand" (Ephesians 2:10). Good works do not earn our salvation. They are the result of it.

In 1 Corinthians 12 the church is described as one body with many parts. No part can say to another, "I have no need of you." Every member has something to contribute, and the parts that look weakest are often the ones we cannot do without.

Three starting points for every worker:
1. Serve out of gratitude, not to impress anyone.
2. Serve where you are placed, and be faithful in small tasks.
3. Serve as part of a body, never alone.`,
      quiz: [
        q('According to Mark 10:45, why did the Son of Man come?', 'To serve and to give his life as a ransom for many', ['To be served and honoured', 'To judge the world', 'To build a large church'], 1),
        q('Serving in church is best described as:', 'A response to what God has already done for us', ['A way to earn salvation', 'A performance for other people', 'A task only for leaders'], 0),
        q('Ephesians 2:10 says we are created in Christ Jesus for:', 'Good works', ['Comfort and ease', 'Public recognition', 'Private study only'], 2),
        q('Do good works earn our salvation?', 'No, they are the result of it', ['Yes, they earn it', 'Only the big ones do', 'Only if a pastor sees them'], 3),
        q('In 1 Corinthians 12 the church is compared to:', 'One body with many parts', ['A business with owners', 'A school with students only', 'A building with one pillar'], 1),
        q('Which statement agrees with the lesson?', 'Every member has something to contribute', ['Only trained people are needed', 'Weaker parts are never needed', 'Leaders do everything'], 0),
        q('Where should a worker begin serving from?', 'Gratitude, not a wish to impress', ['A wish to be noticed', 'A fear of being replaced', 'A desire for payment'], 2),
        q('Where should a worker serve?', 'Where they are placed, faithful in small tasks', ['Only in the most visible roles', 'Only where they choose', 'Only when asked twice'], 0),
        q('How should a worker serve?', 'As part of a body, never alone', ['Alone, to avoid conflict', 'Only with close friends', 'Only under supervision'], 3),
        q('Ephesians 2:10 says God prepared our good works:', 'Beforehand', ['After we finished', 'Only when we asked', 'By accident'], 1)
      ]
    },
    {
      title: 'FREE 102 Faithfulness and Character',
      checkpoints: [
        ch('You promised to help at the 7am service, but you feel tired. Which mark of a faithful worker does this test?', 'Punctuality: keep your commitments', ['Confidentiality', 'Purity'], 1),
        ch('While counting the offering, you find money that was not recorded. What does honesty ask you to do?', 'Record it and hand it in openly', ['Keep it, since no one knows', 'Leave it for someone else to find'], 0),
        short('Which of the five marks (punctuality, honesty, confidentiality, teachability, purity) do you most need to grow in? Write one step you will take this week.')
      ],
      notes: `## Faithfulness and character
Gifts open doors, but character keeps them open. Paul writes that "it is required of stewards that they be found faithful" (1 Corinthians 4:2). A steward looks after something that belongs to someone else. A church worker looks after people and resources that belong to God.

Jesus said, "Whoever can be trusted with very little can also be trusted with much" (Luke 16:10). Reliability in small things is the training ground for bigger responsibility.

Practical marks of a faithful worker:
- Punctuality: arrive before the people you serve, and keep your commitments.
- Honesty: handle money and records openly, and never take what is not yours.
- Confidentiality: what members share with you in trust stays with you.
- Teachability: receive correction with humility, and ask questions.
- Purity: guard your words, your relationships and your example.

A worker with great talent but poor character will eventually hurt the church. A worker with ordinary talent and strong character will bless it for years.`,
      quiz: [
        q('1 Corinthians 4:2 says stewards must be found:', 'Faithful', ['Famous', 'Wealthy', 'Fearless'], 2),
        q('A steward looks after:', 'Something that belongs to someone else', ['Only what he owns', 'Only money', 'Only buildings'], 0),
        q('Luke 16:10 teaches that whoever can be trusted with very little:', 'Can also be trusted with much', ['Should be given less', 'Will always need supervision', 'Should wait many years'], 1),
        q('Which keeps doors open longer than gifts?', 'Character', ['Appearance', 'Popularity', 'Position'], 0),
        q('Punctuality means:', 'Arriving before the people you serve and keeping commitments', ['Arriving when the programme starts', 'Arriving only for important events', 'Arriving after the leaders'], 3),
        q('How should money and records be handled?', 'Openly and honestly', ['Privately, by one person', 'Quickly, without records', 'Loosely, to save time'], 2),
        q('What should you do with what a member shares with you in trust?', 'Keep it confidential', ['Share it as a prayer request', 'Tell your close friends', 'Post about it carefully'], 1),
        q('When you are corrected, a faithful worker responds with:', 'Humility and a willingness to learn', ['Defence and excuses', 'Silence and resentment', 'Complaints to others'], 0),
        q('Purity includes guarding:', 'Your words, your relationships and your example', ['Only your public speech', 'Only your online posts', 'Only your appearance'], 1),
        q('A worker with great talent but poor character will eventually:', 'Hurt the church', ['Always bless the church', 'Never be noticed', 'Become the best leader'], 2)
      ]
    },
    {
      title: 'FREE 103 Working Together as a Team',
      checkpoints: [
        ch('A member of your team offends you during service. What should you do first?', 'Talk to them privately, between the two of you', ['Tell the rest of the team', 'Say nothing and stop coming'], 2),
        ch('Your team served well, and the pastor thanks only you. What does shared credit look like?', 'Thank him, then point to the whole team', ['Accept all the praise yourself', 'Say the others did nothing'], 0),
        short('Name one way you can support a teammate who is struggling this month.')
      ],
      notes: `## Working together as a team
No one serves alone. Ecclesiastes 4:9 says, "Two are better than one, because they have a good return for their labour." Philippians 2:3-4 teaches us to do nothing from selfish ambition, but in humility to count others more significant than ourselves, and to look to the interests of others.

A healthy team has these habits:
1. Clear communication: share information early, and never assume.
2. Honour for leaders: respect the order God has set, and pray for those who lead.
3. Mutual support: cover for a teammate who is struggling.
4. Gracious conflict: Jesus taught that if someone sins against you, you should go and tell them their fault privately, between the two of you (Matthew 18:15).
5. Shared credit: celebrate the team, not just yourself.

Remember that ministry is about people. Tasks matter only because people matter. Serve every person as someone Christ died for.`,
      quiz: [
        q('Ecclesiastes 4:9 says:', 'Two are better than one', ['One is stronger than two', 'Three are too many', 'Teams slow down work'], 0),
        q('Philippians 2:3-4 teaches us to count others as:', 'More significant than ourselves', ['Less important than ourselves', 'Equal competitors', 'Unimportant'], 2),
        q('What is the first habit of a healthy team in this lesson?', 'Clear communication', ['Silent obedience', 'Strong competition', 'Private agendas'], 1),
        q('What should you do with important information?', 'Share it early and never assume', ['Keep it until asked', 'Tell only your friends', 'Wait for the last day'], 3),
        q('Matthew 18:15 says to go first:', 'To the person privately, between the two of you', ['To the whole church', 'To social media', 'To the pastor in public'], 0),
        q('Honouring leaders includes:', 'Respecting the order God has set and praying for them', ['Agreeing with every decision', 'Avoiding all feedback', 'Competing with them'], 1),
        q('If a teammate is struggling, you should:', 'Support them and cover where you can', ['Leave them alone', 'Report them at once', 'Take over their role'], 2),
        q('Shared credit means:', 'Celebrating the team, not just yourself', ['Taking the credit for the leader', 'Never being thanked', 'Hiding mistakes'], 0),
        q('Why do tasks matter in ministry?', 'Because people matter', ['Because schedules matter most', 'Because leaders say so', 'Because tasks are never finished'], 1),
        q('Every person should be served as:', 'Someone Christ died for', ['A customer to satisfy', 'A problem to solve', 'A number on a list'], 3)
      ]
    }
  ]
};
