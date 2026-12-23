/* EPUB reading room. Books stay in this browser. Chapters are rebuilt element by element from a
   short allow-list, so nothing inside a book can run or load anything from outside it. */
const bookStore=(()=>{
 const mem=new Map();let db;
 const open=()=>db??=new Promise(res=>{try{const r=indexedDB.open('synapse-books',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}});
 const run=async(mode,fn)=>{const d=await open();if(!d)return undefined;return new Promise(res=>{try{const q=fn(d.transaction('f',mode).objectStore('f'));q.onsuccess=()=>res(q.result??true);q.onerror=()=>res(undefined)}catch(e){res(undefined)}})};
 return{async put(k,v){mem.set(k,v);return!!await run('readwrite',s=>s.put(v,k))},async get(k){return mem.get(k)||await run('readonly',s=>s.get(k))},async del(k){mem.delete(k);await run('readwrite',s=>s.delete(k))}};
})();
const zipPath=(base,rel)=>decodeURIComponent(new URL(rel,'http://z/'+base).pathname.slice(1));
const xml=(text,type='application/xml')=>new DOMParser().parseFromString(text,type);
const all=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
const MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml'};
/* a small zip reader: the central directory, then each file inflated by the browser */
async function unzip(buffer){
 const v=new DataView(buffer),u=new Uint8Array(buffer),text=new TextDecoder();
 let end=buffer.byteLength-22;while(end>=0&&end>buffer.byteLength-66000&&v.getUint32(end,true)!==0x06054b50)end--;
 if(end<0||v.getUint32(end,true)!==0x06054b50)throw Error('That file could not be read as an EPUB');
 const files=new Map();let at=v.getUint32(end+16,true);
 for(let i=0,n=v.getUint16(end+10,true);i<n;i++){
  const method=v.getUint16(at+10,true),size=v.getUint32(at+20,true),len=v.getUint16(at+28,true),local=v.getUint32(at+42,true);
  files.set(text.decode(u.subarray(at+46,at+46+len)),{method,size,local});at+=46+len+v.getUint16(at+30,true)+v.getUint16(at+32,true);
 }
 const bytes=async f=>{const start=f.local+30+v.getUint16(f.local+26,true)+v.getUint16(f.local+28,true),raw=u.subarray(start,start+f.size);
  if(!f.method)return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())};
 const base64=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)};
 return{file(name){const f=files.get(name);return f?{async async(as){const b=await bytes(f);return as==='base64'?base64(b):text.decode(b)}}:null}};
}
async function imageData(zip,path){
 const f=zip.file(path),type=MIME[path.split('.').pop().toLowerCase()];
 return f&&type?`data:${type};base64,${await f.async('base64')}`:null;
}
/* the two standard ways of scrambling embedded fonts: they do not lock the text, and the reader does not use the fonts */
const FONT_SCRAMBLE=['http://www.idpf.org/2008/embedding','http://ns.adobe.com/pdf/enc#RC'];
async function openBook(buffer){
 if(!window.DecompressionStream)throw Error('This browser is too old to open e-books. Please update it.');
 const zip=await unzip(buffer);
 const read=async p=>{const f=zip.file(p);if(!f)throw Error('This file is not a complete EPUB.');return f.async('string')};
 const root=all(xml(await read('META-INF/container.xml')),'rootfile')[0]?.getAttribute('full-path');
 if(!root)throw Error('This file is not a complete EPUB.');
 const enc=zip.file('META-INF/encryption.xml');
 if(enc&&all(xml(await enc.async('string')),'EncryptionMethod').some(e=>!FONT_SCRAMBLE.includes(e.getAttribute('Algorithm'))))throw Error('This book is copy-protected, so it cannot be opened here.');
 const opf=xml(await read(root)),meta=n=>all(opf,n)[0]?.textContent.trim();
 const items={};all(opf,'item').forEach(i=>items[i.getAttribute('id')]={path:zipPath(root,i.getAttribute('href')),type:i.getAttribute('media-type'),props:i.getAttribute('properties')||''});
 const spine=all(opf,'itemref').map(r=>items[r.getAttribute('idref')]).filter(Boolean).map(i=>i.path);
 if(!spine.length)throw Error('This book has no readable chapters.');
 const titles={};
 try{
  const nav=Object.values(items).find(i=>/\bnav\b/.test(i.props));
  if(nav){const d=xml(await read(nav.path),'text/html'),toc=[...d.querySelectorAll('nav')].find(n=>/toc/.test(n.getAttribute('epub:type')||''))||d.querySelector('nav');
   toc?.querySelectorAll('a[href]').forEach(a=>titles[zipPath(nav.path,a.getAttribute('href'))]??=a.textContent.trim())}
  else{const ncx=Object.values(items).find(i=>i.type==='application/x-dtbncx+xml');
   if(ncx)all(xml(await read(ncx.path)),'navPoint').forEach(n=>{const src=all(n,'content')[0]?.getAttribute('src');if(src)titles[zipPath(ncx.path,src)]??=all(n,'text')[0]?.textContent.trim()})}
 }catch(e){}
 const coverId=all(opf,'meta').find(m=>m.getAttribute('name')==='cover')?.getAttribute('content');
 const cover=Object.values(items).find(i=>/cover-image/.test(i.props))||items[coverId];
 return{zip,spine,titles:spine.map((p,i)=>titles[p]||'Section '+(i+1)),title:meta('title')||'Untitled book',author:meta('creator')||'Unknown author',cover:cover?.path};
}
const KEEP=new Set('p h1 h2 h3 h4 h5 h6 div span em strong i b u ul ol li blockquote br hr img figure figcaption sup sub table thead tbody tfoot tr td th pre code a section article small cite q dl dt dd aside'.split(' '));
const DROP=new Set('script style iframe frame object embed link meta form input button textarea select video audio source noscript title head'.split(' '));
async function chapterNode(book,n){
 const path=book.spine[n],raw=await book.zip.file(path)?.async('string');
 const out=document.createElement('div');if(!raw){out.textContent='This section is missing from the file.';return out}
 let doc=xml(raw,'application/xhtml+xml');if(doc.getElementsByTagName('parsererror').length)doc=xml(raw,'text/html');
 const jobs=[];
 const walk=(from,to)=>from.childNodes.forEach(c=>{
  if(c.nodeType===3)return to.append(document.createTextNode(c.data));
  if(c.nodeType!==1)return;
  const tag=c.localName.toLowerCase();if(DROP.has(tag))return;
  if(tag==='img'||tag==='image'){
   const src=c.getAttribute('src')||c.getAttribute('href')||c.getAttributeNS('http://www.w3.org/1999/xlink','href');
   if(!src)return;const img=document.createElement('img');img.alt=c.getAttribute('alt')||'';to.append(img);
   jobs.push(imageData(book.zip,zipPath(path,src)).then(d=>d?img.src=d:img.remove()));return;
  }
  if(!KEEP.has(tag))return walk(c,to);
  const el=document.createElement(tag);
  ['colspan','rowspan'].forEach(a=>{const v=c.getAttribute(a);if(/^\d+$/.test(v||''))el.setAttribute(a,v)});
  if(tag==='a'){const h=c.getAttribute('href'),i=h&&!/^[a-z]+:/i.test(h)?book.spine.indexOf(zipPath(path,h)):-1;if(i>=0){el.href='#';el.dataset.ch=i}}
  to.append(el);walk(c,el);
 });
 walk(doc.getElementsByTagName('body')[0]||doc.documentElement,out);
 await Promise.all(jobs);return out;
}
/* Books live in the school library on the server. Your place in each one is remembered on this device.
   Books added before the library existed stay on this device until their owner shares them. */
