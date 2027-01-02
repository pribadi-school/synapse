/* What happens when something is pressed, typed or submitted. Changes go to the server; its answer updates S. */
const task=id=>S.tasks.find(t=>t.id===(id||UI.drawer));
/* free blocks on school days, 07:30 to 16:30 */
function slots(t){
 const out=[],len=Math.max(30,Math.min(120,Math.ceil((t.hours*60*(1-t.progress/100)||30)/30)*30)),hm=m=>two(Math.floor(m/60))+':'+two(m%60),n=nowParts(),all=events();
 for(let i=0;i<10&&out.length<3;i++){const d=addDays(today(),i);if(dow(d)%6===0)continue;
  const busy=all.filter(e=>e.date===d&&!e.allDay).map(e=>[mins(e.start),mins(e.end)]);
  for(let s=i?450:Math.max(450,Math.ceil((n.h*60+n.m)/30)*30);s+len<=990;s+=30){if(!busy.some(([a,b])=>s<b&&s+len>a)){out.push({date:d,start:hm(s),end:hm(s+len),late:d>t.due});break}}}
 return out;
}
function parse(text){
 const days=['sunday|minggu|ahad','monday|senin','tuesday|selasa','wednesday|rabu','thursday|kamis','friday|jumat|jum’at',"saturday|sabtu"];
 return text.split(/,|;|\n|\.(?=\s|$)|\s+(?:and then|lalu|kemudian)\s+/i).map(s=>s.trim()).filter(s=>s.length>2).map(raw=>{
  const l=raw.toLowerCase();let date=today(),time='';
  if(/\b(tomorrow|besok)\b/.test(l))date=addDays(today(),1);
  if(/\blusa\b/.test(l))date=addDays(today(),2);
  days.forEach((re,i)=>{if(new RegExp(`\\b(${re})\\b`).test(l))date=addDays(today(),((i-dow(today())+7)%7)||7)});
  const m=l.match(/(?:\bat|\bjam|\bpukul)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm|pagi|siang|sore|malam)?/)||l.match(/\b(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)\b/);
  if(m){let h=+m[1];if(/pm|sore|malam/.test(m[3])&&h<12)h+=12;if(m[3]==='siang'&&h<6)h+=12;if(h<24)time=String(h).padStart(2,'0')+':'+(m[2]||'00')}
  else if(/tonight|malam ini/.test(l))time='20:00';
  const type=/remind|ingatkan|pengingat/.test(l)?'Reminder':/meeting|rapat|appointment|class\b|pertemuan/.test(l)?'Event':/(read|baca|membaca).*(page|halaman|book|buku)/.test(l)?'Reading':/every ?day|daily|setiap hari|tiap hari/.test(l)?'Habit':/^(note|catatan)\b/.test(l)?'Note':'Task';
  let title=raw.replace(/\b(remind me to|ingatkan saya untuk|ingatkan|note:?|catatan:?)\s*/i,'').replace(/\b(on |next |hari )?(tomorrow|today|tonight|besok|lusa|hari ini|malam ini|monday|tuesday|wednesday|thursday|friday|saturday|sunday|senin|selasa|rabu|kamis|jumat|sabtu|minggu|ahad)( depan)?\b/ig,'').replace(/(\bat|\bjam|\bpukul)\s*\d{1,2}([.:]\d{2})?\s*(am|pm|pagi|siang|sore|malam)?/i,'').replace(/\s+/g,' ').trim();
  return{type,title:title.charAt(0).toUpperCase()+title.slice(1),date,time};
 });
}
function answer(q){
 const l=q.toLowerCase(),open=myTasks().filter(t=>t.status!=='completed').sort((a,b)=>a.due>b.due?1:-1),list=a=>a.map(t=>`• ${t.title} (${fmt(t.due)})`).join('\n');
 if(/division|support/.test(l)&&canManage()){const x=team().map(u=>[u,load(u.id)]).filter(x=>x[1].v>=70);return x.length?'These people may need support:\n'+x.map(([u,v])=>`• ${u.name}: ${v.n} active tasks`).join('\n'):'Everyone in your scope has some capacity.'}
 if(/approv|review/.test(l)&&canManage()){const x=mgmtTasks().filter(t=>t.status==='in_review');return x.length?'Awaiting review:\n'+list(x):'Nothing is waiting for review.'}
 if(/mail/.test(l))return !linked('gmail')?'Connect Gmail in Settings and I can list your unread mail.':!S.emails?'Your mail is still loading. Ask again in a moment.':!S.emails.some(m=>m.unread)?'No unread mail.':'Unread mail:\n'+S.emails.filter(m=>m.unread).map(m=>`• ${m.from}: ${m.subject}`).join('\n');
 if(/deadline|remind|due/.test(l))return open.length?'Upcoming deadlines:\n'+list(open.slice(0,4)):'No open deadlines.';
 if(/focus|today|week|organi|time/.test(l))return open.length?`Start with “${open[0].title}”. Then:\n${list(open.slice(1,3))}\nOpen it and choose Find time to work to block your calendar.`:'Your list is clear. A good day for reading.';
 return'I can help with today’s focus, unread mail, deadlines'+(canManage()?', team support and reviews.':' and planning your week.');
}
const confirmBox=(title,text,yes,fn)=>UI.modal={type:'confirm',title,text,yes,fn};
const themed=()=>{const r=document.documentElement;r.classList.add('theming');setTimeout(()=>r.classList.remove('theming'),600)};
const step=(id,s,msg)=>sync('POST',`/tasks/${id}/step`,{step:s}).then(()=>toast(msg));
const finish=t=>step(t.id,'finish',t.review&&t.creator!==S.me.id?'Submitted for review':'Task completed');
const habit=id=>S.habits.find(h=>h.id===id);
const unitPatch=b=>sync('PATCH','/units/'+UI.unit,b);
const adminDo=async(m,p,b)=>{const j=await api(m,'/admin'+p,b);S.admin=j.admin;return j};

