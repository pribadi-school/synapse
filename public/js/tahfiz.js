/* Qur'an Tahfiz. Private to the signed-in person: its records live in their own encrypted store,
   and no management view, report or assistant reads them. The text is loaded only when this page opens. */
const QTOTAL=6236,QPAGES=604,QSTEPS=[1,3,7,14,30];
let QOFF=null,quranBad=false;
const quranBlank=()=>({page:0,khatam:0,target:addDays(today(),120),remind:'05:00',tilawah:[],plans:[],weak:[],hafalLog:[],score:{best:0}});
const Tahfiz=vault('tahfiz',quranBlank);
const uid=()=>Math.random().toString(36).slice(2,10);
function quranText(){
 if(QOFF)return true;
 if(typeof QS==='undefined'){loadScript('/data/quran-data.js').then(()=>render(),()=>{quranBad=true;render()});return false}
 let n=0;QOFF=QS.map(x=>{const o=n;n+=x[2].length;return o});return true;
}
const qid=(s,a)=>QOFF[s-1]+a;                                  /* surah, ayah -> 1..6236 */
const qref=id=>{let s=QOFF.length-1;while(QOFF[s]>=id)s--;return[s+1,id-QOFF[s]]};
const qtext=id=>{const[s,a]=qref(id);return QS[s-1][2][a-1]};
const qname=id=>{const[s,a]=qref(id);return`${QS[s-1][0]} ${a}`};
const qrange=(s,a,b)=>`${QS[s-1][0]} ${a===b?a:a+'–'+b}`;
const qjuzOf=id=>{let j=29;while(QJUZ[j]>id)j--;return j+1};
const qwords=t=>t.split(/\s+/).filter(w=>/[\u0621-\u064A\u0671-\u06D3]/.test(w));
const qfirstLetter=w=>{const m=w.match(/[\u0621-\u064A\u0671-\u06D3][\u064B-\u065F\u0670\u06D6-\u06ED]*/);return m?m[0]:w};
const qshuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const qar=(t,cls='')=>`<span class="qar ${cls}" lang="ar" dir="rtl">${t}</span>`;

const qdata=()=>Tahfiz.data;
const qui=()=>{if(!UI.q)UI.q={tab:'progress',s:78,a:1,b:10,mode:'letters',shown:{},game:'ayah',gs:78,round:null,streak:0,right:0,total:0};return UI.q};

/* ayat memorised = union of all murajaah portions */
const qmemo=()=>{const set=new Set();qdata().plans.forEach(p=>{for(let a=p.a;a<=p.b;a++)set.add(qid(p.s,a))});return set};
const qdue=()=>(qdata()?.plans||[]).filter(p=>p.due<=today());
/* average per day over the last 14 days, counting only days since the first entry in that window */
function qpace(log){
 const from=addDays(today(),-13),l=log.filter(x=>x[0]>=from&&x[0]<=today());if(!l.length)return 0;
 const first=l.reduce((m,x)=>x[0]<m?x[0]:m,today()),days=Math.round((Date.parse(today())-Date.parse(first))/864e5)+1;
 return l.reduce((a,x)=>a+x[1],0)/days;
}
const qeta=(left,pace)=>pace>0?addDays(today(),Math.ceil(left/pace)):'';
const qlong=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const qsurahOpts=()=>QS.map((s,i)=>[i+1,`${i+1}. ${s[0]}`]);
const qsel=(id,label,key,list,val)=>`<label class="f">${label}<select id="${id}" data-change="tq:${key}" data-v="${val}">${opt(list,val)}</select></label>`;

