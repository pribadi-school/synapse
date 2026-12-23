/* Chess and Reversi: views, the computer opponent and live play between colleagues. */
const CHESS_JS='/vendor/chess.js',THREE_JS='/vendor/three.min.js';
let brFail={};const brNeed=(src,have)=>{if(have())return true;if(!brFail[src])loadScript(src).then(()=>render(),()=>{brFail[src]=true;render()});return false};
/* ---------- live play: the server keeps the matches and checks every move ---------- */
const MP={state:'off',me:null,players:[],matches:[],at:0,busy:false};
const mpTake=j=>{Object.assign(MP,{state:'on',me:j.me,players:j.players,matches:j.matches})};
async function mpRefresh(){
 if(MP.busy)return;MP.busy=true;
 try{const j=await api('GET','/brain/live'),was=JSON.stringify([MP.players,MP.matches,MP.state]);mpTake(j);if(was!==JSON.stringify([MP.players,MP.matches,MP.state]))mpDraw()}
 catch(e){if(MP.state!=='on'){MP.state='none';mpDraw()}}
 MP.busy=false;MP.at=Date.now();
}
const mpDraw=()=>{if(UI.view==='brain')render()};
/* asks every 3 seconds while a match is open, every 8 on the list, and only while someone is looking */
setInterval(()=>{const u=UI.br;if(!u||UI.view!=='brain'||document.hidden||!['chess','reversi'].includes(u.screen)||!bd())return;
 if(!u.match&&bd()[u.screen].opp!=='colleague')return;
 if(Date.now()-MP.at>=(u.match?2900:7900))mpRefresh()},1000);
const mpName=id=>esc(MP.matches.flatMap(m=>[[m.a,m.aName],[m.b,m.bName]]).find(x=>x[0]===id)?.[1]||MP.players.find(p=>p.id===id)?.name||'Colleague');
const mpSend=(path,body,done)=>api('POST',path,body).then(j=>{mpTake(j);done?.(j);mpDraw()}).catch(e=>{toast(e.message||'Could not reach the server');MP.at=0});
const mpMatch=id=>MP.matches.find(m=>m.id===id);
/* colour of player a: white in chess, black (first move) in reversi */
const mpSide=(m,id)=>m.game==='chess'?(m.a===id?'w':'b'):(m.a===id?'b':'w');

function mpLobby(game){
 if(MP.state==='off'){MP.state='loading';mpRefresh()}
 if(MP.state==='loading')return'<p class="muted">Connecting…</p>';
 if(MP.state!=='on')return'<p class="muted">Live play could not be reached. Check your connection. You can still play the computer.</p><button class="btn" data-act="brmpretry">Try again</button>';
 const joined=MP.players.some(p=>p.id===MP.me),others=MP.players.filter(p=>p.id!==MP.me),mine=MP.matches.filter(m=>m.game===game);
 const line=m=>{const o=m.a===MP.me?m.b:m.a,incoming=m.b===MP.me&&m.status==='invite';return`<div class="row wrap" data-key="${esc(m.id)}"><span class="grow qname"><b>${mpName(o)}</b><br><span class="small muted">${m.status==='invite'?(incoming?'Challenges you':'Waiting for a reply'):m.status==='active'?'In progress':m.status==='declined'?'Not this time':'Finished'}</span></span>
  ${incoming?`<button class="btn pri" data-act="brmpyes" data-id="${esc(m.id)}">Accept</button><button class="btn" data-act="brmpno" data-id="${esc(m.id)}">Later</button>`:m.status==='active'||m.status==='done'?`<button class="btn pri" data-act="brmpopen" data-id="${esc(m.id)}">Open</button>`:''}
  ${incoming||m.status==='active'?'':`<button class="ib" data-act="brmpdel" data-id="${esc(m.id)}" aria-label="Remove">${ic('trash')}</button>`}</div>`};
 return`${mine.length?`<h3 class="brh">Your matches</h3><div class="list">${mine.map(line).join('')}</div>`:''}
  <h3 class="brh">Challenge a colleague</h3>
  ${!joined?`<p class="small muted">Join the list so colleagues can challenge you. They see your name.</p><button class="btn pri" data-act="brmpjoin">Join the list</button>`:`${others.length?`<div class="list">${others.map(p=>`<div class="row" data-key="p${esc(p.id)}"><span class="grow">${esc(p.name)}</span><button class="btn" data-act="brmpask" data-id="${esc(p.id)}">Challenge</button></div>`).join('')}</div>`:empty('No colleagues on the list yet. Ask them to open Brain Break and join.')}<button class="btn ghost" data-act="brmpleave">Leave the list</button>`}`;
}

