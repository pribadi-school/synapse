'use strict';
// Fictional sample people and work for development. Refuses to touch a production database.
const { createPool, rows, one, newId } = require('../src/db');
const { createUser } = require('../src/people');
const { today, addDays, weekStart, targetWeek } = require('../src/dates');

const PEOPLE = [['teacher', 'Dewi Lestari', 'English Teacher', 'teacher'], ['head', 'Ratna Kusumawardani', 'Head of School', 'leader'], ['smp', 'Siti Maharani', 'Middle School Principal', 'leader'], ['smap', 'Yusuf Pranata', 'High School Principal', 'leader'], ['div', 'Bima Santoso', 'IT Division Head', 'divhead'], ['gc', 'Nur Aisyah', 'Guidance Counselor, Female MS–HS', 'counselor'], ['staff', 'Rizky Ramadhan', 'Administration Staff', 'staff'], ['andi', 'Andi Firmansyah', 'Mathematics Teacher', 'teacher'], ['fitri', 'Fitri Handayani', 'Science Teacher', 'teacher'], ['arif', 'Arif Nugroho', 'IT Support', 'staff']];
const UNITS = { lead: [['head'], ['smp', 'smap']], ms: [['smp'], ['teacher', 'andi']], hs: [['smap'], ['teacher', 'fitri']], gcf: [['gc'], []], home: [['gc'], ['teacher', 'fitri']], teach: [[], ['teacher', 'andi', 'fitri']], it: [['div'], ['arif']], adm: [[], ['staff']] };

async function seedDemo(config, pool) {
  if (config.production) throw new Error('Demo data is for development only');
  if (await one(pool, 'SELECT id FROM users LIMIT 1')) return false;
  for (const [id, name, title, role] of PEOPLE) await createUser(pool, { id, name, title, role, email: id + '@example.test', admin: id === 'div' });
  for (const [unit, [heads, members]] of Object.entries(UNITS)) for (const u of new Set([...heads, ...members])) await rows(pool, 'INSERT INTO unit_people VALUES (?,?,?,?)', [unit, u, heads.includes(u) ? 1 : 0, members.includes(u) ? 1 : 0]);
  const t = today();
  await rows(pool, "INSERT INTO projects (id, name, creator_id) VALUES ('p1','PDSC 2027 online conference','head'),('p2','Semester 2 readiness','smp')");
  const T = (id, title, c, a, due, hours, status, progress, x = {}) => ({ id, title, descr: '', creator_id: c, assignee_id: a, unit_id: c === a ? null : 'teach', due, hours, status, progress, review: c === a ? 0 : 1, shared: c === a ? 0 : 1, ...x });
  const tasks = [T('t1', 'Submit Semester 2 lesson plans', 'smp', 'teacher', addDays(t, 2), 3, 'assigned', 0, { priority: 'High', descr: 'Grade 7 and 9 English, first four weeks.', project_id: 'p2' }), T('t2', 'Homeroom parent follow-up notes', 'gc', 'teacher', addDays(t, 4), 1.5, 'in_progress', 40, { unit_id: 'home' }), T('t3', 'Mark Grade 9 writing portfolios', 'teacher', 'teacher', t, 2, 'in_progress', 60, { schedule: t + ' 13:00' }), T('t4', 'Prepare speaking assessment rubric', 'teacher', 'teacher', addDays(t, 3), 1, 'acknowledged', 0), T('t5', 'Update student records', 'head', 'staff', addDays(t, -1), 4, 'in_progress', 55, { unit_id: 'adm', priority: 'High' }), T('t6', 'Set up exam computer lab', 'div', 'arif', addDays(t, 1), 5, 'blocked', 30, { unit_id: 'it', priority: 'High', descr: 'Waiting for replacement network switch.' }), T('t7', 'Mathematics item analysis', 'smp', 'andi', addDays(t, 1), 3, 'in_review', 100, { project_id: 'p2' }), T('t8', 'Science lab safety checklist', 'smap', 'fitri', addDays(t, 5), 2, 'assigned', 0, { project_id: 'p2' }), T('t9', 'Conference registration page', 'head', 'div', addDays(t, 9), 8, 'in_progress', 35, { unit_id: 'it', project_id: 'p1' }), T('t10', 'New semester seating plan', 'smp', 'teacher', addDays(t, -3), 1, 'completed', 100, { completed: addDays(t, -3), project_id: 'p2' })];
  for (const x of tasks) { await rows(pool, 'INSERT INTO tasks SET ?', [x]); await rows(pool, "INSERT INTO task_items (task_id, kind, user_id, body, day) VALUES (?, 'history', ?, 'Created', ?)", [x.id, x.creator_id, t]); }
  await rows(pool, "INSERT INTO task_items (task_id, kind, user_id, body, day) VALUES ('t1','step','smp','Grade 7 outline',?),('t1','step','smp','Grade 9 outline',?)", [t, t]);
  await rows(pool, "INSERT INTO notifs (id, user_id, body, task_id) VALUES ('x1','teacher','Siti Maharani delegated “Submit Semester 2 lesson plans” to you.','t1')");
  await rows(pool, "INSERT INTO events (id, user_id, title, day, start_at, end_at, kind) VALUES ('e1','teacher','Grade 9 English',?,'08:00','09:30','class'),('e2','teacher','Department meeting',?,'10:00','11:00','meeting'),('e3','teacher','Grade 7 English',?,'07:30','09:00','class')", [t, t, addDays(t, 1)]);
  await rows(pool, "INSERT INTO books (id, user_id, title, author, pages, page, cat, color, notes) VALUES ('b1','teacher','Mindset','Carol S. Dweck',277,142,'reading','#5a6bc4',''),('b2','teacher','Make It Stick','Brown, Roediger, McDaniel',336,58,'reading','#b4685a',''),('b3','teacher','The Courage to Teach','Parker J. Palmer',256,0,'want','#4d7f6b',''),('b4','teacher','Atomic Habits','James Clear',320,320,'done','#9a7a3f','')");
  await rows(pool, 'INSERT INTO book_logs VALUES (?,?,?),(?,?,?)', ['b1', addDays(t, -1), 130, 'b1', t, 142]);
  for (const h of await rows(pool, "SELECT id, target FROM habits WHERE user_id = 'teacher' AND slug <> 'med'")) for (let i = 1; i <= 27; i++) if ((i * 7 + h.target) % 10 > 2) await rows(pool, 'INSERT INTO habit_logs (habit_id, day, value, met) VALUES (?,?,?,1)', [h.id, addDays(t, -i), h.target]);
  await rows(pool, "INSERT INTO target_progress VALUES ('teacher','w1',?,12),('teacher','w2',?,20),('teacher','w3',?,10)", Array(3).fill(targetWeek(t)));
  await rows(pool, "INSERT INTO resources (id, user_id, title, url) VALUES (?, 'teacher', 'Assessment rubric bank', 'https://drive.google.com/')", [newId()]);
  return true;
}
module.exports = { seedDemo };
if (require.main === module) { const config = require('../src/config').loadConfig(), pool = createPool(config.db); seedDemo(config, pool).then(d => console.log(d ? 'Sample data added' : 'Database already has people; nothing changed')).catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end()); }
