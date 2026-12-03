// Academic organisation: faculty > department > programme. The Academy is self-paced: there are no semesters, sessions,
// registration periods or results-publication dates. Students are registered for all the courses of their programme and see
// their results straight after each exam.
import {get, all, run} from './db.js';

// The default structure: one faculty and three departments (the tracks), so nothing is empty on a new or an existing school.
// Administrators can rename and extend everything under Admin > Academic.
export function ensureStructure() {
  if (!get('SELECT id FROM faculties')) {
    const f = Number(run("INSERT INTO faculties(name,description,pos) VALUES('Faculty of Ministry and Church Leadership','Training for the local church: its workers, its leaders and its pastors.',1)").lastInsertRowid);
    for (const [i, [n, d]] of [['Church Workers', 'Level 100: the heart of service, skills and teamwork of the church worker.'], ['Church Leaders', 'Level 200: leading people, projects, teams and systems.'], ['Pastors', 'Level 300: senior pastoral leadership, governance and oversight.']].entries()) run('INSERT INTO departments(faculty_id,name,description,pos) VALUES(?,?,?,?)', f, n, d, i + 1);
  }
  const dep = n => (get('SELECT id FROM departments WHERE name=?', n) || {}).id;
  for (const p of all('SELECT id FROM programs WHERE department_id IS NULL')) {
    const code = (get('SELECT title FROM modules WHERE program_id=? ORDER BY pos LIMIT 1', p.id) || {title: ''}).title;
    const d = /^CHL/.test(code) ? dep('Church Leaders') : /^PAS/.test(code) ? dep('Pastors') : dep('Church Workers');
    if (d) run('UPDATE programs SET department_id=? WHERE id=?', d, p.id);
  }
}
