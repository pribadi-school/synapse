/* Highlights, notes and bookmarks inside the book reader. Positions are counted in characters of the
   chapter's text, which is rebuilt the same way every time. Saved to the account, private to it. */
const MARK_COLORS=['yellow','green','blue','pink'];
function Marks(c){
 const key=(c.meta.title+' | '+c.meta.author).slice(0,160);
 let list=[],others=[],picked=null,editing=null,tab='toc',timer;
 const q=s=>c.root.querySelector(s);
 const bar=document.createElement('div');bar.className='r-mark';bar.hidden=true;c.root.append(bar);
 const textNodes=()=>{const out=[],w=document.createTreeWalker(c.pageEl(),NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('.r-more')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});while(w.nextNode())out.push(w.currentNode);return out};
 const offset=(node,at)=>{const r=document.createRange();r.selectNodeContents(c.pageEl());r.setEnd(node,at);return r.toString().length};
 function paint(){
  const page=c.pageEl();if(!page)return;
  page.querySelectorAll('mark[data-m],mark[data-s]').forEach(m=>m.replaceWith(...m.childNodes));page.normalize();
  const same=(a,b)=>a.chapter===b.chapter&&a.start===b.start&&a.end===b.end;
  const own=[...list,...(c.guest?[c.guest]:[])].filter(x=>x.kind==='highlight');
  for(const h of [...own,...others.filter(o=>!own.some(x=>same(x,o))).map(o=>({...o,shared:true,color:'shared'}))].filter(x=>x.chapter===c.meta.chapter)){
   let seen=0;
   for(const node of textNodes()){
    const from=Math.max(0,h.start-seen),to=Math.min(node.length,h.end-seen);seen+=node.length;
    if(to<=from||!node.data.slice(from,to).trim())continue;
    const r=document.createRange();r.setStart(node,from);r.setEnd(node,to);
    const m=document.createElement('mark');m.dataset[h.shared?'s':'m']=h.id;m.className=h.color+(h.note?' noted':'');r.surroundContents(m);
   }
  }
  button();
 }
 const here=()=>list.find(x=>x.kind==='bookmark'&&x.chapter===c.meta.chapter&&c.onPage(x.start/1e6));
 function button(){const b=q('[data-r=mark]');if(!b)return;const on=!!here();b.classList.toggle('on',on);b.innerHTML=ic('bookmark-simple',on);b.setAttribute('aria-pressed',on);b.setAttribute('aria-label',on?'Remove bookmark':'Bookmark this page')}
 const send=async(method,path,body)=>{try{const j=await api(method,path,body);list=j.marks;return j}catch(e){toast(e.message||'That could not be saved')}};
 const hide=()=>{bar.hidden=true;picked=editing=sharing=null};
 const dots=cur=>MARK_COLORS.map(x=>`<button class="dot-c ${x}${x===cur?' on':''}" data-mk="color" data-v="${x}" aria-label="Highlight ${x}"></button>`).join('');
 function show(){
  const h=editing;
  bar.innerHTML=h?`<div class="r-mark-row">${dots(h.color)}<span class="grow"></span><button data-mk="discuss">Discuss</button><button data-mk="remove">Remove</button><button data-mk="close" aria-label="Close">✕</button></div><textarea id="r-note" rows="3" maxlength="2000" placeholder="Add a note" aria-label="Note">${esc(h.note)}</textarea><button class="r-save" data-mk="save">Save note</button>`
   :`<div class="r-mark-row">${dots('')}<span class="grow"></span><button data-mk="note">${ic('note-pencil')} Note</button><button data-mk="discuss">${ic('chats-circle')} Discuss</button><button data-mk="close" aria-label="Close">✕</button></div>`;
  bar.hidden=false;
 }
 function selected(){
  const s=getSelection(),page=c.pageEl();
  if(!page||!s.rangeCount||s.isCollapsed){if(!editing&&!sharing&&!bar.contains(document.activeElement)){bar.hidden=true;picked=null}return}
  const r=s.getRangeAt(0);if(!page.contains(r.startContainer)||!page.contains(r.endContainer))return;
  const start=offset(r.startContainer,r.startOffset),end=offset(r.endContainer,r.endOffset),text=r.toString().trim();
  if(!text||end<=start)return;
  picked={start,end,text:text.slice(0,2000)};editing=sharing=null;show();
 }
 /* everyone who shared the same words, with what they said */
 function showShared(o){
  const all=others.filter(x=>x.chapter===o.chapter&&x.start===o.start&&x.end===o.end);
  editing=picked=null;sharing=o;
  bar.innerHTML=`<div class="r-mark-row"><b class="grow">Shared highlight</b><button data-mk="close" aria-label="Close">✕</button></div>${all.map(x=>`<p><b>${esc(x.name)}</b> in ${esc(x.room)}${x.comment?`<br>${esc(x.comment)}`:''}</p>`).join('')}<button class="r-save" data-mk="goroom" data-v="${o.roomId}">Open discussion</button>`;
  bar.hidden=false;
 }
 const onSelect=()=>{clearTimeout(timer);timer=setTimeout(selected,250)};
 document.addEventListener('selectionchange',onSelect);
 async function add(color){
  if(!picked)return;const p=picked;picked=null;
  const j=await send('POST','/marks',{book:key,kind:'highlight',chapter:c.meta.chapter,...p,color});
  getSelection().removeAllRanges();if(j){paint();return list.find(x=>x.id===j.id)}
 }
 /* which room about this book should the passage go to? */
 let sharing=null;
 async function pickRoom(h){
  if(!S.library?.some(b=>b.id===c.bookId)){hide();return toast('Share this book with the library first')}
  let rooms;try{rooms=(await api('GET','/rooms')).rooms.filter(r=>r.book===c.bookId)}catch(e){return toast(e.message)}
  sharing=h;editing=picked=null;
  bar.innerHTML=`<div class="r-mark-row"><b class="grow">Discuss in which room?</b><button data-mk="close" aria-label="Close">✕</button></div><p>Everyone in the room will see the passage and your note.</p>${rooms.map(r=>`<button data-mk="share" data-v="${r.id}">${esc(r.name)} (${r.private?'private':'public'})</button>`).join('')}<button data-mk="newroom">Start a public room for this book</button>`;
  bar.hidden=false;
 }
 bar.addEventListener('pointerdown',e=>{if(!e.target.closest('textarea'))e.preventDefault()});
 bar.addEventListener('click',async e=>{
  e.stopPropagation();const b=e.target.closest('[data-mk]');if(!b)return;const k=b.dataset.mk;
  if(k==='close'){getSelection().removeAllRanges();return hide()}
  if(k==='color'){if(editing){editing.color=b.dataset.v;const note=q('#r-note').value;await send('PATCH','/marks/'+editing.id,{color:b.dataset.v,note});paint();return hide()}await add(b.dataset.v);return hide()}
  if(k==='note'){const h=await add('yellow');if(h){editing=h;show();q('#r-note').focus()}return}
  if(k==='save'){await send('PATCH','/marks/'+editing.id,{note:q('#r-note').value});paint();hide();return toast('Note saved')}
  if(k==='discuss'){
   let h=editing;if(h){const note=q('#r-note').value;await send('PATCH','/marks/'+h.id,{note});paint()}else h=await add('yellow');
   if(h)await pickRoom(h);return;
  }
  if(k==='share'){try{await api('POST',`/rooms/${b.dataset.v}/share`,{mark:sharing.id});toast('Shared with the room');hide()}catch(err){toast(err.message)}return}
  if(k==='newroom'){try{const j=await api('POST','/rooms',{name:c.meta.title.slice(0,80),book:c.bookId});await api('POST',`/rooms/${j.id}/share`,{mark:sharing.id});S.rooms=null;toast('Public room started and passage shared');hide()}catch(err){toast(err.message)}return}
  if(k==='goroom')return c.openRoom(b.dataset.v);
  if(k==='remove'){await send('DELETE','/marks/'+editing.id);paint();hide()}
 });
 function panel(){
  const nav=q('.r-toc'),tabs=[['toc','Contents'],['highlight','Highlights'],['bookmark','Bookmarks']];
  const head=`<div class="r-seg r-tabs">${tabs.map(([v,l])=>`<button data-tab="${v}" class="${tab===v?'on':''}" aria-pressed="${tab===v}">${l}</button>`).join('')}</div>`;
  const mine=list.filter(x=>x.kind===tab);
  nav.innerHTML=head+(tab==='toc'?c.titles.map((t,i)=>`<button data-ch="${i}" class="${i===c.meta.chapter?'on':''}">${esc(t)}</button>`).join('')
   :mine.map(x=>`<button data-go="${x.id}"><small>${esc(c.titles[x.chapter]||'')}</small>${tab==='highlight'?`<span><i class="dot-c ${x.color}"></i>${esc(x.text.slice(0,160))}</span>${x.note?`<em>${esc(x.note.slice(0,200))}</em>`:''}`:`<span>${esc(x.text||'Bookmarked page')}</span>`}</button>`).join('')||`<p class="r-none">${tab==='highlight'?'Select words in the book to highlight them.':'Tap the bookmark at the top to keep a page.'}</p>`);
 }
 send('GET','/marks?book='+encodeURIComponent(key)).then(j=>{if(j&&c.alive())paint()});
 if(c.bookId)api('GET','/rooms/shared/'+encodeURIComponent(c.bookId)).then(j=>{others=j.shared;if(c.alive())paint()}).catch(()=>{});
 return{
  paint,button,panel,hide,
  get open(){return!bar.hidden},
  contains:n=>bar.contains(n),
  tap(e){const s=e.target.closest?.('mark[data-s]');if(s&&!e.target.closest('mark[data-m]')){const o=others.find(x=>String(x.id)===s.dataset.s);if(o){showShared(o);return true}}const m=e.target.closest?.('mark[data-m]');if(!m)return false;editing=list.find(x=>x.id===m.dataset.m);if(!editing)return false;picked=null;show();return true},
  async bookmark(){
   const b=here();
   if(b){await send('DELETE','/marks/'+b.id);toast('Bookmark removed')}
   else{const at=c.meta.pos,line=c.pageText().slice(0,120);await send('POST','/marks',{book:key,kind:'bookmark',chapter:c.meta.chapter,start:Math.round(at*1e6),text:line});toast('Page bookmarked')}
   button();
  },
  click(e){
   const t=e.target.closest('[data-tab]');if(t){tab=t.dataset.tab;panel();return true}
   const g=e.target.closest('[data-go]');if(!g)return false;
   const x=list.find(m=>m.id===g.dataset.go);if(x){q('.r-toc').hidden=true;c.go(x)}return true;
  },
  stop(){clearTimeout(timer);document.removeEventListener('selectionchange',onSelect);getSelection().removeAllRanges()}
 };
}
