/* Class Focus: for a set time, one class's Chromebooks follow different website rules. */
const clockAt=ms=>new Date(ms).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const scSummary=s=>(s.mode==='allow'?'Only ':'Usual rules, without ')+s.sites.join(', ');
function scNow(on){
 return`<div class="list">${on.map(c=>{const r=c.running,left=r.until>Date.now();return`<div class="row wrap" data-key="on-${c.id}"><b style="min-width:42px">${esc(c.name)}</b><span class="grow">${esc(r.scene)}<br><span class="small muted">${left?`${clockAt(r.since)} to ${clockAt(r.until)}`:'Ending…'} · ${esc(r.by)}</span></span><button class="btn" data-act="scend" data-id="${c.id}">End now</button></div>`}).join('')}</div>`;
}
function scForm(d){
 const grades=[...new Set(d.classes.map(c=>c.grade))];
 return`<form class="stack fc-form" data-form="scstart">
 <div class="fc-grades">${grades.map(g=>`<div class="fc-grade" data-key="g-${g}"><button type="button" class="btn" data-act="scgrade" data-id="${g}">Grade ${g}</button><div class="fc-chips">${d.classes.filter(c=>c.grade===g).map(c=>`<label class="row" data-key="c-${c.id}"><input type="checkbox" name="c-${c.id}" data-grade="${g}"> ${esc(c.name)}</label>`).join('')}</div></div>`).join('')}</div>
 <div class="fc-pick"><label class="f">Mode<select id="sc-s" name="scene" data-v="ease">${opt(d.list.map(s=>[s.id,s.name]),'ease')}</select></label><label class="f">For how many minutes<input id="sc-t" type="number" name="minutes" min="5" max="600" step="1" inputmode="numeric" placeholder="80" required></label></div>
 <div class="row wrap fc-foot"><p class="small muted grow">Chromebooks usually follow within a few minutes. It ends by itself, and your name is shown.</p><button class="btn pri">Start</button></div></form>`;
}
V.focus=()=>{
 const title=head('Class Focus','Choose which websites a class can open on its Chromebooks.',`<button class="btn" data-act="reload" data-id="scenes">Refresh</button>`);
 if(!canWhitelist())return head('Class Focus','Only teachers and school leadership can use this page.');
 const d=S.scenes;if(!d)return title+card('Classes',loadState('scenes'));
 if(!d.ready)return title+card('Not set up yet',empty(esc(d.problem||'An administrator needs to connect Google on the URL Whitelist page first.')));
 const on=d.classes.filter(c=>c.running);
 return title+
 (on.length?`<div data-key="sc-on">${card('Running now',scNow(on),on.length>1?'<button class="btn ghost" data-act="scendall">End all</button>':'')}</div>`:'')+
 `<div data-key="sc-start">${card('Start a focus',d.classes.length?scForm(d):empty('No class org units were found under the students’ unit in Google Admin.'))}</div>`+
 `<div data-key="sc-list">${card('Modes',`<div class="list fc-modes">${d.list.map(s=>`<div class="row wrap" data-key="s-${s.id}"><span class="grow"><button type="button" class="btn ghost fc-name" data-act="scopen" data-id="${s.id}" aria-expanded="${UI.scopen===s.id}"><b>${esc(s.name)}</b></button>${s.school?'':' <span class="tag">Mine</span>'}${UI.scopen===s.id?`<br><span class="small muted">${esc(scSummary(s))}</span>`:''}</span>${s.canEdit?`<button class="btn ghost" data-act="scedit" data-id="${s.id}">Edit</button><button class="btn ghost" data-act="scdel" data-id="${s.id}">Delete</button>`:''}</div>`).join('')||empty('No modes yet.')}</div>`,'<button class="btn" data-act="scnew">New mode</button>')}</div>`;
};
function sceneModal(m,form){
 const s=S.scenes?.list.find(x=>x.id===m.id),mode=s?.mode||'allow';
 return{title:s?'Edit mode':'New mode',body:form('scsave',`<label class="f">Name<input id="sc-n" name="name" maxlength="40" value="${esc(s?.name||'')}" required></label><label class="f">What students can open<select id="sc-m" name="mode" data-v="${mode}">${opt([['allow','Only these websites'],['block','The usual rules, without these websites']],mode)}</select></label><label class="f">Websites, one on each line<textarea id="sc-w" name="sites" rows="6" required autocapitalize="none" placeholder="latihan.id">${esc((s?.sites||[]).join('\n'))}</textarea></label>${!s&&S.scenes?.admin?'<label class="row"><input type="checkbox" id="sc-school" name="school"> School mode: every teacher can use it</label>':''}`,'Save mode')};
}
// Starting and ending answer class by class; anything Google or the class refused is shown in full.
async function scSend(path,body){
 const j=await api('POST','/scenes/'+path,body);S.scenes=j.scenes;
 if(j.failed?.length)UI.modal={type:'info',title:j.done.length?'Some classes did not change':'Nothing changed',text:(j.done.length?'Done: '+j.done.join(', ')+'\n':'')+j.failed.map(f=>f.name+': '+f.error).join('\n')};
 return j;
}
const scEnd=async classes=>{toast('Ending…');const j=await scSend('stop',{classes});if(j.done.length)toast(j.done.join(', ')+' back to the usual rules')};
const sceneActions={
 scopen(id){UI.scopen=UI.scopen===id?null:id},
 scgrade(grade,el){const boxes=[...el.closest('form').querySelectorAll(`input[data-grade="${grade}"]`)],on=!boxes.every(b=>b.checked);boxes.forEach(b=>b.checked=on)},
 async scend(id){await scEnd([id])},
 async scendall(){await scEnd(S.scenes.classes.filter(c=>c.running).map(c=>c.id))},
 scnew(){UI.modal={type:'scene'}},
 scedit(id){UI.modal={type:'scene',id}},
 scdel(id){const s=S.scenes.list.find(x=>x.id===id);confirmBox('Delete this mode?',s.name+'\nA class already running it keeps it until it ends.','Delete mode',async()=>{S.scenes=(await api('POST','/scenes/delete',{id})).scenes;toast('Mode deleted')})}
};
const sceneForms={
 async scstart(d,f){
  const classes=chosenFrom(d,'c');if(!classes.length)return toast('Tick at least one class');
  toast('Sending to Google…');const j=await scSend('start',{classes,scene:d.scene,minutes:+d.minutes});
  if(j.done.length){toast('Started for '+j.done.join(', '));f.reset()}
 },
 async scsave(d){S.scenes=(await api('POST','/scenes/save',{id:UI.modal.id,name:d.name,mode:d.mode,sites:d.sites,school:!!d.school})).scenes;UI.modal=null;toast('Mode saved')}
};
