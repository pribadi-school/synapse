/* CA Schedule: teachers book and change Common Assessments and quizzes. Students see them on the CA page. */
const canCa=()=>S.me.admin||(['teacher','counselor','divhead','leader'].includes(S.me.role)&&S.me.level!=='sd');
const CA_CLASSES=['7A','7B','7C','8A','8B','9A','9B','10A','10B','11A','11B','12A','12B'];
const CA_SUBJECTS=[
 ['Cambridge Lower Secondary',['Mathematics','English as a Second Language','Science','Computing','Global Perspective'].map(x=>'Cambridge Lower Secondary '+x)],
 ['Cambridge IGCSE',['Mathematics','English as a Second Language','Physics','Biology','Chemistry','Business'].map(x=>'Cambridge IGCSE '+x)],
 ['Cambridge AS/A Level',['Mathematics','English as a Second Language','Physics','Biology','Chemistry'].map(x=>'Cambridge AS/A Level '+x)],
 ['National and local subjects',['Bahasa Arab','Bahasa Indonesia','Bahasa Sunda','Bahasa Turki','Ekonomi','ICT','Musik','Pendidikan Jasmani, Kesehatan dan Olahraga','Pendidikan Agama Islam','Pendidikan Kewarganegaraan (PKn)','Sejarah','Seni Budaya','Sosiologi']]];
