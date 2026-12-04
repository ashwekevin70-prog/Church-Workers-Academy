// Academic organisation: faculty > department > programme. The Academy is self-paced: there are no semesters, sessions,
// registration periods or results-publication dates. Students are registered for all the courses of their programme and see
// their results straight after each exam.
import {get, all, run} from './db.js';

// The default structure: one faculty and three departments (the tracks), so nothing is empty on a new or an existing school.
// Administrators can rename and extend everything under Admin > Academic.
export function ensureStructure() {
  if (!get('SELECT id FROM faculties')) {
    const f = Number(run("INSERT INTO faculties(name,description,pos) VALUES('Faculty of Ministry and Church Leadership','Training for the local church: its workers, its leaders and its pastors.',1)").lastInsertRowid);
    for (const [i, [n, d]] of [['Church Workers', 'Level 100: the heart of service, skills and teamwork of the church worker.'], ['Church Leaders', 'Level 200: leading people, projects, teams and systems.'], ['Pastors', 'Level 300: pastoral ministry, leadership, care and administration.']].entries()) run('INSERT INTO departments(faculty_id,name,description,pos) VALUES(?,?,?,?)', f, n, d, i + 1);
  }
  // Level 400 and Level 500 were added later: give an existing school their departments, beside the Pastors department
  const pas = get("SELECT * FROM departments WHERE name='Pastors'");
  if (pas) for (const [i, [n, d]] of [['Executive Leadership', 'Level 400: the Executive Diploma in Pastoral Governance, for senior pastors and overseers.'], ['Church Growth', 'Level 500: soul winning and the practical work of growing a healthy church.']].entries())
    if (!get('SELECT id FROM departments WHERE name=?', n)) run('INSERT INTO departments(faculty_id,name,description,pos) VALUES(?,?,?,?)', pas.faculty_id, n, d, pas.pos + i + 1);
  const dep = n => (get('SELECT id FROM departments WHERE name=?', n) || {}).id;
  // the Executive Diploma moved from the Pastors track to Level 400
  if (dep('Executive Leadership')) run("UPDATE programs SET department_id=? WHERE title='Executive Diploma in Pastoral Governance' AND (department_id IS NULL OR department_id=?)", dep('Executive Leadership'), dep('Pastors') || -1);
  for (const p of all('SELECT id FROM programs WHERE department_id IS NULL')) {
    const code = (get('SELECT title FROM modules WHERE program_id=? ORDER BY pos LIMIT 1', p.id) || {title: ''}).title;
    const d = /^CHL/.test(code) ? dep('Church Leaders') : /^PAS/.test(code) ? dep('Pastors') : /^EXL/.test(code) ? dep('Executive Leadership') : /^CGR/.test(code) ? dep('Church Growth') : dep('Church Workers');
    if (d) run('UPDATE programs SET department_id=? WHERE id=?', d, p.id);
  }
}
