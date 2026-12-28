/* Meeting Rooms: weekly calendar, agendas, minutes written together, management report.
   Everything is saved on the server, which also decides who may read or write each room. */
const MT_STATUS={draft:['Draft','warn'],submitted:['Submitted','ok'],reviewed:['Reviewed','pri']};
const MT={tab:'calendar',room:null,date:null,term:null,week:0,draft:{},doc:false,full:false,fs:false,pick:''};
const NO_MEET={rooms:[],people:[],docs:[],tasks:[],mgmt:false,organiser:false,rev:0};
const MD=()=>S.meet||NO_MEET;
const mtUser=id=>MD().people.find(u=>u.id===id)||user(id);
const mtMgmt=()=>MD().mgmt;
const mtOrganiser=()=>MD().organiser;
/* semesters come from the timetable; until they are set, each half year counts as one */
const mtTerms=()=>{const t=TT()?.terms;if(t?.length)return t;const y=+today().slice(0,4);return[{id:'h1',name:'January to June',from:y+'-01-01',to:y+'-06-30'},{id:'h2',name:'July to December',from:y+'-07-01',to:y+'-12-31'}]};
const mtTerm=d=>mtTerms().find(t=>d>=t.from&&d<=t.to);
const stepper=(act,label)=>`<div class="row" style="gap:4px"><button class="ib" data-act="${act}" data-id="-1" aria-label="Previous week">${ic('caret-left')}</button><button class="btn ghost" data-act="${act}" data-id="0">${label}</button><button class="ib" data-act="${act}" data-id="1" aria-label="Next week">${ic('caret-right')}</button></div>`;

/* ---------- server ---------- */
async function mtApi(method,path,body,opt){const j=await api(method,'/meet'+path,body,opt);if(j.meet)S.meet=j.meet;render();return j}
/* only what a meeting can change; a whole fresh state would drop settings held on this screen */
async function mtRefresh(){const j=await api('GET','/state');for(const k of ['tasks','notifs','projects','users'])S[k]=j[k];render()}
/* other people's writing arrives by asking every few seconds while minutes are open */
let mtPolling=false;
setInterval(async()=>{
 if(mtPolling||!S.meet||document.hidden||!(UI.view==='meetings'||pjView()))return;mtPolling=true;
 try{const j=await api('GET','/meet?since='+S.meet.rev);if(j.meet&&j.meet.rev>=S.meet.rev){S.meet=j.meet;render()}}catch(e){/* the next round tries again */}finally{mtPolling=false}
},5000);

