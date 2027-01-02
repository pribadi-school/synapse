/* Navigation, theme, and patching new HTML into the page without breaking transitions. */
/* ---------- shell ---------- */
const NAV=[['Workspace',[['overview','Overview','house'],['apps','My Apps','squares-four'],['planner','Smart Planner','clock-countdown'],['tasks','My Tasks','check-circle'],['timetable','My Timetable','table'],['meetings','Meeting Rooms','users-three'],['ca','CA Schedule','calendar-check'],['inbox','Inbox','tray'],['calendar','Calendar','calendar-blank'],['gmail','Gmail','envelope-simple'],['drive','Drive','folder-open'],['links','Short Links','link'],['whitelist','URL Whitelist','shield-check'],['focus','Class Focus','chalkboard-teacher'],['projects','My Projects','folder']]],['Personal growth',[['targets','Weekly Targets','target'],['reading','Reading Room','books'],['quran','Qur’an Tahfiz','book-open-text'],['brain','Brain Break','coffee'],['habits','Habits & Wellness','heartbeat'],['breathe','Breathing','wind'],['journal','Journal & Notes','notebook'],['resources','My Resources','bookmarks'],['garden','Personal Garden','plant'],['money','Expenses','wallet'],['card','Member Card','identification-card'],['music','Calm Music','music-notes']]],['Global',[['assistant','Synapse Assistant','sparkle'],['capture','Quick Capture','lightning'],['notifications','Notifications','bell'],['settings','Settings & Appearance','gear']]]];
const MNAV=[['Management',[['m_overview','Management Overview','squares-four'],['m_org','Organization','tree-structure'],['m_team','Team Members','users'],['m_schedules','Teacher Schedules','calendar-check'],['m_tasks','Task Management','list-checks'],['m_delegation','Delegation','paper-plane-tilt'],['m_workload','Workload Insights','chart-bar'],['m_projects','School Projects','folders'],['m_targets','Target Management','target'],['m_reports','Reports','file-text'],['m_config','Organization Configuration','sliders']]],['Global',NAV[2][1]]];
const ANAV=[['Administration',[['a_people','People','user-gear'],['a_apps','Apps & Sign-in','key']]]];
const navFor=()=>{const mg=UI.ws==='management';return[...(mg?MNAV.map(([g,i])=>[g,i.filter(x=>x[0]!=='m_config'||S.perms.configure)]):NAV.map(([g,i])=>[g,i.filter(x=>(!['whitelist','focus'].includes(x[0])||canWhitelist())&&(x[0]!=='ca'||canCa()))])),...(S.me.admin?[[ANAV[0][0],ANAV[0][1].filter(x=>!(mg&&x[0]==='m_config'))]]:[])]};
const LAND={morning:[['#4d57bb','#b9bdf0','#e08a74','#ffffff'],['#b3b9ff','#565c9c','#ffb39c','#1c1f45']],noon:[['#1f5f9f','#a9d0ee','#3f8a55','#ffffff'],['#93c9f8','#3d6a92','#8fd6a0','#112640']],dusk:[['#9c3f62','#f0bfae','#d9774f','#fff6f0'],['#ffb091','#8a5f86','#ffd08a','#2a1d42']],night:[['#4448a8','#bcc0f0','#4a7fd0','#ffffff'],['#adb4ff','#4e549a','#8cc0ff','#141838']]};
/* on a solid colour, light or dark follows the colour itself, so text always stays readable */
const tone=()=>{const p=prefs();if(p.solid)return lum(p.solid)<.18?'dark':'light';const m=p.mode;return m==='auto'?(['night','dusk'].includes(shownPeriod())?'dark':'light'):m};
function colors(){const p=prefs();if(p.custom)return p.custom;const d=tone()==='dark';if(p.palette==='Landscape')return LAND[shownPeriod()][d?1:0];const x=PALETTES[p.palette];return[x[0],x[1],x[2],d?x[4]:x[3]]}
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
function theme(){
 const p=prefs(),r=document.documentElement,[a,b,c,bg]=colors(),look=tone(),dark=look==='dark';
 r.dataset.look=look;r.dataset.motion=p.motion;try{localStorage.setItem('calm',p.motion==='off'?'1':'')}catch{}
 r.dataset.sky=p.solid?look:['night','dusk'].includes(shownPeriod())?'dark':'light';
 r.toggleAttribute('data-flat',!!p.flat);r.toggleAttribute('data-solid',!!p.solid);r.style.setProperty('--solid',p.solid||'');
 const bar=document.querySelector('meta[name=theme-color]');if(bar&&!document.querySelector('body>.reader'))bar.content=p.solid||'#1d2250';
 /* a custom tint is pushed light or dark so text on the glass stays readable */
 const tint=p.custom?(dark?`color-mix(in srgb,${bg} 16%,#141630)`:lum(bg)<.6?`color-mix(in srgb,${bg} 16%,#fff)`:bg):bg;
 const primary=p.custom&&dark&&lum(a)<.2?`color-mix(in srgb,${a} 55%,#fff)`:a;
 Object.entries({'--primary':primary,'--secondary':b,'--accent':c,'--tint':tint,'--on-primary':lum(a)>.3||primary!==a?'#1d1c30':'#fff'}).forEach(([k,v])=>r.style.setProperty(k,v));
}
/* On phones the top buttons belong to the page and scroll with it; on larger screens they stay put. */
const narrow=matchMedia('(max-width:860px)');
narrow.addEventListener('change',()=>{if(S.me)render()});
/* the bell opens the newest few; the Inbox keeps the whole history */
const bellPop=unread=>`<div class="pop bellpop" data-key="bell-pop"><div class="row between"><b>Notifications</b>${unread?'<button class="small" data-act="readall">Mark all read</button>':''}</div>
 <div class="belllist">${S.notifs.slice(0,5).map(n=>`<button class="${n.read?'':'new'}" data-act="notif" data-id="${n.id}" data-key="b${n.id}"><span>${esc(n.text)}</span><span class="small muted">${ago(n.at)}</span></button>`).join('')||'<p class="small muted">Nothing yet.</p>'}</div>
 <button class="btn" data-act="nav" data-id="notifications">Open Inbox</button></div>`;
