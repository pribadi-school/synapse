/* Behaving like an installed app: the back gesture closes what is on top, and the keyboard covers nothing. */

// Safari only shows pressed states once the page listens for touches.
document.addEventListener('touchstart',()=>{},{passive:true});

/* ---------- back ---------- */
/* While something is open over a page there is one extra history entry, so "back" closes that thing
   instead of leaving the page. Closing it with its own button gives the entry back. */
const layered=()=>Reader.isOpen()||!!(UI.account||UI.bell||UI.modal||UI.drawer||UI.sub||UI.room);
let returning=false,queued=false;
function syncLayers(){
 if(queued)return;queued=true;
 setTimeout(()=>{queued=false;if(returning)return;
  const has=!!history.state?.layer;
  if(layered()&&!has)history.pushState({layer:true},'');
  else if(!layered()&&has){returning=true;history.back()}
 },0);
}
/* true when this "back" has been used up here */
function backLayer(){
 if(returning){returning=false;syncLayers();return true}
 if(!layered())return false;
 if(Reader.isOpen())Reader.back();
 else if(UI.account||UI.bell)UI.account=UI.bell=false;else if(UI.modal)UI.modal=null;else if(UI.drawer)UI.drawer=null;else if(UI.sub)UI.sub=null;else roomLeaveView();
 render();syncLayers();return true;
}

/* ---------- keyboard ---------- */
(()=>{
 const vv=window.visualViewport,root=document.documentElement;if(!vv)return;
 const typing=()=>document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select');
 const show=()=>{const el=document.activeElement;if(typing())el.scrollIntoView({block:'center'})};
 function fit(){
  root.toggleAttribute('data-zoomed',vv.scale>1.05);
  const covered=Math.round(innerHeight-vv.height-vv.offsetTop),up=vv.scale<1.05&&covered>120&&typing();
  if(up===root.hasAttribute('data-kb')&&!up)return;
  root.toggleAttribute('data-kb',!!up);root.style.setProperty('--kb',(up?covered:0)+'px');
  if(up)requestAnimationFrame(show);else if(scrollY)scrollTo(0,0); // Safari can leave the page shifted
 }
 vv.addEventListener('resize',fit);
 document.addEventListener('focusout',()=>setTimeout(fit,100));
 document.addEventListener('focusin',()=>setTimeout(()=>{fit();if(root.hasAttribute('data-kb'))show()},300));
})();

/* ---------- new versions ---------- */
/* The page knows which version it was loaded with. When the server has a newer one, a notice stays
   until the person taps Refresh. */
const VERSION=new URL(document.currentScript.src).searchParams.get('v');
let checked=0;
async function newVersion(){
 checked=Date.now();
 const v=await fetch('/healthz',{cache:'no-store'}).then(r=>r.json()).then(j=>j.version,()=>null);
 if(!v||v===VERSION)return false;
 if(!document.getElementById('update')){
  const d=document.createElement('div');d.id='update';d.setAttribute('role','alert');
  d.innerHTML='<span><b>Update available</b><br>Tap Refresh to get the new version.</span><button>Refresh</button>';
  d.querySelector('button').onclick=()=>location.reload();document.body.append(d);
 }
 return true;
}
setInterval(()=>{if(!document.hidden)newVersion()},6e4);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-checked>15e3)newVersion()});
addEventListener('load',()=>setTimeout(newVersion,5e3));

