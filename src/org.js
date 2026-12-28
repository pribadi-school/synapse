'use strict';
// Who can see whom. Leaders and Synapse administrators see everyone; a unit head sees the people in that unit and every unit below it.
const { rows } = require('./db');

async function loadOrg(db, user) {
  const [units, people, links, users] = [
    await rows(db, 'SELECT id, name, parent_id AS parent FROM units ORDER BY sort, name'),
    await rows(db, 'SELECT unit_id, user_id, is_head, is_member FROM unit_people'),
    await rows(db, 'SELECT unit_id, link_id FROM unit_links'),
    await rows(db, "SELECT id, name, title, role, color, picture, status FROM users ORDER BY name"),
  ];
  const by = new Map(units.map(u => [u.id, Object.assign(u, { heads: [], members: [], links: [] })]));
  for (const p of people) { const u = by.get(p.unit_id); if (p.is_head) u.heads.push(p.user_id); if (p.is_member) u.members.push(p.user_id); }
  for (const l of links) by.get(l.unit_id).links.push(l.link_id);

  const leader = user.role === 'leader'; // being an administrator does not make someone management
  const headed = new Set(units.filter(u => u.heads.includes(user.id)).map(u => u.id));
  for (let n = -1; n !== headed.size;) { n = headed.size; for (const u of units) if (headed.has(u.parent)) headed.add(u.id); }
  const scope = leader ? units : units.filter(u => headed.has(u.id));
  const active = users.filter(u => u.status === 'active');
  const inScope = new Set(scope.flatMap(u => [...u.heads, ...u.members]));
  const team = new Set((leader ? active : active.filter(u => inScope.has(u.id))).map(u => u.id));
  team.delete(user.id);
  return { units, users, scope, team, leader, canManage: leader || headed.size > 0, canConfigure: leader };
}

// True when making `parent` a parent (or extra link) of `child` would create a circular reporting line.
function wouldCycle(units, child, parent) {
  const seen = new Set(), queue = [parent];
  while (queue.length) {
    const id = queue.pop();
    if (id === child) return true;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const u = units.find(x => x.id === id);
    if (u) queue.push(u.parent, ...u.links);
  }
  return false;
}
module.exports = { loadOrg, wouldCycle };
