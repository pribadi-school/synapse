/* Projects: goal, leader, members, deadline and status; tasks that reach My Tasks; a timeline;
   and minutes that work like Meeting Rooms. */
const PJ={id:null,tab:'overview'};
const PJ_STATUS={track:['On track','ok'],risk:['At risk','warn'],done:['Done','pri']};
const pjView=()=>UI.view==='projects'||UI.view==='m_projects';
const pjAll=()=>S.projects||[];
const pjGet=id=>pjAll().find(p=>p.id===id);
const pjMine=p=>p.lead===S.me.id||p.members.includes(S.me.id)||S.tasks.some(t=>t.project===p.id&&(mineT(t)||t.creator===S.me.id));
const pjManages=p=>mtMgmt()||isLeader()||p.lead===S.me.id;
/* a project's meetings reuse the Meeting Rooms minutes, so it is described as a room */
const pjRoom=p=>({id:p.id,name:p.name,day:1,start:'13:00',end:'14:00',place:'',members:p.members,by:p.lead,mgmt:false,project:true});
const pjRooms=()=>pjAll().filter(p=>p.inside).map(pjRoom);

/* ---------- tasks ---------- */
const pjTasks=p=>(p.tasks||[]).map(t=>({t,start:t.start}));
const pjPending=p=>MD().docs.filter(i=>i.kind==='item'&&i.proj===p.id&&i.act&&!mtTasksOf(i).length);
const pjStats=p=>{const l=p.tasks||[],open=l.filter(t=>t.status!=='completed');return{n:l.length,done:l.length-open.length,open:open.length,late:open.filter(t=>t.due&&t.due<today()).length,v:l.length?Math.round(l.reduce((a,t)=>a+(t.status==='completed'?100:t.progress||0),0)/l.length):0}};
const pjLeft=p=>{if(!p.due)return'No deadline';if(p.status==='done')return'Finished';const n=Math.round((Date.parse(p.due)-Date.parse(today()))/864e5);return n<0?`${-n} day${n<-1?'s':''} past the deadline`:n===0?'Due today':`${n} day${n>1?'s':''} left`};


