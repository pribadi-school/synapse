/* Why Synapse? A short introduction for staff. Every line here describes something the app really does. */
const WHY=[
 ['squares-four','#6c7bff','Apps, one tap away','Open every school app from here. Those marked “Synapse sign-in” skip the password.','apps','My Apps'],
 ['check-circle','#19b98b','Own your day','Tasks, deadlines and timetable together. Block time before things pile up.','tasks','My Tasks'],
 ['bell','#ff9f43','Nothing slips','New work and invites land in your bell, and on your phone with notifications on.','inbox','Inbox'],
 ['books','#b26bf5','Level up weekly','Read, keep your Qur’an Tahfiz going and hit your weekly targets.','reading','Reading Room'],
 ['heartbeat','#ff6b8b','Recharge','Water, steps, medicine reminders, breathing and quick brain games.','habits','Wellness'],
];
V.why=()=>head('Why Synapse?','Your school day, in one place.')+
 WHY.map(([i,color,title,text,view,label])=>`<section class="card why" style="--c:${color}" data-key="why-${view}">${ic(i)}<div><h2>${title}</h2><p>${text}</p><button class="btn" data-act="nav" data-id="${view}">Open ${label}</button></div></section>`).join('')+
 `<section class="card why" style="--c:#22b8cf">${ic('lock-simple')}<div><h2>Your space stays yours</h2><p>Habits, medicine, notes, reading, spiritual targets and personal tasks are private. Management only sees school work.</p></div></section>
 <section class="card why last" style="--c:#6c7bff">${ic('device-mobile')}<div><h2>Put it on your phone</h2><p>Open Synapse in the browser, choose <b>Add to Home Screen</b>, done.</p><button class="btn pri" data-act="nav" data-id="feedback">Share your idea</button></div></section>`;
