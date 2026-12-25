/* Brain Break: short breaks for staff. Personal: kept in its own encrypted store, and no management view,
   report or assistant reads it. */
const brainBlank=()=>({style:'glass',remind:true,chess:{moves:[],opp:'computer',level:2,side:'w',promo:'q'},reversi:{moves:[],opp:'computer',level:2,side:'b'},su:null,word:{},group:{},idiom:{lang:'id',best:0}});
const Brain=vault('brain',brainBlank);
const bd=()=>Brain.data;
function bui(){if(!UI.br)UI.br={screen:'hub',sel:null,match:null};return UI.br}
const BR=[['Strategy',[['chess','Chess','castle-turret','Computer, same device or a colleague'],['reversi','Reversi','circle-half','Computer, same device or a colleague'],['sudoku','Sudoku','grid-nine','Three levels and a daily puzzle']]],
 ['Words',[['word','Word Guess','text-aa','Five letters, six tries. English or Indonesian'],['group','Group It','squares-four','Sort 16 words into 4 sets'],['idiom','Idioms & Peribahasa','chat-circle-text','Pick the right meaning']]]];
const BRX={}; /* screen -> view, filled here and in boards.js */
V.brain=()=>{
 Brain.load();
 const u=bui(),d=bd(),name=BR.flatMap(g=>g[1]).find(x=>x[0]===u.screen)?.[1];
 if(!d)return head('Brain Break','A short pause between lessons.')+card('Opening',Brain.failed?'<p class="muted">Check your connection.</p><button class="btn pri" data-act="brretry">Try again</button>':'<p class="muted">Loading your progress…</p>');
 if(u.screen==='hub')return`<div class="brpage">`+head('Brain Break','A short pause between lessons.')+
  `<p class="private">${ic('lock-simple',true)}<span><b>Your breaks are personal.</b> They never appear in management reports.</span></p>`+
  BR.map(([g,list])=>`<h2 class="brh">${g}</h2><div class="brgrid">${list.map(([id,l,i,sub])=>`<button class="card brtile" data-act="bropen" data-id="${id}">${ic(i,true)}<b>${l}</b><span class="small muted">${sub}</span></button>`).join('')}</div>`).join('')+
  `<label class="brtoggle"><input type="checkbox" data-change="tb:brremind" ${d.remind?'checked':''}> Remind me after 10 minutes</label>`+`</div>`;
 /* back sits above the title, and the card does not repeat the name */
 return`<div class="brpage in"><button class="btn brback" data-act="brback">${ic('arrow-left')} All breaks</button><div class="head"><h1>${name}</h1></div>${BRX[u.screen]()}</div>`;
};

/* ---------- Sudoku ---------- */
function suSolveCount(g,limit){let best=-1,cands;for(let i=0;i<81;i++){if(g[i])continue;const c=suCands(g,i);if(!c.length)return 0;if(best<0||c.length<cands.length){best=i;cands=c;if(c.length===1)break}}
 if(best<0)return 1;let n=0;for(const v of cands){g[best]=v;n+=suSolveCount(g,limit-n);g[best]=0;if(n>=limit)break}return n}
function suCands(g,i){const r=i/9|0,c=i%9,used=new Set();for(let k=0;k<9;k++){used.add(g[r*9+k]);used.add(g[k*9+c]);used.add(g[(r/3|0)*27+(c/3|0)*3+(k/3|0)*9+k%3])}return[1,2,3,4,5,6,7,8,9].filter(v=>!used.has(v))}
function suMake(clues,rnd){
 const g=Array(81).fill(0);(function fill(i){if(i===81)return true;for(const v of brShuffle(suCands(g,i),rnd)){g[i]=v;if(fill(i+1))return true}g[i]=0;return false})(0);
 const sol=[...g];let left=81;for(const i of brShuffle([...Array(81).keys()],rnd)){if(left<=clues)break;const v=g[i];g[i]=0;if(suSolveCount([...g],2)!==1)g[i]=v;else left--}
 return{given:g.map(Boolean),grid:g,sol,notes:{},hints:0};
}
function suNew(level){const daily=level==='daily',clues={easy:42,medium:33,hard:27,daily:33}[level];bd().su={...suMake(clues,daily?brSeed('su'+today()):Math.random),level,date:today()};bui().sel=null;bui().notes=false}
const suDone=s=>s.grid.every((v,i)=>v===s.sol[i]);
function suPut(v){const s=bd().su,u=bui(),i=u.sel;if(!s||i===null||s.given[i]||suDone(s))return;
 if(u.notes&&v){const n=new Set(s.notes[i]||[]);n.has(v)?n.delete(v):n.add(v);s.notes[i]=[...n].sort();s.grid[i]=0}else{s.grid[i]=v;delete s.notes[i]}
 if(suDone(s))toast('Solved. Nicely done.')}