/* ---------- rooms and sessions ---------- */
const mtRooms=()=>MD().rooms;
const mtInRoom=(r,id)=>r.mgmt?mtUser(id).role==='leader':r.by===id||(r.members||[]).includes(id);
const mtManages=r=>mtMgmt()||(!r.mgmt&&r.by===S.me.id);
const mtRoom=id=>mtRooms().find(r=>r.id===id)||pjRooms().find(r=>r.id===id);
const mtSessionId=(r,d)=>'s~'+r.id+'~'+d;
const mtDoc=id=>MD().docs.find(x=>x.id===id);
function mtSession(r,d){
 const doc=mtDoc(mtSessionId(r,d))||{};
 return{...doc,status:doc.status||'draft',start:doc.start||r.start,end:doc.end||r.end,place:doc.place||r.place,date:d,room:r};
}
function mtDates(r,from,to){
 const a=r.from&&r.from>from?r.from:from,b=r.until&&r.until<to?r.until:to,out=[];
 let d=a;while(dow(d)!==+r.day%7&&d<=b)d=addDays(d,1);
 for(;d<=b;d=addDays(d,7))out.push(d);
 return out;
}
const mtItems=(r,d)=>MD().docs.filter(x=>x.kind==='item'&&x.r===r.id&&(!d||x.d===d)).sort((a,b)=>(a.d+a.at).localeCompare(b.d+b.at));
/* meetings appear read-only in the calendar, planner and overview of people in the room */
function meetingsOn(id,dates){
 return mtRooms().filter(r=>mtInRoom(r,id)).flatMap(r=>dates.filter(d=>mtTerm(d)&&mtDates(r,d,d).length).map(d=>mtSession(r,d)).filter(s=>!s.cancelled).map(s=>({id:'M:'+r.id+':'+s.date,user:id,date:s.date,start:s.start,end:s.end,title:r.name,kind:'lesson',tag:'Meeting',color:r.mgmt?'var(--primary)':'#2f8a62'})));
}
let mtMemo={};
function myMeetings(){
 if(!S.meet)return[];const key=today();
 if(mtMemo.src!==S.meet||mtMemo.key!==key)mtMemo={src:S.meet,key,list:meetingsOn(S.me.id,Array.from({length:140},(_,i)=>addDays(key,i-35)))};
 return mtMemo.list;
}
const mtDefaultDate=(r,t)=>{const all=mtDates(r,t.from,t.to);return all.find(d=>d>=today())||all[all.length-1]||null};
/* ---------- views ---------- */
function meetingsView(){
 if(!S.meet)return head('Meeting Rooms','Agendas before the meeting, minutes written together.')+card('Rooms',loadState('meet'));
 const tabs=[['calendar','Calendar'],['room','Minutes'],...(mtMgmt()?[['report','Management report']]:[])];
 if(MT.tab==='report'&&!mtMgmt())MT.tab='calendar';
 return head('Meeting Rooms','Agendas before the meeting, minutes written together, follow-up after.',mtOrganiser()?`<button class="btn pri" data-act="mtnewroom">${ic('plus')} Create room</button>`:'')+
 `<div class="tabs">${tabs.map(([id,l])=>`<button class="${MT.tab===id?'on':''}" data-act="mttab" data-id="${id}">${l}</button>`).join('')}</div>`+
 `<div class="mtbody" data-key="mt-${MT.tab}-${MT.doc?'semester':'one'}">`+(mtRooms().length?({calendar:mtCalendar,room:mtRoomView,report:mtReport}[MT.tab])():card('No rooms yet',empty('You are not in a meeting room. A meeting organiser can add you to one.')))+'</div>';
}
function mtCalendar(){
 const ws=addDays(weekStart(today()),7*MT.week+([0,6].includes(dow(today()))?7:0)),days=[0,1,2,3,4].map(i=>addDays(ws,i)),rooms=mtRooms();
 const col=d=>rooms.filter(r=>mtTerm(d)&&mtDates(r,d,d).length).map(r=>mtSession(r,d)).sort((a,b)=>a.start.localeCompare(b.start))
  .map(s=>`<button class="mtev ${s.room.mgmt?'mg':''} ${s.cancelled?'off':''}" data-act="mtopen" data-id="${s.room.id}" data-d="${d}" data-key="${s.room.id}${d}"><b>${esc(s.room.name)}</b><span>${s.start}–${s.end}</span><span class="small">${s.cancelled?'Cancelled':esc(s.place||'')}</span></button>`).join('')||'<p class="small muted">No meeting</p>';
 const next=days.concat(days.map(d=>addDays(d,7))).filter(d=>d>=today()).flatMap(d=>rooms.filter(r=>mtTerm(d)&&mtDates(r,d,d).length).map(r=>mtSession(r,d))).find(s=>!s.cancelled);
 return card('Week of '+fmt(ws),`<div class="xscroll"><div class="mtweek">${days.map(d=>`<div><b class="small">${fmt(d)}</b>${col(d)}</div>`).join('')}</div></div>`,stepper('mtweek','Next meetings'))+
 (next?card('Agenda for the next meeting: '+esc(next.room.name),`<p class="small muted">${fmt(next.date)}, ${next.start}. Add your point before the meeting.</p><div class="list">${mtItems(next.room,next.date).map(i=>`<div data-key="${i.id}">${avatar(i.by)}<span class="grow"><b>${esc(i.title)}</b><br><span class="small muted">${esc(mtUser(i.by).name)}</span></span></div>`).join('')||empty('Nothing on the agenda yet.')}</div>${mtAgendaForm(next.room,next.date,'cal')}`):'');
}
const mtAgendaForm=(r,d,where)=>`<form class="row wrap" data-form="mtagenda" style="margin-top:12px"><input type="hidden" name="r" value="${r.id}"><input type="hidden" name="d" value="${d}"><input id="mt-ag-${where}" name="title" placeholder="My agenda point" required maxlength="140" style="flex:1;min-width:180px"><button class="btn pri">Add to agenda</button></form>`;