const shelfKey=()=>'synapse.epubs.'+S.me.id;
const shelfBooks=()=>{try{return JSON.parse(localStorage.getItem(shelfKey()))||[]}catch(e){return[]}};
const saveShelf=list=>{try{localStorage.setItem(shelfKey(),JSON.stringify(list))}catch(e){toast('This device could not save your shelf')}};
const placeKey=()=>'synapse.places.'+S.me.id;
const places=()=>{try{return JSON.parse(localStorage.getItem(placeKey()))||{}}catch(e){return{}}};
const bookMeta=id=>{const b=S.library?.find(x=>x.id===id);if(b)return{chapter:0,pos:0,...places()[id],id,title:b.title,author:b.author};const own=shelfBooks().find(x=>x.id===id);return own&&{...own,local:true}};
const keepPlace=m=>{if(m.local){const{local,...b}=m;return saveShelf(shelfBooks().map(x=>x.id===b.id?b:x))}try{localStorage.setItem(placeKey(),JSON.stringify({...places(),[m.id]:{chapter:m.chapter,pos:m.pos}}))}catch(e){}};
async function bookFile(meta){
 if(meta.local)return bookStore.get(meta.id);
 const r=await fetch('/api/library/'+encodeURIComponent(meta.id)+'/file');return r.ok?r.arrayBuffer():null;
}
const coverData=async book=>{
 if(!book.cover)return'';const d=await imageData(book.zip,book.cover);if(!d)return'';
 return new Promise(res=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=180;c.height=270;const k=Math.max(180/img.width,270/img.height);c.getContext('2d').drawImage(img,(180-img.width*k)/2,(270-img.height*k)/2,img.width*k,img.height*k);res(c.toDataURL('image/jpeg',.8))};img.onerror=()=>res('');img.src=d});
};
async function shareBook(buffer){
 if(buffer.byteLength>40e6)throw Error('Choose an EPUB smaller than 40 MB');
 const book=await openBook(buffer.slice(0)),q=new URLSearchParams({title:book.title,author:book.author,chapters:book.spine.length});
 const r=await fetch('/api/library?'+q,{method:'POST',headers:{'X-Synapse':'1','Content-Type':'application/epub+zip'},body:buffer});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'The book could not be uploaded');
 S.library=j.books;
 const cover=j.existing?'':await coverData(book);
 if(cover)S.library=(await api('PATCH','/library/'+j.id,{cover})).books;
 return{title:book.title,existing:j.existing,id:j.id};
}
async function addEpub(file){
 toast('Uploading…');
 try{const b=await shareBook(await file.arrayBuffer());toast(b.existing?`“${b.title}” is already in the library`:`“${b.title}” is now in the school library`);render()}
 catch(e){toast(e.message&&!/zip|central directory/i.test(e.message)?e.message:'That file could not be read as an EPUB')}
}
const libCover=b=>/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(b.cover)?`<img src="${b.cover}" alt="">`:`<span>${esc(b.title)}</span>`;
const ebook=(b,extra)=>`<div class="ebook" data-key="${b.id}"><button class="cover" data-act="readbook" data-id="${b.id}" aria-label="Read ${esc(b.title)}">${libCover(b)}</button><b>${esc(b.title)}</b><span class="small muted">${esc(b.author)}</span>${extra}</div>`;
function shelfCard(){
 if(!S.library)return card('School e-library',loadState('library'));
 const own=shelfBooks();
 return card('School e-library',`<div class="ebooks">${S.library.map(b=>{const at=places()[b.id];return ebook(b,`<span class="small muted">${at?Math.round((at.chapter+at.pos)/b.chapters*100)+'% read':b.by?'Added by '+esc(first({name:b.by})):''}</span>${b.removable?`<button class="btn ghost" data-act="delshared" data-id="${b.id}">Remove</button>`:''}`)}).join('')}
 <label class="ebook add">${ic('upload-simple',true)}<b>Upload EPUB</b><span class="small muted">Shared with all staff</span><input type="file" id="epubin" accept=".epub,application/epub+zip" data-file="epub"></label></div><p class="small muted">Everyone at school can read what you upload. Add only books the school is allowed to share.</p>`)+
 (own.length?card('Only on this device',`<div class="ebooks">${own.map(b=>ebook(b,`<button class="btn" data-act="sharebook" data-id="${b.id}">Share with everyone</button><button class="btn ghost" data-act="delbook" data-id="${b.id}">Remove</button>`)).join('')}</div><p class="small muted">Added before the library. Nobody else can see these unless you share them.</p>`):'');
}
/* The reading screen. Tap the middle to show or hide the bars, tap or swipe the sides to turn. */
const Reader=(()=>{
 let root,book,meta,marks,visiting=false,busy=false,page=0,pages=1,timer,saveTimer;
 const DEFAULTS={size:18,tone:'sepia',turn:'flip',font:'fraunces',line:'normal',margin:'normal',justify:false,bg:'#e8f0e4'};
 const THEMES={light:['Original','#ffffff','#1d1d1f'],sepia:['Paper','#f6eddc','#3d3022'],gray:['Quiet','#4a4a4d','#e8e8ea'],dark:['Night','#14151f','#d9dbe8'],black:['Black','#000000','#c9c9ce']};
 const FONTS={fraunces:['Fraunces','var(--serif)'],newyork:['New York','ui-serif,"New York","Iowan Old Style",serif'],georgia:['Georgia','Georgia,serif'],palatino:['Palatino','"Palatino Linotype",Palatino,"Book Antiqua",serif'],jakarta:['Jakarta','"Plus Jakarta Sans",sans-serif'],system:['System','-apple-system,system-ui,"Segoe UI",Roboto,sans-serif']};
 const TURNS=[['flip','Flip','book-open'],['slide','Slide','arrows-left-right'],['scroll','Scroll','arrows-down-up'],['none','Instant','lightning']];
 const LINES={tight:1.45,normal:1.7,loose:2},MARGINS={narrow:'18px',normal:'44px',wide:'88px'};
 const dark=matchMedia('(prefers-color-scheme:dark)');
 const canFull=()=>!!(document.fullscreenEnabled||document.webkitFullscreenEnabled);
 const fullEl=()=>document.fullscreenElement||document.webkitFullscreenElement;
 const leaveFull=()=>{if(fullEl())(document.exitFullscreen||document.webkitExitFullscreen).call(document)};
 /* Some browsers, Chrome on iPad among them, cannot fill the screen. The button then hides the reader's own bars. */
 const installed=()=>navigator.standalone||matchMedia('(display-mode:standalone)').matches;
  /* iPhone has no full screen of its own, so the bars step aside and the page has the whole screen */
  const immerse=()=>{bars(false);toast(installed()?'Tap the middle of the page to bring the buttons back':'Tap the middle for the buttons. For the whole screen, add Synapse to your Home Screen.')};
  const toggleFull=()=>{if(!canFull())return immerse();if(fullEl())return leaveFull();const go=root.requestFullscreen||root.webkitRequestFullscreen;Promise.resolve(go.call(root)).catch(()=>toast('Full screen is not available here'))};
 function fullChanged(){const b=root?.querySelector('[data-r=full]');if(!b)return;const on=!!fullEl();b.innerHTML=ic(on?'arrows-in':'arrows-out');b.setAttribute('aria-label',on?'Leave full screen':'Full screen');b.title=b.getAttribute('aria-label')}
 ['fullscreenchange','webkitfullscreenchange'].forEach(e=>document.addEventListener(e,fullChanged));
 const prefsR=()=>{const p=prefs();if(!p.reader?.turn)p.reader={...DEFAULTS,...p.reader};return p.reader};
 const q=s=>root.querySelector(s);
 const calm=()=>prefs().motion==='off'||matchMedia('(prefers-reduced-motion:reduce)').matches;
 const scrolling=()=>prefsR().turn==='scroll';
 const sheetEl=()=>q('.r-stage>.r-sheet:not(.r-still)'),pageEl=()=>sheetEl().querySelector('.r-page'),viewEl=()=>sheetEl().querySelector('.r-view');
 const inkFor=hex=>{const[r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return r*.299+g*.587+b*.114>140?'#22232b':'#ececf1'};
 const colours=()=>{const r=prefsR();if(r.tone==='custom')return[r.bg,inkFor(r.bg)];const t=THEMES[r.tone==='auto'?(dark.matches?'dark':'light'):r.tone]||THEMES.sepia;return[t[1],t[2]]};
 /* one screen of columns is one page; with room for two columns it reads as an open book */
 const step=()=>viewEl().clientWidth+parseFloat(pageEl().style.columnGap||0);
 const shift=()=>`translateX(${-page*step()}px)`;
 const place=()=>{pageEl().style.transform=shift()};
 const keep=()=>{if(!visiting)keepPlace(meta)};
 function status(){
  const v=viewEl();
  if(scrolling()){const room=v.scrollHeight-v.clientHeight;meta.pos=room>0?v.scrollTop/room:0;pages=Math.max(1,Math.ceil(v.scrollHeight/v.clientHeight));page=Math.min(pages-1,Math.round(meta.pos*(pages-1)))}
  else meta.pos=page/pages;
  const title=book.titles[meta.chapter],left=pages-1-page,done=Math.round((meta.chapter+(scrolling()?meta.pos:(page+1)/pages))/book.spine.length*100);
  q('.r-where').textContent=`Page ${page+1} of ${pages} · ${left?left+(left===1?' page':' pages')+' left in this section':'end of section'}`;
  q('.r-running').textContent=title;q('.r-folio').textContent=`${page+1} of ${pages}`;
  q('.r-pct').textContent=done+'%';
  const bar=q('.r-scrub');if(document.activeElement!==bar)bar.value=Math.round((meta.chapter+meta.pos)/book.spine.length*1000);
  bar.setAttribute('aria-valuetext',`${title}, ${done}% of the book`);
  q('.r-arrow.prev').disabled=!meta.chapter&&!page;
  q('.r-arrow.next').disabled=meta.chapter===book.spine.length-1&&page===pages-1;
  marks?.button();
  clearTimeout(saveTimer);saveTimer=setTimeout(()=>root&&keep(),250);
 }
 function layout(pos){
  const view=viewEl(),el=pageEl(),stage=q('.r-stage');
  el.querySelector('.r-more')?.remove();el.style.transform='none';
  const spread=!scrolling()&&stage.clientWidth>=900&&stage.clientWidth>stage.clientHeight;
  root.classList.toggle('spread',spread);root.classList.toggle('scrolling',scrolling());
  if(scrolling()){
   el.style.columnWidth=el.style.columnGap='';el.style.setProperty('--ph','70vh');
   const more=document.createElement('nav');more.className='r-more';
   more.innerHTML=`${meta.chapter?'<button data-r="prevch">Previous section</button>':''}${meta.chapter<book.spine.length-1?'<button data-r="nextch">Next section</button>':''}`;
   el.append(more);view.scrollTop=pos*(view.scrollHeight-view.clientHeight);status();return;
  }
  view.scrollTop=0;
  const w=view.clientWidth,gap=spread?2*parseFloat(getComputedStyle(sheetEl()).paddingLeft):60,col=spread?(w-gap)/2:w;
  el.style.columnWidth=Math.floor(col)+'px';el.style.columnGap=gap+'px';el.style.setProperty('--ph',Math.floor(view.clientHeight*.85)+'px');
  pages=Math.max(1,Math.ceil((el.scrollWidth+gap)/(w+gap)-.05));
  page=Math.max(0,Math.min(pages-1,Math.round(pos*pages)));
  place();status();
 }
 const relayout=()=>{if(root&&!busy)layout(meta.pos)};
 const paper=c=>{for(const e of [document.documentElement,document.body])e.style.background=c;document.querySelector('meta[name=theme-color]').content=c||'#1d2250'};
 function style(){
  const r=prefsR(),[bg,ink]=colours();
  root.style.setProperty('--rb',bg);root.style.setProperty('--rt',ink);
  /* the phone colours the area under its clock from the page behind, so that becomes the paper too */
  paper(bg);
  root.style.setProperty('--rfont',FONTS[r.font][1]);root.style.setProperty('--rsize',r.size+'px');
  root.style.setProperty('--rline',LINES[r.line]);root.style.setProperty('--rmargin',MARGINS[r.margin]);
  root.classList.toggle('justify',r.justify);
 }
 function panel(){
  const r=prefsR(),on=(k,v)=>`data-set="${k}" data-v="${v}" aria-pressed="${r[k]===v}" class="${r[k]===v?'on':''}"`;
  const seg=(k,label,list)=>`<div class="r-group"><span>${label}</span><div class="r-seg">${list.map(([v,l])=>`<button ${on(k,v)}>${l}</button>`).join('')}</div></div>`;
  q('.r-panel').innerHTML=`<div class="r-seg r-size"><button data-r="smaller" aria-label="Smaller text" ${r.size<=14?'disabled':''}><span style="font-size:14px">A</span></button><output>${r.size}</output><button data-r="bigger" aria-label="Bigger text" ${r.size>=32?'disabled':''}><span style="font-size:23px">A</span></button></div>
  <div class="r-group"><span>Page turning</span><div class="r-seg">${TURNS.map(([v,l,i])=>`<button ${on('turn',v)}>${ic(i)}<small>${l}</small></button>`).join('')}</div>${calm()&&r.turn!=='scroll'?'<p>Page animations are off because motion is reduced on this device or in Settings.</p>':''}</div>
  <div class="r-group"><span>Theme and background</span><div class="r-themes">${Object.entries(THEMES).map(([k,[l,bg,ink]])=>`<button ${on('tone',k)} style="background:${bg};color:${ink}"><b>Aa</b><small>${l}</small></button>`).join('')}<button ${on('tone','auto')} style="background:linear-gradient(135deg,#fff 50%,#14151f 50%);color:#777"><b>Aa</b><small>Auto</small></button><label class="${r.tone==='custom'?'on':''}" style="background:${r.bg};color:${inkFor(r.bg)}"><b>${ic('palette')}</b><small>My colour</small><input type="color" value="${r.bg}" aria-label="Choose your own background colour"></label></div></div>
  <div class="r-group"><span>Font</span><div class="r-fonts">${Object.entries(FONTS).map(([k,[l,f]])=>`<button ${on('font',k)} style='font-family:${f}'>${l}</button>`).join('')}</div></div>
  ${seg('line','Line spacing',[['tight','Tight'],['normal','Normal'],['loose','Loose']])}${seg('margin','Margins',[['narrow','Narrow'],['normal','Normal'],['wide','Wide']])}
  <button class="r-check" data-r="justify" role="switch" aria-checked="${r.justify}">Justify text<i></i></button>`;
 }
 function change(k,v){
  if(busy)return;const r=prefsR(),pos=meta.pos;r[k]=v;savePrefs();style();layout(pos);
  const box=q('.r-panel'),top=box.scrollTop;panel();box.scrollTop=top;
 }
 async function chapter(n){
  const node=await chapterNode(book,n);
  await Promise.all([...node.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
  return node;
 }
 /* put() shows the new page; the moving leaf is built from copies of the old and new sheets */
 async function turn(dir,put){
  const mode=prefsR().turn,mine=root;
  if(calm()||mode==='none'||mode==='scroll'){put();return}
  const stage=q('.r-stage'),sheet=sheetEl();
  if(mode==='slide'){
   /* a copy of the old page leaves as the new one arrives */
   const old=sheet.cloneNode(true),opt={duration:330,easing:'cubic-bezier(.25,.8,.3,1)'};
   old.style.cssText=`position:absolute;left:${sheet.offsetLeft}px;top:${sheet.offsetTop}px;width:${sheet.offsetWidth}px;height:${sheet.offsetHeight}px`;old.className+=' r-still';
   put();stage.append(old);
   await Promise.all([old.animate([{transform:'none'},{transform:`translateX(${-dir*100}%)`}],{...opt,fill:'forwards'}).finished,sheet.animate([{transform:`translateX(${dir*100}%)`},{transform:'none'}],opt).finished]).catch(()=>{});
   old.remove();return;
  }
  const spread=root.classList.contains('spread'),w=sheet.offsetWidth,h=sheet.offsetHeight,x=sheet.offsetLeft,y=sheet.offsetTop,half=w/2;
  const old=sheet.cloneNode(true);put();const now=sheet.cloneNode(true);
  const box=(cls,left,width)=>{const d=document.createElement('div');d.className=cls;d.style.cssText=`left:${left}px;top:${y}px;width:${width}px;height:${h}px`;return d};
  const face=(copy,offset,back)=>{const f=document.createElement('div');f.className='r-face'+(back?' back':'');if(copy){const c=copy.cloneNode(true);c.style.cssText=`position:absolute;top:0;left:${-offset}px;width:${w}px;height:${h}px`;f.append(c)}return f};
  const still=spread?box('r-still',dir>0?x:x+half,half):dir<0?box('r-still',x,w):null;
  if(still){still.append(face(old,spread&&dir<0?half:0));stage.append(still)}
  const leaf=spread?box('r-leaf',dir>0?x+half:x,half):box('r-leaf',x,w);
  if(spread){leaf.style.transformOrigin=(dir>0?'left':'right')+' center';leaf.append(face(old,dir>0?half:0),face(now,dir>0?0:half,true))}
  else leaf.append(face(dir>0?old:now,0),face(null,0,true));
  stage.append(leaf);
  const flat='rotateY(0deg)',over=`rotateY(${spread&&dir<0?180:-180}deg)`,frames=!spread&&dir<0?[over,flat]:[flat,over];
  await leaf.animate(frames.map(transform=>({transform})),{duration:650,easing:'cubic-bezier(.45,.05,.35,1)',fill:'forwards'}).finished.catch(()=>{});
  leaf.remove();still?.remove();
 }
 async function go(dir){
  if(!root||busy)return;
  const to=page+dir,ch=meta.chapter+dir;
  if(scrolling()){
   const v=viewEl(),room=v.scrollHeight-v.clientHeight;
   if(dir>0?v.scrollTop<room-2:v.scrollTop>2)return v.scrollBy({top:dir*v.clientHeight*.85,behavior:calm()?'auto':'smooth'});
  }else if(to>=0&&to<pages){busy=true;await turn(dir,()=>{page=to;place();status()});busy=false;return}
  if(ch>=0&&ch<book.spine.length)await jump(ch,dir<0?1:0,dir);
  else if(prefsR().turn==='slide')place();
 }
 async function jump(n,pos=0,dir){
  if(!root||busy)return;busy=true;const mine=root;
  q('.r-toc').hidden=true;
  const node=await chapter(n);
  if(root!==mine)return;
  const put=()=>{meta.chapter=n;pageEl().replaceChildren(node);marks?.paint();layout(pos)};
  const d=dir??Math.sign(n-meta.chapter);
  if(d)await turn(d,put);else put();
  busy=false;
  q('.r-toc').querySelectorAll('[data-ch]').forEach(b=>b.classList.toggle('on',+b.dataset.ch===n));
 }
 const bars=show=>{
  const was=root.classList.contains('bare');root.classList.toggle('bare',!(show??was));
  if(root.classList.contains('bare'))closeSheets();
  /* the page takes the room the bars leave, so it is laid out again */
  if(was!==root.classList.contains('bare'))relayout();
 };
 const closeSheets=()=>{q('.r-toc').hidden=true;q('.r-panel').hidden=true;marks?.hide()};
 function close(){if(!root)return;marks?.stop();marks=null;leaveFull();keep();paper('');root.remove();root=null;book=null;busy=false;removeEventListener('resize',onResize);document.body.style.overflow='';syncLayers();render()}
 const onResize=()=>{clearTimeout(timer);timer=setTimeout(relayout,150)};
 dark.addEventListener?.('change',()=>root&&style());
 /* target: a passage someone shared in a room. Looking at it does not move your own saved place. */
 async function open(id,target){
  if(!S.library&&!shelfBooks().some(b=>b.id===id))S.library=(await api('GET','/library')).books;
  meta=bookMeta(id);if(!meta)return;visiting=!!target;
  const buf=await bookFile(meta);
  if(!buf){toast(meta.local?'The file is no longer in this browser. Upload it again.':'That book could not be downloaded. Try again.');return}
  try{book=await openBook(buf.slice(0))}catch(e){return toast(e.message)}
  marks?.stop();marks=null;root?.remove();busy=false;root=document.createElement('div');root.className='reader';root.tabIndex=-1;root.setAttribute('role','dialog');root.setAttribute('aria-label',meta.title);
  root.innerHTML=`<div class="r-running"></div><div class="r-folio"></div>
  <div class="r-stage"><div class="r-sheet"><div class="r-view"><article class="r-page"></article></div></div></div>
  <button class="r-arrow prev" data-r="prev" aria-label="Previous page">${ic('caret-left')}</button><button class="r-arrow next" data-r="next" aria-label="Next page">${ic('caret-right')}</button>
  <header><button class="ib" data-r="close" aria-label="Close book">${ic('x')}</button><button class="ib" data-r="toc" aria-label="Contents">${ic('list')}</button><b class="grow">${esc(meta.title)}</b><button class="ib" data-r="mark" aria-label="Bookmark this page">${ic('bookmark-simple')}</button><button class="ib" data-r="full" aria-label="Full screen" title="Full screen">${ic('arrows-out')}</button><button class="ib r-aa" data-r="look" aria-label="Themes and settings">Aa</button></header>
  <footer><input class="r-scrub" type="range" min="0" max="1000" aria-label="Place in the book"><div><span class="r-where" aria-live="polite"></span><span class="r-pct"></span></div></footer>
  <nav class="r-toc" aria-label="Contents" hidden><h3>Contents</h3>${book.titles.map((t,i)=>`<button data-ch="${i}">${esc(t)}</button>`).join('')}</nav>
  <div class="r-panel" hidden></div>`;
  let down=null;
  const stage=()=>q('.r-stage'),sliding=()=>prefsR().turn==='slide'&&!calm();
  root.addEventListener('pointerdown',e=>{if(marks?.contains(e.target)){down=null;return}down=e.target.closest('.r-stage')&&e.button===0?{x:e.clientX,y:e.clientY,open:!q('.r-panel').hidden||!q('.r-toc').hidden}:null});
  /* in Slide mode the page follows the finger */
  root.addEventListener('pointermove',e=>{if(!down||busy||down.open||!sliding()||e.pointerType==='mouse'||String(getSelection()))return;const dx=e.clientX-down.x;if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(e.clientY-down.y))pageEl().style.transform=`${shift()} translateX(${dx}px)`});
  root.addEventListener('pointercancel',()=>{down=null;if(!scrolling())place()});
  /* Some tablets hand a tap on a button to the page lying under it. Find the button the finger was on. */
  const near=(el,e,slack)=>{const r=el.getBoundingClientRect();return r.width&&e.clientX>r.left-slack&&e.clientX<r.right+slack&&e.clientY>r.top-slack&&e.clientY<r.bottom+slack};
  const missed=e=>[...root.querySelectorAll('header button,.r-arrow,.r-panel:not([hidden]) button,.r-toc:not([hidden]) button')].find(b=>{const s=getComputedStyle(b);return s.visibility!=='hidden'&&s.pointerEvents!=='none'&&near(b,e,10)});
  const onBars=e=>[...root.querySelectorAll('header,footer,.r-panel:not([hidden]),.r-toc:not([hidden])')].some(b=>getComputedStyle(b).visibility!=='hidden'&&near(b,e,14));
  root.addEventListener('pointerup',e=>{if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y,was=down;down=null;
   if(Math.abs(dx)<=8&&Math.abs(dy)<=8){const b=missed(e);if(b){if(!scrolling()&&!busy)place();return b.click()}if(onBars(e))return}
   if(was.open)return closeSheets();
   if(window.visualViewport?.scale>1.05)return;
   if(String(getSelection())){if(!scrolling())place();return}
   if(!scrolling()&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))return go(dx<0?1:-1);
   if(!scrolling()&&!busy)place();
   if(Math.abs(dx)>8||Math.abs(dy)>8||e.target.closest('a,button'))return;
   if(marks?.tap(e))return;
   if(marks?.open)return marks.hide();
   const r=stage().getBoundingClientRect(),x=(e.clientX-r.left)/r.width;
   if(!scrolling()&&x>.72)go(1);else if(!scrolling()&&x<.28)go(-1);else bars()});
  root.addEventListener('click',e=>{e.stopPropagation();
   if(marks?.click(e))return;
   const c=e.target.closest('[data-ch]');if(c){e.preventDefault();q('.r-toc').hidden=true;return jump(+c.dataset.ch)}
   const s=e.target.closest('[data-set]');if(s)return change(s.dataset.set,s.dataset.v);
   const k=e.target.closest('[data-r]')?.dataset.r,r=prefsR();if(!k)return;
   if(k==='close')return close();if(k==='full')return toggleFull();if(k==='prev')return go(-1);if(k==='next')return go(1);
   if(k==='prevch')return jump(meta.chapter-1,0,-1);if(k==='nextch')return jump(meta.chapter+1,0,1);
   if(k==='toc'){const t=q('.r-toc'),show=t.hidden;closeSheets();if(show)marks?.panel();t.hidden=!show;return}
   if(k==='mark')return marks?.bookmark();
   if(k==='look'){const p=q('.r-panel'),show=p.hidden;closeSheets();if(show){panel();p.hidden=false}return}
   if(k==='smaller')change('size',Math.max(14,r.size-2));if(k==='bigger')change('size',Math.min(32,r.size+2));
   if(k==='justify')change('justify',!r.justify)});
  const stepTo=x=>{
   if(x.kind==='bookmark')return jump(x.chapter,x.start/1e6,0);
   const reveal=()=>{const el=pageEl().querySelector(`mark[data-m="${x.id}"]`);if(!el)return;
    if(scrolling())return el.scrollIntoView({block:'center'});
    page=Math.max(0,Math.min(pages-1,Math.floor((el.getClientRects()[0].left-pageEl().getBoundingClientRect().left)/step())));place();status()};
   if(x.chapter===meta.chapter)reveal();else jump(x.chapter,0,0).then(reveal);
  };
  const guest=target&&target.kind==='highlight'?{id:'guest',kind:'highlight',chapter:target.chapter,start:target.start,end:target.end,color:'shared',note:''}:null;
  marks=Marks({root,meta,guest,bookId:meta.local?null:id,openRoom:room=>{close();roomActions.roomopen(room).then(render).catch(e=>toast(e.message))},titles:book.titles,pageEl,alive:()=>!!root,go:stepTo,
   onPage:pos=>scrolling()?Math.abs(meta.pos-pos)<.5/pages:Math.min(pages-1,Math.round(pos*pages))===page,
   pageText(){const v=viewEl().getBoundingClientRect();const el=[...pageEl().querySelectorAll('p,h1,h2,h3,li,blockquote')].find(n=>[...n.getClientRects()].some(r=>r.right>v.left+4&&r.left<v.right-4&&r.bottom>v.top+4&&r.top<v.bottom));return(el?.textContent||'').trim().replace(/\s+/g,' ')}});
  root.addEventListener('change',e=>{e.stopPropagation();
   if(e.target.type==='color'){prefsR().bg=e.target.value;change('tone','custom')}
   if(e.target.classList.contains('r-scrub')){const at=Math.min(.999,e.target.value/1000)*book.spine.length,n=Math.floor(at);e.target.blur();jump(n,at-n,0)}});
  root.addEventListener('input',e=>{e.stopPropagation();if(e.target.classList.contains('r-scrub'))q('.r-where').textContent=book.titles[Math.min(book.spine.length-1,Math.floor(e.target.value/1000*book.spine.length))]});
  document.body.append(root);document.body.style.overflow='hidden';style();addEventListener('resize',onResize);
  let frame=0;viewEl().addEventListener('scroll',()=>{if(!scrolling()||busy||frame)return;frame=requestAnimationFrame(()=>{frame=0;if(root&&!busy)status()})},{passive:true});
  root.focus({preventScroll:true});
  await document.fonts?.ready;
  if(!target)return jump(meta.chapter,meta.pos,0);
  const at=Math.min(book.spine.length-1,target.chapter);
  if(target.kind==='bookmark')return jump(at,target.start/1e6,0);
  meta.chapter=at;await jump(at,0,0);stepTo({id:'guest',chapter:at,kind:'highlight'});
 }
 document.addEventListener('keydown',e=>{if(!root||e.target.matches?.('input,textarea'))return;
  if((e.key==='f'||e.key==='F')&&!e.metaKey&&!e.ctrlKey)return toggleFull();
  if(e.key==='Escape'){if(fullEl())return;if(!q('.r-panel').hidden||!q('.r-toc').hidden)return closeSheets();return close()}
  if(e.target.matches?.('button')&&(e.key===' '||e.key==='Enter'))return;
  const fwd=['ArrowRight','PageDown',' '],back=['ArrowLeft','PageUp'];
  if(scrolling()){fwd.push('ArrowDown');back.push('ArrowUp')}
  if(fwd.includes(e.key)){e.preventDefault();go(1)}if(back.includes(e.key)){e.preventDefault();go(-1)}});
 return{open(...a){return open(...a).finally(syncLayers)},close,isOpen:()=>!!root,back(){if(!q('.r-panel').hidden||!q('.r-toc').hidden||marks?.open)return closeSheets();close()}};
})();
const readerActions={
 readbook(id){Reader.open(id)},
 async sharebook(id){const buf=await bookStore.get(id);if(!buf)return toast('The file is no longer in this browser. Upload it again.');toast('Uploading…');const b=await shareBook(buf);saveShelf(shelfBooks().filter(x=>x.id!==id));bookStore.del(id);toast(`“${b.title}” is now in the school library`)},
 delshared(id){const b=S.library.find(x=>x.id===id);confirmBox('Remove this book?',`“${b.title}” will be removed from the library for everyone.`,'Remove',async()=>{S.library=(await api('DELETE','/library/'+id)).books})},
 delbook(id){const b=shelfBooks().find(x=>x.id===id);confirmBox('Remove this book?',`“${b.title}” and your place in it will be removed from this browser.`,'Remove',()=>{saveShelf(shelfBooks().filter(x=>x.id!==id));bookStore.del(id)})}
};

/* pressing Back leaves the book, not just the page under it */
addEventListener('hashchange',()=>Reader.close());