BRX.sudoku=()=>{const s=bd().su,u=bui(),lv=[['easy','Easy'],['medium','Medium'],['hard','Hard'],['daily','Daily']];
 const bad=i=>{const v=s.grid[i];if(!v)return false;const r=i/9|0,c=i%9;return s.grid.some((w,j)=>j!==i&&w===v&&((j/9|0)===r||j%9===c||((j/27|0)===(i/27|0)&&((j%9)/3|0)===(c/3|0))))};
 return card('Sudoku',`${tabs('brsu',s?.level||'',lv)}${!s?'<p class="muted">Choose a level to start.</p>':`
  <div class="su" role="grid">${s.grid.map((v,i)=>`<button class="${s.given[i]?'given':''} ${u.sel===i?'sel':''} ${bad(i)?'bad':''} ${u.sel!==null&&v&&v===s.grid[u.sel]?'same':''}" data-act="brsucell" data-id="${i}" aria-label="Row ${(i/9|0)+1} column ${i%9+1} ${v||'empty'}">${v||(s.notes[i]?`<small>${s.notes[i].join(' ')}</small>`:'')}</button>`).join('')}</div>
  <div class="supad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button class="btn" data-act="brsunum" data-id="${n}">${n}</button>`).join('')}</div>
  <div class="row wrap brbar"><button class="btn ${u.notes?'pri':''}" data-act="brsunotes" aria-pressed="${!!u.notes}">Notes ${u.notes?'on':'off'}</button><button class="btn" data-act="brsunum" data-id="0">Erase</button><button class="btn" data-act="brsuhint">Hint</button><span class="small muted">Hints used: ${s.hints}</span></div>
  ${suDone(s)?'<p class="good" role="status"><b>Solved.</b></p>':''}`}`);
};

/* ---------- Word Guess ---------- */
let wlSet={};
const wordsReady=()=>{if(typeof WL_EN!=='undefined')return true;loadScript('/data/words-data.js').then(()=>render(),()=>toast('The word list could not load'));return false};
const wgValid=(l,w)=>(wlSet[l]??=new Set((l==='en'?WL_EN:WL_ID).split(' '))).has(w)||(l==='en'?WG_EN:WG_ID).includes(w);
const wgAnswer=(l,seed)=>{const a=l==='en'?WG_EN:WG_ID;return a[Math.floor(brSeed(l+seed)()*a.length)]};
function wg(){const u=bui(),l=u.lang||='en',w=bd().word;if(!w[l]||(w[l].daily&&w[l].date!==today()))w[l]={daily:true,date:today(),answer:wgAnswer(l,today()),guesses:[],cur:''};return w[l]}
function wgMarks(g,a){const res=Array(5).fill('no'),rest={};for(let i=0;i<5;i++)g[i]===a[i]?res[i]='hit':rest[a[i]]=(rest[a[i]]||0)+1;for(let i=0;i<5;i++)if(res[i]!=='hit'&&rest[g[i]]){res[i]='near';rest[g[i]]--}return res}
const wgOver=s=>s.guesses.at(-1)===s.answer||s.guesses.length>=6;
function wgKey(k){if(!wordsReady())return;const s=wg(),l=bui().lang;if(wgOver(s))return;
 if(k==='back')s.cur=s.cur.slice(0,-1);
 else if(k==='enter'){if(s.cur.length<5)return toast('Five letters needed');if(!wgValid(l,s.cur))return toast('Not in the word list');s.guesses.push(s.cur);s.cur=''}
 else if(s.cur.length<5)s.cur+=k}
