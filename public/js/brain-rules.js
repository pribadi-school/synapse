/* Chess and Reversi rules and the computer player. Used by the page, its background worker and the server. */
const brSeed=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return()=>{h+=0x6D2B79F5;let t=Math.imul(h^h>>>15,1|h);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296}};
const brShuffle=(a,rnd=Math.random)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
/* ---------- rules ---------- */
function chessGame(moves){const g=new Chess(),ok=[];for(const m of moves){if(typeof m!=='string'||!g.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'}))break;ok.push(m)}return{g,ok}}
const sq=i=>'abcdefgh'[i%8]+(8-(i>>3)),sqi=s=>(8-+s[1])*8+'abcdefgh'.indexOf(s[0]);
const DIRS=[-9,-8,-7,-1,1,7,8,9];
function rvFlips(b,i,c){if(b[i])return[];const out=[],r=i>>3,f=i%8;for(const d of DIRS){const dr=Math.round(d/8),df=d-dr*8,line=[];let y=r+dr,x=f+df;while(y>=0&&y<8&&x>=0&&x<8&&b[y*8+x]&&b[y*8+x]!==c){line.push(y*8+x);y+=dr;x+=df}if(line.length&&y>=0&&y<8&&x>=0&&x<8&&b[y*8+x]===c)out.push(...line)}return out}
const rvMoves=(b,c)=>[...Array(64).keys()].filter(i=>rvFlips(b,i,c).length);
const rvOther=c=>c==='b'?'w':'b';
const rvPlay=(b,i,c)=>{const n=[...b];for(const k of rvFlips(b,i,c))n[k]=c;n[i]=c;return n};
function rvGame(moves){let b=Array(64).fill(null),turn='b',last=null;const ok=[];b[27]=b[36]='w';b[28]=b[35]='b';
 for(const m of moves){if(!Number.isInteger(m)||!rvFlips(b,m,turn).length)break;b=rvPlay(b,m,turn);ok.push(m);last=m;turn=rvOther(turn);if(!rvMoves(b,turn).length)turn=rvOther(turn)}
 const over=!rvMoves(b,'b').length&&!rvMoves(b,'w').length,n=c=>b.filter(x=>x===c).length;return{b,turn,ok,last,over,black:n('b'),white:n('w')}}

/* ---------- computer ---------- */
const VAL={p:100,n:320,b:330,r:500,q:900,k:0};
function chessEval(g){let s=0;const b=g.board();for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=b[r][f];if(!p)continue;const mid=3.5-Math.max(Math.abs(r-3.5),Math.abs(f-3.5)),adv=p.color==='w'?6-r:r-1;
 const v=VAL[p.type]+(p.type==='p'?adv*8+mid*5:p.type==='n'||p.type==='b'?mid*14:p.type==='k'?-mid*12:mid*3);s+=p.color==='w'?v:-v}return g.turn()==='w'?s:-s}
function chessPick(g,level){
 const end=Date.now()+[0,300,1200,2500][level],order=m=>(m.captured?10*VAL[m.captured]-VAL[m.piece]:0)+(m.promotion?800:0);
 const list=()=>g.moves({verbose:true}).sort((a,b)=>order(b)-order(a));let stop=false;
 function search(d,a,b,q){
  if(Date.now()>end){stop=true;return 0}
  if(d<=0){const stand=chessEval(g);if(stand>=b||q>=2)return stand;a=Math.max(a,stand);for(const m of list().filter(m=>m.captured)){g.move(m);const v=-search(0,-b,-a,q+1);g.undo();if(v>=b)return v;a=Math.max(a,v)}return a}
  const ms=list();if(!ms.length)return g.in_check()?-100000-d:0;
  for(const m of ms){if(m.san.endsWith('#'))return 100000+d;g.move(m);const v=g.in_draw()?0:-search(d-1,-b,-a,q);g.undo();if(v>=b)return v;a=Math.max(a,v)}return a}
 const root=brShuffle(g.moves({verbose:true})).sort((a,b)=>order(b)-order(a));if(!root.length)return null;
 const mate=root.find(m=>m.san.endsWith('#'));if(mate)return mate;
 if(level===1&&Math.random()<.35)return root[Math.floor(Math.random()*root.length)];
 let best=root[0];
 for(let d=1;d<=level&&!stop;d++){let a=-1e9,pick=null;for(const m of [best,...root.filter(x=>x!==best)]){g.move(m);const v=(g.in_draw()?0:-search(d-1,-1e9,-a,0)); g.undo();if(stop)break;if(v>a){a=v;pick=m}}if(pick)best=pick}
 return best;
}
const RVW=[120,-20,20,5,5,20,-20,120,-20,-40,-5,-5,-5,-5,-40,-20,20,-5,15,3,3,15,-5,20,5,-5,3,3,3,3,-5,5];
const rvWeight=i=>RVW[(Math.min(i>>3,7-(i>>3)))*8+i%8];
function rvPick(b,c,level){
 const score=(b,c)=>b.reduce((s,x,i)=>s+(x?(x===c?1:-1)*rvWeight(i):0),0)+4*(rvMoves(b,c).length-rvMoves(b,rvOther(c)).length);
 function nm(b,c,d,a,z,passed){if(!d)return score(b,c);const ms=rvMoves(b,c);if(!ms.length)return passed?1000*b.reduce((s,x)=>s+(x?(x===c?1:-1):0),0):-nm(b,rvOther(c),d-1,-z,-a,true);for(const m of ms){const v=-nm(rvPlay(b,m,c),rvOther(c),d-1,-z,-a,false);if(v>=z)return v;a=Math.max(a,v)}return a}
 const ms=rvMoves(b,c);if(level===1)return ms[Math.floor(Math.random()*ms.length)];
 let best=ms[0],bv=-1e9;for(const m of ms){const v=-nm(rvPlay(b,m,c),rvOther(c),level===2?1:4,-1e9,1e9,false)+Math.random();if(v>bv){bv=v;best=m}}return best;
}

if(typeof module!=='undefined')module.exports={rvGame,rvFlips,rvPick,chessPick,brShuffle};
