/* Discussion rooms in the Reading Room. An open room checks for new messages every few seconds. */
const roomList=()=>card('Discussion rooms',!S.rooms?loadState('rooms'):`<div class="list">${S.rooms.map(r=>`<div data-key="rm-${r.id}"><span class="grow"><button class="click" data-act="roomopen" data-id="${r.id}" style="text-align:left"><b>${esc(r.name)}</b><br><span class="small muted">${r.private?'Private':'Public'}, by ${esc(r.owner)}, ${r.posts} message${r.posts===1?'':'s'}${r.about?'. '+esc(r.about):''}</span></button></span><button class="btn" data-act="roomopen" data-id="${r.id}">Open</button></div>`).join('')||empty('No rooms yet. Start one about a book you are reading.')}</div>`,`<button class="btn pri" data-act="roomnew">${ic('plus')} New room</button>`);
const peopleBoxes=(skip=[])=>{const p=(S.colleagues||[]).filter(x=>!skip.includes(x.id));return p.length?`<input type="search" id="rm-find" placeholder="Find a colleague" data-input="rmfind" aria-label="Find a colleague"><div class="people-pick">${p.map(x=>`<label class="row" data-name="${esc(x.name.toLowerCase())}"><input type="checkbox" name="u-${x.id}"> <span>${esc(x.name)}${x.title?`<span class="small muted">, ${esc(x.title)}</span>`:''}</span></label>`).join('')}</div>`:empty(S.colleagues?'Everyone is already in this room.':'Loading names…')};
const picked=d=>Object.keys(d).filter(k=>k.startsWith('u-')).map(k=>k.slice(2));
function roomView(){
 const r=S.room;
 const back=`<button class="btn" data-act="roomback">${ic('caret-left')} All rooms</button>`;
 if(!r||r.id!==UI.room)return head('Discussion room','Opening…',back);
 const act=r.moderates?`<button class="btn ghost" data-act="roomdel">Delete room</button>`:r.private?`<button class="btn ghost" data-act="roomleave">Leave room</button>`:'';
 return head(esc(r.name),esc(r.about||(r.private?'Private room':'Public room, open to all staff')),back)+
 (r.private?card('Members',`<div class="row wrap">${r.members.map(m=>`<span class="tag">${esc(m.name)}${r.mine&&m.id!==r.owner?` <button data-act="roomkick" data-id="${m.id}" aria-label="Remove ${esc(m.name)}">✕</button>`:''}</span>`).join('')}</div>`,r.mine?`<button class="btn" data-act="roominvite">${ic('plus')} Invite</button>`:''):'')+
 card('Discussion',`<div class="posts">${r.posts.map(p=>`<div class="post ${p.user===S.me.id?'me':''}" data-key="p${p.id}"><div class="small muted"><b>${esc(p.name)}</b> · ${ago(Date.parse(String(p.at).replace(' ','T')+(/Z$/.test(p.at)?'':'Z')))}${p.user===S.me.id||r.moderates?` · <button data-act="roompostdel" data-id="${p.id}">Delete</button>`:''}</div><p>${esc(p.body)}</p></div>`).join('')||empty('No messages yet. Say hello.')}</div><form class="row" data-form="roompost" style="margin-top:10px"><textarea id="rm-say" name="body" class="grow" rows="2" maxlength="2000" placeholder="Write a message" required aria-label="Message"></textarea><button class="btn pri">Send</button></form>`,act);
}
const roomTake=j=>{if(j.room)S.room=j.room;if(j.rooms)S.rooms=j.rooms};
/* render without losing a half-written message */
function roomRender(){const box=document.getElementById('rm-say'),v=box?.value,had=document.activeElement===box;render();const n=document.getElementById('rm-say');if(n&&v!==undefined){n.value=v;if(had)n.focus()}}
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
 roomnew(){UI.modal={type:'room'};loadPeople()},
 roominvite(){UI.modal={type:'roominvite'};loadPeople()},
 roompostdel(id){confirmBox('Delete this message?','It is removed for everyone in the room.','Delete',async()=>{roomTake(await api('DELETE',`/rooms/${UI.room}/posts/${id}`))})},
 roomkick(id){confirmBox('Remove this member?','They will no longer see this room.','Remove',async()=>{roomTake(await api('DELETE',`/rooms/${UI.room}/members/${id}`))})},
 roomleave(){confirmBox('Leave this room?','You will need a new invitation to come back.','Leave',async()=>{const j=await api('DELETE',`/rooms/${UI.room}/members/${S.me.id}`);roomLeaveView();roomTake(j)})},
 roomdel(){confirmBox('Delete this room?','The room and all its messages are removed for everyone.','Delete room',async()=>{const j=await api('DELETE','/rooms/'+UI.room);roomLeaveView();roomTake(j)})}
};
const roomForms={
 async room(d){const j=await api('POST','/rooms',{name:d.name,about:d.about,private:!!d.private,invite:picked(d)});S.rooms=j.rooms;UI.modal=null;await roomActions.roomopen(j.id);toast('Room created')},
 async roompost(d,f){const id=UI.room;const j=await api('POST',`/rooms/${id}/posts`,{body:d.body});f.reset();if(UI.room===id)S.room=j.room},
 async roominvite(d){const users=picked(d);if(users.length)S.room=(await api('POST',`/rooms/${UI.room}/invite`,{users})).room;UI.modal=null;if(users.length)toast('Invited')}
};