BRX.word=()=>{if(!wordsReady())return card('Word Guess','<p class="muted">Loading the word list…</p>');const s=wg(),l=bui().lang,keys={},rank={no:1,near:2,hit:3};
 s.guesses.forEach(g=>wgMarks(g,s.answer).forEach((m,i)=>{if(rank[m]>(rank[keys[g[i]]]||0))keys[g[i]]=m}));
 const rows=[...Array(6)].map((_,r)=>{const g=s.guesses[r],txt=g||(r===s.guesses.length?s.cur:''),m=g?wgMarks(g,s.answer):[];return`<div class="wgrow">${[0,1,2,3,4].map(i=>`<span class="${m[i]||''}" aria-label="${txt[i]||'empty'} ${m[i]==='hit'?'right place':m[i]==='near'?'wrong place':m[i]?'not in word':''}">${txt[i]||''}</span>`).join('')}</div>`}).join('');
 return card('Word Guess',`${tabs('brlang',l,[['en','English'],['id','Indonesian']])}<p class="small muted">${s.daily?'Today’s word.':'Practice word.'} Green: right place. Gold: in the word, another place.</p>
  <div class="wg">${rows}</div>
  <div class="wgkeys">${['qwertyuiop','asdfghjkl','zxcvbnm'].map((row,n)=>`<div>${n===2?'<button class="wide" data-act="brkey" data-id="enter">Enter</button>':''}${[...row].map(c=>`<button class="${keys[c]||''}" data-act="brkey" data-id="${c}">${c}</button>`).join('')}${n===2?'<button class="wide" data-act="brkey" data-id="back" aria-label="Delete">⌫</button>':''}</div>`).join('')}</div>
  ${wgOver(s)?`<p role="status"><b>${s.guesses.at(-1)===s.answer?'Got it!':'The word was '+s.answer.toUpperCase()+'.'}</b></p>`:''}
  <button class="btn" data-act="brwgnew">Practise another word</button>`);
};

/* ---------- Group It ---------- */
function gp(){const u=bui(),l=u.lang||='en',g=bd().group;if(!g[l])g[l]={n:0};const s=g[l],p=GROUPS[l][s.n%GROUPS[l].length];if(!s.tiles)Object.assign(s,{tiles:brShuffle(p.flatMap(x=>x[1])),found:[],sel:[],miss:0});return[s,p]}
BRX.group=()=>{const[s,p]=gp(),left=s.tiles.filter(w=>!s.found.some(i=>p[i][1].includes(w))),lost=s.miss>=4;
 const shown=lost?[0,1,2,3]:s.found;
 return card('Group It',`${tabs('brlang',bui().lang,[['en','English'],['id','Indonesian']])}<p class="small muted">Find four words that belong together. Mistakes left: ${4-s.miss}.</p>
  ${shown.map(i=>`<div class="gpdone g${i}"><b>${p[i][0]}</b><span>${p[i][1].join(', ')}</span></div>`).join('')}
  ${lost||!left.length?`<p role="status"><b>${lost?'No mistakes left. Here are all the sets.':'All four found!'}</b></p><button class="btn pri" data-act="brgpnext">Next puzzle</button>`:`<div class="gp">${left.map(w=>`<button class="${s.sel.includes(w)?'sel':''}" data-act="brgpick" data-id="${w}" aria-pressed="${s.sel.includes(w)}">${w}</button>`).join('')}</div><div class="row brbar"><button class="btn pri" data-act="brgpsubmit" ${s.sel.length===4?'':'disabled'}>Submit</button><button class="btn" data-act="brgpshuffle">Shuffle</button></div>`}`);
};

/* ---------- Idioms and peribahasa ---------- */
function idiomNew(){const u=bui(),l=bd().idiom.lang,list=IDIOMS[l],a=brShuffle(list).slice(0,5);u.quiz={l,i:0,score:0,pick:null,qs:a.map(([q,m])=>({q,m,opts:brShuffle([m,...brShuffle(list.filter(x=>x[1]!==m&&!(q==='Air beriak tanda tak dalam'&&x[0]==='Tong kosong nyaring bunyinya')&&!(q==='Tong kosong nyaring bunyinya'&&x[0]==='Air beriak tanda tak dalam'))).slice(0,3).map(x=>x[1])])}))}}
BRX.idiom=()=>{const d=bd().idiom,u=bui(),z=u.quiz,t=tabs('bridlang',d.lang,[['id','Peribahasa'],['en','English idioms']]);
 if(!z||z.l!==d.lang)return card('Idioms & Peribahasa',`${t}<p class="muted">Five questions. Best score: ${d.best} of 5.</p><button class="btn pri" data-act="bridstart">Start</button>`);
 if(z.i>=5)return card('Idioms & Peribahasa',`${t}<p role="status"><b>You scored ${z.score} of 5.</b></p><button class="btn pri" data-act="bridstart">Play again</button>`);
 const q=z.qs[z.i];return card('Idioms & Peribahasa',`${t}<p class="small muted">Question ${z.i+1} of 5</p><p class="idq">“${q.q}”</p><div class="stack">${q.opts.map((o,i)=>`<button class="qopt ${z.pick===null?'':o===q.m?'right':z.pick===i?'wrong':'dim'}" data-act="bridpick" data-id="${i}" ${z.pick===null?'':'disabled'}>${o}</button>`).join('')}</div>${z.pick===null?'':`<div class="row between brbar" role="status"><b>${q.opts[z.pick]===q.m?'Correct':'The right meaning is highlighted.'}</b><button class="btn pri" data-act="bridnext">${z.i===4?'See score':'Next'}</button></div>`}`);
};