/* ---------- views ---------- */
const pjTag=p=>`<span class="tag ${PJ_STATUS[p.status][1]}">${PJ_STATUS[p.status][0]}</span>`;
function projectsView(school){
 const p=PJ.id&&pjGet(PJ.id);
 if(p)return pjPage(p);
 PJ.id=null;
 const list=pjAll().filter(x=>school||pjMine(x));
 return head(school?'School Projects':'My Projects',school?'Projects across the school.':'Projects you lead or belong to.',canManage()?`<button class="btn pri" data-act="pjnew">${ic('plus')} New project</button>`:'')+
 (list.length?`<div class="grid">${list.map(x=>{const s=pjStats(x);return`<button class="card pjcard" data-act="pjopen" data-id="${x.id}" data-key="${x.id}"><span class="row between wrap"><h2>${esc(x.name)}</h2>${pjTag(x)}</span><span class="small muted pjgoal">${esc(x.goal||'No goal written yet.')}</span>${bar(s.v)}<span class="small muted">${s.v}% across ${s.n} task${s.n!==1?'s':''}${s.late?`, ${s.late} overdue`:''}</span><span class="row between wrap"><span class="row">${[x.lead,...x.members].slice(0,6).map(u=>avatar(u,24)).join('')}</span><span class="small muted">${x.due?fmt(x.due)+' · ':''}${pjLeft(x)}</span></span></button>`}).join('')}</div>`:card('No projects yet','<p class="muted">Projects appear here once you lead or join one.</p>'));
}
function pjPage(p){
 const tabs=[['overview','Overview'],['tasks','Tasks'],['timeline','Timeline'],...(p.inside?[['minutes','Minutes']]:[])];if(!tabs.some(t=>t[0]===PJ.tab))PJ.tab='overview';
 return`<div class="head row between wrap" data-key="pjhead"><div><button class="btn ghost" data-act="pjback">${ic('arrow-left')} All projects</button><h1>${esc(p.name)}</h1><p class="muted">Led by ${esc(mtUser(p.lead).name)} · ${pjLeft(p)}</p></div><div class="row wrap">${pjTag(p)}${pjManages(p)?`<button class="btn" data-act="pjedit">${ic('pencil-simple')} Edit project</button>`:''}</div></div>
 <div class="tabs" data-key="pjtabs">${tabs.map(([id,l])=>`<button class="${PJ.tab===id?'on':''}" data-act="pjtab" data-id="${id}">${l}</button>`).join('')}</div>
 <div class="mtbody" data-key="pj-${p.id}-${PJ.tab}">${{overview:pjOverview,tasks:pjTaskTab,timeline:pjTimeline,minutes:pjMinutes}[PJ.tab](p)}</div>`;
}
function pjOverview(p){
 const s=pjStats(p),person=u=>`<div data-key="${u}">${avatar(u)}<span class="grow"><b>${esc(mtUser(u).name)}</b><br><span class="small muted">${esc(mtUser(u).title||'')}${u===p.lead?' · Project leader':''}</span></span></div>`;
 return`<div class="stats">${[['Progress',s.v+'%'],['Open tasks',s.open],['Done',s.done],['Overdue',s.late]].map(([l,v])=>`<div class="card stat" data-key="${l}"><span class="num">${v}</span><span class="muted small">${l}</span></div>`).join('')}</div>
 <div class="grid">${card('Goal',`<p style="white-space:pre-line">${esc(p.goal||'No goal written yet.')}</p>`)}
 ${card('Status and dates',`<p class="muted small">Start: ${fmt(p.start)}<br>Deadline: ${fmt(p.due)}<br>${pjLeft(p)}</p>${bar(s.v)}${pjManages(p)?`<div class="tabs" style="margin-top:10px">${Object.entries(PJ_STATUS).map(([id,[l]])=>`<button class="${p.status===id?'on':''}" data-act="pjstatus" data-id="${id}">${l}</button>`).join('')}</div>`:pjTag(p)}${s.late&&p.status==='track'?`<p class="small muted">${s.late} overdue task${s.late>1?'s':''}. Consider marking this project At risk.</p>`:''}`)}
 ${card('Team',`<div class="list">${[p.lead,...p.members.filter(u=>u!==p.lead)].map(person).join('')}</div>`)}</div>`;
}
function pjTaskTab(p){
 const list=p.tasks||[],wait=pjPending(p),adds=pjManages(p)||p.members.includes(S.me.id);
 return card('Tasks',list.length?`<div class="list">${list.map(t=>{const from=!t.from?'':t.from==='minutes'?'From project minutes':'Follow-up from '+t.from+(t.mgmt?' (management only)':''),known=S.tasks.some(x=>x.id===t.id);
   return`<div data-key="${t.id}">${avatar(t.assignee)}<${known?`button class="grow click" data-act="open" data-id="${t.id}" style="text-align:left"`:'span class="grow"'}><b>${esc(t.title)}</b><br><span class="small muted">${esc(mtUser(t.assignee).name)} · due ${fmt(t.due)}${from?' · '+esc(from):''}</span></${known?'button':'span'}><span class="tag ${t.status==='completed'?'ok':t.due<today()?'bad':'warn'}">${t.status==='completed'?'Done':t.due<today()?'Overdue':(t.progress||0)+'%'}</span></div>`}).join('')}</div>`:empty(p.inside?'No tasks yet. Add the first one.':'Only the project team can see its tasks.'),adds?`<button class="btn pri" data-act="pjnewtask">${ic('plus')} Add task</button>`:'')+
 (wait.length?card('Follow-ups not sent yet',`<p class="small muted">They become tasks when their minutes are submitted with a person in charge.</p><div class="list">${wait.map(i=>`<div data-key="${i.id}"><span class="grow"><b>${esc(i.act)}</b><br><span class="small muted">${fmt(i.d)}</span></span></div>`).join('')}</div>`):'');
}
function pjTimeline(p){
 const list=pjTasks(p);
 const from=[p.start,...list.map(x=>x.start)].filter(Boolean).sort()[0]||today();
 let to=[p.due,...list.map(x=>x.t.due)].filter(Boolean).sort().pop()||addDays(from,30);if(to<=from)to=addDays(from,7);
 const span=Date.parse(to)-Date.parse(from),at=d=>Math.max(0,Math.min(100,(Date.parse(d)-Date.parse(from))/span*100)),now=today();
 const line=now>=from&&now<=to?`<i class="pjnow" style="left:${at(now)}%"></i>`:'';
 const row=(key,name,sub,a,b,cls)=>`<div class="pjrow" data-key="${key}"><div class="pjname"><b>${esc(name)}</b><span class="small muted">${esc(sub)}</span></div><div class="pjtrack">${line}<span class="pjbar ${cls}" style="left:${Math.min(at(a),98)}%;width:${Math.max(2,at(b)-at(a))}%"></span></div></div>`;
 return card('Timeline',`<div class="pjscale small muted"><span></span><div class="row between"><span>${fmt(from)}</span><span>${fmt(to)}</span></div></div>`+
  row('whole','Whole project',pjLeft(p),p.start||from,p.due||to,'whole')+
  (list.map(({t,start})=>row(t.id,t.title,mtUser(t.assignee).name+' · due '+fmt(t.due),start,t.due||start,t.status==='completed'?'done':t.due<now?'late':'')).join('')||empty('Add tasks to see them on the timeline.'))+
  `<p class="small muted pjkey"><span class="pjbar"></span>Open <span class="pjbar done"></span>Done <span class="pjbar late"></span>Overdue <span class="pjtoday"></span>Today</p>`);
}
const pjDates=r=>[...new Set(MD().docs.filter(x=>x.r===r.id).map(x=>x.d))].sort();
function pjMinutes(p){
 if(!S.meet)return card('Project minutes',loadState('meet'));
 const r=pjRoom(p),dates=pjDates(r);MT.doc=false;
 if(MT.room!==r.id){MT.room=r.id;MT.date=null}
 if(!dates.includes(MT.date))MT.date=dates[dates.length-1]||null;
 const fresh=`<button class="btn pri" data-act="pjnewmeet">${ic('plus')} New meeting</button>`;
 if(!MT.date)return card('Project minutes',empty('No meetings yet. Start one to write the minutes together.'),fresh);
 const s=mtSession(r,MT.date),items=mtItems(r,MT.date),locked=s.status==='reviewed'||s.cancelled;
 const chips=`<div class="mtdates" role="list">${dates.map((d,n)=>`<button class="${d===MT.date?'on':''} ${mtItems(r,d).length?'has':''}" data-act="mtdate" data-id="${d}" data-key="${d}"><span class="small">Meeting ${n+1}</span><b>${fmt(d).replace(/^\w+ /,'')}</b></button>`).join('')}</div>`;
 const top=`<div class="row wrap between mtterms">${fresh}<div class="row wrap"><button class="btn" data-act="mtpdf">${ic('file-pdf')} PDF</button><button class="btn" data-act="mtpdf" data-id="all">${ic('files')} PDF, all meetings</button><button class="btn" data-act="mtfull">${ic('arrows-out')} Full screen</button></div></div>`;
 if(MT.full)return top+chips+card('Full screen',empty('The minutes are open in full screen.'));
 return top+chips+`<div class="row wrap mtbar">${mtButtons(r,s,items)}${mtManages(r)?`<button class="btn ghost" data-act="mtedit">${ic('clock')} Change time or room</button>`:''}</div>`+mtPaper(r,s)+mtCarried(r,locked);
}

