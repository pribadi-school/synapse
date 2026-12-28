/* Data and small helpers. S is this person's data as the server last sent it; UI is what is open on screen. */
const TZ='Asia/Jakarta';
const ymd=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const addDays=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const dow=s=>new Date(s+'T12:00:00Z').getUTCDay();
const weekStart=s=>addDays(s,-((dow(s)+6)%7));
/* weekly targets run Friday to Thursday */
const targetWeek=s=>addDays(s,-((dow(s)+2)%7));
const PALETTES={
 'Lavender Mist':['#5463DA','#AFB6EC','#6896F1','#EAEDF4','#1a1a2b'],
 'Botanical Garden':['#3d7a5c','#a9d3b4','#7fae4e','#ebf2ea','#141f1a'],
 'Peach Blossom':['#b9506a','#f4b9b2','#e8875f','#f9ecea','#261a1e'],
 'Ocean Breeze':['#1f7591','#a3d5e0','#2fa7a0','#e8f2f5','#121f27'],
 'Warm Sand':['#8a6234','#e4cfa8','#bf8a3e','#f3eee4','#211c16'],
 'Midnight Bloom':['#7a4fa8','#c6a9e4','#d46a9f','#eeeaf4','#171226']};
/* plain backgrounds instead of the scenery */
const SOLIDS={White:'#ffffff','Soft grey':'#f2f2f7',Cream:'#f6f0e3',Sky:'#e4effb',Sage:'#e6efe4',Blush:'#f8e8ec',Navy:'#16213e',Forest:'#14261d',Plum:'#261733',Charcoal:'#1c1c1e',Black:'#000000'};
const ROLES={leader:'Management',teacher:'Teacher',staff:'Staff',itmarketing:'IT & Marketing',administration:'Administration',counselor:'Guidance counselor',divhead:'Division head'};

let S={};
const UI={view:'overview',ws:'personal',drawer:null,modal:null,filter:'open',book:null,day:ymd(),month:ymd().slice(0,7),week:0,unit:'ms',mail:null,chat:[],capture:null,scene:null,drive:'',breath:{pattern:'box',minutes:3}};

/* ---------- server ---------- */
async function api(method,path,body,opt={}){
 let r;try{r=await fetch('/api'+path,{method,headers:{'X-Synapse':'1',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,...opt})}catch(e){throw new Error('No connection. Check your internet and try again.')}
 if(r.status===401){location.href='/login?next='+encodeURIComponent('/'+location.hash);throw new Error('Please sign in again')}
 const note=r.headers.get('X-Synapse-Notice');if(note)setTimeout(()=>toast(decodeURIComponent(note)),300);
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(j.error||'Something went wrong. Try again.'),{status:r.status});
 return j;
}
/* When the same thing is changed again before the first answer arrives, only the newest answer is used. */
const latest={};let pending=0;
async function sync(method,path,body){
 const n=latest[path]=(latest[path]||0)+1;pending++;
 try{const j=await api(method,path,body);if(latest[path]===n)Object.assign(S,j);return j}finally{pending--}
}

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>ymd();
const me=()=>S.me;
const user=id=>S.users.find(u=>u.id===id)||{name:'Former member',color:'#888'};
const first=u=>u.name.split(' ')[0];
const fmt=s=>s?new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}):'No date';
const ago=ms=>{const d=ymd(new Date(ms));return d===today()?new Date(ms).toLocaleTimeString('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}):fmt(d)};
const pct=(a,b)=>Math.min(100,Math.round(a/(b||1)*100));
const mins=t=>+t.slice(0,2)*60+ +t.slice(3);
const prefs=()=>S.prefs;
const PREFS={palette:'Landscape',mode:'auto',motion:'full',scene:'mountain',mini:false,alerts:false,custom:null,solid:'#f6f0e3',flat:false,v:2,widgets:{},favs:{}};
let prefTimer=0;
const flushPrefs=()=>{if(prefTimer){clearTimeout(prefTimer);prefTimer=0;api('PUT','/prefs',S.prefs,{keepalive:true}).catch(e=>toast(e.message))}};
const savePrefs=()=>{clearTimeout(prefTimer);prefTimer=setTimeout(flushPrefs,500)};
const habits=()=>S.habits;
const prog=()=>S.progress.now;
const linked=s=>S.google.services.includes(s);

/* ---------- what this person may see (the server decides; these only read its answer) ---------- */
const isLeader=()=>S.perms.leader;
const canManage=()=>S.perms.manage;
const scopeUnits=()=>S.perms.configure&&UI.view==='m_config'?S.units:S.units.filter(u=>S.perms.scope.includes(u.id));
const team=()=>S.users.filter(u=>S.perms.team.includes(u.id));
const mgmtTasks=()=>S.tasks.filter(t=>t.shared&&(S.perms.team.includes(t.assignee)||t.creator===S.me.id));
// Tasks that are mine to work on: assigned to me, or shared with me as a collaborator.
const mineT=t=>t.assignee===S.me.id||!!t.collab?.includes(S.me.id);
const myTasks=()=>S.tasks.filter(mineT);
const overdue=t=>t.status!=='completed'&&t.due<today();
const unitsOf=id=>S.units.filter(u=>u.members.includes(id)||u.heads.includes(id));
/* Synapse events plus Google Calendar, without counting an event that exists in both twice. */
const events=()=>{const own=new Set(S.events.map(e=>e.google).filter(Boolean));return[...S.events,...myLessons(),...myMeetings(),...(S.gevents||[]).filter(e=>!own.has(e.google))].sort((a,b)=>a.date+a.start>b.date+b.start?1:-1)};
const span=e=>e.allDay?'All day':`${e.start}–${e.end}`;
