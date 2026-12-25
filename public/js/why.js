/* Why Synapse? A short introduction for staff. Every line here describes something the app really does. */
const WHY=[
 ['squares-four','All school apps in one place','Open them from My Apps. Those marked “Synapse sign-in” need no other password.','apps','My Apps'],
 ['check-circle','Know what to do today','Your tasks, deadlines and timetable sit together, and the planner helps you set time aside.','tasks','My Tasks'],
 ['bell','Never miss a handover','When someone gives you work or invites you, the bell tells you, on your phone too once notifications are on.','inbox','Inbox'],
 ['books','Grow a little every week','Read in the Reading Room, follow your Qur’an Tahfiz and keep your weekly targets.','reading','Reading Room'],
 ['heartbeat','Look after yourself','Water, steps, medicine reminders, breathing and a short Brain Break between lessons.','habits','Habits & Wellness'],
];
V.why=()=>head('Why Synapse?','One place for your school day, made for Pribadi teachers and staff.')+
 WHY.map(([i,title,text,view,label])=>`<section class="card why" data-key="why-${view}">${ic(i)}<div><h2>${title}</h2><p>${text}</p><button class="btn" data-act="nav" data-id="${view}">Open ${label}</button></div></section>`).join('')+
 `<section class="card why">${ic('lock-simple')}<div><h2>Your private things stay private</h2><p>Your habits, medicine, notes, reading, spiritual targets and personal tasks are only yours. Management sees school work, not these.</p></div></section>
 <section class="card why">${ic('device-mobile')}<div><h2>Start in one minute</h2><p>On your phone, open Synapse in the browser and choose <b>Add to Home Screen</b>. It then opens like any other app.</p><button class="btn pri" data-act="nav" data-id="feedback">Tell us what you need</button></div></section>`;