/* ---------- people, links and tasks ---------- */
const mtPics=i=>i.pics||[];
const mtNames=ids=>ids.map(id=>mtUser(id).name).join(', ');
const mtUrls=s=>[...new Set((String(s||'').match(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi)||[]).map(u=>u.replace(/[.,;:!?)\]]+$/,'')))];
const mtHref=u=>/^www\./i.test(u)?'https://'+u:u;
const mtLinks=s=>{const l=mtUrls(s);return`<div class="mtlinks" data-key="links" ${l.length?'':'hidden'}>${l.map(u=>`<a href="${esc(mtHref(u))}" target="_blank" rel="noopener noreferrer">${ic('link')} ${esc(u.replace(/^https?:\/\//i,'').slice(0,60))}</a>`).join('')}</div>`};
const mtTasksOf=i=>MD().tasks.filter(t=>t.item===i.id);
const mtDone=i=>{const t=mtTasksOf(i);return !!i.done||(t.length>0&&t.every(x=>x.status==='completed'))};
/* what Submit will send: one task per person for every follow-up */
const mtPlan=(r,d)=>mtItems(r,d).filter(i=>i.type!=='note'&&i.act?.trim()&&mtPics(i).length).map(i=>({item:i.id,title:i.act.trim().slice(0,200),due:i.due||addDays(d,7),pics:mtPics(i)}));
function mtPending(r,d){
 const have=MD().tasks.filter(t=>t.r===r.id&&t.d===d),want=mtPlan(r,d).flatMap(p=>p.pics.map(u=>({u,...p}))),match=w=>have.find(t=>t.item===w.item&&t.assignee===w.u);
 return{add:want.filter(w=>!match(w)),change:want.filter(w=>{const t=match(w);return t&&(t.title!==w.title||t.due!==w.due)}),drop:have.filter(t=>t.status!=='completed'&&!want.some(w=>w.item===t.item&&w.u===t.assignee))};
}

/* a text box that survives live updates while you type */
function mtField(doc,field,value,label,lock,hint,cls=''){
 const key=doc.id+'|'+field,v=MT.draft[key]??value??'';
 const e=doc.typing,other=e&&e.f===field&&e.u!==S.me.id&&Date.now()-e.at<8000?mtUser(e.u).name:'';
 return`<div class="mtf ${cls}" data-key="f-${field}"><textarea id="${key.replace(/\W/g,'_')}" rows="1" aria-label="${label}" placeholder="${lock?'':hint}" data-input="mtfield" data-change="mtdone" data-id="${key}" maxlength="${field==='title'?200:field==='act'?500:3000}" ${lock||other?'readonly':''}>${esc(v)}</textarea><span class="mttyping" ${other?'':'hidden'}>${esc(other)} is typing</span></div>`;
}
/* grow text boxes to fit their text */
function mtGrow(){document.querySelectorAll('.paper textarea').forEach(t=>{t.style.height='0';t.style.height=t.scrollHeight+'px'})}
addEventListener('resize',()=>mtGrow());

function mtRoomView(){
 const rooms=mtRooms();
 let r=rooms.find(x=>x.id===MT.room);if(!r){r=rooms[0];MT.room=r.id;MT.date=null}
 const term=mtTerms().find(t=>t.id===MT.term)||mtTerm(today())||mtTerms()[0];MT.term=term.id;
 const dates=mtDates(r,term.from,term.to);
 if(!dates.includes(MT.date))MT.date=mtDefaultDate(r,term);
 const list=`<div class="mtrooms">${rooms.map(x=>`<button class="${x.id===r.id?'on':''}" data-act="mtroom" data-id="${x.id}" data-key="${x.id}"><b>${esc(x.name)}</b><span class="small">${DAYS[x.day-1]} ${x.start}–${x.end}</span>${x.mgmt?'<span class="tag pri">Management only</span>':''}</button>`).join('')}</div>`;
 const bar_=`<div class="row wrap between mtterms"><div class="tabs">${mtTerms().map(t=>`<button class="${t.id===term.id?'on':''}" data-act="mtterm" data-id="${t.id}">${t.name}</button>`).join('')}</div><div class="row wrap"><button class="btn" data-act="mtdoc">${ic(MT.doc?'calendar-blank':'files')} ${MT.doc?'One meeting':'Whole semester'}</button><button class="btn" data-act="mtpdf">${ic('file-pdf')} PDF</button>${!MT.doc&&MT.date?`<button class="btn" data-act="mtfull">${ic('arrows-out')} Full screen</button>`:''}${mtManages(r)?`<button class="btn ghost" data-act="mteditroom">${ic('pencil-simple')} Rename or edit room</button>`:''}</div></div>`;
 return`<div class="mtlayout">${list}<div class="stack">${bar_}${MT.doc?mtSemester(r,term):mtOne(r,term,dates)}</div></div>`;
}
/* bring the chosen week into view, once each time it changes, so scrolling the strip by hand is left alone */
let mtShown='';
function mtShowDate(){const on=document.querySelector('#scroll .mtdates .on'),key=on?MT.room+MT.date:'';if(on&&key!==mtShown){const l=on.parentElement;l.scrollLeft+=on.getBoundingClientRect().left-l.getBoundingClientRect().left-l.clientWidth/2+on.offsetWidth/2}mtShown=key}
function mtButtons(r,s,items){
 const p=s.status==='draft'?null:mtPending(r,MT.date),dirty=p&&(p.add.length||p.change.length||p.drop.length),locked=s.status==='reviewed'||s.cancelled;
 return`${locked?'':`<button class="btn" data-act="mtnew" data-id="point">${ic('plus')} Agenda point</button><button class="btn" data-act="mtnew" data-id="note">${ic('megaphone')} Announcement</button>`}${s.status==='draft'&&items.length?`<button class="btn pri" data-act="mtsubmit">Submit</button>`:''}${s.status==='submitted'&&dirty?`<button class="btn pri" data-act="mtsubmit">Send task updates</button>`:''}${s.status==='submitted'&&mtMgmt()?`<button class="btn" data-act="mtreview">Mark reviewed</button>`:''}${s.status!=='draft'&&mtMgmt()?`<button class="btn" data-act="mtreopen">Reopen</button>`:''}`;
}
function mtItem(r,i,n,locked){
 const note=i.type==='note',pics=mtPics(i),open=MT.pick===i.id&&!locked,docs=mtTasksOf(i);
 return`<section class="mtitem" data-key="${i.id}"><div class="mthead" data-key="head"><span class="mtnum">${n+1}.</span>${mtField(i,'title',i.title,'Title',locked,note?'Announcement title':'Agenda title','mttitle')}${!locked&&(i.by===S.me.id||mtManages(r))?`<button class="mtx" data-act="mtdelitem" data-id="${i.id}" aria-label="Remove">${ic('trash')}</button>`:''}</div>
 ${mtField(i,'desc',i.desc,'Description',locked,note?'Write the announcement. Links can be pasted here.':'Description and discussion. Links can be pasted here.')}${mtLinks(MT.draft[i.id+'|desc']??i.desc)}${mtShots(i,!locked)}${!locked?`<div class="mtpicrow" data-key="picrow"><button class="mtadd" data-act="mtimgadd" data-id="${i.id}">${ic('image')} Add picture</button><span>or paste it while typing here</span></div>`:''}
 ${note?'<p class="mtkind" data-key="kind">Announcement</p>':`<div class="mtline" data-key="dec"><b>Decision:</b>${mtField(i,'dec',i.dec,'Decision',locked,'Type the decision')}</div>
 <div class="mtline" data-key="act"><b>Follow-up:</b>${mtField(i,'act',i.act,'Follow-up action',locked,'Type the action, then @ to assign')}</div>
 <div class="mtwho" data-key="who">${pics.map(u=>`<span class="mtat" data-key="${u}">@${esc(mtUser(u).name)}${docs.find(t=>t.assignee===u)?.status==='completed'?' ✓':''}</span>`).join('')}${locked?'':`<button class="mtadd" data-act="mtpick" data-id="${i.id}" aria-expanded="${open}">${ic('at')} ${pics.length?'Edit people':'Assign people'}</button>`}<label class="mtdue">Due <input id="due-${i.id.replace(/\W/g,'_')}" type="date" data-change="mtdue" data-id="${i.id}" value="${i.due||''}" ${locked?'disabled':''}></label>${r.project?'':mtProjPick(i,locked)}</div>
 ${open?`<div class="mtmenu" data-key="menu"><span class="small">Person in charge, more than one is fine</span>${MD().people.filter(u=>mtInRoom(r,u.id)).map(u=>`<button data-act="mtwho" data-id="${i.id}" data-u="${u.id}" data-key="${u.id}" aria-pressed="${pics.includes(u.id)}">${ic(pics.includes(u.id)?'check-square':'square',pics.includes(u.id))} ${esc(u.name)}</button>`).join('')}<button class="mtclose" data-act="mtpick" data-id="">Done</button></div>`:''}`}</section>`;
}

/* older records marked "late" count as present */
const mtAtt=(doc,id)=>doc['att_'+id]==='late'?'present':doc['att_'+id]||'';

/* ---------- pictures in the minutes ---------- */
const mtImgs=i=>i.imgs||[];
const mtSrc=id=>'/api/meet/images/'+encodeURIComponent(id);
const mtShots=(i,edit)=>{const l=mtImgs(i);return l.length?`<div class="mtimgs" data-key="imgs">${l.map((p,n)=>`<figure data-key="img${p.id}"><img src="${mtSrc(p.id)}" alt="Picture ${n+1}: ${esc(i.title||'agenda point')}" loading="lazy">${edit?`<button class="mtimgx" data-act="mtimgdel" data-id="${p.id}" aria-label="Remove picture ${n+1}">${ic('x')}</button>`:''}</figure>`).join('')}</div>`:''};
/* shrink to at most this size and save as JPEG */
async function mtShrink(blob,max){
 const m=await createImageBitmap(blob),k=Math.min(1,max/Math.max(m.width,m.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(m.width*k));c.height=Math.max(1,Math.round(m.height*k));
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(m,0,0,c.width,c.height);
 return{canvas:c,w:c.width,h:c.height,data:c.toDataURL('image/jpeg',.85)};
}
async function mtAddPics(itemId,files){
 toast(files.length>1?'Adding pictures…':'Adding picture…');
 let done=0;
 for(const file of files){
  try{
   const p=await mtShrink(file,1600),jpg=await new Promise(ok=>p.canvas.toBlob(ok,'image/jpeg',.85));
   await mtApi('POST','/items/'+encodeURIComponent(itemId)+'/images',null,{body:jpg,headers:{'X-Synapse':'1','Content-Type':'application/octet-stream'}});done++;
  }catch(e){toast(e.message||'That picture could not be added.')}
 }
 if(done)toast(done>1?done+' pictures added':'Picture added');
}
document.addEventListener('paste',e=>{
 if(!((UI.view==='meetings'&&MT.tab==='room')||(pjView()&&PJ.id&&PJ.tab==='minutes')))return;
 const files=[...(e.clipboardData?.items||[])].filter(x=>x.kind==='file'&&x.type.startsWith('image/')).map(x=>x.getAsFile()).filter(Boolean);
 if(!files.length)return;
 e.preventDefault();
 const item=e.target.closest?.('.mtitem')||document.activeElement?.closest?.('.mtitem');
 if(!item)return toast('Click inside an agenda point first, then paste.');
 mtAddPics(item.dataset.key,files);
});
function mtProjPick(i,locked){
 const list=pjAll().filter(p=>p.inside).map(p=>[p.id,p.name]);
 if(i.proj&&!list.some(x=>x[0]===i.proj))list.push([i.proj,'Another project']);
 if(!list.length)return'';
 return`<label class="mtdue">Project <select id="pl-${i.id.replace(/\W/g,'_')}" data-change="mtproj" data-id="${i.id}" data-v="${i.proj||''}" ${locked?'disabled':''}>${opt([['','Not linked'],...list],i.proj||'')}</select></label>`;
}

/* the minutes as one sheet of A4 paper */
function mtPaper(r,s){
 const d=MT.date,sid=mtSessionId(r,d),items=mtItems(r,d),locked=s.status==='reviewed'||s.cancelled,sdoc=mtDoc(sid)||{};
 const members=MD().people.filter(u=>mtInRoom(r,u.id)),clash=id=>(TT()?lessonsOn(id,d):[]).some(l=>l.start<s.end&&s.start<l.end);
 return`<article class="paper" data-key="paper-${sid}">
 <header data-key="ph"><img src="${SCHOOL_LOGO.src}" alt="SD-SMP-SMA Pribadi, Depok"><div><h2>Meeting Minutes</h2><p>${esc(r.name)}</p></div></header>
 <p class="mtmeta" data-key="meta">${fmt(d)} ${d.slice(0,4)} · ${s.start}–${s.end} · ${esc(s.place||'Room not set')} · ${s.cancelled?'Cancelled':MT_STATUS[s.status][0]+(s.status!=='draft'?' by '+esc(mtUser(s.stamp).name):'')}</p>
 ${locked?`<div class="mtlock" data-key="lock">${ic('lock')} <span>${s.cancelled?'This meeting is cancelled, so the minutes cannot be edited.':'These minutes are reviewed and locked.'}</span>${!s.cancelled&&mtMgmt()?'<button data-act="mtreopen">Reopen to edit</button>':''}</div>`:''}
 <div class="mtatt" data-key="att"><b>Attendance</b>${locked?'':`<button class="mtall" data-key="all" data-act="mtallpresent">${ic('checks')} All present</button>`}${members.map(u=>`<label data-key="${u.id}" title="${clash(u.id)?'Has a class at this time':''}">${esc(u.name)}${clash(u.id)?' *':''}<select id="att-${u.id}" data-change="mtatt" data-id="${u.id}" data-v="${mtAtt(sdoc,u.id)}" ${locked?'disabled':''}>${opt([['','—'],['present','Present'],['excused','Excused'],['absent','Absent']],mtAtt(sdoc,u.id))}</select></label>`).join('')}</div>
 ${items.map((i,n)=>mtItem(r,i,n,locked)).join('')||`<p class="mtblank" data-key="blank">${locked?'Nothing was recorded.':'Add an agenda point or an announcement to start writing.'}</p>`}
 </article>`;
}
function mtCarried(r,locked){
 const d=MT.date,carried=mtItems(r).filter(x=>x.d<d&&!x.moved&&x.type!=='note'&&((x.act&&!mtDone(x))||(!x.act&&!x.dec)));
 return (carried.length&&!locked?card('From earlier meetings',`<div class="list">${carried.map(x=>`<div data-key="${x.id}"><span class="grow"><b>${esc(x.act||x.title)}</b><br><span class="small muted">${fmt(x.d)}${mtPics(x).length?', '+esc(mtNames(mtPics(x))):''}${x.due&&x.due<today()?', overdue':''}</span></span>${x.act?`<button class="btn ghost" data-act="mtdonea" data-id="${x.id}">Mark done</button>`:''}<button class="btn" data-act="mtcarry" data-id="${x.id}">Discuss again</button></div>`).join('')}</div>`):'');
}
function mtOne(r,term,dates){
 const d=MT.date;if(!d)return card(esc(r.name),empty('No meeting dates in this semester.'));
 const s=mtSession(r,d),items=mtItems(r,d),locked=s.status==='reviewed'||s.cancelled;
 const chips=`<div class="mtdates" role="list">${dates.map((x,i)=>{const n=mtItems(r,x).length;return`<button class="${x===d?'on':''} ${n?'has':''}" data-act="mtdate" data-id="${x}" data-key="${x}"><span class="small">Week ${i+1}</span><b>${fmt(x).replace(/^\w+ /,'')}</b></button>`}).join('')}</div>`;
 if(MT.full)return chips+card('Full screen',empty('The minutes are open in full screen.'));
 return chips+`<div class="row wrap mtbar" data-key="bar">${mtButtons(r,s,items)}${mtManages(r)?`<button class="btn ghost" data-act="mtedit">${ic('clock')} Change time or room</button>`:''}</div>`+
  mtPaper(r,s)+
  mtCarried(r,locked);
}
/* presentation: the same sheet, fitted to the screen width, scrolling down, still editable */
function mtFull(){
 if(!MT.full||!(UI.view==='meetings'||pjView()))return'';
 const r=mtRoom(MT.room);if(!r||!MT.date){MT.full=false;return''}
 const s=mtSession(r,MT.date);
 return`<div class="mtfull" data-key="mtfull" role="dialog" aria-label="Full screen minutes"><div class="mtfullbar" data-key="fb"><b>${esc(r.name)}</b><span class="grow"></span>${mtButtons(r,s,mtItems(r,MT.date))}<button class="btn" data-act="mtfull">${ic('arrows-in')} Exit</button></div>${mtPaper(r,s)}</div>`;
}
function mtSemester(r,term){
 const dates=mtDates(r,term.from,term.to).filter(d=>mtItems(r,d).length);
 return card(esc(r.name)+': '+term.name+' agenda',dates.length?dates.map(d=>{const s=mtSession(r,d);return`<div class="mtweekrow" data-key="${d}"><div class="row between wrap"><button class="btn ghost" data-act="mtdate" data-id="${d}"><b>${fmt(d)}</b></button><span class="tag ${MT_STATUS[s.status][1]}">${MT_STATUS[s.status][0]}</span></div><ol>${mtItems(r,d).map(i=>`<li><b>${esc(i.title||'Untitled')}</b>${i.type==='note'?' <span class="tag">Announcement</span>':''}${i.desc?`<br><span style="white-space:pre-line">${esc(i.desc)}</span>${mtLinks(i.desc)}`:''}${mtShots(i,false)}${i.dec?`<br>Decision: ${esc(i.dec)}`:''}${i.act?`<br>Action: ${esc(i.act)}${mtPics(i).length?' ('+esc(mtNames(mtPics(i)))+')':''} ${mtDone(i)?'<span class="tag ok">Done</span>':''}`:''}</li>`).join('')}</ol></div>`}).join(''):empty('Nothing recorded in this semester yet.'));
}
function mtReport(){
 const rooms=mtRooms(),t=today(),term=mtTerm(t)||mtTerms()[0];
 const latest=r=>{const past=mtDates(r,term.from,addDays(t,6)<term.to?addDays(t,6):term.to);return past[past.length-1]};
 const acts=rooms.flatMap(r=>mtItems(r).filter(i=>i.act&&i.type!=='note').map(i=>({...i,room:r,done:mtDone(i)}))).sort((a,b)=>(a.done?1:0)-(b.done?1:0)||(a.due||'9').localeCompare(b.due||'9'));
 return`<div class="dash">${rooms.map(r=>{const d=latest(r),s=d&&mtSession(r,d),n=d?mtItems(r,d).length:0;return`<button class="card stat" data-act="mtopen" data-id="${r.id}" data-d="${d||''}" data-key="${r.id}"><h3>${esc(r.name)}</h3><span class="small muted">${d?fmt(d):'No meeting yet'}</span><span class="tag ${s&&n?MT_STATUS[s.status][1]:''}">${s?.cancelled?'Cancelled':n?MT_STATUS[s.status][0]:'No minutes'}</span><span class="small muted">${n} agenda point${n===1?'':'s'}</span></button>`}).join('')}</div>`+
 card('Follow-up across rooms',acts.length?`<div class="list">${acts.map(i=>`<div data-key="${i.id}"><span class="grow"><b>${esc(i.act)}</b><br><span class="small muted">${esc(i.room.name)}, ${fmt(i.d)}${mtPics(i).length?' · '+esc(mtNames(mtPics(i))):''}${i.due?' · due '+fmt(i.due):''}</span></span><span class="tag ${i.done?'ok':i.due&&i.due<t?'bad':'warn'}">${i.done?'Done':i.due&&i.due<t?'Overdue':'Open'}</span><button class="btn ghost" data-act="mtdonea" data-id="${i.id}">${i.done?'Reopen':'Mark done'}</button></div>`).join('')}</div>`:empty('No follow-up actions yet.'));
}

/* ---------- modals ---------- */
function meetModal(m){
 const form=(name,inner,btn,extra='')=>`<form class="stack" data-form="${name}">${inner}<div class="row wrap" style="justify-content:flex-end">${extra}<button type="button" class="btn ghost" data-act="closem">Cancel</button><button class="btn pri">${btn}</button></div></form>`;
 if(m.type==='mtroom'){
  const r=m.id?mtRoom(m.id):{name:'',day:4,start:'13:30',end:'15:00',place:'',members:[],from:today(),until:mtTerms().at(-1).to};
  const fields=`<label class="f">Room name<input id="rm-n" name="name" value="${esc(r.name)}" required maxlength="60"></label><div class="two"><label class="f">Every<select id="rm-d" name="day" data-v="${r.day}">${opt(DAYS.map((x,i)=>[String(i+1),x]),String(r.day))}</select></label><label class="f">Meeting room<input id="rm-p" name="place" value="${esc(r.place||'')}" maxlength="60"></label><label class="f">Start<input id="rm-s" type="time" name="start" value="${r.start}" required></label><label class="f">End<input id="rm-e" type="time" name="end" value="${r.end}" required></label><label class="f">Repeat from<input id="rm-f" type="date" name="from" value="${r.from||mtTerms()[0].from}" required></label><label class="f">Until<input id="rm-u" type="date" name="until" value="${r.until||mtTerms().at(-1).to}" required></label></div>${r.mgmt?'<p class="small muted">All management members attend this room.</p>':`<fieldset class="mtpick"><legend class="small muted">Members</legend>${MD().people.filter(u=>u.id!==S.me.id||m.id).map(u=>`<label class="row"><input type="checkbox" name="m_${u.id}" id="rm-m-${u.id}" ${(r.members||[]).includes(u.id)?'checked':''}> ${esc(u.name)}</label>`).join('')}</fieldset>`}${!m.id&&mtMgmt()?'<label class="row"><input type="checkbox" name="mgmt" id="rm-mg"> Management only</label>':''}`;
  return{title:m.id?'Room settings':'Create a meeting room',body:form('mtroom',fields,m.id?'Save room':'Create room',m.id&&!r.fixed?'<button type="button" class="btn ghost" data-act="mtdelroom">Delete room</button>':'')};
 }
 const r=mtRoom(MT.room),s=mtSession(r,MT.date);
 return{title:'Change time or room',body:form('mtsession',`<p class="muted">${esc(r.name)}, ${fmt(s.date)}</p><div class="two"><label class="f">Start<input id="se-s" type="time" name="start" value="${s.start}" required></label><label class="f">End<input id="se-e" type="time" name="end" value="${s.end}" required></label></div><label class="f">Meeting room<input id="se-p" name="place" value="${esc(s.place||'')}" maxlength="60"></label><label class="row"><input type="checkbox" name="cancel" id="se-c" ${s.cancelled?'checked':''}> Cancel this meeting (holiday or postponed)</label>`,'Save')};
}

/* ---------- actions ---------- */
const mtCur=()=>{const r=mtRoom(MT.room);return{r,path:'/session/'+r.id+'/'+MT.date}};
const mtItem_=id=>mtDoc(id);
const mtPatch=(id,set)=>{const d=mtDoc(id);if(d)Object.assign(d,set);render();return mtApi('PATCH','/items/'+encodeURIComponent(id),set)};
const mtAdd=(r,d,title,extra={})=>mtApi('POST','/items',{room:r.id,day:d,title,...extra});
const mtLeaveFull=()=>{MT.full=false;if(MT.fs){MT.fs=false;if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{})}};
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&MT.fs){MT.fs=false;MT.full=false;render()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!UI.modal&&(MT.pick||MT.full)){if(MT.pick)MT.pick='';else mtLeaveFull();render()}});
const mtScript=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>no(new Error('The PDF tool did not load. Check your connection.'));document.head.append(s)});
const meetingActions={
 mttab(id){MT.tab=id;mtLeaveFull()},mtweek(n){MT.week=+n?MT.week+ +n:0},
 mtopen(id,el){MT.tab='room';MT.room=id;MT.doc=false;const d=el.dataset.d;MT.date=d||null;MT.term=d?mtTerm(d)?.id:null},
 mtroom(id){MT.room=id;MT.date=null},mtterm(id){MT.term=id;MT.date=null},mtdate(id){MT.date=id;MT.doc=false;MT.pick=''},mtdoc(){MT.doc=!MT.doc},
 mtfull(){
  if(MT.full)return mtLeaveFull();
  MT.full=true;MT.pick='';
  document.documentElement.requestFullscreen?.().then(()=>{MT.fs=true}).catch(()=>{});
 },
 async mtnew(type){const{r}=mtCur(),j=await mtAdd(r,MT.date,'',type==='note'?{type:'note'}:{});const t=document.getElementById((j.id+'|title').replace(/\W/g,'_'));t?.focus();t?.scrollIntoView({block:'center',behavior:'smooth'})},
 mtpick(id){MT.pick=MT.pick===id?'':id},
 mtwho(id,el){const d=mtDoc(id);if(!d)return;const u=el.dataset.u,now=mtPics(d);return mtPatch(id,{pics:now.includes(u)?now.filter(x=>x!==u):[...now,u]})},
 mtnewroom(){UI.modal={type:'mtroom'}},mteditroom(){UI.modal={type:'mtroom',id:MT.room}},mtedit(){UI.modal={type:'mtsession'}},
 mtdelroom(){const id=UI.modal.id;confirmBox('Delete this room?','Its agendas and minutes will no longer be shown.','Delete room',async()=>{await mtApi('DELETE','/rooms/'+id);MT.room=null;toast('Room deleted')})},
 mtsubmit(){
  const{r,path}=mtCur(),d=MT.date,p=mtPending(r,d),first_=mtSession(r,d).status==='draft';
  const list=mtPlan(r,d).map(x=>`• ${x.title} (due ${fmt(x.due)}): ${mtNames(x.pics)}`).join('\n');
  const skipped=mtItems(r,d).filter(i=>i.type!=='note'&&i.act?.trim()&&!mtPics(i).length).length;
  const text=(list?`These tasks go to each person's My Tasks:\n${list}`:'No tasks will be sent.')+(skipped?`\n\n${skipped} follow-up without a person in charge will not become a task.`:'');
  confirmBox(first_?'Submit these minutes?':'Send task updates?',text,first_?(p.add.length?`Submit and send ${p.add.length} task${p.add.length>1?'s':''}`:'Submit'):'Send updates',async()=>{const j=await mtApi('POST',path+'/submit',{});await mtRefresh();toast(j.sent?`${first_?'Submitted. ':''}${j.sent} task${j.sent>1?'s':''} sent`:first_?'Submitted':'Tasks updated')});
 },
 mtreview(){return mtApi('POST',mtCur().path+'/status',{status:'reviewed'})},mtreopen(){return mtApi('POST',mtCur().path+'/status',{status:'draft'})},
 mtdelitem(id){confirmBox('Remove this point?',mtDoc(id)?.title||'Untitled','Remove',()=>mtApi('DELETE','/items/'+encodeURIComponent(id)))},
 async mtallpresent(){const{r,path}=mtCur();await mtApi('PUT',path,Object.fromEntries(MD().people.filter(u=>mtInRoom(r,u.id)).map(u=>['att_'+u.id,'present'])));toast('Everyone marked present')},
 mtimgadd(id){const input=document.createElement('input');input.type='file';input.accept='image/*';input.multiple=true;input.onchange=()=>mtAddPics(id,[...input.files]);input.click()},
 mtimgdel(id){confirmBox('Remove this picture?','It will be removed from these minutes.','Remove',()=>mtApi('DELETE','/images/'+id))},
 async mtdonea(id){const d=mtDoc(id);await mtPatch(id,{done:!mtDone(d)});await mtRefresh()},
 async mtcarry(id){const x=mtDoc(id),r=mtRoom(x.r);await mtAdd(r,MT.date,x.title||x.act,{desc:x.desc||'',act:x.act||'',pics:mtPics(x)});await mtPatch(id,{moved:true});toast('Added to this agenda')},
 async mtpdf(id){
  if(!window.jspdf){toast('Preparing the PDF…');await mtScript('/vendor/jspdf.umd.min.js')}
  const r=mtRoom(MT.room),term=mtTerms().find(t=>t.id===MT.term),dates=r.project?(id==='all'?pjDates(r).filter(d=>mtItems(r,d).length):[MT.date].filter(Boolean)):MT.doc?mtDates(r,term.from,term.to).filter(d=>mtItems(r,d).length):[MT.date].filter(Boolean);
  if(!dates.length)return toast('Nothing to export yet');
  const pics={};
  for(const d of dates)for(const i of mtItems(r,d))for(const p of mtImgs(i)){try{pics[p.id]=await mtShrink(await(await fetch(mtSrc(p.id))).blob(),1200)}catch(e){/* listed as not available */}}
  saveFile(`minutes-${r.name.replace(/\W+/g,'-')}-${r.project?(id==='all'?'all':MT.date):MT.doc?term.id:MT.date}.pdf`,mtReportPdf(r,dates,pics).output('blob'));
 }
};
const meetingForms={
 async mtagenda(d,f){const r=mtRoom(d.r),title=d.title.trim();if(!r||!title)return;await mtAdd(r,d.d,title);f.reset();toast('Added to the agenda')},
 async mtroom(d){
  const id=UI.modal.id||'new',members=Object.keys(d).filter(k=>k.startsWith('m_')).map(k=>k.slice(2));
  const j=await mtApi('PUT','/rooms/'+id,{name:d.name,day:+d.day,start:d.start,end:d.end,place:d.place,from:d.from,until:d.until,members,mgmt:!!d.mgmt});
  MT.room=j.id;MT.date=null;MT.tab='room';UI.modal=null;toast(id==='new'?'Room created':'Room saved');
 },
 async mtsession(d){await mtApi('PUT',mtCur().path,{start:d.start,end:d.end,place:d.place,cancelled:!!d.cancel});UI.modal=null;toast('Meeting updated')}
};
/* typing: keep a local draft, save after a short pause, and let others see who is writing */
let mtTimer={};
function meetInput(el){
 const key=el.dataset.id,[id,field]=key.split('|');
 /* typing @ in the follow-up opens the people list */
 if(field==='act'&&el.value.endsWith('@')){el.value=el.value.slice(0,-1);MT.pick=id}
 MT.draft[key]=el.value;
 clearTimeout(mtTimer[key]);
 mtTimer[key]=setTimeout(()=>run(()=>mtApi('PATCH','/items/'+encodeURIComponent(id),{[field]:MT.draft[key]??el.value,typing:field})),700);
 mtGrow();
}
async function meetChange(c,el){
 const id=el.dataset.id,v=el.value;
 if(c==='mtdone'){const[doc,field]=id.split('|');clearTimeout(mtTimer[id]);const d=mtDoc(doc);if(d)d[field]=v;delete MT.draft[id];return mtApi('PATCH','/items/'+encodeURIComponent(doc),{[field]:v,typing:''})}
 if(c==='mtproj')return mtPatch(id,{proj:v});
 if(c==='mtdue')return mtPatch(id,{due:v});
 if(c==='mtatt')return mtApi('PUT',mtCur().path,{['att_'+id]:v});
}