function shell(){
 const p=prefs(),mg=UI.ws==='management';
 const unread=S.notifs.filter(n=>!n.read).length,newd=myTasks().filter(t=>t.status==='assigned'&&t.assignee===S.me.id).length;
 const head=`<header class="top"><button class="ib" data-act="mini" aria-label="Collapse sidebar">${ic('sidebar-simple')}</button>
 <button class="capbtn" data-act="nav" data-id="capture">${ic('lightning')}<span class="cap-l">Capture a task, meeting or reminder…</span></button><span class="grow"></span>
 ${musicButton()}<div class="bellwrap" data-key="bell"><button class="ib" data-act="bell" aria-label="Notifications" aria-expanded="${!!UI.bell}">${ic('bell')}${unread?'<span class="dot"></span>':''}</button>${UI.bell?bellPop(unread):''}</div>
 <div class="account" data-key="account"><button class="who row" data-act="account" aria-label="Account" aria-expanded="${!!UI.account}">${avatar(S.me.id,24)}<span class="lbl">${esc(first(me()))}</span></button>${UI.account?`<div class="pop" data-key="account-pop"><div class="acct"><b>${esc(me().name)}</b><br><span class="small muted">${esc(me().email)}</span></div><button data-act="nav" data-id="profile">${ic('user-circle')} See my profile</button><button data-act="nav" data-id="settings">${ic('gear-six')} Settings and appearance</button><button data-act="nav" data-id="why">${ic('question')} Why Synapse?</button><button data-act="nav" data-id="feedback">${ic('chat-circle-dots')} Feedback &amp; Suggestions</button><button data-act="signout">${ic('sign-out')} Sign out</button></div>`:''}</div></header>`;
 return`<div class="app ${p.mini?'mini':''} ${UI.open?'open':''}">
 <nav class="side" aria-label="Main"><div class="brand"><span class="mark"><img src="/img/logo.svg" alt=""></span><span class="lbl"><b>Pribadi Synapse</b></span></div>
 ${canManage()?`<div class="switch ${mg?'mgmt':''}"><span></span><button class="${mg?'':'on'}" data-act="ws" data-id="personal">Personal</button><button class="${mg?'on':''}" data-act="ws" data-id="management">Management</button></div>`:''}
 <div class="nav">${navFor().map(([g,items])=>`<p>${g}</p>${items.map(([id,l,i])=>`<button class="${UI.view===id?'on':''}" data-act="nav" data-id="${id}" title="${l}" data-key="${id}">${ic(i,UI.view===id)}<span class="lbl">${l}</span>${id==='inbox'&&newd?`<span class="n">${newd}</span>`:''}${id==='quran'&&qdue().length?`<span class="n">${qdue().length}</span>`:''}</button>`).join('')}`).join('')}</div>
 <div class="sidefoot"><button class="${UI.view==='why'?'on':''}" data-act="nav" data-id="why" title="Why Synapse?">${ic('question',UI.view==='why')}<span class="lbl">Why Synapse?</span></button><button class="${UI.view==='feedback'?'on':''}" data-act="nav" data-id="feedback" title="Feedback &amp; Suggestions">${ic('chat-circle-dots',UI.view==='feedback')}<span class="lbl">Feedback &amp; Suggestions</span></button></div></nav>
 <div class="main">${narrow.matches?'':head}
 <main class="scroll" id="scroll">${narrow.matches?head:''}<div class="page" data-key="${UI.view}">${(V[UI.view]||V.overview)()}</div>${['why','settings'].includes(UI.view)?'<footer class="appfoot" data-key="foot">© 2026 Synapse by Pribadi School. All rights reserved.</footer>':''}</main></div></div>`;
}