const caShort=s=>s.replace('Pendidikan Jasmani, Kesehatan dan Olahraga','PJOK').replace('Pendidikan Agama Islam','PAI').replace('Pendidikan Kewarganegaraan (PKn)','PKn').replace('Cambridge Lower Secondary','LS').replace('Cambridge IGCSE','IGCSE').replace('Cambridge AS/A Level','AS/A').replace('as a Second Language','ESL');
/* one colour per grade, the same as on the student page; grade 10's yellow needs dark text */
const CA_GRADE={7:'#2f6bf0',8:'#7c4ae8',9:'#c02c8f',10:'#f0a81b',11:'#087a86',12:'#17835a'};
const caTint=c=>{const g=parseInt(c,10);if(!g)return'--c:var(--primary);--on:var(--on-primary)';return`--c:${CA_GRADE[g]};--on:${g===10?'#2b1d00':'#fff'}`};
/* on a weekend the coming week is the one people want */
const caFirst=t=>weekStart(dow(t)%6?t:addDays(t,2));
function caGrid(){
 const c=S.ca,now=c.today,cls=UI.caClass||'All',all=cls==='All',cur=caFirst(now),old=c.entries.length?weekStart(c.entries[0].date):cur,min=old<cur?old:cur,week=UI.caWeek>min?UI.caWeek:UI.caWeek?min:cur,days=[0,1,2,3,4].map(i=>addDays(week,i));
 const at=(d,p)=>c.entries.find(e=>e.cls===cls&&e.date===d&&e.period===p);
 const cell=(d,p)=>{const e=at(d,p),where=`${fmt(d)}, period ${p}`;
  if(d<now)return e?`<div class="caslot booked past ${e.type==='Quiz'?'quiz':''}" title="${esc(e.subject)}, ${esc(e.teacher)}"><b>${e.type==='Quiz'?'Quiz':'CA'}</b><span>${esc(caShort(e.subject))}</span><span class="small">${esc(e.teacher)}</span></div>`:'<div class="caslot past"></div>';
  if(e)return`<button class="caslot booked ${e.type==='Quiz'?'quiz':''}" data-act="caedit" data-id="${esc(e.id)}" title="${esc(e.subject)}, ${esc(e.teacher)}" aria-label="Change ${esc(e.type)} ${esc(e.subject)}, ${where}"><b>${e.type==='Quiz'?'Quiz':'CA'}</b><span>${esc(caShort(e.subject))}</span><span class="small">${esc(e.teacher)}</span></button>`;
  return`<button class="caslot" data-act="caadd" data-id="${d}_${p}_${cls}" aria-label="Book ${where}">${ic('plus')}</button>`};
 /* every class at once: what is booked each day; a class is opened to book its periods */
 const chip=(e,past)=>{const inner=`<b>P${e.period} ${e.type==='Quiz'?'Quiz':'CA'}</b><span>${esc(caShort(e.subject))}</span><span class="small">${esc(e.teacher)}</span>`,kind=`caslot booked ${e.type==='Quiz'?'quiz':''}`;
  return past?`<div class="${kind} past" title="${esc(e.subject)}, ${esc(e.teacher)}">${inner}</div>`:`<button class="${kind}" data-act="caedit" data-id="${esc(e.id)}" title="${esc(e.subject)}, ${esc(e.teacher)}" aria-label="Change ${esc(e.type)} ${esc(e.subject)}, class ${esc(e.cls)}, ${fmt(e.date)}, period ${e.period}">${inner}</button>`};
 const dayCell=(d,x)=>{const list=c.entries.filter(e=>e.cls===x&&e.date===d).sort((a,b)=>a.period-b.period);
  if(list.length)return list.map(e=>chip(e,d<now)).join('');
  return d<now?'<div class="caslot past"></div>':`<button class="caslot" data-act="caclass" data-id="${x}" aria-label="Book class ${x}">${ic('plus')}</button>`};
 const rows=all?CA_CLASSES.map(x=>`<tr style="${caTint(x)}"><th><button class="cacls on" data-act="caclass" data-id="${x}" aria-label="Open class ${x}">${x}</button></th>${days.map(d=>`<td>${dayCell(d,x)}</td>`).join('')}</tr>`)
  :[1,2,3,4,5,6,7,8,9].map(p=>`<tr><th>P${p}</th>${days.map(d=>`<td>${cell(d,p)}</td>`).join('')}</tr>`);
 return card(all?'All classes':'Book a period',`<div class="caclasses" role="group" aria-label="Class">${['All',...CA_CLASSES].map(x=>`<button class="cacls ${x===cls?'on':''}" style="${caTint(x)}" data-act="caclass" data-id="${x}" aria-pressed="${x===cls}">${x}</button>`).join('')}</div><div class="row wrap" style="margin-top:12px"><span class="grow"></span><button class="btn" data-act="caweek" data-id="${addDays(week,-7)}" ${week<=min?'disabled':''} aria-label="Previous week">‹</button><b>${fmt(days[0])} – ${fmt(days[4])}</b><button class="btn" data-act="caweek" data-id="${addDays(week,7)}" aria-label="Next week">›</button>${week!==cur?`<button class="btn" data-act="caweek" data-id="${cur}">This week</button>`:''}</div>
 <div class="xscroll" style="margin-top:6px"><table class="cagrid ${all?'all':''}" style="${caTint(cls)}"><thead><tr><th></th>${days.map(d=>`<th class="${d===now?'today':''}">${fmt(d)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>${all?'<p class="small muted">Tap a class, or a plus, to see its periods and book one.</p>':''}`);
}
V.ca=()=>{
 const c=S.ca,title=head('CA Schedule','Common Assessments and quizzes. Students see your changes on the CA page straight away.',c?`<div class="row wrap"><a class="btn" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${ic('arrow-square-out')} Student page</a><button class="btn" data-act="reload" data-id="ca">Refresh</button></div>`:'');
 if(!canCa())return head('CA Schedule','Only SMP–SMA teachers and school leadership can use this page.');
 if(!c)return title+card('Schedule',loadState('ca'));
 const setup=c.admin?card('Connection to the CA app',`<div class="row wrap"><p class="muted grow">${c.connected?'A new key replaces the old one; add it to the CA app again.':'Make a key, then add it to the CA app’s settings.'}</p><button class="btn" data-act="casetup">${c.connected?'Make a new key':'Connect'}</button></div>`):'';
 if(c.entries)return title+caGrid()+setup;
 return title+card('Not available yet',`<p class="muted">${esc(c.error||'An administrator needs to connect the CA schedule first.')}</p>`)+setup;
};
function caModal(m,form){
 const e=m.id?S.ca?.entries?.find(x=>x.id===m.id):null,[date,period,cls]=m.slot.split('_');
 const known=CA_SUBJECTS.some(([,l])=>l.includes(e?.subject));
 return{title:e?'Edit booking':'Book this period',body:form('ca',`<p class="muted">Class ${esc(cls)} · ${fmt(date)} · Period ${esc(period)}</p>
  <label class="f">Subject<select id="ca-s" name="subject" data-v="" required><option value="">Choose a subject</option>${e&&!known?`<option selected>${esc(e.subject)}</option>`:''}${CA_SUBJECTS.map(([g,l])=>`<optgroup label="${g}">${l.map(x=>`<option ${e?.subject===x?'selected':''}>${esc(x)}</option>`).join('')}</optgroup>`).join('')}</select></label>
  <label class="f">Type<select id="ca-t" name="type" data-v="">${[['CA','Common Assessment'],['Quiz','Quiz']].map(([v,l])=>`<option value="${v}" ${e?.type===v?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="f">Topic (optional)<input id="ca-o" name="topic" maxlength="120" value="${esc(e?.topic||'')}"></label>
  <label class="f">Teacher name<input id="ca-n" name="teacher" maxlength="60" required value="${esc(e?e.teacher:S.me.name.slice(0,60))}"></label>
  ${e?`<button type="button" class="btn ghost" data-act="cadel" data-id="${esc(e.id)}">${ic('trash')} Delete booking</button>`:''}`,e?'Save changes':'Save booking')};
}
/* The answer carries the fresh week. After a refusal (someone else was first) it is fetched again. */
const caSend=async(method,path,body)=>{try{S.ca=(await api(method,'/ca/'+path,body)).ca}catch(e){S.ca=null;throw e}};
const caActions={
 caweek(w){UI.caWeek=w},
 caclass(c){UI.caClass=c},
 caadd(slot){UI.modal={type:'ca',slot}},
 caedit(id){UI.modal={type:'ca',slot:id,id}},
 cadel(id){confirmBox('Delete this booking?','It disappears from the student page.','Delete booking',async()=>{await caSend('DELETE','entries/'+id);toast('Booking deleted')})},
 casetup(){const go=async()=>{const j=await api('POST','/ca/setup',{});S.ca=null;UI.modal={type:'cakey',key:j.key}};return S.ca?.connected?confirmBox('Make a new key?','Teachers cannot save until the new key is added to the CA app.','Make new key',go):go()}
};
const caForms={
 async ca(d){const m=UI.modal;await caSend(m.id?'PUT':'POST','entries'+(m.id?'/'+m.id:''),m.id?d:{...d,date:m.slot.split('_')[0],period:+m.slot.split('_')[1],cls:m.slot.split('_')[2]});UI.modal=null;toast(m.id?'Booking updated':'Booking saved')}
};