/* data that is only fetched when a screen needs it */
const LOAD={
 feedback:()=>api('GET','/feedback'),
 links:()=>api('GET','/links'),
 meet:()=>api('GET','/meet'),
 emails:()=>api('GET','/google/mail'),files:()=>api('GET','/google/drive?q='+encodeURIComponent(UI.drive)),gtasks:()=>api('GET','/google/tasks'),admin:()=>api('GET','/admin'),whitelist:()=>api('GET','/whitelist'),scenes:()=>api('GET','/scenes'),ca:()=>api('GET','/ca'),rooms:()=>api('GET','/rooms'),people:()=>api('GET','/people'),library:()=>api('GET','/library').then(j=>({library:j.books})),
 gevents:()=>api('GET','/google/events?around='+UI.month+'-15').then(j=>{const seen=new Map((S.gevents||[]).map(e=>[e.id,e]));const a=addDays(UI.month+'-15',-40),b=addDays(UI.month+'-15',45);for(const[k,e]of seen)if(e.date>=a&&e.date<=b)seen.delete(k);j.gevents.forEach(e=>seen.set(e.id,e));return{gevents:[...seen.values()]}})};
const loading={};
async function fetchPart(k){
 if(loading[k])return;loading[k]=true;S.failed={...S.failed,[k]:null};
 try{Object.assign(S,await LOAD[k]())}catch(e){S.failed[k]=e.message}finally{loading[k]=false}
 render();
}
function need(){
 const v=UI.view,want=k=>{if(!S[k]&&!S.failed?.[k])fetchPart(k)};
 if(linked('calendar')&&['overview','planner','calendar'].includes(v))want('gevents');
 if(linked('gmail')&&['overview','gmail','assistant'].includes(v))want('emails');
 if(linked('drive')&&v==='drive')want('files');
 if(linked('tasks')&&v==='tasks')want('gtasks');
 if(S.me.admin&&v.startsWith('a_'))want('admin');
 if(v==='whitelist'&&canWhitelist())want('whitelist');
 if(v==='focus'&&canWhitelist())want('scenes');
 if(v==='ca'&&canCa())want('ca');
 if(v==='feedback')want('feedback');
 if(v==='links')want('links');
 if(['overview','planner','calendar','meetings','projects','m_projects'].includes(v))want('meet');
 if(v==='reading'){want('library');if(!UI.room)want('rooms')}
}

