/* Picking colleagues: tick names, or tap a group to tick everyone in it. */
const LEVEL_NAME={sd:'SD',smpsma:'SMP-SMA'};
const wantPeople=()=>{if(!S.people)fetchPart('people')};
const myTeam=()=>(S.people||[]).filter(p=>S.perms.team.includes(p.id));
const others=()=>(S.people||[]).filter(p=>p.id!==S.me.id);
function picker(prefix,list,chosen=[]){
 if(!S.people)return S.failed?.people?loadState('people'):empty('Loading names…');
 const groups=new Map();
 for(const p of list){
  groups.set('role-'+p.role,ROLES[p.role]||p.role);
  if(p.level)groups.set('level-'+p.level,LEVEL_NAME[p.level]);
  for(const u of p.units){const name=S.units.find(x=>x.id===u)?.name;if(name&&!list.some(x=>[ROLES[x.role],ROLES[x.role]+'s'].includes(name)))groups.set('unit-'+u,name)}
 }
 return`<div class="picker"><div class="row wrap group-chips">${[...groups].map(([id,label])=>`<button type="button" class="chip" data-act="pickgroup" data-id="${esc(id)}">${esc(label)}</button>`).join('')}</div>
 <input type="search" id="pick-${prefix}" placeholder="Find a name" data-input="rmfind" aria-label="Find a name">
 <div class="people-pick">${list.map(p=>`<label class="row" data-key="pk-${prefix}-${p.id}" data-name="${esc(p.name.toLowerCase())}" data-g="${esc([`role-${p.role}`,p.level?'level-'+p.level:'',...p.units.map(u=>'unit-'+u)].filter(Boolean).join(' '))}"><input type="checkbox" name="${prefix}-${p.id}" ${chosen.includes(p.id)?'checked':''}> <span>${esc(p.name)}${p.title?`<span class="small muted">, ${esc(p.title)}</span>`:''}</span></label>`).join('')||empty('Nobody to choose from.')}</div>
 <div class="small muted"><b class="count">${list.filter(p=>chosen.includes(p.id)).length}</b> selected</div></div>`;
}
const chosenFrom=(d,prefix)=>Object.keys(d).filter(k=>k.startsWith(prefix+'-')).map(k=>k.slice(prefix.length+1));
const countPicked=box=>{box.querySelector('.count').textContent=box.querySelectorAll('.people-pick input:checked').length};
document.addEventListener('change',e=>{const box=e.target.closest?.('.people-pick')?.closest('.picker');if(box)countPicked(box)});

/* ---------- medication form ---------- */
let medKey=0;
const medDraft=meds=>(meds?.length?meds:[{name:'',dose:'',times:['']}]).map(m=>({k:++medKey,name:m.name,dose:m.dose||'',times:m.times}));
const readMeds=()=>[...document.querySelectorAll('.medbox')].map(b=>({k:+b.dataset.key.slice(4),name:b.querySelector('[data-f=name]').value,dose:b.querySelector('[data-f=dose]').value,times:[...b.querySelectorAll('[data-f=time]')].map(i=>i.value)}));
const medFields=meds=>meds.map((m,i)=>`<fieldset class="medbox" data-key="med-${m.k}"><legend>Medicine ${i+1}</legend>
 <div class="two"><label class="f">Name<input id="md-n${m.k}" data-f="name" value="${esc(m.name)}" placeholder="Daily vitamins" required maxlength="100"></label><label class="f">Dose<input id="md-d${m.k}" data-f="dose" value="${esc(m.dose)}" placeholder="1 tablet, 500 mg" maxlength="40"></label></div>
 <div class="two">${[0,1,2,3].map(j=>`<label class="f">Time ${j+1}${j?' (optional)':''}<input id="md-t${m.k}-${j}" type="time" data-f="time" value="${m.times[j]||''}" ${j?'':'required'}></label>`).join('')}</div>
 ${meds.length>1?`<button type="button" class="btn ghost" data-act="medremove" data-id="${m.k}">${ic('trash')} Remove this medicine</button>`:''}</fieldset>`).join('')+
 (meds.length<8?`<button type="button" class="btn" data-act="medadd">${ic('plus')} Add another medicine</button>`:'');

const peopleActions={
 pickgroup(id,el){const box=el.closest('.picker'),all=[...box.querySelectorAll(`label[data-g~="${id}"] input`)],on=!all.every(x=>x.checked);all.forEach(x=>x.checked=on);countPicked(box)},
 collab(id){UI.modal={type:'collab',id};wantPeople()},
 editproject(id){UI.modal={type:'project',id};wantPeople()},
 medadd(){UI.modal.meds=[...readMeds(),...medDraft([{name:'',dose:'',times:['']}])]},
 medremove(k){UI.modal.meds=readMeds().filter(m=>m.k!==+k)}
};
const peopleForms={
 async collab(d){await sync('PUT',`/tasks/${UI.modal.id}/collaborators`,{users:chosenFrom(d,'c')});UI.modal=null;toast('Saved')},
 async project(d){const id=UI.modal.id,b={name:d.name,members:chosenFrom(d,'p')};await sync(id?'PATCH':'POST','/projects'+(id?'/'+id:''),b);UI.modal=null;toast(id?'Project saved':'Project created')},
 async med(){const h=habits().find(x=>x.type==='med');await sync('PUT',`/habits/${h.id}/med`,{meds:readMeds()});UI.modal=null;toast('Medication saved')}
};