/* ---------- pull down to refresh ---------- */
(()=>{
 const spot=document.createElement('div');spot.id='pull';spot.innerHTML='<i class="ph ph-arrow-clockwise" aria-hidden="true"></i>';document.body.append(spot);
 let from=null,pulled=0,busy=false;
 const put=y=>{spot.style.transform=`translateY(${y}px) rotate(${y*3}deg)`;spot.style.opacity=Math.min(1,y/50)};
 const rest=()=>{spot.classList.add('settle');spot.classList.remove('ready','busy');spot.style.transform='';spot.style.opacity=0};
 /* only from the very top of the page, and never from something that scrolls or drags by itself */
 const free=t=>{const sc=document.getElementById('scroll');if(!sc||!sc.contains(t)||sc.scrollTop>0||layered()&&!UI.room||DRAG.on||t.closest('[data-drag],input[type=range],.c3host,.bd2'))return false;
  for(let n=t;n&&n!==sc;n=n.parentElement)if(n.scrollTop>0)return false;return true};
 document.addEventListener('touchstart',e=>{from=!busy&&e.touches.length===1&&free(e.target)?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;pulled=0},{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!from)return;const dx=e.touches[0].clientX-from.x,dy=e.touches[0].clientY-from.y;
  if(!pulled&&(dy<0||Math.abs(dx)>Math.abs(dy))){from=null;return}
  if(dy<8)return;
  if(e.cancelable)e.preventDefault();
  pulled=Math.min(130,dy*.5);spot.classList.remove('settle');spot.classList.toggle('ready',pulled>70);put(pulled);
 },{passive:false});
 const done=async()=>{
  if(!from)return;from=null;
  if(pulled<=70)return rest();
  busy=true;spot.classList.add('settle','busy');spot.classList.remove('ready');spot.style.transform='translateY(76px)';
  try{
   if(await newVersion())location.reload();
   else{S.failed={};await Promise.all([refresh(),loadWeather(),...Object.keys(LOAD).filter(k=>S[k]).map(fetchPart)]);await roomRefresh();toast('Up to date')}
  }finally{busy=false;rest()}
 };
 document.addEventListener('touchend',done);
 document.addEventListener('touchcancel',()=>{from=null;rest()});
})();

/* ---------- pull a sheet down to close it (phones) ---------- */
(()=>{
 let el=null,y0=0,x0=0,dy=0,t0=0;
 const phone=matchMedia('(max-width:600px)');
 document.addEventListener('touchstart',e=>{
  el=null;if(!phone.matches||e.touches.length!==1||e.target.closest('input[type=range],[data-drag],textarea,select'))return;
  const box=e.target.closest('.modal,.drawer');if(!box)return;
  for(let n=e.target;n&&n!==box;n=n.parentElement)if(n.scrollTop>0)return;
  if(box.scrollTop>0)return;
  el=box;y0=e.touches[0].clientY;x0=e.touches[0].clientX;dy=0;t0=Date.now();
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!el)return;const d=e.touches[0].clientY-y0;
  if(!dy&&(d<0||Math.abs(e.touches[0].clientX-x0)>Math.abs(d))){el=null;return}
  if(d<6)return;
  if(e.cancelable)e.preventDefault();
  dy=d;el.classList.add('sheeting');el.style.transition='none';el.style.translate=`0 ${d}px`;
 },{passive:false});
 const end=()=>{
  if(!el)return;const box=el;el=null;if(!dy)return;
  const close=dy>120||dy>50&&dy/(Date.now()-t0)>.6;
  box.style.transition='translate .25s var(--ease)';box.style.translate=close?'0 100%':'';
  if(close)setTimeout(()=>{if(box.classList.contains('drawer'))UI.drawer=null;else UI.modal=null;box.style.translate='';render();syncLayers()},200);
 };
 document.addEventListener('touchend',end);
 document.addEventListener('touchcancel',end);
})();

/* ---------- swipe from the left edge to go back ---------- */
/* Only for the iPhone home-screen app, which has no back gesture of its own; Android and browsers do. */
(()=>{
 if(navigator.standalone!==true)return;
 let from=null;
 document.addEventListener('touchstart',e=>{const t=e.touches[0];from=e.touches.length===1&&t.clientX<26&&!Reader.isOpen()?{x:t.clientX,y:t.clientY}:null},{passive:true});
 document.addEventListener('touchend',e=>{
  if(!from)return;const t=e.changedTouches[0],dx=t.clientX-from.x,dy=Math.abs(t.clientY-from.y);from=null;
  if(dx>80&&dy<dx/2&&history.length>1)history.back();
 });
})();