/* ---------- forms ---------- */
function pjModal(m){
 const form=(name,inner,btn,extra='')=>`<form class="stack" data-form="${name}">${inner}<div class="row wrap" style="justify-content:flex-end">${extra}<button type="button" class="btn ghost" data-act="closem">Cancel</button><button class="btn pri">${btn}</button></div></form>`;
 const box=(pre,list,on)=>`<div class="mtpickbox">${list.map(u=>`<label class="row"><input type="checkbox" name="${pre}${u.id}" id="pj-${pre}${u.id}" ${on.includes(u.id)?'checked':''}> ${esc(u.name)}</label>`).join('')}</div>`;
 if(m.type==='pjtask'){const p=pjGet(PJ.id);
  return{title:'Add a task',body:form('pjtask',`<label class="f">Task<input id="pt-t" name="title" required maxlength="120"></label><label class="f">Due date<input id="pt-d" type="date" name="due" value="${p.due&&p.due<addDays(today(),7)&&p.due>=today()?p.due:addDays(today(),7)}" required></label><fieldset class="mtpick"><legend class="small muted">Person in charge, more than one is fine</legend>${box('a_',MD().people.filter(u=>(u.id===p.lead||p.members.includes(u.id))&&(pjManages(p)||u.id===S.me.id)),[])}</fieldset><p class="small muted">The task appears in each person's My Tasks.</p>`,'Create task')};}
 if(m.type==='pjmeet'){const p=pjGet(PJ.id);
  return{title:'New project meeting',body:form('pjmeet',`<div class="two"><label class="f">Date<input id="pm-d" type="date" name="date" value="${today()}" required></label><label class="f">Meeting room<input id="pm-p" name="place" maxlength="60"></label><label class="f">Start<input id="pm-s" type="time" name="start" value="13:00" required></label><label class="f">End<input id="pm-e" type="time" name="end" value="14:00" required></label></div><p class="small muted">${esc(p.name)}: the leader and members can write the minutes together.</p>`,'Create meeting')};}
 const p=m.id?pjGet(m.id):{name:'',goal:'',lead:S.me.id,members:[],start:today(),due:addDays(today(),60),status:'track'};
 return{title:m.id?'Edit project':'New project',body:form('pjsave',`<label class="f">Project name<input id="pj-n" name="name" value="${esc(p.name)}" required maxlength="80"></label><label class="f">Goal<textarea id="pj-g" name="goal" rows="3" maxlength="600">${esc(p.goal||'')}</textarea></label><label class="f">Project leader<select id="pj-l" name="lead" data-v="${p.lead}">${opt(MD().people.map(u=>[u.id,u.name]),p.lead)}</select></label><div class="two"><label class="f">Start<input id="pj-s" type="date" name="start" value="${p.start||today()}" required></label><label class="f">Deadline<input id="pj-d" type="date" name="due" value="${p.due||''}" required></label></div><label class="f">Status<select id="pj-st" name="status" data-v="${p.status}">${opt(Object.entries(PJ_STATUS).map(([k,[l]])=>[k,l]),p.status)}</select></label><fieldset class="mtpick"><legend class="small muted">Members</legend>${box('m_',MD().people,p.members)}</fieldset>`,m.id?'Save project':'Create project',m.id?'<button type="button" class="btn ghost" data-act="pjdelete">Delete project</button>':'')};
}
const pjSave=(id,body)=>sync(id?'PATCH':'POST','/projects'+(id?'/'+id:''),body);
const projectActions={
 pjopen(id){PJ.id=id;PJ.tab='overview';MT.room=null;MT.date=null;MT.pick=''},pjback(){PJ.id=null;mtLeaveFull()},
 pjtab(id){PJ.tab=id;MT.pick='';mtLeaveFull()},
 pjnew(){UI.modal={type:'pjedit'}},pjedit(){UI.modal={type:'pjedit',id:PJ.id}},
 pjnewtask(){UI.modal={type:'pjtask'}},pjnewmeet(){UI.modal={type:'pjmeet'}},
 pjstatus(id){return pjSave(PJ.id,{status:id})},
 pjdelete(){const id=UI.modal.id;confirmBox('Delete this project?','Its page and minutes are removed. Tasks stay in each person’s My Tasks.','Delete project',async()=>{await sync('DELETE','/projects/'+id);PJ.id=null;toast('Project deleted')})}
};
const projectForms={
 async pjsave(d){
  const id=UI.modal.id,members=Object.keys(d).filter(k=>k.startsWith('m_')).map(k=>k.slice(2));
  const before=new Set(S.projects.map(p=>p.id));
  await pjSave(id,{name:d.name,goal:d.goal,lead:d.lead,members,start:d.start,due:d.due,status:d.status});
  PJ.id=id||S.projects.find(p=>!before.has(p.id))?.id||null;PJ.tab='overview';UI.modal=null;S.meet=null;toast(id?'Project saved':'Project created');
 },
 async pjtask(d){
  const assignees=Object.keys(d).filter(k=>k.startsWith('a_')).map(k=>k.slice(2));
  if(!assignees.length)return toast('Choose at least one person');
  await sync('POST',`/projects/${PJ.id}/tasks`,{title:d.title,due:d.due,assignees});UI.modal=null;toast(assignees.length>1?`Task sent to ${assignees.length} people`:'Task created');
 },
 async pjmeet(d){
  const r=pjRoom(pjGet(PJ.id));
  if(pjDates(r).includes(d.date)){MT.date=d.date;UI.modal=null;return toast('That meeting already exists')}
  await mtApi('PUT',`/session/${r.id}/${d.date}`,{start:d.start,end:d.end,place:d.place});
  MT.room=r.id;MT.date=d.date;UI.modal=null;toast('Meeting created');
 }
};
