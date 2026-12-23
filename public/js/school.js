/* Timetables, who is free, and CSV import/export. The server decides who may change them. */
const PERIODS=[['07:10','07:30'],['07:30','07:50'],['07:55','08:35'],['08:40','09:20'],['09:40','10:20'],['10:25','11:05'],['11:10','11:50'],['11:55','12:35'],['13:30','14:10'],['14:15','14:55'],['15:00','16:30']];
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const CLASS_COLORS={'9B':'#00838a','11A':'#d92b2b','11B':'#c45fb4','12A':'#2b93cf','12B':'#2a2ac4'};
const lessonColor=l=>l.kind==='meeting'?'#7a6f95':CLASS_COLORS[l.cls]||['#5463da','#3d7a5c','#8a6234','#b9506a','#1f7591','#7a4fa8'][[...(l.cls||l.subject)].reduce((a,c)=>a+c.charCodeAt(0),0)%6];
const lessonTitle=l=>l.cls?l.subject+' '+l.cls:l.subject;
const lessonSpan=l=>[PERIODS[l.first][0],PERIODS[l.last][1]];
const TT=()=>S.timetable;
const termFor=d=>TT().terms.find(t=>d>=t.from&&d<=t.to);
const currentTerm=()=>termFor(today())?.id||TT().terms[0].id;
/* timetable blocks as calendar entries for this person, a term's worth either side of today */
let lessonMemo={};
function myLessons(){
 const key=today()+S.me.id;if(lessonMemo.src===TT().lessons&&lessonMemo.terms===TT().terms&&lessonMemo.key===key)return lessonMemo.list;
 const mine=TT().lessons.filter(l=>l.user===S.me.id),list=[];
 if(mine.length)for(let i=-120;i<=200;i++){const d=addDays(today(),i);list.push(...lessonsOn(S.me.id,d))}
 lessonMemo={src:TT().lessons,terms:TT().terms,key,list};return list;
}
function lessonsOn(who,date){
 const t=termFor(date);if(!t)return[];
 return TT().lessons.filter(l=>l.user===who&&l.term===t.id&&l.day===dow(date)).map(l=>{const[start,end]=lessonSpan(l);return{id:'L:'+l.id+':'+date,date,start,end,title:lessonTitle(l),kind:'lesson',color:lessonColor(l)}});
}
/* ---------- timetable grid ---------- */
function grid(uidv,term,edit){
 const list=TT().lessons.filter(l=>l.user===uidv&&l.term===term);
 const chip=l=>`<button class="lesson" style="--c:${lessonColor(l)}" ${edit?`data-act="lesson" data-id="${l.id}"`:'disabled'}><small>${esc(l.cls?l.subject:'')}</small><b>${esc(l.cls||l.subject)}</b></button>`;
 const row=(day,d)=>{let h='',p=0;
  while(p<PERIODS.length){
   let group=list.filter(l=>l.day===d&&l.first===p);
   if(!group.length){h+=`<td>${edit?`<button class="slot" data-act="slot" data-id="${d}-${p}" aria-label="Add on ${day}, period ${p}">+</button>`:''}</td>`;p++;continue}
   let end=Math.max(...group.map(l=>l.last));
   for(let q=p+1;q<=end;q++){const more=list.filter(l=>l.day===d&&l.first===q);group=group.concat(more);end=Math.max(end,...more.map(l=>l.last))}
   h+=`<td colspan="${end-p+1}">${group.map(chip).join('')}</td>`;p=end+1;
  }
  return`<tr><th scope="row">${day.slice(0,2)}</th>${h}</tr>`};
 return`<div class="xscroll"><table class="tt"><tr><th></th>${PERIODS.map(([a,b],i)=>`<th scope="col">${i}<small>${a}<br>${b}</small></th>`).join('')}</tr>${DAYS.map((d,i)=>row(d,i+1)).join('')}</table></div>`;
}
const weekLoad=(u,term)=>{const l=TT().lessons.filter(x=>x.user===u&&x.term===term),n=k=>l.filter(x=>x.kind===k).reduce((a,x)=>a+x.last-x.first+1,0);return`${n('lesson')} teaching periods and ${n('meeting')} meeting periods a week`};
const termTabs=()=>tabs('ttterm',UI.ttterm||currentTerm(),TT().terms.map(t=>[t.id,t.name]));
V.timetable=()=>{
 const term=UI.ttterm||currentTerm(),t=TT().terms.find(x=>x.id===term),has=TT().lessons.some(l=>l.user===S.me.id&&l.term===term);
 return head('My Timetable',`${t.name}: ${fmt(t.from)} to ${fmt(t.to)} ${t.to.slice(0,4)}. Set by school management.`)+termTabs()+card(esc(me().name),has?grid(S.me.id,term,false)+`<p class="small muted" style="margin-top:10px">${weekLoad(S.me.id,term)}. These also appear in your Calendar and Smart Planner.</p>`:`<p class="muted">No timetable for ${esc(t.name)} yet. Management adds it in Teacher Schedules.</p>`);
};
const scheduled=()=>TT().people.filter(u=>TT().edit||u.role==='teacher'||TT().lessons.some(l=>l.user===u.id));
V.m_schedules=()=>{
 const tab=UI.sched||'table',edit=TT().edit;
 let body='';
 if(tab==='table'){
  const list=scheduled(),who=list.some(u=>u.id===UI.tuser)?UI.tuser:(list.find(u=>TT().lessons.some(l=>l.user===u.id))||list[0])?.id;UI.tuser=who;
  const term=UI.ttterm||currentTerm(),t=TT().terms.find(x=>x.id===term),other=TT().terms.find(x=>x.id!==term),name=list.find(u=>u.id===who)?.name;
  body=who?`<div class="row wrap"><label class="f grow">Teacher<select id="tuser" data-change="tuser" data-v="${who}">${opt(list.map(u=>[u.id,u.name]),who)}</select></label>${termTabs()}</div>`+
   card(t.name+', '+esc(name),grid(who,term,edit)+`<p class="small muted" style="margin-top:10px">${weekLoad(who,term)}. ${edit?'Select an empty cell to add, or a block to change it.':'You can view but not change timetables.'}</p>`,edit&&other?`<button class="btn" data-act="copyterm">Copy to ${other.name}</button>`:'')+
   (edit?card('Semester dates',`<div class="stack">${TT().terms.map(x=>`<div class="row wrap"><b style="width:100px">${x.name}</b><label class="f">From<input type="date" id="tf-${x.id}" value="${x.from}" data-change="tfrom" data-id="${x.id}"></label><label class="f">To<input type="date" id="tt-${x.id}" value="${x.to}" data-change="tto" data-id="${x.id}"></label></div>`).join('')}</div>`):''):card('Timetables',empty('No teachers in your scope.'));
 }else if(tab==='free')body=freeView();
 else body=ioView();
 return head('Teacher Schedules','Weekly timetables by semester, and who is free.')+tabs('sched',tab,[['table','Timetables'],['free','Who is free'],['io','Import and export']])+body;
};
function freeView(){
 const d=UI.fdate||today(),p=UI.fper??2,unit=UI.funit||'',[a,b]=PERIODS[p];
 const rows=TT().people.filter(u=>u.id!==S.me.id&&(!unit||u.units.includes(unit))).map(u=>({u,busy:lessonsOn(u.id,d).find(e=>e.start<b&&a<e.end)}));
 const free=rows.filter(r=>!r.busy),busy=rows.filter(r=>r.busy);
 const line=r=>`<div data-key="${r.u.id}">${avatar(r.u.id,32)}<span class="grow"><b>${esc(r.u.name)}</b><br><span class="small muted">${r.busy?esc(r.busy.title)+', '+r.busy.start+' to '+r.busy.end:esc(ROLES[r.u.role])}</span></span>${r.busy?'<span class="tag warn">In timetable</span>':S.perms.team.includes(r.u.id)?`<button class="btn" data-act="assignto" data-id="${r.u.id}">Assign task</button>`:''}</div>`;
 return`<div class="row wrap"><label class="f">Date<input type="date" id="fdate" value="${d}" data-change="fdate"></label><label class="f">Period<select id="fper" data-change="fper" data-v="${p}">${opt(PERIODS.map(([x,y],i)=>[i,`${i}: ${x} to ${y}`]),p)}</select></label><label class="f">Division<select id="funit" data-change="funit" data-v="${unit}">${opt([['','Everyone'],...TT().units.map(u=>[u.id,u.name])],unit)}</select></label></div>
 ${termFor(d)?'':'<p class="tag warn">This date is outside both semesters.</p>'}
 <div class="cols">${card('Free ('+free.length+')',`<div class="list">${free.map(line).join('')||empty('Nobody is free then.')}</div>`)}${card('Busy ('+busy.length+')',`<div class="list">${busy.map(line).join('')||empty('No one has a timetable entry then.')}</div>`)}</div>
 <p class="small muted">Based on school timetables only. Personal calendars are never read. A person with no timetable yet shows as free.</p>`;
}
/* ---------- CSV ---------- */
const COLS=['teacher_email','teacher_name','semester','day','first_period','last_period','subject','class','type'];
/* a leading = + - @ would run as a formula in a spreadsheet */
const cell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return/[",;\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const toCSV=rows=>'\ufeff'+[COLS,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
const exportRows=()=>{const name=Object.fromEntries(TT().people.map(u=>[u.id,u.name]));return TT().lessons.filter(l=>name[l.user]).sort((a,b)=>name[a.user].localeCompare(name[b.user])||a.term.localeCompare(b.term)||a.day-b.day||a.first-b.first).map(l=>['',name[l.user],l.term.slice(1),DAYS[l.day-1],l.first,l.last,l.subject,l.cls,l.kind])};
const templateRows=()=>[['name@pribadidepok.sch.id','Teacher Name',1,'Monday',4,5,'Physics','12B','lesson'],['name@pribadidepok.sch.id','Teacher Name',1,'Monday',8,8,'HoD Meeting','','meeting']];
function parseCSV(text){
 text=text.replace(/^\ufeff/,'');
 const head=text.split('\n')[0],sep=[',',';','\t'].sort((a,b)=>head.split(b).length-head.split(a).length)[0];
 const out=[];let row=[],v='',q=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){v+='"';i++}else q=false}else v+=c}
  else if(c==='"'&&!v)q=true;
  else if(c===sep){row.push(v);v=''}
  else if(c==='\n'){row.push(v);out.push(row);row=[];v=''}
  else if(c!=='\r')v+=c}
 if(v||row.length){row.push(v);out.push(row)}
 return out.filter(r=>r.some(x=>x.trim()));
}
const DAYNAMES={monday:1,mon:1,mo:1,senin:1,tuesday:2,tue:2,tu:2,selasa:2,wednesday:3,wed:3,we:3,rabu:3,thursday:4,thu:4,th:4,kamis:4,friday:5,fri:5,fr:5,jumat:5,"jum'at":5,saturday:6,sat:6,sa:6,sabtu:6};
/* the file is read here; the server checks every row again and matches the teachers */
function readImport(text){
 const rows=parseCSV(text),out={rows:[],errors:[]};
 if(!rows.length)return{...out,errors:['The file is empty.']};
 const at=Object.fromEntries(rows[0].map((h,i)=>[h.trim().toLowerCase(),i]));
 const missing=COLS.filter(c=>!(c in at)&&c!=='teacher_email'&&c!=='type'&&c!=='class');
 if(missing.length)return{...out,errors:['Missing columns: '+missing.join(', ')+'. Start from the template.']};
 rows.slice(1).forEach((r,i)=>{
  const g=k=>(r[at[k]]||'').trim().replace(/^'(?=[=+\-@])/,''),n=i+2,day=DAYNAMES[g('day').toLowerCase()],cls=g('class'),subject=g('subject');
  if(!day)return out.errors.push(`Row ${n}: day must be Monday to Saturday (Senin to Sabtu also works).`);
  const first=g('first_period');
  out.rows.push({line:n,email:g('teacher_email'),name:g('teacher_name'),term:+g('semester'),day,first,last:g('last_period')||first,subject,cls,kind:/meet|rapat/i.test(g('type'))||(!cls&&/meeting|rapat/i.test(subject))?'meeting':'lesson'});
 });
 if(!out.rows.length&&!out.errors.length)out.errors.push('No schedule rows found.');
 return out;
}
function ioView(){
 const d=UI.imp,edit=TT().edit,s=d?.summary,errors=d?[...d.errors,...(s?.errors||[])]:[];
 return`<div class="cols">${card('Export',`<p class="muted small">CSV files open in Excel and Google Sheets. One row is one block in one teacher’s week.</p><div class="row wrap" style="margin-top:12px"><button class="btn pri" data-act="template">${ic('file-csv')} Download template</button><button class="btn" data-act="exportcsv">${ic('download-simple')} Export schedules</button></div>`)}
 ${card('Import',edit?`<label class="f">CSV file<input type="file" id="csvin" accept=".csv,text/csv" data-file="csv"></label><p class="small muted">An import replaces the semester timetable of each teacher named in the file. Teachers are matched by school e-mail, then by name. You see a summary first.</p>`:empty('Only school leadership and administrators can import.'))}</div>
 ${d?card('Check before importing',errors.length?`<p><b>${d.errors.length+(s?.errorCount||0)} problem(s). Nothing has been changed.</b></p><ul class="errs">${errors.slice(0,15).map(e=>`<li>${esc(e)}</li>`).join('')}</ul><button class="btn" data-act="impcancel">Close</button>`:
  s?`<p><b>${s.rows} rows</b> for ${s.teachers.length} teacher(s), ${s.terms.map(esc).join(' and ')}.</p><p class="small muted">${s.teachers.slice(0,30).map(esc).join('; ')}</p><div class="row" style="margin-top:12px"><button class="btn pri" data-act="impapply">Import and replace</button><button class="btn ghost" data-act="impcancel">Cancel</button></div>`:empty('Checking…')):''}`;
}
function lessonModal(m){
 const l=TT().lessons.find(x=>x.id===m.id)||{day:m.day,first:m.first,last:m.first,subject:'',cls:'',kind:'lesson'};
 const sel=(n,v,list,label)=>`<label class="f">${label}<select id="ls-${n}" name="${n}" data-v="${v}">${opt(list,v)}</select></label>`;
 const ps=PERIODS.map(([a,b],i)=>[i,`${i}: ${a} to ${b}`]);
 return{title:m.id?'Change timetable block':'Add to timetable',body:`<form class="stack" data-form="lesson" autocomplete="off"><div class="two">${sel('day',l.day,DAYS.map((d,i)=>[i+1,d]),'Day')}${sel('kind',l.kind,[['lesson','Lesson'],['meeting','Meeting']],'Type')}</div><div class="two">${sel('first',l.first,ps,'First period')}${sel('last',l.last,ps,'Last period')}</div><div class="two"><label class="f">Subject or meeting<input id="ls-s" name="subject" value="${esc(l.subject)}" required></label><label class="f">Class<input id="ls-c" name="cls" value="${esc(l.cls)}" placeholder="e.g. 9B"></label></div><div class="row between">${m.id?'<button type="button" class="btn ghost" data-act="dellesson">Remove</button>':'<span></span>'}<span class="row"><button type="button" class="btn ghost" data-act="closem">Cancel</button><button class="btn pri">Save</button></span></div></form>`};
}
const lessonsDo=(m,p,b)=>sync(m,'/timetable'+p,b);
const checkImport=async()=>{const d=UI.imp;if(d.errors.length)return;const j=await api('POST','/timetable/import',{rows:d.rows,dry:true});d.summary=j.summary};
const schoolActions={
 ttterm(id){UI.ttterm=id},sched(id){UI.sched=id;UI.imp=null},
 slot(id){const[day,first]=id.split('-').map(Number);UI.modal={type:'lesson',day,first}},
 lesson(id){UI.modal={type:'lesson',id}},
 async dellesson(){const id=UI.modal.id;UI.modal=null;await lessonsDo('DELETE','/lessons/'+id);toast('Removed from the timetable')},
 copyterm(){const from=UI.ttterm||currentTerm(),to=TT().terms.find(t=>t.id!==from),who=UI.tuser,name=TT().people.find(u=>u.id===who).name;
  confirmBox(`Copy to ${to.name}?`,`This replaces ${name}’s ${to.name} timetable.`,'Copy',async()=>{await lessonsDo('POST','/copy',{user:who,from,to:to.id});toast('Copied to '+to.name)})},
 template(){saveFile('synapse-schedule-template.csv',toCSV(templateRows()))},
 exportcsv(){saveFile('synapse-schedules.csv',toCSV(exportRows()))},
 impcancel(){UI.imp=null},
 async impapply(){const d=UI.imp;if(!d?.summary||d.summary.errorCount)return;await lessonsDo('POST','/import',{rows:d.rows});UI.imp=null;UI.sched='table';toast('Schedules imported')},
 assignto(id){UI.modal={type:'task',delegate:true,chosen:[id]};wantPeople()}
};
const schoolForms={
 async lesson(d){await lessonsDo('POST','/lessons',{...d,id:UI.modal.id,user:UI.tuser,term:UI.ttterm||currentTerm()});UI.modal=null;toast('Timetable saved')}
};
function schoolChange(k,el){
 if(k==='tuser')UI.tuser=el.value;
 if(k==='fdate'&&el.value)UI.fdate=el.value;
 if(k==='fper')UI.fper=+el.value;
 if(k==='funit')UI.funit=el.value;
 if((k==='tfrom'||k==='tto')&&el.value){const t=TT().terms.find(x=>x.id===el.dataset.id),next={...t,[k==='tfrom'?'from':'to']:el.value};
  return lessonsDo('PUT','/terms/'+t.id,{from:next.from,to:next.to}).catch(e=>{el.value=el.getAttribute('value');throw e})}
 if(el.dataset.file==='csv'&&el.files[0]){const f=el.files[0];el.value='';if(f.size>5e5)return toast('That file is too large');return f.text().then(x=>{UI.imp=readImport(x);render();return checkImport()})}
}
function saveFile(filename,data){
 const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
