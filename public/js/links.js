/* Short Links: staff turn a long address into a short one to share, without asking IT. */
V.links=()=>{
 const d=S.links;
 const title=head('Short Links','Turn a long address into a short one you can share with students, parents or colleagues.');
 if(!d)return title+(S.failed?.links?card('Could not load',`<p class="muted">${esc(S.failed.links)}</p><button class="btn" data-act="reload" data-id="links">Try again</button>`):card('One moment','<p class="muted">Loading…</p>'));
 const short=d.base.replace(/^https?:\/\//,'');
 const form=`<form data-form="shortlink" class="stack" data-key="newlink">
  <label class="f">Long link<input type="url" name="target" maxlength="2000" required placeholder="https://docs.google.com/forms/…"></label>
  <label class="f">Short name (optional)<input name="slug" maxlength="40" placeholder="math-quiz" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
  <p class="small muted">Your link will be ${esc(short)}<b>short-name</b>. Leave the name empty and we make one for you.</p>
  <label class="f">What is it for? (optional)<input name="title" maxlength="120" placeholder="Grade 8 maths quiz"></label>
  <p class="small muted">Anyone who has a short link can open it. The administrators can see every link.</p>
  <button class="btn pri">${ic('link')} Create link</button></form>`;
 const item=l=>{
  const full=d.base+l.slug;
  if(UI.linkEdit===l.id)return`<form data-form="shortedit" data-id="${l.id}" class="linkitem stack" data-key="edit-${l.id}"><b>${esc(short+l.slug)}</b>
   <label class="f">Long link<input type="url" name="target" maxlength="2000" required value="${esc(l.target)}"></label>
   <label class="f">What is it for?<input name="title" maxlength="120" value="${esc(l.title)}"></label>
   <div class="row wrap"><button class="btn pri">Save changes</button><button type="button" class="btn ghost" data-act="linkedit" data-id="">Cancel</button></div></form>`;
  return`<div class="linkitem" data-key="link-${l.id}">
   <div class="row between wrap"><a class="short" href="${esc(full)}" target="_blank" rel="noopener">${esc(short+l.slug)}</a>${l.enabled?'':'<span class="tag warn">Off</span>'}</div>
   ${l.title?`<p>${esc(l.title)}</p>`:''}
   <p class="small muted long">${esc(l.target)}</p>
   <p class="small muted">${l.mine?'':esc(l.owner)+' · '}Opened ${l.hits} ${l.hits===1?'time':'times'}</p>
   <div class="row wrap"><button class="btn" data-act="copy" data-id="${esc(full)}">${ic('copy')} Copy</button>
    <button class="btn ghost" data-act="linkedit" data-id="${l.id}">Edit</button>
    <button class="btn ghost" data-act="linktoggle" data-id="${l.id}">${l.enabled?'Turn off':'Turn on'}</button>
    <button class="btn ghost" data-act="linkdel" data-id="${l.id}">${UI.linkDel===l.id?'Tap again to delete':'Delete'}</button></div></div>`;
 };
 const mine=d.list.filter(l=>l.mine),others=d.list.filter(l=>!l.mine);
 return title+card('New short link',form)+
  card('Your links',mine.length?mine.map(item).join(''):'<p class="muted">No links yet. Paste a long address above to make your first one.</p>')+
  (others.length?card('Made by others',others.map(item).join('')):'');
};

const linkActions={
 linkedit(id){UI.linkEdit=id;UI.linkDel=null},
 async linktoggle(id){const l=S.links.list.find(x=>x.id===id);Object.assign(S,await api('PATCH','/links/'+id,{enabled:!l.enabled}))},
 async linkdel(id){if(UI.linkDel!==id){UI.linkDel=id;return}UI.linkDel=null;Object.assign(S,await api('DELETE','/links/'+id));toast('Link deleted')},
};
const linkForms={
 async shortlink(d,form){const j=await api('POST','/links',{target:d.target,slug:d.slug,title:d.title});S.links=j.links;form.reset();const full=j.links.base+j.slug;toast('Link created','Copy',()=>A.copy(full))},
 async shortedit(d,form){Object.assign(S,await api('PATCH','/links/'+form.dataset.id,{target:d.target,title:d.title}));UI.linkEdit=null;toast('Changes saved')},
};
