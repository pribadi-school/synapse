/* The computer thinks here, so the screen never freezes. */
importScripts('/vendor/chess.js','/js/brain-rules.js');
onmessage=({data:{game,moves,level}})=>{
 let move=null;
 if(game==='chess'){const{g}=chessGame(moves),m=chessPick(g,level);if(m)move=m.from+m.to+(m.promotion||'')}
 else{const r=rvGame(moves),i=rvPick(r.b,r.turn,level);if(i!==undefined)move=i}
 postMessage(move);
};