const brainActions={
 brretry(){Brain.retry()},
 bropen(id){Object.assign(bui(),{screen:id,sel:null,match:null});$('#scroll').scrollTop=0},brback(){Object.assign(bui(),{screen:'hub',sel:null,match:null})},
 brsu(id){const s=bd().su,go=()=>suNew(id);s&&!suDone(s)&&s.grid.some((v,i)=>v&&!s.given[i])?confirmBox('Start a new puzzle?','Your current Sudoku is replaced.','Start new',go):go()},
 brsucell(id){bui().sel=+id},brsunum(id){suPut(+id)},brsunotes(){bui().notes=!bui().notes},
 brsuhint(){const s=bd().su,u=bui();let i=u.sel;if(i===null||s.grid[i]===s.sol[i])i=s.grid.findIndex((v,j)=>v!==s.sol[j]);if(i<0)return;s.grid[i]=s.sol[i];delete s.notes[i];u.sel=i;s.hints++},
 brlang(id){bui().lang=id},brkey(id){wgKey(id)},
 brwgnew(){const l=bui().lang,a=l==='en'?WG_EN:WG_ID;bd().word[l]={daily:false,date:today(),answer:a[Math.floor(Math.random()*a.length)],guesses:[],cur:''}},
 brgpick(w){const[s]=gp(),i=s.sel.indexOf(w);i>=0?s.sel.splice(i,1):s.sel.length<4&&s.sel.push(w)},
 brgpshuffle(){const[s]=gp();s.tiles=brShuffle(s.tiles)},brgpnext(){const[s]=gp();s.n++;delete s.tiles},
 brgpsubmit(){const[s,p]=gp();if(s.sel.length!==4)return;const counts=p.map(g=>s.sel.filter(w=>g[1].includes(w)).length),hit=counts.indexOf(4);
  if(hit>=0){s.found.push(hit);s.sel=[]}else{s.miss++;toast(counts.includes(3)?'One word away':'Not a set')}},
 bridlang(id){bd().idiom.lang=id;bui().quiz=null},bridstart(){idiomNew()},
 bridpick(i){const z=bui().quiz;if(!z||z.pick!==null)return;z.pick=+i;const q=z.qs[z.i];if(q.opts[z.pick]===q.m)z.score++},
 bridnext(){const z=bui().quiz;z.i++;z.pick=null;if(z.i>=5)bd().idiom.best=Math.max(bd().idiom.best,z.score)}
};
function brainChange(k,el){if(k==='brremind'&&bd())bd().remind=el.checked}

document.addEventListener('keydown',e=>{
 if(!bd()||UI.view!=='brain'||UI.modal||e.ctrlKey||e.metaKey||e.altKey||/INPUT|SELECT|TEXTAREA/.test(e.target.nodeName))return;
 const u=bui(),k=e.key;
 if(u.screen==='word'){const c=k==='Enter'?'enter':k==='Backspace'?'back':/^[a-z]$/i.test(k)?k.toLowerCase():null;if(!c)return;e.preventDefault();wgKey(c);Brain.save();render()}
 else if(u.screen==='sudoku'&&bd().su){if(/^[1-9]$/.test(k))suPut(+k);else if(k==='Backspace'||k==='Delete'||k==='0')suPut(0);else if(k.startsWith('Arrow')){const d={ArrowUp:-9,ArrowDown:9,ArrowLeft:-1,ArrowRight:1}[k];u.sel=u.sel===null?0:(u.sel+d+81)%81}else return;e.preventDefault();Brain.save();render()}
});
/* Ten minutes of break time on screen, then one gentle reminder. Starts again after five minutes away. */
let brSpent=0,brSeen=Date.now();
setInterval(()=>{if(UI.view!=='brain'||document.hidden||!bd())return;const now=Date.now();
 if(now-brSeen>=3e5)brSpent=0;else brSpent+=Math.min(now-brSeen,5000);brSeen=now;
 if(brSpent>=6e5&&bd().remind){brSpent=0;confirmBox('Break time','You have had ten minutes. Your progress is saved.','Back to overview',()=>{UI.view='overview'});render()}},5000);