/* ---------- views ---------- */
const GLYPH={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
let brBoard=null; /* what the 3D renderer should show after this render */
function boardHTML(o){
 const style=bd().style;
 if(style!=='2d'){
  if(brFail[THREE_JS]||window.BR3D?.failed)return'<p class="small muted">3D is not available on this device. Showing 2D.</p>'+board2d(o);
  if(!brNeed(THREE_JS,()=>window.THREE))return'<div class="c3host" data-key="c3load"><p class="muted">Loading 3D board…</p></div>';
  brBoard={...o,style};
  return`<div class="c3host" data-keep data-own="c3" data-key="c3" aria-label="3D board. Use the 2D style for keyboard play."></div><p class="small muted">Drag to turn the board. Tap to move.</p>`;
 }
 return board2d(o);
}
function board2d(o){
 const idx=[...Array(64).keys()];if(o.flip)idx.reverse();
 return`<div class="bd2 ${o.game}">${idx.map(i=>{const p=o.cells[i];return`<button class="${((i>>3)+i)%2?'dk':'lt'} ${o.sel===i?'sel':''} ${o.hints.includes(i)?'hint':''} ${o.last.includes(i)?'last':''}" data-act="brsq" data-id="${i}" aria-label="${sq(i)} ${p?(p[0]==='w'?'white ':'black ')+(p[1]||'disc'):'empty'}">${p?(o.game==='chess'?`<span class="pc ${p[0]}">${GLYPH[p[1]]}\uFE0E</span>`:`<span class="disc ${p[0]}"></span>`):''}</button>`}).join('')}</div>`;
}
/* everything about the game on screen, or null while a library loads */
function brState(game){
 const u=bui(),d=bd()[game],m=u.match?mpMatch(u.match):null,moves=m?m.moves:d.moves;
 const me=m?mpSide(m,MP.me):d.opp==='computer'?d.side:null;
 if(game==='chess'){
  const{g,ok}=chessGame(moves),turn=g.turn(),over=g.game_over()||(m&&m.status==='done'),last=ok.at(-1),cells=g.board().flat().map(p=>p&&p.color+p.type);
  const hints=u.sel!==null&&!over?g.moves({square:sq(u.sel),verbose:true}).map(x=>sqi(x.to)):[];
  const status=m?.resigned?`${m.resigned===MP.me?'You':mpName(m.resigned)} resigned.`:g.in_checkmate()?`Checkmate. ${turn==='w'?'Black':'White'} wins.`:g.in_draw()||g.in_stalemate()||g.in_threefold_repetition()?'Draw.':`${m?(turn===me?'Your move':'Waiting for your colleague'):me?(turn===me?'Your move':'Computer is thinking…'):(turn==='w'?'White':'Black')+' to move'}${g.in_check()?' · Check':''}`;
  return{u,d,m,g,ok,me,turn,over,status,view:{game,cells,sel:u.sel,hints,last:last?[sqi(last.slice(0,2)),sqi(last.slice(2,4))]:[],flip:me==='b'}};
 }
 const r=rvGame(moves),over=r.over||(m&&m.status==='done'),name=c=>c==='b'?'Dark':'Light';
 const status=m?.resigned?`${m.resigned===MP.me?'You':mpName(m.resigned)} resigned.`:r.over?(r.black===r.white?'Draw.':`${name(r.black>r.white?'b':'w')} wins.`):m?(r.turn===me?'Your move':'Waiting for your colleague'):me?(r.turn===me?'Your move':'Computer is thinking…'):name(r.turn)+' to move';
 return{u,d,m,r,ok:r.ok,me,turn:r.turn,over,status,view:{game,cells:r.b,sel:null,hints:!over&&(!me||me===r.turn)?rvMoves(r.b,r.turn):[],last:r.last===null?[]:[r.last],flip:false}};
}
let brThinking=false,brWorker=null;
function brComputer(){
 if(brThinking||!bd())return;const u=UI.br,game=u?.screen;if(UI.view!=='brain'||!['chess','reversi'].includes(game)||u.match)return;
 const d=bd()[game];if(d.opp!=='computer'||(game==='chess'&&!window.Chess))return;const x=brState(game);if(x.over||x.turn===d.side)return;
 brThinking=true;const len=d.moves.length,level=d.level;
 brWorker??=new Worker('/js/brain-worker.js');
 brWorker.onerror=()=>{brThinking=false;brWorker=null;toast('The computer could not move. Try again.')};
 brWorker.onmessage=e=>{brThinking=false;const c=bd()[game];
  if(c.moves.length===len&&c.opp==='computer'&&c.level===level&&e.data!==null){c.moves=[...c.moves,e.data];Brain.save()}render()};
 setTimeout(()=>brWorker.postMessage({game,moves:d.moves,level}),350);
}
function boardScreen(game){
 const u=bui(),d=bd()[game],label=game==='chess'?'Chess':'Reversi';
 if(game==='chess'&&!brNeed(CHESS_JS,()=>window.Chess))return card(label,brFail[CHESS_JS]?'<p class="muted">The chess rules could not load. Check the connection and reopen the app.</p>':'<p class="muted">Loading…</p>');
 if(u.match&&!mpMatch(u.match))u.match=null;
 const styleTabs=tabs('brstyle',bd().style,[['glass','3D Glass'],['3d','3D Classic'],['2d','2D']]);
 const oppTabs=tabs('bropp',u.match?'colleague':d.opp,[['computer','Computer'],['local','Same device'],['colleague','Colleague']]);
 if(!u.match&&d.opp==='colleague')return card(label,`${oppTabs}${mpLobby(game)}`);
 const x=brState(game),mine=game==='chess'?(c=>c==='w'?'White':'Black'):(c=>c==='b'?'Dark':'Light');
 setTimeout(brComputer,0);
 const sides=game==='chess'?[['w','White'],['b','Black']]:[['b','Dark (first)'],['w','Light']];
 return card(label,`${oppTabs}
  ${u.match?`<div class="row wrap between brbar"><span><b>You (${mine(x.me)})</b> vs <b>${mpName(x.m.a===MP.me?x.m.b:x.m.a)}</b></span><button class="btn" data-act="brmpback">Back to matches</button></div>`:d.opp==='computer'?`<div class="row wrap qform">${qsel('br-lv','Level','tb:brlevel',[[1,'Easy'],[2,'Medium'],[3,'Hard']],d.level)}${qsel('br-sd','You play','tb:brside',sides,d.side)}</div>`:''}
  ${styleTabs}
  <p class="brstatus" role="status"><b>${x.status}</b>${game==='reversi'?`<span class="small muted">Dark ${x.r.black} · Light ${x.r.white}</span>`:''}</p>
  ${boardHTML(x.view)}
  <div class="row wrap brbar">${u.match?(x.over?'':`<button class="btn" data-act="brmpresign">Resign</button>${['Good move','Nice one','Back later'].map(t=>`<button class="btn ghost" data-act="brmpreact" data-id="${t}">${t}</button>`).join('')}`):`<button class="btn pri" data-act="brnew">New match</button><button class="btn" data-act="brundo" ${d.moves.length?'':'disabled'}>Undo</button>`}
  ${game==='chess'?qsel('br-pr','Promote to','tb:brpromo',[['q','Queen'],['r','Rook'],['b','Bishop'],['n','Knight']],bd().chess.promo):''}</div>
  ${x.m?.react&&x.m.react.by!==MP.me&&['Good move','Nice one','Back later'].includes(x.m.react.text)?`<p class="small">${mpName(x.m.react.by)}: “${x.m.react.text}”</p>`:''}`);
}
BRX.chess=()=>boardScreen('chess');BRX.reversi=()=>boardScreen('reversi');

function brTap(i){
 const u=bui(),game=u.screen,x=brState(game);if(x.over||(x.me&&x.turn!==x.me)||(x.m&&x.m.status!=='active')||(!x.m&&x.d.opp==='colleague'))return;
 let move=null;
 if(game==='reversi'){if(rvFlips(x.r.b,i,x.turn).length)move=i}
 else{if(u.sel!==null&&x.view.hints.includes(i)){const from=sq(u.sel),to=sq(i),p=x.g.get(from),promo=p.type==='p'&&/[18]$/.test(to)?bd().chess.promo:'';move=from+to+promo}
  else{const p=x.g.get(sq(i));u.sel=p&&p.color===x.turn&&u.sel!==i?i:null;return}}
 if(move===null)return;u.sel=null;
 if(!x.m){x.d.moves=[...x.ok,move];Brain.save();return}
 const m=x.m,ply=x.ok.length;m.moves=[...x.ok,move];
 mpSend('/brain/matches/'+m.id,{action:'move',move,ply});
}
const boardActions={
 brsq(i){brTap(+i)},brstyle(id){bd().style=id},
 bropp(id){const u=bui(),d=bd()[u.screen];u.match=null;u.sel=null;d.opp=id},
 brnew(){const u=bui(),d=bd()[u.screen],go=()=>{d.moves=[];u.sel=null};d.moves.length?confirmBox('Start a new match?','The current board is cleared.','New match',go):go()},
 brundo(){const u=bui(),d=bd()[u.screen];u.sel=null;const mineNow=()=>brState(u.screen).turn===d.side;d.moves=d.moves.slice(0,-1);if(d.opp==='computer')while(d.moves.length&&!mineNow())d.moves=d.moves.slice(0,-1)},
 brmpretry(){MP.state='off'},
 brmpjoin(){mpSend('/brain/join',{on:true})},brmpleave(){mpSend('/brain/join',{on:false})},
 brmpask(id){mpSend('/brain/matches',{game:bui().screen,to:id},()=>toast('Challenge sent'))},
 brmpyes(id){mpSend('/brain/matches/'+id,{action:'accept'},()=>{bui().match=id;bui().sel=null})},
 brmpno(id){mpSend('/brain/matches/'+id,{action:'later'})},
 brmpopen(id){bui().match=id;bui().sel=null},brmpback(){bui().match=null;bd()[bui().screen].opp='colleague'},
 brmpdel(id){mpSend('/brain/matches/'+id,{action:'remove'})},
 brmpresign(){const id=bui().match;confirmBox('Resign this match?','Your colleague wins.','Resign',()=>mpSend('/brain/matches/'+id,{action:'resign'}))},
 brmpreact(t){mpSend('/brain/matches/'+bui().match,{action:'react',text:t},()=>toast('Sent'))}
};
function boardChange(k,el){const u=UI.br;if(!u||!bd())return;const d=bd()[u.screen];
 if(k==='brlevel')d.level=+el.value;
 if(k==='brside'){d.side=el.value;d.moves=[];u.sel=null}
 if(k==='brpromo')bd().chess.promo=el.value}

function brainDo(k,el){brainChange(k,el);boardChange(k,el);Brain.save()}
