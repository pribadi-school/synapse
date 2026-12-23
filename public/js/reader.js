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
async function addEpub(file){
 if(file.size>40e6)return toast('Choose an EPUB smaller than 40 MB');
 const owner=S.me.id;
 try{
  const buf=await file.arrayBuffer(),book=await openBook(buf.slice(0));
  let cover='';
  if(book.cover){const d=await imageData(book.zip,book.cover);if(d)cover=await new Promise(res=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=180;c.height=270;const k=Math.max(180/img.width,270/img.height);c.getContext('2d').drawImage(img,(180-img.width*k)/2,(270-img.height*k)/2,img.width*k,img.height*k);res(c.toDataURL('image/jpeg',.8))};img.onerror=()=>res('');img.src=d})}
  const id=crypto.randomUUID(),kept=await bookStore.put(id,buf);
  saveShelf([{id,user:owner,title:book.title,author:book.author,cover,chapters:book.spine.length,chapter:0,pos:0},...shelfBooks()]);
  toast(kept?`“${book.title}” added`:`“${book.title}” added. This browser may not keep it after you close the page.`);render();
 }catch(e){toast(e.message&&!/zip|central directory/i.test(e.message)?e.message:'That file could not be read as an EPUB')}
}
/* the shelf list is kept in this browser too, one per account */
const shelfKey=()=>'synapse.epubs.'+S.me.id;
const shelfBooks=()=>{try{return JSON.parse(localStorage.getItem(shelfKey()))||[]}catch(e){return[]}};
const saveShelf=list=>{try{localStorage.setItem(shelfKey(),JSON.stringify(list))}catch(e){toast('This device could not save your shelf')}};
function shelfCard(){
 const mine=shelfBooks();
 return card('My e-books',`<div class="ebooks">${mine.map(b=>`<div class="ebook" data-key="${b.id}"><button class="cover" data-act="readbook" data-id="${b.id}" aria-label="Read ${esc(b.title)}">${/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(b.cover)?`<img src="${b.cover}" alt="">`:`<span>${esc(b.title)}</span>`}</button><b class="small">${esc(b.title)}</b><span class="small muted">${esc(b.author)}</span>${bar(Math.round((b.chapter+b.pos)/b.chapters*100))}<button class="btn ghost" data-act="delbook" data-id="${b.id}">Remove</button></div>`).join('')}
 <label class="ebook add">${ic('upload-simple',true)}<b>Upload EPUB</b><span class="small muted">From this device</span><input type="file" id="epubin" accept=".epub,application/epub+zip" data-file="epub"></label></div><p class="small muted">Only you see your books. They are kept in this browser and are not uploaded to a server. Add only books you are allowed to use.</p>`);
}
const Reader=(()=>{
 let root,book,meta,busy=false,page=0,pages=1,timer;
 const GAP=80;
 const prefsR=()=>{const p=prefs();return p.reader??={size:18,tone:'sepia'}};
 const q=s=>root.querySelector(s);
 const calm=()=>prefs().motion==='off'||matchMedia('(prefers-reduced-motion:reduce)').matches;
 /* one column of text is one page; turning a page slides the columns under a turning leaf */
 const place=()=>{const w=q('.r-view').clientWidth;q('.r-stage>.r-sheet .r-page').style.transform=`translateX(${-page*(w+GAP)}px)`};
 function status(){
  meta.pos=page/pages;
  q('.r-where').textContent=`${book.titles[meta.chapter]}, page ${page+1} of ${pages}`;
  q('[data-r=prev]').disabled=!meta.chapter&&!page;
  q('[data-r=next]').disabled=meta.chapter===book.spine.length-1&&page===pages-1;
  keep();
 }
 function layout(pos){
  const view=q('.r-view'),el=q('.r-stage>.r-sheet .r-page'),w=view.clientWidth;
  el.style.transform='none';el.style.columnWidth=w+'px';el.style.setProperty('--ph',Math.floor(view.clientHeight*.85)+'px');
  pages=Math.max(1,Math.round((el.scrollWidth+GAP)/(w+GAP)));
  page=Math.max(0,Math.min(pages-1,Math.round(pos*pages)));
  place();status();
 }
 const relayout=()=>{if(root&&!busy)layout(meta.pos)};
 function style(){const r=prefsR();root.dataset.tone=r.tone;q('.r-page').style.fontSize=r.size+'px'}
 async function chapter(n){
  const node=await chapterNode(book,n);
  await Promise.all([...node.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
  return node;
 }
 /* change() puts the new page on the sheet; the leaf shows the page being turned */
 async function turn(dir,change){
  const stage=q('.r-stage'),sheet=q('.r-stage>.r-sheet'),mine=root;
  if(calm()){await change();return}
  const snap=()=>{const l=document.createElement('div');l.className='r-leaf';l.style.cssText=`left:${sheet.offsetLeft}px;width:${sheet.offsetWidth}px;height:${sheet.offsetHeight}px`;
   const back=document.createElement('div');back.className='r-back';l.append(sheet.cloneNode(true),back);return l};
  const flat='rotateY(0deg)',over='rotateY(-180deg)',opt={duration:700,easing:'cubic-bezier(.45,.05,.35,1)',fill:'forwards'};
  let leaf;
  if(dir>0){leaf=snap();stage.append(leaf);await change();if(root!==mine)return;await leaf.animate([{transform:flat},{transform:over}],opt).finished.catch(()=>{})}
  else{
   const old=snap();old.querySelector('.r-back').remove();old.style.zIndex=1;stage.append(old);
   await change();if(root!==mine)return;
   leaf=snap();leaf.style.transform=over;stage.append(leaf);
   await leaf.animate([{transform:over},{transform:flat}],opt).finished.catch(()=>{});old.remove();
  }
  leaf.remove();
 }
 async function go(dir){
  if(!root||busy)return;
  const to=page+dir,ch=meta.chapter+dir;
  if(to>=0&&to<pages){busy=true;await turn(dir,()=>{page=to;place();status()});busy=false}
  else if(ch>=0&&ch<book.spine.length)await jump(ch,dir<0?1:0,dir);
 }
 async function jump(n,pos=0,dir){
  if(!root||busy)return;busy=true;const mine=root;
  q('.r-toc').hidden=true;
  const node=await chapter(n);
  if(root!==mine)return;
  const put=()=>{meta.chapter=n;q('.r-page').replaceChildren(node);layout(pos)};
  const d=dir??Math.sign(n-meta.chapter);
  if(d)await turn(d,put);else put();
  busy=false;
 }
 function close(){if(!root)return;root.remove();root=null;book=null;busy=false;removeEventListener('resize',onResize);keep();render()}
 const keep=()=>saveShelf(shelfBooks().map(b=>b.id===meta.id?meta:b));
 const onResize=()=>{clearTimeout(timer);timer=setTimeout(relayout,150)};
 async function open(id){
  meta=shelfBooks().find(b=>b.id===id);if(!meta)return;
  const buf=await bookStore.get(id);
  if(!buf){toast('The file is no longer in this browser. Upload it again.');return}
  try{book=await openBook(buf.slice(0))}catch(e){return toast(e.message)}
  root?.remove();busy=false;root=document.createElement('div');root.className='reader';root.setAttribute('role','dialog');root.setAttribute('aria-label',meta.title);
  root.innerHTML=`<header><button class="ib" data-r="close" aria-label="Close book">${ic('x')}</button><b class="grow">${esc(meta.title)}</b><button class="ib" data-r="toc" aria-label="Contents">${ic('list')}</button><button class="ib" data-r="smaller" aria-label="Smaller text">A−</button><button class="ib" data-r="bigger" aria-label="Bigger text">A+</button><button class="ib" data-r="tone" aria-label="Page colour">${ic('circle-half')}</button></header>
  <nav class="r-toc" hidden>${book.titles.map((t,i)=>`<button data-ch="${i}">${esc(t)}</button>`).join('')}</nav><div class="r-stage"><div class="r-sheet"><div class="r-view"><article class="r-page"></article></div></div></div>
  <footer><button class="btn" data-r="prev">Previous</button><span class="r-where small grow" aria-live="polite"></span><button class="btn pri" data-r="next">Next</button></footer>`;
  let down=null;
  root.addEventListener('pointerdown',e=>{down=e.target.closest('.r-stage')?{x:e.clientX,y:e.clientY}:null});
  root.addEventListener('pointerup',e=>{if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;down=null;
   if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))return go(dx<0?1:-1);
   if(Math.abs(dx)>8||Math.abs(dy)>8||e.target.closest('a')||String(getSelection()))return;
   const r=q('.r-stage').getBoundingClientRect(),x=(e.clientX-r.left)/r.width;if(x>.7)go(1);else if(x<.3)go(-1)});
  root.addEventListener('click',e=>{e.stopPropagation();const c=e.target.closest('[data-ch]');if(c){e.preventDefault();q('.r-toc').hidden=true;return jump(+c.dataset.ch)}
   const k=e.target.closest('[data-r]')?.dataset.r,r=prefsR();if(!k)return;
   if(k==='close')return close();if(k==='prev')return go(-1);if(k==='next')return go(1);
   if(k==='toc'){q('.r-toc').hidden=!q('.r-toc').hidden;return}
   if(busy)return;
   if(k==='smaller')r.size=Math.max(14,r.size-2);if(k==='bigger')r.size=Math.min(30,r.size+2);
   if(k==='tone')r.tone={light:'sepia',sepia:'dark',dark:'light'}[r.tone];style();relayout()});
  document.body.append(root);style();addEventListener('resize',onResize);
  await document.fonts?.ready;
  jump(meta.chapter,meta.pos,0);
 }
 document.addEventListener('keydown',e=>{if(!root)return;if(e.key==='Escape')return close();
  if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();go(1)}if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();go(-1)}});
 return{open,close};
})();
const readerActions={
 readbook(id){Reader.open(id)},
 delbook(id){const b=shelfBooks().find(x=>x.id===id);confirmBox('Remove this book?',`“${b.title}” and your place in it will be removed from this browser.`,'Remove',()=>{saveShelf(shelfBooks().filter(x=>x.id!==id));bookStore.del(id)})}
};

/* pressing Back leaves the book, not just the page under it */
addEventListener('hashchange',()=>Reader.close());
