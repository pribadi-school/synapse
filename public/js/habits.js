/* Animated habit illustrations and the medication tracker (private to each user). */
function waterArt(v,size=130){
 return`<svg class="waterart" width="${size}" viewBox="0 0 120 150" role="img" aria-label="Glass ${v}% full">
 <defs><clipPath id="gc"><path d="M24 30h72l-8 104q-1 9-10 9H42q-9 0-10-9z"/></clipPath><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd6ff"/><stop offset="1" stop-color="#2f8fe8"/></linearGradient></defs>
 <path d="M24 30h72l-8 104q-1 9-10 9H42q-9 0-10-9z" fill="#ffffff" fill-opacity=".28"/>
 <g clip-path="url(#gc)">
  <rect class="stream" x="55" y="0" width="10" height="143" rx="5" fill="#6cc4ff" opacity="0"/>
  <g class="water" style="transform:translateY(${(1-v/100)*108}px)">
   <path class="wave back" fill="#aee2ff" d="M-40 34q10-9 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0V180H-40Z"/>
   <path class="wave" fill="url(#wg)" d="M-40 38q10-8 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0V180H-40Z"/>
   ${[[42,0],[60,.9],[77,1.7],[52,2.3],[70,.4]].map(([x,d])=>`<circle class="bubble-up" style="animation-delay:${d}s" cx="${x}" cy="130" r="${2+d%1*3}" fill="#fff"/>`).join('')}
  </g>
 </g>
 <path d="M24 30h72l-8 104q-1 9-10 9H42q-9 0-10-9z" fill="none" stroke="var(--strong)" stroke-width="3.5" stroke-linejoin="round"/>
 <path d="M34 42l5 78" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55"/>
 </svg>`;
}
const cups=h=>`<div class="cups" aria-hidden="true">${Array.from({length:Math.min(12,h.target)},(_,i)=>`<i class="${i<h.value?'full':''}"></i>`).join('')}</div>`;

/* the card fills with liquid as today's amount is logged */
const liquid=(v,color='')=>`<span class="liq${v>0?'':' dry'}" style="--v:${Math.max(0,Math.min(100,v))}%${color?';--liq:'+color:''}" aria-hidden="true"><i></i><i></i></span>`;
const capsule=(cls='')=>`<svg class="capsule ${cls}" width="22" height="44" viewBox="0 0 24 48" aria-hidden="true"><path d="M2 24V12a10 10 0 0 1 20 0v12z" fill="#ff8f8a"/><path d="M2 24h20v12a10 10 0 0 1-20 0z" fill="#fff7e8"/><rect x="2" y="2" width="20" height="44" rx="10" fill="none" stroke="#b4576b" stroke-width="2"/><path d="M7 11v9" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></svg>`;
/* one medicine on one line, its times as chips to tap; only three show until the person asks for the rest */
function medRow(h,m,from){
 const n=nowParts(),now=two(n.h)+':'+two(n.m);
 return`<div class="medrow" data-key="m${from}"><p>${esc(m.name)}${m.dose?`<span class="small muted">${esc(m.dose)}</span>`:''}</p><div class="medtimes">${m.times.map((t,j)=>{const i=from+j,done=h.taken[i],due=!done&&t<=now;return`<button class="medchip ${done?'done':due?'due':''}" data-act="dose" data-id="${i}" data-key="d${i}" aria-pressed="${!!done}" aria-label="${esc(m.name)}, ${t} dose ${done?'taken':due?'due now':'not yet due'}">${done?ic('check'):''}${t}</button>`}).join('')}</div></div>`;
}
function medCard(h,right=''){
 const left=h.doses.length-h.value;
 if(!h.doses.length)return`${liquid(0)}<div class="row between"><h2>${ic('pill',true)} Medication</h2>${right}</div><p class="muted">Track daily medicine or vitamins, with a reminder for each dose.</p><div><button class="btn" data-act="editmed">${ic('plus')} Set up</button></div><p class="small muted">${ic('lock-simple')} Only you can see this.</p>`;
 let at=0;
 const n=nowParts(),now=two(n.h)+':'+two(n.m);
 // what needs doing comes first: due, then later, then already taken
 const rows=h.meds.map(m=>{const from=at;at+=m.times.length;const open=m.times.filter((t,j)=>!h.taken[from+j]);return{m,from,rank:open.some(t=>t<=now)?0:open.length?1:2}});
 const shown=UI.medall||rows.length<=3?rows:[...rows].sort((a,b)=>a.rank-b.rank).slice(0,3);
 return`${liquid(pct(h.value,h.doses.length),'#e2708a')}<div class="row between"><h2>${ic('pill',true)} Medication</h2><div class="row">${right}<button class="ib" data-act="editmed" aria-label="Edit medication">${ic('pencil-simple')}</button></div></div>
 <p class="small muted">${left?left+' dose'+(left>1?'s':'')+' left today':'All taken today'} · only you can see this</p><div class="medlist">${shown.map(r=>medRow(h,r.m,r.from)).join('')}</div>${rows.length>3?`<button class="btn ghost" data-act="medall">${UI.medall?'Show fewer':'Show all '+rows.length+' medicines'}</button>`:''}`;
}

