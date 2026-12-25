/* Discussion rooms in the Reading Room. An open room checks for new messages every few seconds. */
const roomBook=id=>S.library?.find(b=>b.id===id);
const roomList=()=>card('Discussion rooms',!S.rooms?loadState('rooms'):`<div class="list">${S.rooms.map(r=>`<div data-key="rm-${r.id}"><span class="grow"><button class="click" data-act="roomopen" data-id="${r.id}" style="text-align:left"><b>${esc(r.name)}</b><br><span class="small muted">${r.bookTitle?esc(r.bookTitle)+' · ':''}${r.private?'Private':'Public'}, by ${esc(r.owner)}, ${r.posts} message${r.posts===1?'':'s'}</span></button></span><button class="btn" data-act="roomopen" data-id="${r.id}">Open</button>${r.mine?`<button class="ib" data-act="roomdel" data-id="${r.id}" aria-label="Delete room ${esc(r.name)}">${ic('trash')}</button>`:''}</div>`).join('')||empty('No rooms yet. Start one about a book in the library.')}</div>`,`<button class="btn pri" data-act="roomnew">${ic('plus')} New room</button>`);
const peopleBoxes=(skip=[])=>{const p=(S.colleagues||[]).filter(x=>!skip.includes(x.id));return p.length?`<input type="search" id="rm-find" placeholder="Find a colleague" data-input="rmfind" aria-label="Find a colleague"><div class="people-pick">${p.map(x=>`<label class="row" data-name="${esc(x.name.toLowerCase())}"><input type="checkbox" name="u-${x.id}"> <span>${esc(x.name)}${x.title?`<span class="small muted">, ${esc(x.title)}</span>`:''}</span></label>`).join('')}</div>`:empty(S.colleagues?'Everyone is already in this room.':'Loading names…')};
const picked=d=>Object.keys(d).filter(k=>k.startsWith('u-')).map(k=>k.slice(2));
const postAt=p=>ago(Date.parse(String(p.at).replace(' ','T')+(/Z$/.test(p.at)?'':'Z')));
function postHtml(p,r,cls=''){
 return`<div class="post ${cls} ${p.user===S.me.id?'me':''}" data-key="p${p.id}"><div class="small muted"><b>${esc(p.name)}</b> · ${postAt(p)}${p.user===S.me.id||r.moderates?` · <button data-act="roompostdel" data-id="${p.id}">Delete</button>`:''}</div>${p.quote?`<button class="quote" data-act="roompassage" data-id="${p.id}" title="Open this in the book">${ic(p.kind==='bookmark'?'bookmark-simple':'highlighter-circle')} <span>${esc(p.quote)}</span></button>`:''}${p.body?`<p>${esc(p.body)}</p>`:''}</div>`;
}
function threads(r){
 return r.posts.filter(p=>!p.reply).map(p=>`<div class="thread" data-key="t${p.id}">${postHtml(p,r)}<div class="replies">${r.posts.filter(x=>x.reply===p.id).map(x=>postHtml(x,r)).join('')}${UI.reply===p.id?`<form class="row" data-form="roomreply"><textarea id="rm-reply" name="body" class="grow" rows="2" maxlength="2000" placeholder="Write a reply" required aria-label="Reply"></textarea><button class="btn pri">Reply</button></form>`:`<button class="replybtn" data-act="roomreplyto" data-id="${p.id}">${ic('arrow-bend-up-left')} Reply</button>`}</div></div>`).join('')||empty('Nothing here yet. Share a highlight from the book, or say hello.');
}
function roomView(){
 const r=S.room;
 const back=`<button class="btn" data-act="roomback">${ic('caret-left')} All rooms</button>`;
 if(!r||r.id!==UI.room)return head('Discussion room','Opening…',back);
 const act=r.mine?`<button class="btn ghost" data-act="roomdel">Delete room</button>`:r.private?`<button class="btn ghost" data-act="roomleave">Leave room</button>`:'';
 const b=roomBook(r.book);
 return head(esc(r.name),esc(r.about||(r.private?'Private room':'Public room, open to all staff')),back)+
 (r.bookTitle?card('The book',b?`<div class="row wrap"><button class="cover mini" data-act="readbook" data-id="${b.id}" aria-label="Read ${esc(b.title)}">${libCover(b)}</button><div class="grow"><b>${esc(b.title)}</b><br><span class="small muted">${esc(b.author)}</span></div><button class="btn" data-act="readbook" data-id="${b.id}">Read</button><button class="btn pri" data-act="roomshare">${ic('highlighter-circle')} Share a highlight</button></div>`:empty(S.library?`“${esc(r.bookTitle)}” is no longer in the library.`:'Loading the book…')):'')+
 (r.private?card('Members',`<div class="row wrap">${r.members.map(m=>`<span class="tag">${esc(m.name)}${r.mine&&m.id!==r.owner?` <button data-act="roomkick" data-id="${m.id}" aria-label="Remove ${esc(m.name)}">✕</button>`:''}</span>`).join('')}</div>`,r.mine?`<button class="btn" data-act="roominvite">${ic('plus')} Invite</button>`:''):'')+
 card('Discussion',`<div class="posts">${threads(r)}</div><form class="row" data-form="roompost" style="margin-top:10px"><textarea id="rm-say" name="body" class="grow" rows="2" maxlength="2000" placeholder="Write a message" required aria-label="Message"></textarea><button class="btn pri">Send</button></form>`,act);
}
function shareList(){
 const m=UI.modal?.marks;
 if(!m)return empty('Loading your highlights…');
 return m.length?`<p class="small muted">Everyone in this room will see the passage and your note.</p><label class="f">Add a comment (optional)<textarea id="rm-comment" rows="2" maxlength="2000"></textarea></label><div class="list">${m.map(x=>`<div data-key="${x.id}"><span class="grow"><b>${x.kind==='bookmark'?'Bookmark':'Highlight'}</b><br><span class="small">${esc((x.text||'Bookmarked page').slice(0,160))}</span>${x.note?`<br><span class="small muted">${esc(x.note.slice(0,160))}</span>`:''}</span><button type="button" class="btn" data-act="roomsharemark" data-id="${x.id}">Share</button></div>`).join('')}</div>`:empty('You have no highlights or bookmarks in this book yet. Read it, select some words, then come back.');
}
const roomTake=j=>{if(j.room)S.room=j.room;if(j.rooms)S.rooms=j.rooms};
/* render without losing a half-written message */
function roomRender(){const keep=['rm-say','rm-reply'].map(id=>{const el=document.getElementById(id);return el&&[id,el.value,document.activeElement===el]});render();for(const k of keep){const n=k&&document.getElementById(k[0]);if(n){n.value=k[1];if(k[2])n.focus()}}}
const roomLeaveView=()=>{UI.room=null;S.room=null;S.rooms=null};
const loadPeople=async()=>{S.colleagues=(await api('GET','/rooms/people')).people;render()};
async function roomRefresh(){
 const id=UI.room;if(!id||UI.view!=='reading'||document.hidden||UI.modal)return;
 try{const j=await api('GET','/rooms/'+id);if(UI.room!==id)return;const before=JSON.stringify(S.room);S.room=j.room;if(JSON.stringify(j.room)!==before)roomRender()}
 catch(e){if(e.status===404&&UI.room===id){roomLeaveView();render()}}
}
setInterval(roomRefresh,5000);
const roomActions={
 async roomopen(id){UI.room=id;S.room=null;render();try{S.room=(await api('GET','/rooms/'+id)).room}catch(e){roomLeaveView();throw e}document.getElementById('scroll')?.scrollTo(0,0)},
 roomback(){roomLeaveView()},
 roomreplyto(id){UI.reply=+id},
 roompassage(id){const p=S.room.posts.find(x=>x.id===+id),b=roomBook(S.room.book);if(!b)return toast('That book is no longer in the library');Reader.open(b.id,p)},
 async roomshare(){const b=roomBook(S.room.book);if(!b)return;UI.modal={type:'roomshare'};render();const j=await api('GET','/marks?book='+encodeURIComponent((b.title+' | '+b.author).slice(0,160)));if(UI.modal?.type==='roomshare')UI.modal.marks=j.marks},
 async roomsharemark(id){const comment=document.getElementById('rm-comment')?.value||'';roomTake(await api('POST',`/rooms/${UI.room}/share`,{mark:id,comment}));UI.modal=null;toast('Shared with the room')},
 roomnew(){if(!S.library?.length)return toast('Upload the book to the school library first');UI.modal={type:'room'};loadPeople()},
 roominvite(){UI.modal={type:'roominvite'};loadPeople()},
 roompostdel(id){confirmBox('Delete this message?','It is removed for everyone in the room, with any replies to it.','Delete',async()=>{roomTake(await api('DELETE',`/rooms/${UI.room}/posts/${id}`))})},
 roomkick(id){confirmBox('Remove this member?','They will no longer see this room.','Remove',async()=>{roomTake(await api('DELETE',`/rooms/${UI.room}/members/${id}`))})},
 roomleave(){confirmBox('Leave this room?','You will need a new invitation to come back.','Leave',async()=>{const j=await api('DELETE',`/rooms/${UI.room}/members/${S.me.id}`);roomLeaveView();roomTake(j)})},
 roomdel(id){const room=id||UI.room;confirmBox('Delete this room?','The room and all its messages are removed for everyone.','Delete room',async()=>{const j=await api('DELETE','/rooms/'+room);roomLeaveView();roomTake(j)})}
};
const roomForms={
 async room(d){const j=await api('POST','/rooms',{name:d.name,book:d.book,about:d.about,private:!!d.private,invite:picked(d)});S.rooms=j.rooms;UI.modal=null;await roomActions.roomopen(j.id);toast('Room created')},
 async roompost(d,f){const id=UI.room;const j=await api('POST',`/rooms/${id}/posts`,{body:d.body});f.reset();if(UI.room===id)S.room=j.room},
 async roomreply(d){const id=UI.room,j=await api('POST',`/rooms/${id}/posts`,{body:d.body,reply:UI.reply});UI.reply=null;if(UI.room===id)S.room=j.room},
 async roominvite(d){const users=picked(d);if(users.length)S.room=(await api('POST',`/rooms/${UI.room}/invite`,{users})).room;UI.modal=null;if(users.length)toast('Invited')}
};