/* ---------- DOM patching keeps transitions alive ---------- */
function morph(a,b){
 if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName||a.dataset?.key!==b.dataset?.key){a.replaceWith(b);return b}
 if(a.nodeType===1&&a.hasAttribute('data-keep'))return a;
 if(a.nodeType===3){if(a.data!==b.data)a.data=b.data;return a}
 if(a.nodeType!==1||(b.dataset.own&&a.dataset.own===b.dataset.own))return a;
 const was=a.getAttribute('value'),wasV=a.dataset.v,wasT=a.nodeName==='TEXTAREA'?a.defaultValue:null;
 [...a.attributes].forEach(x=>{if(!b.hasAttribute(x.name))a.removeAttribute(x.name)});
 [...b.attributes].forEach(x=>{if(a.getAttribute(x.name)!==x.value)a.setAttribute(x.name,x.value)});
 if(a.nodeName==='TEXTAREA'){if(wasT!==b.defaultValue)a.value=a.defaultValue=b.defaultValue;return a}
 const ak=[...a.childNodes],bk=[...b.childNodes];
 bk.forEach((n,i)=>{const k=n.dataset?.key;let cur=a.childNodes[i];
  if(k&&cur&&cur.dataset?.key!==k){const f=[...a.children].find(c=>c.dataset.key===k);if(f){a.insertBefore(f,cur);cur=f}
   else if(cur.dataset?.key&&bk.some(x=>x.dataset?.key===cur.dataset.key)){a.insertBefore(n,cur);return}}
  if(!cur)a.appendChild(n);else morph(cur,n)});
 while(a.childNodes.length>bk.length)a.lastChild.remove();
 if(a.nodeName==='INPUT'&&was!==a.getAttribute('value'))a.value=a.getAttribute('value')??'';
 if(a.nodeName==='SELECT'&&(wasV!==a.dataset.v))a.value=a.dataset.v;
 return a;
}
const patch=(el,html)=>{const n=el.cloneNode(false);n.innerHTML=html;morph(el,n)};
let lastPage='';
let rendering=false;
function render(){
 /* leaving a focused text box fires change during a redraw; draw again afterwards instead */
 if(rendering){setTimeout(render);return}
 rendering=true;try{paint()}finally{rendering=false}
}
function paint(){
 theme();if(!V[UI.view]||(UI.view==='m_config'?!S.perms.configure:UI.view.startsWith('m_')?!canManage():UI.view.startsWith('a_')&&!S.me.admin)){UI.view='overview';UI.ws='personal'}
 const page=UI.view,changed=page!==lastPage;
 document.documentElement.dataset.view=UI.view;
 if(UI.view!=='meetings'&&!pjView())MT.full=false;
 updateSky();patch($('#root'),shell());patch($('#dock'),dock());patch($('#layer'),mtFull()+drawer()+modal());mtGrow();mtShowDate();
 if(changed){if(lastPage&&location.hash.slice(1)!==(page==='overview'?'':page))history[history.state?.layer?'replaceState':'pushState'](null,'',page==='overview'?'/':'#'+page);
  if(lastPage&&!still())$('#scroll .page')?.animate([{opacity:0,transform:narrow.matches?`translateX(${UI.goingBack?-28:28}px)`:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:280,easing:EASE});lastPage=page;UI.goingBack=false;$('#scroll').scrollTop=0;document.title=(NAV.concat(MNAV,ANAV).flatMap(g=>g[1]).find(x=>x[0]===page)?.[1]||({profile:'My Profile',feedback:'Feedback & Suggestions',why:'Why Synapse?'})[page]||'Synapse')+' | Pribadi Synapse'}
 document.querySelectorAll('.picker .count').forEach(n=>countPicked(n.closest('.picker')));
 need();
 br3dSync();
 motion();
 syncLayers();
 const chat=$('#ovchat');if(chat)chat.scrollTop=chat.scrollHeight;
 if(UI.pop){celebrate(UI.pop);UI.pop=null}
}
/* cards reveal as they scroll into view; charts and numbers grow from zero.
   Web Animations leave the DOM attributes alone, so re-rendering never fights them. */
const EASE='cubic-bezier(.22,1,.36,1)',seen=new WeakSet(),shown=new WeakMap();
const still=()=>prefs().motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Phones and tablets: while a finger is scrolling, the moving scenery rests so the scroll gets all the power. */
const touch=matchMedia('(hover: none) and (pointer: coarse)');
let resting;
document.addEventListener('scroll',()=>{if(!touch.matches)return;document.documentElement.dataset.moving='';clearTimeout(resting);resting=setTimeout(()=>delete document.documentElement.dataset.moving,200)},{capture:true,passive:true});
/* Phones: the bottom bar pulls in while you scroll down, and comes back when you scroll up or reach the top.
   The mark only moves after a few pixels of travel, so a trembling finger does not make the bar flicker. */
let mark=0;
document.addEventListener('scroll',e=>{const el=e.target;if(el.id!=='scroll')return;
 const top=Math.max(0,Math.min(el.scrollTop,el.scrollHeight-el.clientHeight)),root=document.documentElement; // the clamp ignores the rubber-band at either end
 if(top<=10)delete root.dataset.scrolling;else if(top-mark>8)root.dataset.scrolling='';else if(mark-top>8)delete root.dataset.scrolling;else return;
 mark=top},{capture:true,passive:true});
const parts=el=>{const m=el.textContent.match(/^([\d.]+)(.*)$/);return m?[+m[1],m[2]]:null};
function tween(el,from,to,suf,delay=0){
 const dec=String(to).includes('.')?1:0;let last,t0;
 const put=v=>last=el.textContent=v.toFixed(dec)+suf;put(from);
 requestAnimationFrame(function f(now){if(el.textContent!==last||!el.isConnected)return;t0??=now+delay;const k=Math.max(0,Math.min(1,(now-t0)/1200));put(from+(to-from)*(1-(1-k)**3));if(k<1)requestAnimationFrame(f)});
}
function reveal(el,delay){
 const o={duration:750,delay,easing:EASE,fill:'backwards'},g={...o,duration:1200,delay:delay+150};
 el.animate([{opacity:0,transform:'translateY(28px) scale(.98)'},{opacity:1,transform:'none'}],o);
 el.querySelectorAll('.bar i').forEach(i=>i.animate([{width:'0%'},{width:i.style.width}],g));
 el.querySelectorAll('.col-bar').forEach(i=>i.animate([{transform:'scaleY(0)'},{transform:'scaleY(1)'}],g));
 el.querySelectorAll('.ring .v').forEach(i=>i.animate([{strokeDashoffset:213.6},{strokeDashoffset:i.style.strokeDashoffset}],g));
 el.querySelectorAll('.water').forEach(i=>i.animate([{transform:'translateY(108px)'},{transform:i.style.transform}],{...g,duration:1600}));
 el.querySelectorAll('.num').forEach(n=>{const p=parts(n);if(p)tween(n,0,p[0],p[1],delay+150)});
}
let io,firstPaint=true;
function motion(){
 io??=new IntersectionObserver(es=>{es.filter(e=>e.isIntersecting).forEach((e,i)=>{io.unobserve(e.target);if(!still()&&(firstPaint||!touch.matches))reveal(e.target,(firstPaint?1100:0)+Math.min(i,8)*70)});firstPaint=false},{root:$('#scroll'),threshold:.08});
 document.querySelectorAll('.num').forEach(n=>{const p=parts(n);if(!p)return;const was=shown.get(n);shown.set(n,p[0]);if(was!==undefined&&was!==p[0]&&!still())tween(n,was,p[0],p[1])});
 document.querySelectorAll('.page .card,.page .hero').forEach(el=>{if(!seen.has(el)){seen.add(el);io.observe(el)}});
}
function toast(msg,label,fn){const d=document.createElement('div'),life=label?6000:2800;d.className='toast';d.textContent=msg;if(label){const b=document.createElement('button');b.className='btn';b.style.marginLeft='12px';b.textContent=label;b.onclick=()=>{d.remove();fn()};d.append(b)}$('#toasts').append(d);setTimeout(()=>d.classList.add('out'),life);setTimeout(()=>d.remove(),life+500)}