/* a progress ring with a small moving scene inside */
function habitArt(h,v){
 const S_='fill="none" stroke="var(--strong)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
 const art={
  steps:`<g class="a-step"><ellipse cx="33" cy="47" rx="6" ry="10" fill="var(--strong)"/><circle cx="33" cy="61" r="3.5" fill="var(--strong)"/></g><g class="a-step b"><ellipse cx="48" cy="31" rx="6" ry="10" fill="var(--strong)"/><circle cx="48" cy="45" r="3.5" fill="var(--strong)"/></g>`,
  move:`<g class="a-lift" ${S_}><path d="M24 40h32M25 31v18M31 34v12M55 31v18M49 34v12"/></g>`,
  read:`<g ${S_}><path d="M40 29q-9-6-18-2v26q9-4 18 2q9-6 18-2V27q-9-4-18 2v26"/></g><path class="a-page" d="M40 29q9-6 18-2v26q-9-4-18 2z" fill="var(--secondary)"/>`,
  sleep:`<path class="a-breathe" d="M36 24a18 18 0 1 0 18 27A16 16 0 0 1 36 24z" fill="var(--strong)"/><g class="a-z" fill="var(--strong)" font-weight="800"><text x="46" y="36" font-size="10">z</text><text x="53" y="29" font-size="13">z</text></g>`,
  mind:`<circle class="a-breathe" cx="40" cy="40" r="20" fill="var(--secondary)" opacity=".7"/><circle class="a-breathe slow" cx="40" cy="40" r="11" fill="var(--strong)"/>`,
  journal:`<g ${S_}><path d="M24 56h32" class="a-write"/></g><g class="a-pen"><path d="M31 46l18-22 7 6-18 22-9 3z" fill="var(--strong)"/></g>`,
  deep:`<g ${S_}><circle cx="40" cy="40" r="19"/><path d="M40 28v12l8 6"/></g><circle class="a-orbit" cx="40" cy="21" r="4" fill="var(--accent)"/>`
 }[h.key]||`<path class="a-breathe" d="M40 22l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" fill="var(--strong)"/>`;
 return`<svg class="ring habit-ring" width="118" height="118" viewBox="0 0 80 80" role="img" aria-label="${v}%"><circle cx="40" cy="40" r="34" style="stroke:var(--line)"/><circle class="v" cx="40" cy="40" r="34" stroke-dasharray="213.6" style="stroke-dashoffset:${213.6*(1-v/100)}"/><g transform="translate(40 40) scale(.82) translate(-40 -40)">${art}</g></svg>`;
}

/* one-off effects after something is logged */
function burst(host,colors,n=16){
 if(!host||still())return;const r=host.getBoundingClientRect();
 for(let i=0;i<n;i++){const p=document.createElement('i');p.className='spark';const a=i/n*Math.PI*2,d=36+Math.random()*46;
  Object.assign(p.style,{left:r.left+r.width/2+'px',top:r.top+r.height/2+'px',background:colors[i%colors.length]});document.body.append(p);
  p.animate([{transform:'translate(-50%,-50%) scale(1)',opacity:1},{transform:`translate(${Math.cos(a)*d}px,${Math.sin(a)*d+24}px) scale(.2)`,opacity:0}],{duration:850,easing:'cubic-bezier(.2,.8,.3,1)'}).onfinish=()=>p.remove()}
}
function floatText(host,text){
 if(!host||still())return;const r=host.getBoundingClientRect(),t=document.createElement('b');t.className='floaty';t.textContent=text;
 t.style.left=r.left+r.width/2+'px';t.style.top=r.top+10+'px';document.body.append(t);
 t.animate([{transform:'translate(-50%,0) scale(.8)',opacity:0},{opacity:1,offset:.25},{transform:'translate(-50%,-46px) scale(1.1)',opacity:0}],{duration:1200,easing:'ease-out'}).onfinish=()=>t.remove();
}
function celebrate(pop){
 if(still())return;
 if(pop.type==='water'){document.querySelectorAll('.waterart').forEach(w=>{
   w.querySelector('.stream').animate([{opacity:0,transform:'translateY(-145px)'},{opacity:.95,transform:'translateY(0)',offset:.3},{opacity:.95,offset:.7},{opacity:0,transform:'translateY(150px)'}],{duration:1100,easing:'ease-in-out'});
   w.animate([{transform:'rotate(0)'},{transform:'rotate(-4deg)'},{transform:'rotate(3deg)'},{transform:'rotate(0)'}],{duration:600,delay:500});
   floatText(w,'+1 glass');setTimeout(()=>burst(w,['#8fd6ff','#2f8fe8','#cdeeff'],pop.done?28:12),550)})}
 else if(pop.type==='med'){const p=document.querySelector(`.medchip[data-key="d${pop.i}"]`);if(!p)return;
   const fx=document.createElement('div');fx.innerHTML=capsule('flying');const c=fx.firstChild,r=p.getBoundingClientRect();
   Object.assign(c.style,{position:'fixed',left:r.left+r.width/2-11+'px',top:r.top-5+'px',zIndex:80,pointerEvents:'none'});document.body.append(c);
   c.animate([{transform:'translateY(0) rotate(0)',opacity:1},{transform:'translateY(-70px) rotate(220deg) scale(1.35)',opacity:1,offset:.6},{transform:'translateY(-48px) rotate(360deg) scale(.1)',opacity:0}],{duration:900,easing:'cubic-bezier(.3,.7,.4,1)'}).onfinish=()=>c.remove();
   p.animate([{transform:'scale(1)'},{transform:'scale(.9)'},{transform:'scale(1.06)'},{transform:'scale(1)'}],{duration:500});
   setTimeout(()=>burst(p,['#ff8f8a','#ffd45c','#9be0b0','#fff7e8'],pop.done?26:14),520)}
 else{const el=document.querySelector(`[data-habit="${pop.id}"] .habit-ring`);if(el){el.animate([{transform:'scale(1)'},{transform:'scale(1.14)'},{transform:'scale(1)'}],{duration:600,easing:'cubic-bezier(.3,1.6,.5,1)'});if(pop.done)burst(el,['#ffd45c','#9be0b0','#afb6ec'],24)}}
}