const A={
 ...schoolActions,...linkActions,...meetingActions,...projectActions,...readerActions,...moneyActions,...extraActions,...whitelistActions,...sceneActions,...caActions,...roomActions,...peopleActions,...saving(quranActions,Tahfiz),...saving(brainActions,Brain),...saving(boardActions,Brain),
 account(){UI.account=!UI.account},
 bell(){UI.bell=!UI.bell},
 async rate(n){Object.assign(S,await api('PUT','/feedback/rating',{stars:+n}));toast('Thank you for rating! ⭐')},
 nav(id){UI.room=null;S.room=null;if(id==='reading'){S.rooms=null;S.library=null}if(id==='feedback')S.feedback=null;if(id==='links'){S.links=null;UI.linkEdit=UI.linkDel=null}UI.account=false;UI.bell=false;UI.sub=null;if(id==='capture'){UI.capture=null;UI.modal={type:'capture'};return}if(id==='notifications')id='inbox';if(id!=='breathe')Breath.stop();UI.view=id;UI.drawer=null;UI.modal=null;if(id.startsWith('m_')&&canManage())UI.ws='management';else if(!['assistant','settings','inbox','profile','feedback','why'].includes(id)&&!id.startsWith('a_'))UI.ws='personal'},
 ws(id){UI.ws=id;A.nav(id==='management'?'m_overview':'overview')},
 dock(id){if(id==='home'){UI.sub=null;if(UI.view==='overview')$('#scroll').scrollTo({top:0,behavior:still()?'auto':'smooth'});A.nav('overview')}else{UI.sub=UI.sub===id?null:id;if(UI.sub)UI.lastSub=id}},subclose(){UI.sub=null},mini(){prefs().mini=!prefs().mini;savePrefs()},
 ptab(id){UI.ptab=id},plevel(id){UI.plevel=id},announce(){UI.modal={type:'announce'}},person(id){UI.modal={type:'person',id}},
 widgets(){UI.modal={type:'widgets'}},wtoggle(id){const w=prefs().widgets;w[id]=w[id]===false;savePrefs()},
 fav(id){prefs().favs[id]=!prefs().favs[id];savePrefs()},
 async signout(){await Push.disable();Music.stop();Reader.close();flushPrefs();await fetch('/auth/logout',{method:'POST',headers:{'X-Synapse':'1'}});location.href='/login'},
 async alerts(){if(prefs().alerts&&Push.on){await Push.disable();prefs().alerts=false}else prefs().alerts=await Push.enable();savePrefs()},
 async pushon(){if(await Push.enable()){prefs().alerts=true;savePrefs()}},
 pushlater(){try{localStorage.setItem('pushlater','1')}catch(e){/* private window */}},
 medall(){UI.medall=!UI.medall},
 async dose(i){const h=habits().find(x=>x.type==='med'),on=!h.taken[i];h.taken[i]=on;h.value+=on?1:-1;if(on)UI.pop={type:'med',i:+i,done:h.value>=h.target};render();await sync('POST',`/habits/${h.id}/dose`,{dose:+i})},editmed(){UI.modal={type:'med',meds:medDraft(habits().find(h=>h.type==='med')?.meds)}},
 filter(id){UI.filter=id},open(id){UI.modal=null;UI.drawer=id},close(){UI.drawer=null},closem(){UI.modal=null},
 new(){UI.modal={type:'task'};wantPeople()},delegate(){UI.modal={type:'task',delegate:true};wantPeople()},edit(id){UI.modal={type:'task',id,delegate:task(id).assignee!==S.me.id};wantPeople()},
 deltask(id){confirmBox('Delete this task?',task(id).assignee!==task(id).creator?'This removes it for the assignee too.':'This cannot be undone.','Delete task',async()=>{await sync('DELETE','/tasks/'+id);UI.drawer=null;toast('Task deleted')})},
 quick(id){const t=task(id);if(t.status==='completed')return t.review&&t.creator!==S.me.id?toast('This task was approved and is closed'):step(id,'reopen','Task reopened');if(t.status==='assigned')return A.ack(id);if(t.status==='in_review')return toast('Waiting for review');if(t.status==='blocked')return toast('Resume the task first');return finish(t)},
 ack(id){return step(id,'ack','Task acknowledged')},finish(id){return finish(task(id))},block(id){return step(id,'block','Marked as blocked')},unblock(id){return step(id,'unblock','Work resumed')},
 approve(id){return step(id,'approve','Task approved')},return(id){return step(id,'return','Returned for changes')},
 sub(i){return sync('POST',`/tasks/${UI.drawer}/items/${i}/toggle`,{})},
 find(id){UI.drawer=null;UI.modal={type:'slots',id,slots:slots(task(id))}},
 async 'book-slot'(i){const m=UI.modal,s=m.slots[i],t=task(m.id);await sync('POST','/events',{title:'Focus: '+t.title,date:s.date,start:s.start,end:s.end,kind:'focus',task:t.id});UI.modal=null;toast('Focus time added to your calendar')},
 adjust(i){const s=UI.modal.slots[i],t=task(UI.modal.id);UI.modal={...s,type:'event',title:'Focus: '+t.title,taskId:t.id,kind:'focus'}},
 newevent(){UI.modal={type:'event',date:UI.view==='calendar'?UI.day:UI.view==='planner'&&matchMedia('(max-width:600px)').matches?UI.pday||today():today()}},
 pday(id){UI.pday=id},slot(id){const [start,end]=id.split('|');UI.modal={type:'event',date:UI.pday||today(),start,end}},editevent(id){const e=events().find(x=>x.id===id);if(!e||e.allDay||e.kind==='lesson')return;UI.modal={type:'event',id,title:e.title,date:e.date,start:e.start,end:e.end,synced:!!e.google}},delevent(id){const e=events().find(x=>x.id===id);if(!e)return;confirmBox('Delete this event?',e.title+(e.google?'\nIt is also removed from your Google Calendar.':''),'Delete event',async()=>{if(e.kind==='google'){await api('DELETE','/google/events/'+encodeURIComponent(e.google));S.gevents=null;return}await sync('DELETE','/events/'+id);if(e.google)S.gevents=(S.gevents||[]).filter(g=>g.google!==e.google)})},
 day(id){UI.day=id},week(n){UI.week=+n?UI.week+ +n:0},
 month(n){if(+n){const d=new Date(UI.month+'-15T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+ +n);UI.month=d.toISOString().slice(0,7)}else{UI.month=today().slice(0,7);UI.day=today()}if(linked('calendar'))fetchPart("gevents")},
 readall(){return sync('POST','/notifs/read',{})},
 async notif(id){const n=S.notifs.find(x=>x.id===id);UI.bell=false;if(task(n.task))UI.drawer=n.task;else A.nav(n.link&&n.link!=='tasks'?n.link:'inbox');if(!n.read)await sync('POST','/notifs/read',{id})},
 reload(k){S[k]=null;S.failed={}},
 async mail(id){UI.view='gmail';UI.mail=S.emails.find(m=>m.id===id);render();if(UI.mail.body!==undefined)return;const{message}=await api('GET','/google/mail/'+encodeURIComponent(id));Object.assign(S.emails.find(m=>m.id===id)||{},message);if(UI.mail?.id===id)UI.mail=S.emails.find(m=>m.id===id)||message},
 mailtask(){UI.modal={type:'task',title:UI.mail.subject.slice(0,200),desc:(UI.mail.body||'').slice(0,1500)}},
 mailevent(){const p=parse(UI.mail.subject+'. '+(UI.mail.body||'').slice(0,2000)),hit=p.find(x=>x.time)||{};const s=hit.time||'14:00';UI.modal={type:'event',title:UI.mail.subject.slice(0,200),date:hit.date||today(),start:s,end:two(Math.min(23,+s.slice(0,2)+1))+s.slice(2)}},
 gtask(id){const t=S.gtasks.find(x=>x.id===id);UI.modal={type:'task',title:t.title,desc:t.notes,due:t.due}},
 async keepfile(id){const f=S.files.find(x=>x.id===id);await sync('POST','/resources',{title:f.name.slice(0,200),url:f.url});toast('Saved to My Resources')},
 disconnect(){confirmBox('Disconnect Google?','Calendar, Gmail, Drive and Tasks stop showing in Synapse. Nothing is deleted at Google.','Disconnect',async()=>{await sync('DELETE','/google');S.gevents=S.emails=S.files=S.gtasks=null;UI.mail=null;toast('Google disconnected')})},
 tinc(id,el){const t=S.targets.find(x=>x.id===id),v=prog()[id]||0,n=Math.min(t.target,v+ +el.dataset.n);prog()[id]=n;if(v<t.target&&n>=t.target)toast(t.name+' completed for this week');render();return sync('POST',`/targets/${id}/progress`,{add:+el.dataset.n})},
 tdec(id){prog()[id]=Math.max(0,(prog()[id]||0)-1);render();return sync('POST',`/targets/${id}/progress`,{add:-1})},
 tfull(id){const t=S.targets.find(x=>x.id===id),v=(prog()[id]||0)>=t.target?0:t.target;prog()[id]=v;render();return sync('POST',`/targets/${id}/progress`,{value:v})},
 async ackt(){if(S.progress.acked)return;await sync('POST','/targets/ack',{});toast('School targets acknowledged')},
 deltarget(id){confirmBox('Remove this target?','It disappears from everyone’s weekly list, with its history.','Remove target',()=>sync('DELETE','/targets/'+id))},
 newtarget(){UI.modal={type:'target'}},
 book(id){UI.book=id},newbook(){UI.modal={type:'book'}},
 readmore(id,el){return setPage(id,S.books.find(b=>b.id===id).page+ +el.dataset.n)},
 delbook(id){confirmBox('Remove this book?','Its notes and reading history are removed too.','Remove book',async()=>{await sync('DELETE','/books/'+id);UI.book=null})},
 async habit(id){const h=habit(id),was=h.value;h.value=Math.round((h.value+h.step)*10)/10;const done=was<h.target&&h.value>=h.target;UI.pop={type:h.key==='water'?'water':'habit',id,done};if(done)toast(h.name+' done. Your plant grew.');render();await sync('POST',`/habits/${id}/log`,{add:h.step})},
 async undohabit(id){const h=habit(id);if(!h.value)return;h.value=Math.max(0,Math.round((h.value-h.step)*10)/10);render();await sync('POST',`/habits/${id}/log`,{add:-h.step})},
 newhabit(){UI.modal={type:'habit'}},delhabit(id){confirmBox('Remove this habit?','Its history is removed too.','Remove habit',()=>sync('DELETE','/habits/'+id))},
 bpattern(id){Breath.stop();UI.breath.pattern=id},bminutes(n){Breath.stop();UI.breath.minutes=+n},breathe(){UI.breath.on?Breath.stop():Breath.start()},
 bbuzz(){const on=!buzzOn();try{localStorage.setItem('buzz',on?'1':'0')}catch{}if(canBuzz())navigator.vibrate(on?[220]:0);render()},
 delnote(id){confirmBox('Delete this note?','This cannot be undone.','Delete note',()=>sync('DELETE','/notes/'+id))},
 delres(id){return sync('DELETE','/resources/'+id)},
 ask(q){UI.chat.push(['me',q],['',answer(q)])},
 palette(id){themed();Object.assign(prefs(),{palette:id,custom:null});savePrefs()},
 solid(id){themed();prefs().solid=id||null;savePrefs()},
 mode(id){themed();prefs().mode=id;savePrefs()},cards(id){themed();prefs().flat=id==='plain';savePrefs()},motion(id){prefs().motion=id;savePrefs()},art(id){prefs().scene=id;savePrefs();toast('Dashboard illustration updated')},
 yes(){const f=UI.modal.fn;UI.modal=null;return f()},
 unit(id){UI.unit=id;if(UI.view==='m_org'&&S.perms.configure)A.nav('m_config')},
 unlink(id){return unitPatch({unlink:id})},uhead(id){return sync('POST',`/units/${UI.unit}/people`,{user:id,as:'head'})},umember(id){return sync('POST',`/units/${UI.unit}/people`,{user:id,as:'member'})},
 example(){$('#cap').value='Prepare lesson plans tomorrow, meeting with Principal on Friday at 10 AM, read 20 pages tonight, remind me to submit the report next Monday'},
 copy(v){return navigator.clipboard.writeText(v).then(()=>toast('Copied'),()=>toast('Select the text and copy it'))},
 copyreport(){const t=mgmtTasks(),x=Object.keys(LABEL).map(k=>`${LABEL[k]}: ${t.filter(y=>y.status===k).length}`).join('\n');return navigator.clipboard.writeText(x).then(()=>toast('Report copied'),()=>{UI.modal={type:'info',title:'Report',text:x}})},
 padmin(id){const p=S.admin.people.find(x=>x.id===id),go=()=>adminDo('PATCH','/people/'+id,{admin:!p.is_admin});return p.is_admin?go():confirmBox('Make administrator?',p.name+' will be able to manage accounts, apps and the organization.','Make administrator',go)},
 pstatus(id){const p=S.admin.people.find(x=>x.id===id),off=p.status==='active',go=()=>adminDo('PATCH','/people/'+id,{status:off?'suspended':'active'});return off?confirmBox('Suspend this account?',p.name+' is signed out of Synapse at once and cannot use it to open other apps. Apps they already have open stay open until those sessions end.','Suspend',go):go()},
 appedit(id){UI.modal={type:'app',id}},appkey(id){UI.modal={type:'appkey',id}},
 appkeydel(id){confirmBox('Remove the sign-in key?','The app stops accepting Synapse sign-in at once.','Remove key',()=>adminDo('DELETE',`/apps/${id}/key`))}
};
async function setPage(id,v){const b=S.books.find(x=>x.id===id),was=b.page,p=Math.max(0,Math.min(b.pages,v));await sync('POST',`/books/${id}/page`,{page:p});if(was<b.pages&&p>=b.pages)toast('Book finished. A flower is blooming.')}
/* covers are shrunk here, so only a small picture is ever uploaded */
async function coverOf(file){
 if(!file?.size)return null;
 const img=await createImageBitmap(file).catch(()=>{throw new Error('This image cannot be read. Try a JPG or PNG.')}),c=document.createElement('canvas');c.width=220;c.height=320;
 const k=Math.max(220/img.width,320/img.height);c.getContext('2d').drawImage(img,(220-img.width*k)/2,(320-img.height*k)/2,img.width*k,img.height*k);
 return c.toDataURL('image/jpeg',.8);
}

/* forms: a returned promise keeps the form locked until the server has answered */
const F={
 ...meetingForms,...projectForms,
 async announce(d){const j=await api('POST','/announcements',{text:d.text,level:d.level,teachers:!!d.teachers});UI.modal=null;toast(`Sent to ${j.sent} ${j.sent===1?'person':'people'}`)},
 ...schoolForms,...linkForms,...feedbackForms,...moneyForms,...whitelistForms,...sceneForms,...caForms,...roomForms,...peopleForms,...saving(quranForms,Tahfiz),
 async task(d){const m=UI.modal,b={...d,hours:+d.hours,review:!!d.review,schoolwork:!!d.schoolwork,together:!!d.together},to=chosenFrom(d,'u'),mates=chosenFrom(d,'c');
  if(m.delegate&&!m.id){if(!to.length)return toast('Choose at least one person');b.assignees=to}
  // names that have not loaded yet must not be read as "nobody"
  if(S.people&&(m.id?S.tasks.find(t=>t.id===m.id)?.creator===S.me.id:!m.delegate))b.collaborators=mates;
  if(m.id)await sync('PUT','/tasks/'+m.id,b);else await sync('POST','/tasks',b);UI.modal=null;
  toast(m.id?'Changes saved':!m.delegate?'Task created':to.length>1?`Delegated to ${to.length} people`:'Delegated to '+user(to[0]).name)},
 async event(d){const m=UI.modal;if(m.id){
  const own=S.events.find(x=>x.id===m.id),v={title:d.title,date:d.date,start:d.start,end:d.end};
  if(own){await sync('PATCH','/events/'+m.id,v);if(own.google)S.gevents=null}else{await api('PATCH','/google/events/'+encodeURIComponent(m.id.slice(2)),v);S.gevents=null}
  UI.modal=null;return toast('Event saved')}
  const clash=events().some(e=>!e.allDay&&e.date===d.date&&e.start<d.end&&d.start<e.end);await sync('POST','/events',{...d,meet:!!d.meet,kind:m.kind||'meeting',task:m.taskId});UI.modal=null;toast(clash?'Added. It overlaps another event.':'Event added')},
 async note(d,f){await sync('POST','/notes',d);f.reset();toast('Note saved')},
 async res(d,f){await sync('POST','/resources',d);f.reset()},
 ask(d,f){A.ask(d.q);f.reset()},
 async sub(d,f){await sync('POST',`/tasks/${UI.drawer}/items`,{kind:'step',value:d.v});f.reset()},
 async link(d,f){await sync('POST',`/tasks/${UI.drawer}/items`,{kind:'link',value:d.v});f.reset()},
 async comment(d,f){await sync('POST',`/tasks/${UI.drawer}/items`,{kind:'comment',value:d.v});f.reset()},
 async book(d){const had=new Set(S.books.map(b=>b.id));await sync('POST','/books',{...d,cover:await coverOf(d.cover)});UI.book=S.books.find(b=>!had.has(b.id))?.id;UI.modal=null;toast('Book added')},
 async habit(d){await sync('POST','/habits',{name:d.name,target:d.target,unit:d.unit,freq:d.freq,reminder:d.rem});UI.modal=null},
 async target(d){await sync('POST','/targets',{...d,official:!!d.official});UI.modal=null},
 async unit(d,f){await sync('POST','/units',{name:d.name,parent:UI.unit});f.reset();toast('Sub-division created')},
 capture(d,f){UI.capture=parse(d.text);if(!UI.capture.length){UI.capture=null;toast('Type at least one item')}else{UI.modal={type:'capture'};f.reset()}},
 async review(d){const items=UI.capture.map((_,i)=>({type:d['type'+i],title:d['title'+i].trim(),date:d['date'+i]||today(),time:d['time'+i]})).filter(i=>i.type!=='Skip'&&i.title);if(items.length)await sync('POST','/capture',{items});UI.modal=null;UI.capture=null;toast(items.length+' item'+(items.length!==1?'s':'')+' saved')},
 drive(d){UI.drive=d.q.trim();S.files=null},
 async app(d){const m=UI.modal,b={...d,active:!!d.active,roles:Object.keys(ROLES).filter(r=>d['role-'+r])};await adminDo(m.id?'PUT':'POST','/apps'+(m.id?'/'+m.id:''),b);UI.modal=null;await sync('GET','/state');toast('App saved')},
 async appkey(d){const j=await adminDo('POST',`/apps/${UI.modal.id}/key`,d);UI.modal={type:'appkey',key:j.key}}
};

/* guided breathing */
/* A different buzz for each step, so it can be followed with eyes closed. iPhone and iPad give web apps
   no vibration at all; the choice is kept on the device, since only some devices have it. */
const BUZZ={'Breathe in':[220],Hold:[70,90,70],'Breathe out':[500],done:[120,90,120,90,360]};
const canBuzz=()=>!!navigator.vibrate&&matchMedia('(pointer:coarse)').matches;
const buzzOn=()=>{try{return localStorage.getItem('buzz')!=='0'}catch{return true}};
const buzz=k=>{if(canBuzz()&&buzzOn())navigator.vibrate(BUZZ[k]||0)};
const Breath={
 start(){
  const b=UI.breath,steps=BREATH[b.pattern][2],t0=Date.now(),total=steps.reduce((a,s)=>a+s[1],0),end=b.minutes*60;b.on=true;b.t0=t0;let cur=-1;
  /* finish the last full cycle at or after the chosen time */
  const stop=Math.ceil(end/total)*total;
  const tick=()=>{
   const s=(Date.now()-t0)/1000;if(s>=stop)return Breath.stop(true);
   let x=s%total,i=0;while(x>=steps[i][1])x-=steps[i++][1];
   const orb=$('.breath-orb');if(!orb)return Breath.stop();
   if(i!==cur){cur=i;buzz(steps[i][0]);$('#b-say').textContent=steps[i][0];if(steps[i][0]!=='Hold'){orb.style.transitionDuration=steps[i][1]+'s';orb.style.transform=`scale(${steps[i][0]==='Breathe in'?1:.45})`}}
   $('#b-count').textContent=Math.ceil(steps[i][1]-x);
  };
  tick();b.timer=setInterval(tick,200);
 },
 async stop(done){
  const b=UI.breath;if(!b.on)return;clearInterval(b.timer);b.on=false;
  if(done)buzz('done');else if(canBuzz())navigator.vibrate(0);
  const n=done?b.minutes:Math.floor((Date.now()-b.t0)/6e4),orb=$('.breath-orb'),h=habits().find(x=>x.key==='mind');
  if(orb){orb.style.transitionDuration='1s';orb.style.transform='scale(.45)';$('#b-say').textContent=done?'Well done':'Ready';$('#b-count').textContent=''}
  render();
  if(n>0&&h)try{await sync('POST',`/habits/${h.id}/log`,{add:n});toast(`${n} mindful minute${n>1?'s':''} added`);if(done)burst(orb,['#ffd45c','#9be0b0','#afb6ec'],24);render()}catch(e){toast(e.message)}
 }
};

/* ---------- events ---------- */
async function run(fn){
 try{const p=fn();render();if(p?.then){await p;render()}}
 catch(e){toast(e.message);if(e.status===409||e.status===404)await refresh();else render()}
}
document.addEventListener('click',e=>{if(UI.account&&!e.target.closest('.account')){UI.account=false;render()}if(UI.bell&&!e.target.closest('.bellwrap')){UI.bell=false;render()}const el=e.target.closest('[data-act]');if(!el||el.disabled)return;run(()=>A[el.dataset.act]?.(el.dataset.id,el))});
document.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;if(f.dataset.busy)return;f.dataset.busy=1;await run(()=>F[f.dataset.form]?.(Object.fromEntries(new FormData(f)),f));delete f.dataset.busy});
document.addEventListener('input',e=>{const el=e.target,k=el.dataset.input;if(!k)return;
 if(k==='mtfield'){const open=MT.pick;meetInput(el);if(MT.pick!==open)render();return mtGrow()}
 if(k==='progress')task(el.dataset.id).progress=+el.value;
 if(k==='page')S.books.find(b=>b.id===el.dataset.id).page=+el.value;
 if(k==='rmfind'){const v=el.value.toLowerCase();el.parentElement.querySelectorAll('.people-pick label').forEach(l=>l.style.display=l.dataset.name.includes(v)?'':'none');return}
 if(k==='wsearch')UI.wsearch=el.value;
 if(k==='people')UI.people=el.value;
 if(k==='vol'){Music.volume(+el.value);return}
 if(k==='color'&&el.dataset.id==='solid'){prefs().solid=el.value;savePrefs()}
 else if(k==='color'){const c=[...colors()];c[el.dataset.id]=el.value;prefs().custom=c;savePrefs()}
 render()});
document.addEventListener('change',e=>{const el=e.target,k=el.dataset.change,id=el.dataset.id,v=el.value;
 if(['mtdone','mtproj','mtdue','mtatt'].includes(k))return run(()=>meetChange(k,el));
 if(k?.startsWith('tb:')){brainDo(k.slice(3),el);return render()}
 if(k?.startsWith('tq:')){quranDo(k.slice(3),el);return render()}
 if(k==='rmpriv'){UI.modal.priv=el.checked;render();return}
 if(el.dataset.input==='vol')return savePrefs();
 if(el.dataset.file){
  if(el.dataset.file==='photo'){readPhoto(el.files[0]);el.value=''}
  if(el.dataset.file==='epub'&&el.files[0]){addEpub(el.files[0]);el.value=''}
  if(el.dataset.file==='audio'){Music.add(el.files);el.value='';render()}
  if(el.dataset.file==='csv')run(()=>schoolChange('',el));
  return}
 if(['tuser','fdate','fper','funit','tfrom','tto'].includes(k))return run(()=>schoolChange(k,el));
 if(k==='txfund'||k==='rperiod'){UI[k]=v;return render()}
 if(el.dataset.input==='progress')return run(()=>sync('POST',`/tasks/${id}/progress`,{value:+v}));
 if(el.dataset.input==='page')return run(()=>setPage(id,+v));
 const C={bnotes:()=>sync('PATCH','/books/'+id,{notes:v}),bquote:()=>sync('PATCH','/books/'+id,{quote:v}),blink:()=>sync('PATCH','/books/'+id,{link:v}),
  tgt:()=>sync('PATCH','/targets/'+id,{target:+v}),uname:()=>unitPatch({name:v}),
  uparent:()=>unitPatch({parent:v||null}).then(()=>toast('Reporting line updated')).catch(x=>{el.value=el.dataset.v;throw x}),
  ulink:()=>{if(v){el.value='';return unitPatch({link:v})}},
  ptitle:()=>adminDo('PATCH','/people/'+id,{title:v}),plevelset:()=>adminDo('PATCH','/people/'+id,{level:v}).then(()=>toast('Level updated')).catch(x=>{el.value=el.dataset.v;throw x}),prole:()=>adminDo('PATCH','/people/'+id,{role:v}).then(()=>toast('Role updated')).catch(x=>{el.value=el.dataset.v;throw x})};
 if(C[k])run(C[k])});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(UI.account||UI.bell)UI.account=UI.bell=false;else if(UI.sub)UI.sub=null;else if(UI.modal)UI.modal=null;else UI.drawer=null;render()}});
