/* Phone navigation: a bottom bar with a sliding raised bubble and drop-up submenus. */
function dockGroups(){
 const items=(list,ids)=>ids.map(id=>list.flatMap(g=>g[1]).find(x=>x[0]===id));
 const g=[
  {id:'home',label:'Home',icon:'house',views:['overview']},
  {id:'work',label:'Work',icon:'check-circle',items:items(NAV,['apps','tasks','timetable','meetings',...(canCa()?['ca']:[]),'planner','calendar','inbox','gmail','drive','links','projects',...(canWhitelist()?['whitelist','focus']:[])])},
  {id:'growth',label:'Growth',icon:'plant',items:items(NAV,['habits','breathe','targets','reading','quran','brain','money','journal','resources','garden'])},
  canManage()?{id:'manage',label:'Manage',icon:'squares-four',items:MNAV[0][1]}:{id:'assist',label:'Assistant',icon:'sparkle',items:items(NAV,['assistant','capture'])},
  {id:'more',label:'More',icon:'dots-three-circle',items:[...items(NAV,canManage()?['card','music','assistant','capture','notifications','settings']:['card','music','notifications','settings']),['why','Why Synapse?','question'],['feedback','Feedback & Suggestions','chat-circle-dots'],...(S.me.admin?ANAV[0][1]:[])]}];
 return g;
}
/* The round button can be held and slid along the bar; letting go opens the section under it. */
let SLIDE=null,slidAt=0;
function dock(){
 const g=dockGroups(),cur=g.findIndex(x=>x.views?.includes(UI.view)||x.items?.some(i=>i[0]===UI.view));
 const at=SLIDE?Math.round(SLIDE.pos):UI.sub?g.findIndex(x=>x.id===UI.sub):Math.max(0,cur);
 const sheet=g.find(x=>x.id===(UI.sub||UI.lastSub)&&x.items);
 return`<div class="sub-scrim ${UI.sub?'open':''}" data-act="subclose"></div>
 <div class="sheet ${UI.sub?'open':''}" role="menu" aria-label="${sheet?sheet.label:''}" ${UI.sub?'':'inert'}>${sheet?`<h2 data-key="h-${sheet.id}">${sheet.label}</h2><div class="sheet-grid" data-key="g-${sheet.id}">${sheet.items.map(([id,l,i],n)=>`<button role="menuitem" style="--n:${n}" class="${UI.view===id?'on':''}" data-act="nav" data-id="${id}"><span>${ic(i,true)}</span>${l}${id==='quran'&&qdue().length?` <b class="due">${qdue().length}</b>`:''}</button>`).join('')}</div>`:''}</div>
 <nav class="dock${SLIDE?' held':''}" style="--i:${SLIDE?SLIDE.pos:at}" aria-label="Main">
  <div class="dock-bg"><div class="slide"><i></i><svg width="112" height="76" viewBox="0 0 112 76"><path d="M0 0C17 0 18 4 22 15C28 32 41 41 56 41S84 32 90 15C94 4 95 0 112 0V76H0Z"/></svg><i></i></div></div>
  <div class="bubble-nav"><span data-key="bi-${g[at].id}">${ic(g[at].icon,true)}</span></div>
  ${g.map((x,i)=>`<button class="${i===at?'on':''}" data-act="dock" data-id="${x.id}" ${x.items?`aria-haspopup="menu" aria-expanded="${UI.sub===x.id}"`:''}>${ic(x.icon)}<span>${x.label}</span></button>`).join('')}
 </nav>`;
}

const drawDock=()=>patch($('#dock'),dock());
document.addEventListener('pointerdown',e=>{
 if(SLIDE||e.button>0)return;
 const grip=e.target.closest('.dock>.bubble-nav,.dock>button.on');if(!grip)return;
 const from=+grip.parentElement.style.getPropertyValue('--i');
 SLIDE={id:e.pointerId,x:e.clientX,from,pos:from,moved:false,bubble:grip.matches('.bubble-nav'),open:UI.sub};
 drawDock();
});
addEventListener('pointermove',e=>{
 if(!SLIDE||e.pointerId!==SLIDE.id)return;
 if(!SLIDE.moved){if(Math.abs(e.clientX-SLIDE.x)<8)return;SLIDE.moved=true;if(UI.sub){UI.sub=null;render()}}
 const r=$('.dock').getBoundingClientRect(),was=Math.round(SLIDE.pos);
 SLIDE.pos=Math.max(0,Math.min(4,(e.clientX-r.left)/r.width*5-.5));
 if(Math.round(SLIDE.pos)!==was)navigator.vibrate?.(8);
 drawDock();
});
function dropDock(e){
 if(!SLIDE||e.pointerId!==SLIDE.id)return;
 const s=SLIDE,to=Math.round(s.pos),id=dockGroups()[to].id;SLIDE=null;
 if(e.type==='pointercancel'){UI.sub=s.open;return render()}
 /* a still finger is an ordinary tap: the button underneath handles its own, the circle does it here */
 if(!s.moved){drawDock();if(s.bubble){A.dock(id);render()}return}
 slidAt=Date.now();
 if(to===Math.round(s.from))UI.sub=s.open;
 else if(id==='home')A.dock(id);
 else UI.sub=UI.lastSub=id;
 render();
}
addEventListener('pointerup',dropDock);addEventListener('pointercancel',dropDock);
addEventListener('click',e=>{if(Date.now()-slidAt<400&&e.target.closest?.('.dock')){e.stopPropagation();e.preventDefault()}},true);