function qProgress(){
 const q=qdata(),left=QPAGES-q.page,pace=qpace(q.tilawah),eta=qeta(left,pace),
  daysTo=Math.round((Date.parse(q.target)-Date.parse(today()))/864e5),need=daysTo>0?Math.ceil(left/daysTo*10)/10:0;
 const memo=qmemo(),hpace=qpace(q.hafalLog),heta=qeta(QTOTAL-memo.size,hpace);
 const juz=QJUZ.map((start,i)=>{const end=(QJUZ[i+1]||QTOTAL+1)-1;let n=0;for(let id=start;id<=end;id++)if(memo.has(id))n++;return Math.round(n/(end-start+1)*100)});
 const last=q.page?qname(QPAGE[q.page-1]):'Not started';
 return`<div class="cols">
 ${card('Tilawah: khatam 30 juz',`<div class="qhero">${ring(Math.round(q.page/QPAGES*100),104)}<div><b class="qbig">Page ${q.page}</b><span class="muted small">of ${QPAGES}, juz ${q.page?qjuzOf(QPAGE[q.page-1]):1}. Page starts at ${last}.</span></div></div>
  <p>${!left?'<b>Khatam reached. Alhamdulillah.</b>':eta?`At ${pace.toFixed(1)} pages a day you finish around <b>${qlong(eta)}</b>.`:'Log your reading to see an estimate.'}</p>
  ${left&&daysTo>0?`<p class="small muted">To finish by ${qlong(q.target)}, read ${need} pages a day.</p>`:left?'<p class="small muted">Your target date has passed. Set a new one.</p>':''}
  <form class="row wrap qform" data-form="qlog"><label class="f">Pages read today<input id="q-pg" name="pages" type="number" min="1" max="${Math.max(1,left)}" required></label><button class="btn pri" ${left?'':'disabled'}>Log reading</button></form>
  <div class="row wrap qform"><label class="f">Target date<input id="q-tg" type="date" data-change="tq:qtarget" value="${q.target}" min="${today()}"></label><label class="f">I am on page<input id="q-on" type="number" data-change="tq:qpage" min="0" max="${QPAGES}" value="${q.page}"></label>${left?'':`<button class="btn" data-act="qnewkhatam">Start a new khatam</button>`}</div>
  ${q.khatam?`<p class="small muted">Completed khatam: ${q.khatam}</p>`:''}`)}
 ${card('Hafalan',`<div class="qhero">${ring(Math.round(memo.size/QTOTAL*100),104)}<div><b class="qbig">${memo.size} ayat</b><span class="muted small">of ${QTOTAL.toLocaleString('en-GB')}</span></div></div>
  <p>${heta?`At ${hpace.toFixed(1)} new ayat a day, 30 juz would be around <b>${qlong(heta)}</b>.`:'Add a memorised portion to see an estimate.'}</p>
  <form class="stack" data-form="qhafal">${qsel('q-hs','Surah','qhs',qsurahOpts(),UI.q.hs||78)}<div class="two"><label class="f">From ayah<input id="q-ha" name="a" type="number" min="1" max="${QS[(UI.q.hs||78)-1][2].length}" required></label><label class="f">To ayah<input id="q-hb" name="b" type="number" min="1" max="${QS[(UI.q.hs||78)-1][2].length}" required></label></div><button class="btn pri">Add to hafalan</button></form>`)}
 </div>
 ${card('Hafalan by juz',`<div class="qjuz">${juz.map((v,i)=>`<div title="Juz ${i+1}: ${v}% memorised" style="--v:${v}%"><b>${i+1}</b><span>${v}%</span></div>`).join('')}</div>`)}`;
}
function qAyah(id){
 const u=UI.q,weak=qdata().weak.includes(id),open=u.shown[id]||u.mode==='full',w=qwords(qtext(id));
 const hint=u.mode==='letters'?w.map(x=>`<span>${qfirstLetter(x)}</span>`).join(' '):
  w.length<3?w[0]+' <span class="qgap">…</span>':`${w[0]} <span class="qgap">…</span> ${w[w.length-1]}`;
 return`<div class="qayah ${weak?'weak':''}" data-key="a${id}"><div class="row between"><b class="small">${qname(id)}</b><span class="row">${u.mode==='full'?'':`<button class="btn ghost" data-act="qreveal" data-id="${id}">${open?'Hide':'Show ayah'}</button>`}<button class="btn ghost" data-act="qweak" data-id="${id}" aria-pressed="${weak}">${ic(weak?'flag':'flag',weak)} ${weak?'Not fluent':'Mark not fluent'}</button></span></div>${qar(open?qtext(id):hint,open?'':'qhint')}</div>`;
}
function qPractice(){
 const u=UI.q,n=QS[u.s-1][2].length,ayat=[];for(let a=u.a;a<=Math.min(u.b,n);a++)ayat.push(qid(u.s,a));
 const weak=[...qdata().weak].sort((a,b)=>a-b);
 return card('Memorisation aids',`<div class="row wrap qform">${qsel('q-s','Surah','qs',qsurahOpts(),u.s)}<label class="f">From ayah<input id="q-a" type="number" data-change="tq:qa" min="1" max="${n}" value="${u.a}"></label><label class="f">To ayah<input id="q-b" type="number" data-change="tq:qb" min="1" max="${n}" value="${u.b}"></label></div>
  ${tabs('qmode',u.mode,[['letters','First letters'],['ends','First and last word'],['full','Full text']])}
  ${u.s!==1&&u.s!==9&&u.a===1?`<p class="qbasmala">${qar(QS[0][2][0])}</p>`:''}${ayat.map(qAyah).join('')}
  ${u.b<n?`<button class="btn" data-act="qnext">Next ayat</button>`:''}`)+
 card(`Ayat not yet fluent (${weak.length})`,weak.length?`<div class="list">${weak.map(id=>`<div data-key="w${id}"><span class="grow"><b>${qname(id)}</b><br>${qar(qwords(qtext(id)).slice(0,6).join(' ')+(qwords(qtext(id)).length>6?' …':''),'qsmall')}</span><button class="btn" data-act="qdrill" data-id="${id}">Practise</button><button class="btn ghost" data-act="qweak" data-id="${id}">Now fluent</button></div>`).join('')}</div>`:empty('No ayat marked. Flag one above or during a Challenge.'));
}
/* A round never offers a distractor that is also a correct continuation (repeated ayat). */
const qplain=t=>t.replace(/[^\u0621-\u064A\u0671-\u06D3 ]/g,'').replace(/ +/g,' ').trim();
const qunique=(list,taken)=>list.filter(t=>{const k=qplain(t);if(taken.has(k))return false;taken.add(k);return true});
function qround(){
 const u=UI.q,v=QS[u.gs-1][2],base=QOFF[u.gs-1],near=QS[u.gs%114][2];
 const long=v.map((t,i)=>[i,qwords(t)]).filter(x=>x[1].length>=3);
 if(u.game==='ayah'||!long.length){
  const i=Math.floor(Math.random()*(v.length-1)),answer=v[i+1],prompt=qplain(v[i]);
  const valid=new Set(v.filter((_,k)=>k&&qplain(v[k-1])===prompt).map(qplain));valid.add(prompt);
  const taken=new Set(valid);
  let pool=qunique(qshuffle(v),taken);
  if(pool.length<3)pool=[...pool,...qunique(qshuffle(near),taken)];
  u.round={id:base+i+1,next:base+i+2,prompt:v[i],answer,options:qshuffle([answer,...pool.slice(0,3)]),pick:null};
 }else{
  const[i,w]=long[Math.floor(Math.random()*long.length)];
  const k=1+Math.floor(Math.random()*(w.length-1)),answer=w[k],pre=qplain(w.slice(0,k).join(' '));
  /* every ayah counts here, short ones too: two words can already be another right continuation */
  const taken=new Set(v.map(qwords).filter(x=>qplain(x.slice(0,k).join(' '))===pre&&x[k]).map(x=>qplain(x[k])));
  let pool=qunique(qshuffle(v.flatMap(qwords)),taken);
  if(pool.length<3)pool=[...pool,...qunique(qshuffle(near.flatMap(qwords)),taken)];
  u.round={id:base+i+1,next:base+i+1,prompt:w.slice(0,k).join(' '),answer,options:qshuffle([answer,...pool.slice(0,3)]),pick:null};
 }
}
function qGames(){
 const u=UI.q,r=u.round,ok=r&&r.pick!==null&&r.options[r.pick]===r.answer;
 return card('Challenge',`<div class="row wrap qform">${qsel('q-gs','Surah','qgs',qsurahOpts().filter(([i])=>QS[i-1][2].length>=4),u.gs)}${tabs('qgame',u.game,[['ayah','Continue the ayah'],['word','Continue the words']])}</div>
 <p class="small muted">Score ${u.right} of ${u.total}. Streak ${u.streak}. Best streak ${qdata().score.best}.</p>
 ${!r?`<button class="btn pri" data-act="qstart">Start</button>`:`<div class="qprompt" data-key="p${r.id}-${u.total}"><span class="small muted">${u.game==='ayah'?`Which ayah comes after ${qname(r.id)}?`:`Which word comes next in ${qname(r.id)}?`}</span>${qar(r.prompt+(u.game==='word'?' <span class="qgap">…</span>':''))}</div>
  <div class="qopts ${u.game}">${r.options.map((o,i)=>`<button class="qopt ${r.pick===null?'':o===r.answer?'right':r.pick===i?'wrong':'dim'}" data-act="qpick" data-id="${i}" ${r.pick===null?'':'disabled'}>${qar(o)}</button>`).join('')}</div>
  ${r.pick===null?'':`<div class="row wrap between" role="status"><b class="${ok?'good':'bad'}">${ok?'Correct':'Not quite. The answer is highlighted.'}</b><span class="row">${qdata().weak.includes(r.next)?'<span class="small muted">In your not-fluent list</span>':`<button class="btn ghost" data-act="qweak" data-id="${r.next}">Mark not fluent</button>`}<button class="btn pri" data-act="qstart">Next question</button></span></div>`}`}`);
}
function qMurajaah(){
 const q=qdata(),plans=[...q.plans].sort((a,b)=>a.due.localeCompare(b.due));
 return card('Murajaah schedule',plans.length?`<div class="list">${plans.map(p=>`<div class="row wrap" data-key="${p.id}"><span class="grow qname"><b>${qrange(p.s,p.a,p.b)}</b><br><span class="small ${p.due<=today()?'bad':'muted'}">${p.due<today()?'Overdue since '+fmt(p.due):p.due===today()?'Due today':'Due '+fmt(p.due)}</span></span><button class="btn" data-act="qopen" data-id="${p.id}">Open</button>${p.due<=today()?`<button class="btn pri" data-act="qgood" data-id="${p.id}">Fluent</button><button class="btn" data-act="qagain" data-id="${p.id}">Needs work</button>`:''}<button class="ib" data-act="qdel" data-id="${p.id}" aria-label="Remove ${qrange(p.s,p.a,p.b)}">${ic('trash')}</button></div>`).join('')}</div><p class="small muted">Each fluent review moves a portion further out: 1, 3, 7, 14, then every 30 days. "Needs work" brings it back tomorrow.</p>`:empty('Nothing scheduled. Add a memorised portion under Progress.'))+
 card('Daily reminder',`<div class="row wrap qform"><label class="f">Time<input id="q-rm" type="time" data-change="tq:qremind" value="${q.remind}"></label><button class="btn" data-act="qics">${ic('calendar-plus')} Add to my phone calendar</button></div><p class="small muted">Due reviews show here and on the menu. For a daily alarm on your phone, download the calendar file and open it. Synapse does not send a notification for murajaah.</p>`);
}
V.quran=()=>{
 const title=head('Qur’an Tahfiz','Tilawah, hafalan and murajaah.'),lock=`<p class="private">${ic('lock-simple',true)}<span><b>Only you can see this.</b> Not colleagues, and not management.</span></p>`;
 Tahfiz.load();
 if(quranBad||Tahfiz.failed)return title+lock+card('Not loaded','<p class="muted">Check your connection.</p><button class="btn pri" data-act="qretry">Try again</button>');
 if(!quranText()||!qdata())return title+lock+card('Opening','<p class="muted">Loading your records and the text…</p>');
 const u=qui(),due=qdue().length;
 return title+lock+
 `${due&&u.tab!=='murajaah'?`<button class="card qdue" data-act="qtab" data-id="murajaah">${ic('bell-ringing',true)}<span><b>${due} murajaah ${due>1?'portions are':'portion is'} due</b><br><span class="small muted">Open the schedule</span></span></button>`:''}
 ${tabs('qtab',u.tab,[['progress','Progress'],['practice','Practice'],['challenge','Challenge'],['murajaah',`Murajaah${due?' ('+due+')':''}`]])}
 ${({progress:qProgress,practice:qPractice,challenge:qGames,murajaah:qMurajaah})[u.tab]()}
 <p class="small muted">Uthmani text: The Noble Qur'an Encyclopedia (quranenc.com), CC BY-SA 4.0. Please check readings with your mushaf or tahfiz teacher.</p>`;
};
const qplan=id=>qdata().plans.find(p=>p.id===id);
const quranActions={
 qretry(){quranBad=false;Tahfiz.retry()},
 qtab(id){qui().tab=id},qmode(id){qui().mode=id;UI.q.shown={}},qreveal(id){const s=qui().shown;s[id]=!s[id]},
 qweak(id){const q=qdata(),n=+id;q.weak=q.weak.includes(n)?q.weak.filter(x=>x!==n):[...q.weak,n]},
 qnext(){const u=qui(),n=QS[u.s-1][2].length,len=u.b-u.a+1;u.a=Math.min(n,u.b+1);u.b=Math.min(n,u.a+len-1);u.shown={}},
 qdrill(id){const[s,a]=qref(+id);Object.assign(qui(),{tab:'practice',s,a,b:a,shown:{}});$('#scroll').scrollTop=0},
 qopen(id){const p=qplan(id);Object.assign(qui(),{tab:'practice',s:p.s,a:p.a,b:Math.min(p.b,p.a+19),shown:{}})},
 qgame(id){Object.assign(qui(),{game:id,round:null,right:0,total:0,streak:0})},qstart(){qui();qround()},
 qpick(i){const u=qui(),r=u.round;if(!r||r.pick!==null)return;r.pick=+i;u.total++;
  if(r.options[r.pick]===r.answer){u.right++;u.streak++;const sc=qdata().score;sc.best=Math.max(sc.best,u.streak)}else u.streak=0},
 qgood(id){const p=qplan(id);p.step=Math.min(QSTEPS.length-1,p.step+1);p.due=addDays(today(),QSTEPS[p.step]);toast(`Next review ${fmt(p.due)}`)},
 qagain(id){const p=qplan(id);p.step=0;p.due=addDays(today(),1);toast('Back again tomorrow')},
 qdel(id){confirmBox('Remove this portion?','It leaves your hafalan count and murajaah schedule.','Remove',()=>{const q=qdata();q.plans=q.plans.filter(p=>p.id!==id)})},
 qnewkhatam(){const q=qdata();q.page=0;q.target=addDays(today(),120)},
 qics(){const q=qdata(),t=q.remind.replace(':','')+'00',d=today().replace(/-/g,'');
  saveFile('murajaah-reminder.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Pribadi Synapse//Tahfiz//EN','BEGIN:VTIMEZONE','TZID:Asia/Jakarta','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:+0700','TZOFFSETTO:+0700','TZNAME:WIB','END:STANDARD','END:VTIMEZONE','BEGIN:VEVENT','UID:murajaah-'+S.me.id+'@synapse','DTSTAMP:'+d+'T000000Z','DTSTART;TZID=Asia/Jakarta:'+d+'T'+t,'DURATION:PT20M','RRULE:FREQ=DAILY','SUMMARY:Murajaah','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Murajaah','TRIGGER:PT0M','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n'))}
};
const quranForms={
 qlog(d,f){const q=qdata(),n=Math.min(QPAGES-q.page,Math.floor(+d.pages));if(!(n>0))return toast('Enter a number of pages');
  q.page+=n;q.tilawah.push([today(),n]);q.tilawah=q.tilawah.slice(-800);if(q.page===QPAGES){q.khatam++;toast('Khatam reached. Alhamdulillah.')}else toast('Reading logged');f.reset()},
 qhafal(d,f){const s=+(qui().hs||78),max=QS[s-1][2].length,a=Math.floor(+d.a),b=Math.floor(+d.b),q=qdata();
  if(!(a>=1&&b>=a&&b<=max))return toast(`Choose ayah 1 to ${max}, in order`);
  const had=qmemo().size;q.plans.push({id:uid(),s,a,b,step:0,due:addDays(today(),1)});const added=qmemo().size-had;
  if(added)q.hafalLog.push([today(),added]);q.hafalLog=q.hafalLog.slice(-800);f.reset();toast('Added. First review tomorrow')}
};
function quranChange(k,el){
 const u=UI.q;if(!u||!qdata())return;const max=s=>QS[s-1][2].length,num=(v,lo,hi)=>Math.max(lo,Math.min(hi,Math.floor(+v)||lo));
 if(k==='qs'){u.s=+el.value;u.a=1;u.b=Math.min(10,max(u.s));u.shown={}}
 if(k==='qa'){const len=u.b-u.a;u.a=num(el.value,1,max(u.s));u.b=Math.min(max(u.s),u.a+len);u.shown={}}
 if(k==='qb'){u.b=num(el.value,u.a,Math.min(max(u.s),u.a+49));u.shown={}}
 if(k==='qhs')u.hs=+el.value;
 if(k==='qgs')Object.assign(u,{gs:+el.value,round:null,right:0,total:0,streak:0});
 if(k==='qtarget'&&el.value)qdata().target=el.value;
 if(k==='qpage')qdata().page=num(el.value,0,QPAGES);
 if(k==='qremind'&&el.value)qdata().remind=el.value;
}

function quranDo(k,el){quranChange(k,el);Tahfiz.save()}
