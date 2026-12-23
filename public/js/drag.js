/* Hold and drag calendar entries. A mouse drags straight away; touch needs a short hold, so swiping still scrolls. */
const DRAG={on:false};
const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
async function moveEvent(id,date,start){
 const e=S.events.find(x=>x.id===id);if(!e||(e.date===date&&e.start===start))return;
 const was={date:e.date,start:e.start,end:e.end},end=hm(Math.min(1439,mins(start)+mins(e.end)-mins(e.start)));
 const clash=events().some(o=>o.id!==e.id&&!(e.google&&o.google===e.google)&&!o.allDay&&o.date===date&&o.start<end&&start<o.end);
 Object.assign(e,{date,start,end});render();
 const save=async v=>{await sync('PATCH','/events/'+id,v);if(e.google)S.gevents=null;render()};
 try{await save({date,start,end});toast(`Moved to ${fmt(date)}, ${start}–${end}${clash?'. It overlaps another event':''}`,'Undo',()=>run(()=>save(was)))}
 catch(x){Object.assign(e,was);render();toast(x.message)}
}
(()=>{
 let p=null,raf=0,swallow=false;
 function start(){
  if(!p||DRAG.on||!p.el.isConnected)return;
  const e=S.events.find(x=>x.id===p.id);if(!e)return;
  DRAG.on=true;p.e=e;p.dur=mins(e.end)-mins(e.start);
  const r=p.el.getBoundingClientRect(),week=p.el.classList.contains('ev');
  p.dy=week?p.y-r.top:0;p.ghost=document.createElement('div');p.ghost.className='drag-ghost';
  p.ghost.innerHTML=`<b>${esc(e.title)}</b><span></span>`;
  p.ghost.style.width=Math.min(230,Math.max(140,r.width))+'px';if(week)p.ghost.style.height=r.height+'px';
  p.gx=Math.min(p.x-r.left,120);p.gy=week?p.dy:18;
  document.body.append(p.ghost);document.body.classList.add('dragging');p.el.classList.add('drag-src');
  if(p.type!=='mouse')navigator.vibrate?.(15);
  update();raf=requestAnimationFrame(autoscroll);
 }
 function clearTarget(){document.querySelector('.drop')?.remove();document.querySelector('.drop-on')?.classList.remove('drop-on')}
 function update(){
  p.ghost.style.transform=`translate(${p.x-p.gx}px,${p.y-p.gy}px) rotate(-1.5deg)`;
  const under=document.elementFromPoint(p.x,p.y),col=under?.closest('.week .col'),cell=under?.closest('.month button'),label=p.ghost.querySelector('span');
  let to=null;
  if(col){
   const raw=420+(p.y-p.dy-col.getBoundingClientRect().top)/50*60,s=Math.max(420,Math.min(1020-p.dur,Math.round(raw/30)*30));
   to={date:col.dataset.date,start:hm(s)};
  }else if(cell)to={date:cell.dataset.id,start:p.e.start};
  p.to=to;
  const text=to?`${fmt(to.date)}, ${to.start}–${hm(Math.min(1439,mins(to.start)+p.dur))}`:'Drop on a day';
  if(label.textContent!==text)label.textContent=text;
  if(col){
   let d=document.querySelector('.drop');
   if(!d||d.parentNode!==col){clearTarget();d=document.createElement('div');d.className='drop';col.append(d)}
   d.style.top=(mins(to.start)-420)/60*50+'px';d.style.height=Math.max(24,p.dur/60*50-3)+'px';d.textContent=to.start;
  }else if(cell){if(!cell.classList.contains('drop-on')){clearTarget();cell.classList.add('drop-on')}}
  else clearTarget();
 }
 function autoscroll(){
  if(!DRAG.on)return;
  const sc=$('#scroll'),r=sc.getBoundingClientRect(),x=document.querySelector('.week')?.parentElement;
  let moved=false;
  if(p.y<r.top+60){sc.scrollTop-=9;moved=true}else if(p.y>r.bottom-100){sc.scrollTop+=9;moved=true}
  if(x){const b=x.getBoundingClientRect();if(p.x>b.right-36){x.scrollLeft+=8;moved=true}else if(p.x<b.left+36){x.scrollLeft-=8;moved=true}}
  if(moved)update();raf=requestAnimationFrame(autoscroll);
 }
 function end(drop){
  if(!p)return;clearTimeout(p.timer);const was=p,active=DRAG.on;p=null;
  if(!active)return;
  DRAG.on=false;cancelAnimationFrame(raf);was.ghost.remove();clearTarget();was.el.classList.remove('drag-src');document.body.classList.remove('dragging');
  swallow=true;setTimeout(()=>swallow=false,60);
  if(drop&&was.to)moveEvent(was.id,was.to.date,was.to.start);else render();
 }
 document.addEventListener('pointerdown',ev=>{
  const el=ev.target.closest('[data-drag]');if(!el||ev.button!==0||p)return;
  const b=ev.target.closest('button');if(b&&el.contains(b))return;
  p={el,id:el.dataset.drag,x:ev.clientX,y:ev.clientY,sx:ev.clientX,sy:ev.clientY,type:ev.pointerType,pid:ev.pointerId};
  if(p.type!=='mouse')p.timer=setTimeout(start,300);
 });
 document.addEventListener('pointermove',ev=>{
  if(!p||ev.pointerId!==p.pid)return;p.x=ev.clientX;p.y=ev.clientY;
  if(DRAG.on)return update();
  const far=Math.hypot(p.x-p.sx,p.y-p.sy);
  if(p.type==='mouse'){if(far>5){start();}}else if(far>9)end(false);
 });
 document.addEventListener('pointerup',ev=>{if(p&&ev.pointerId===p.pid)end(true)});
 document.addEventListener('pointercancel',ev=>{if(p&&ev.pointerId===p.pid)end(false)});
 document.addEventListener('touchmove',ev=>{if(DRAG.on)ev.preventDefault()},{passive:false});
 document.addEventListener('contextmenu',ev=>{if(ev.target.closest('[data-drag]')&&p?.type!=='mouse')ev.preventDefault()});
 document.addEventListener('click',ev=>{if(swallow){ev.stopPropagation();ev.preventDefault()}},true);
 /* keyboard: arrow keys move a focused entry by half an hour or a day */
 document.addEventListener('keydown',ev=>{
  if(DRAG.on&&ev.key==='Escape'){ev.stopImmediatePropagation();return end(false)}
  if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches?.('.week .ev[data-act]')){ev.preventDefault();return ev.target.click()}
  const el=ev.target.closest?.('[data-drag]'),step={ArrowUp:[0,-30],ArrowDown:[0,30],ArrowLeft:[-1,0],ArrowRight:[1,0]}[ev.key];
  if(!el||!step)return;const e=S.events.find(x=>x.id===el.dataset.drag);if(!e)return;ev.preventDefault();
  const dur=mins(e.end)-mins(e.start),s=step[1]?Math.max(420,Math.min(1020-dur,mins(e.start)+step[1])):mins(e.start);
  moveEvent(e.id,addDays(e.date,step[0]),hm(s));document.querySelector(`[data-drag="${e.id}"]`)?.focus();
 });
})();