addEventListener('popstate',()=>{if(backLayer())return;const v=location.hash.slice(1)||'overview';if(V[v]){UI.goingBack=true;A.nav(v);render()}});
addEventListener('pagehide',flushPrefs);

/* ---------- keeping up to date ---------- */
let lastSync=0;
function take(st){
 const known=S.notifs&&new Set(S.notifs.map(n=>n.id));if(prefTimer)delete st.prefs;
 /* Cream became the default on 28 December 2026: looks saved before then move to it, unless a colour or light/dark was picked */
 const was=st.prefs;if(was&&!was.v&&!was.solid&&(was.mode||'auto')==='auto')delete was.solid;
 else if(was&&!was.v&&!was.solid)was.solid=null;
 Object.assign(S,st);S.prefs={...PREFS,...S.prefs};if(S.prefs.palette!=='Landscape'&&!PALETTES[S.prefs.palette])S.prefs.palette='Landscape';
 if(known)S.notifs.filter(n=>!n.read&&!known.has(n.id)).slice(0,3).forEach(n=>alertUser(n.text));lastSync=Date.now();
}
async function refresh(){try{const j=await api('GET','/state');take(j);render()}catch(e){if(!e.status)toast(e.message)}}
const busy=()=>DRAG.on||UI.modal||UI.breath.on||pending||document.activeElement?.matches('input,textarea,select');
function alertUser(text){toast(text);if(!Push.on&&prefs().alerts&&'Notification'in window&&Notification.permission==='granted')try{new Notification('Pribadi Synapse',{body:text,icon:'/img/apple-touch-icon.png'})}catch(e){/* some phones only allow this from a service worker */}}
function remind(now){
 S.tasks.filter(t=>t.assignee===S.me.id&&t.status!=='completed'&&t.reminder===today()+' '+now).forEach(t=>alertUser('Reminder: '+t.title.replace(/^Reminder: /,'')));
 habits().forEach(h=>{if(h.type==='med')h.doses.forEach((t,i)=>{if(t===now&&!h.taken[i])alertUser('Time for your '+now+' dose')});else if(h.reminder===now&&h.value<h.target)alertUser('Time for: '+h.name)});
}
const loadWeather=()=>api('GET','/weather').then(j=>{S.weather=j.weather},()=>{});
async function boot(){
 const q=new URLSearchParams(location.search);
 try{const[st]=await Promise.all([api('GET','/state'),Promise.race([loadWeather(),new Promise(r=>setTimeout(r,1500))])]);take(st)}
 catch(e){document.querySelector('.splash b').textContent=e.message;document.querySelector('.splash').classList.add('stay');return}
 UI.book=S.books[0]?.id;
 const v=q.get('view')||location.hash.slice(1);if(V[v])A.nav(v);
 if(q.get('task')&&S.tasks.some(t=>t.id===q.get('task')))UI.drawer=q.get('task');
 history.replaceState(null,'','/'+(UI.view==='overview'?'':'#'+UI.view));
 render();
 const E_={cancelled:'Google was not connected','other-account':'Use the same Google account you sign in with','not-granted':'Google access was not granted. Tick the box on Google’s page and try again.',google:'Google sign-in did not finish. Try again.'};
 if(q.get('connected')&&SERVICES[q.get('connected')])toast(SERVICES[q.get('connected')][0]+' connected');
 if(q.get('error'))toast(E_[q.get('error')]||'Google was not connected. Try again.');
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadWeather()});
 let lastPeriod=period(),lastMin='',lastDay=today(),lastCols=columns();
 setInterval(()=>{tick();const n=nowParts(),min=two(n.h)+':'+two(n.m);
  if(min!==lastMin){if(lastMin)remind(min);lastMin=min;if(today()!==lastDay){lastDay=today();refresh()}else if(!busy())render();if(n.m%5===0)loadWeather()}
  if(period()!==lastPeriod){lastPeriod=period();render()}
  if(!document.hidden&&!busy()&&Date.now()-lastSync>9e4){lastSync=Date.now();refresh()}},1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy()&&Date.now()-lastSync>3e4)refresh()});
 addEventListener('resize',()=>{if(columns()!==lastCols){lastCols=columns();render()}});
 Push.start().catch(()=>{});
 Tahfiz.load();
 /* swipe across the day to move to the next or the previous one */
 let sw=null;
 document.addEventListener('touchstart',e=>{const p=e.touches[0];sw=e.touches.length===1&&e.target.closest('.p-day')?{x:p.clientX,y:p.clientY}:null},{passive:true});
 document.addEventListener('touchend',e=>{if(!sw)return;const p=e.changedTouches[0],dx=p.clientX-sw.x,dy=p.clientY-sw.y;sw=null;if(Math.abs(dx)>60&&Math.abs(dx)>2*Math.abs(dy)){UI.pday=addDays(UI.pday||today(),dx<0?1:-1);render()}},{passive:true});
}
boot();
