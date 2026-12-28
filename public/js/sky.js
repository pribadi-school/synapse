/* Full-page living landscape, weather effects and the upper greeting area.
   The scene follows Depok time (WIB) and is independent of the user's palette. */
const nowParts=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).split(':').map(Number);return{h:p[0],m:p[1],s:p[2]}};
const period=()=>{const{h,m}=nowParts(),x=h+m/60;return x>=5&&x<10?'morning':x>=10&&x<16?'noon':x>=16&&x<18.5?'dusk':'night'};
const two=n=>String(n).padStart(2,'0');
const shownPeriod=()=>period();

/* ---------- weather: current conditions from the server, or none when it cannot be reached ---------- */
const WX={sunny:'Sunny',partly:'Partly cloudy',cloudy:'Cloudy',rain:'Rain',storm:'Thunderstorm'};
const shownWx=()=>S.weather?.now.kind||'partly';
const wxName=(c,night)=>c==='sunny'&&night?'Clear':WX[c];

function wxIcon(c,night,s=56){
 const sun=`<g class="wi-sun"><g class="wi-rays" stroke="#ffc53d" stroke-width="3" stroke-linecap="round">${[0,45,90,135,180,225,270,315].map(a=>`<path d="M32 9v6" transform="rotate(${a} 32 32)"/>`).join('')}</g><circle cx="32" cy="32" r="11" fill="#ffc53d"/></g>`;
 const moon='<path class="wi-bob" d="M40 14a19 19 0 1 0 12 30A17 17 0 0 1 40 14z" fill="#ffe9a8"/>';
 const cloud=(f,y=0)=>`<g class="wi-bob"><path transform="translate(0 ${y})" d="M20 46a10 10 0 0 1 1-20 14 14 0 0 1 26-1 10.5 10.5 0 0 1-1 21z" fill="${f}" stroke="#8d9ac4" stroke-width="1.5"/></g>`;
 const drops=[22,32,42].map((x,i)=>`<path class="wi-drop" style="animation-delay:${i*.25}s" d="M${x} 46l-3 7" stroke="#4aa8f0" stroke-width="3" stroke-linecap="round"/>`).join('');
 const orb=night?moon:sun;
 const body=c==='sunny'?orb:c==='partly'?`<g transform="translate(9 -7) scale(.85)">${orb}</g>${cloud('#fff',3)}`:c==='cloudy'?`<g transform="translate(10 -6) scale(.75)">${cloud('#c3cbe0')}</g>${cloud('#fff',3)}`:c==='rain'?cloud('#dfe4f2',-4)+drops:cloud('#b9c0d8',-4)+drops+'<path class="wi-bolt" d="M33 38l-7 11h6l-3 11 11-15h-6l4-7z" fill="#ffc53d"/>';
 return`<svg class="wi" width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
}

/* ---------- landscape ---------- */
const SKY={morning:['#a9bdf2','#ffdccb','#93a3d2','#7fb491','#4f8d6b'],noon:['#6fb4f2','#dcf1ff','#86a9d6','#77b877','#3f8655'],dusk:['#4a3d7c','#ffa877','#72548a','#80605f','#3f3c50'],night:['#0c1233','#34386c','#232955','#1d3050','#10203a']};
const mix=(a,b,k)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
function skyColors(p,w){
 const k={sunny:0,partly:.08,cloudy:.45,rain:.6,storm:.75}[w],dark=p==='night'||p==='dusk';
 const grey=dark?['#1d2338','#4a5068']:['#8796b0','#d3dbe6'];
 return SKY[p].map((c,i)=>i<2?mix(c,grey[i],k):mix(c,dark?'#222a3f':'#76839a',k*.45));
}
const rnd=i=>{const x=Math.sin(i*99.7)*4375.85;return x-Math.floor(x)};
function cloudSVG(fill){return`<svg viewBox="0 0 200 80" fill="${fill}"><path d="M42 74a32 32 0 0 1 2-63 1 1 0 0 0 0 0C58-2 92-4 106 20c14-12 46-8 50 18 22-2 38 8 38 18s-10 18-28 18z"/></svg>`}
/* lake with a soft planar reflection, emissive bloom and a colour grade for each time of day */
const WL=372;
const GRADE={morning:['#ffb38a','#6fd3c2'],noon:['#ffe2a8','#3b8cff'],dusk:['#ff7a59','#6a2cc4'],night:['#7b5cff','#00a7b5']};
const SKY2={morning:['#7f9ff0','#f6c1d0','#ffe3c4'],noon:['#3d96f0','#9bd2ff','#eefaff'],dusk:['#2b2566','#b4588e','#ffb06a'],night:['#050a26','#1a1f57','#4a4f96']};
function skyHTML(p,w,style){
 const c=skyColors(p,w),night=p==='night',dark=night||p==='dusk',clear=w==='sunny'||w==='partly',wet=w==='rain'||w==='storm';
 const k=clear?0:w==='cloudy'?.45:w==='rain'?.6:.75,s=SKY2[p].map(x=>mix(x,dark?'#2a3048':'#aab4c6',k));
 let h=`<div class="grad" style="background:linear-gradient(${s[0]},${s[1]} 40%,${s[2]} 68%)"></div>`;
 if(night&&clear)h+=Array.from({length:90},(_,i)=>`<i class="star ${i%11?'':'big'}" style="left:${rnd(i)*100}%;top:${rnd(i+90)*52}%;width:${i%5?2:3}px;height:${i%5?2:3}px;animation-delay:${-rnd(i+7)*4}s"></i>`).join('');
 const orb=clear&&(night?{x:62,y:126,c:'253 240 200'}:{x:p==='dusk'?66:62,y:p==='dusk'?235:p==='morning'?172:128,c:p==='dusk'?'255 150 90':p==='morning'?'255 205 150':'255 226 130'});
 if(orb){
  h+=`<div class="bloom" style="left:${orb.x}%;top:${orb.y}px;--c:${orb.c}"></div>`;
  h+=night?`<svg class="moon2" style="left:${orb.x}%;top:${orb.y}px" viewBox="0 0 100 100"><path d="M62 12a40 40 0 1 0 26 66A36 36 0 0 1 62 12z" fill="#fff8d8"/></svg>`
  :`<div class="sun2" style="left:${orb.x}%;top:${orb.y}px;--c:${orb.c}"></div>`;
 }
 const n={sunny:2,partly:5,cloudy:9,rain:10,storm:11}[w];
 const fill=w==='storm'?(night?'#2b3048':'#6d7890'):w==='rain'?(night?'#39405c':'#9aa7bf'):night?'#3b4274':p==='dusk'?'#f0a3a0':'#ffffff';
 h+=Array.from({length:n},(_,i)=>`<div class="cloud" style="--x:${Math.round(rnd(i+21)*90)};top:${2+rnd(i+3)*26}%;width:${150+rnd(i+11)*190}px;opacity:${(clear?.55:.6)+rnd(i)*.25};animation-duration:${90+rnd(i+5)*110}s;animation-delay:${-(i/n)*180-rnd(i)*20}s">${cloudSVG(fill)}</div>`).join('');
 if(!night&&clear)h+=`<div class="flock">${[[0,0],[34,14],[-30,20],[62,34]].map(([x,y],i)=>`<svg style="left:${x}px;top:${y}px" width="24" height="12" viewBox="0 0 24 12"><path class="wing" style="animation-delay:${-i*.17}s" d="M1 7q6-8 11 0q5-8 11 0" fill="none" stroke="#3f3d63" stroke-width="2" stroke-linecap="round"/></svg>`).join('')}</div>`;
 const far=mix(c[2],s[2],.45),ridge1='M0 330L120 240Q150 222 180 242L300 318L470 150Q500 124 530 150L600 214L648 188Q670 176 692 192L860 330L1000 276',ridge2='M0 380L170 250Q196 232 224 252L380 366L560 262Q590 246 622 264L760 352L900 288Q920 280 942 294L1000 330',hill=`M0 ${WL-22}Q190 ${WL-62} 420 ${WL-16}T790 ${WL-26}T1000 ${WL-44}`;
 const rim=night?'#9fb4ff':p==='dusk'?'#ffb27a':'#fff1cf';
 const edge=d=>`<path class="rim" d="${d}" stroke="${rim}" stroke-width="9" opacity=".16"/><path class="rim" d="${d}" stroke="${rim}" stroke-width="1.6" opacity="${dark?.85:.7}"/>`;
 const lamps=(night||p==='dusk')?Array.from({length:26},(_,i)=>{const x=(i<13?90+rnd(i+200)*260:600+rnd(i+200)*300),y=WL-9-rnd(i+300)*17;return`<g class="lamp"><ellipse cx="${x}" cy="${y}" rx="9" ry="7" fill="url(#lg)"/><rect x="${x-1.6}" y="${y-2}" width="3.2" height="4" fill="#ffe7a6"/></g>`}).join(''):'';
 let back;
 if(style==='city'){let x=0,i=0;back='';while(x<1000){const bw=34+(i*17)%40,bh=60+(i*67)%170;back+=`<rect x="${x}" y="${WL-bh}" width="${bw-4}" height="${bh}" rx="4" fill="${c[2]}"/>`;if(dark)for(let y=WL+14-bh;y<WL-14;y+=26)back+=`<rect x="${x+8}" y="${y}" width="6" height="10" fill="#ffdc8a"/>`;x+=bw;i++}}
 else back=`<path fill="${far}" d="${ridge1}V${WL}H0Z"/>${edge(ridge1)}<path fill="${c[2]}" d="${ridge2}V${WL}H0Z"/>${edge(ridge2)}`;
 const scene=`${back}<path fill="${c[3]}" d="${hill}V${WL}H0Z"/>${lamps}`;
 const water=[mix(s[2],c[3],.35),mix(s[1],c[4],.5),mix(s[0],'#000000',dark?.35:.1)];
 h+=`<svg class="land" viewBox="0 0 1000 600" preserveAspectRatio="none">
  <defs><radialGradient id="lg"><stop offset="0" stop-color="#ffd36b" stop-opacity=".95"/><stop offset="1" stop-color="#ffd36b" stop-opacity="0"/></radialGradient>
  <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${water[0]}"/><stop offset=".4" stop-color="${water[1]}"/><stop offset="1" stop-color="${water[2]}"/></linearGradient>
  <linearGradient id="fade" x1="0" y1="${WL}" x2="0" y2="600" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="${wet?.45:.85}"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient>
  <mask id="rm" maskUnits="userSpaceOnUse" x="0" y="${WL}" width="1000" height="${600-WL}"><rect y="${WL}" width="1000" height="${600-WL}" fill="url(#fade)"/></mask>
  <clipPath id="lake"><rect y="${WL}" width="1000" height="${600-WL}"/></clipPath></defs>
  ${scene}
  <g clip-path="url(#lake)"><rect y="${WL}" width="1000" height="${600-WL}" fill="url(#wg)"/>
   <g class="refl" mask="url(#rm)"><g transform="matrix(1 0 0 -1 0 ${2*WL})">${scene}</g></g>
   <g class="ripples" stroke="${night?'#aebfff':'#ffffff'}" stroke-linecap="round">${Array.from({length:46},(_,i)=>{const y=WL+5+Math.pow(rnd(i+500),1.3)*(590-WL),x=rnd(i+600)*1000,len=18+rnd(i+700)*70*(y-WL)/100;return`<path class="rp" style="animation-delay:${-rnd(i)*7}s;animation-duration:${5+rnd(i+1)*5}s" d="M${x} ${y}h${len}" stroke-width="${.8+(y-WL)/190}" opacity="${.16+rnd(i+800)*.26}"/>`}).join('')}</g>
   <path d="M0 ${WL}H1000" stroke="${rim}" stroke-width="1.5" opacity=".3"/></g>
  <path fill="${mix(c[4],'#000000',.25)}" d="M0 500Q90 478 190 522T330 600H0Z"/><path fill="${mix(c[4],'#000000',.25)}" d="M1000 468Q900 480 822 530T690 600H1000Z"/>
  ${p==='morning'||wet?`<g class="mist" fill="#fff" opacity="${night?.1:.3}"><ellipse cx="280" cy="${WL}" rx="340" ry="14"/><ellipse cx="780" cy="${WL+22}" rx="330" ry="16"/></g>`:''}
  ${wet?`<g>${[[360,450,26],[520,500,40],[640,430,22],[470,560,52],[760,410,18],[300,420,20]].map(([x,y,r],i)=>`<ellipse class="ripple" style="animation-delay:${i*.27}s" cx="${x}" cy="${y}" rx="${r}" ry="${r/5}" fill="none" stroke="#dbe6ff" stroke-width="1.4"/>`).join('')}</g>`:''}
 </svg>`;
 if(orb)h+=`<div class="glint" style="left:${orb.x}%;--c:${orb.c}"></div>`;
 const tree=(left,bottom,size,d)=>`<svg class="tree-s" style="left:${left}%;bottom:${bottom}vh;width:${size}px" viewBox="0 0 100 120"><g class="leaf" style="animation-delay:${d}s"><rect x="45" y="68" width="10" height="52" rx="4" fill="#2c2230"/><g fill="${mix(c[4],'#000000',.35)}"><circle cx="50" cy="42" r="36"/><circle cx="24" cy="66" r="22"/><circle cx="76" cy="64" r="23"/></g>${style==='garden'?'<g fill="#ffd45c"><circle cx="36" cy="44" r="5"/><circle cx="64" cy="30" r="5"/><circle cx="70" cy="62" r="5"/></g>':''}</g></svg>`;
 h+=tree(89,9,150,0)+tree(94,5,100,-2)+tree(3,6,96,-1);
 if(style==='garden')h+=tree(10,3,120,-1.5)+tree(78,4,80,-2.5);
 if(night&&clear)h+=Array.from({length:18},(_,i)=>`<i class="fly" style="left:${rnd(i+40)*100}%;bottom:${rnd(i+60)*24}%;animation-delay:${-rnd(i)*9}s"></i>`).join('');
 return h+`<div class="grade" style="--hi:${GRADE[p][0]};--lo:${GRADE[p][1]}"></div><div class="vignette"></div>`;
}
let skyKey='';
function updateSky(){
 const p=shownPeriod(),w=shownWx(),st=prefs().scene,key=p+w+st;
 if(key===skyKey)return;skyKey=key;
 const root=document.getElementById('sky'),layer=document.createElement('div');
 layer.className='skylayer';layer.dataset.wx=w;layer.innerHTML=skyHTML(p,w,st);
 const old=[...root.querySelectorAll('.skylayer')];root.insertBefore(layer,root.querySelector('canvas'));
 setTimeout(()=>old.forEach(o=>o.remove()),old.length?1500:0);
 setRain(w==='storm'?260:w==='rain'?150:0,w);
}

/* rain is drawn on one canvas so it stays smooth */
let drops=[],raf=0,flashTimer=0;
function setRain(n,w){
 const cv=document.getElementById('rain');
 clearTimeout(flashTimer);cancelAnimationFrame(raf);raf=0;
 drops=Array.from({length:Math.round(n*Math.min(1,innerWidth/1200+.3))},()=>({x:Math.random(),y:Math.random(),l:10+Math.random()*16,v:.55+Math.random()*.5}));
 const g=cv.getContext('2d');cv.width=innerWidth;cv.height=innerHeight;g.clearRect(0,0,cv.width,cv.height);
 if(!n)return;
 let last=performance.now();
 const draw=now=>{
  /* 30 frames a second is enough for rain and halves the cost of the glass above it */
  if(now-last<(prefs().motion==='calm'?48:31)){raf=requestAnimationFrame(draw);return}
  const dt=Math.min(60,now-last)/1000;last=now;
  if('moving' in document.documentElement.dataset){raf=requestAnimationFrame(draw);return}
  if(!still()){
   const slow=prefs().motion==='calm'?.45:1;
   g.clearRect(0,0,cv.width,cv.height);g.lineWidth=1.3;g.lineCap='round';
   g.strokeStyle=document.documentElement.dataset.sky==='dark'?'rgba(190,210,255,.5)':'rgba(62,92,140,.45)';g.beginPath();
   drops.forEach(d=>{d.y+=d.v*dt*1.5*slow;d.x-=d.v*dt*.14*slow;if(d.y>1){d.y=-.04;d.x=Math.random()*1.15}const x=d.x*cv.width,y=d.y*cv.height;g.moveTo(x,y);g.lineTo(x-d.l*.18,y+d.l)});
   g.stroke();
  }else g.clearRect(0,0,cv.width,cv.height);
  raf=requestAnimationFrame(draw);
 };
 raf=requestAnimationFrame(draw);
 if(w==='storm'){const flash=()=>{if(!still())document.getElementById('flash').animate([{opacity:0},{opacity:.45},{opacity:0}],{duration:900,easing:'ease-out'});flashTimer=setTimeout(flash,7000+Math.random()*6000)};flashTimer=setTimeout(flash,2500)}
}
addEventListener('resize',()=>{if(drops.length)setRain(shownWx()==='storm'?260:150,shownWx())});

/* ---------- upper area: greeting, date and time, weather ---------- */
function hero(){
 const{h,m,s}=nowParts(),p=shownPeriod(),night=p==='night',W=S.weather;
 const g=h>=4&&h<12?'Good morning':h>=12&&h<17?'Good afternoon':'Good evening';
 const open=myTasks().filter(t=>t.status!=='completed').length;
 const d=new Date(),f=o=>d.toLocaleDateString('en-GB',{timeZone:TZ,...o});
 const w=shownWx();
 return`<section class="hero" data-key="hero">
 <div class="greet"><h1>${g}, ${esc(first(me()))}.</h1><p>${open?`You have ${open} open task${open>1?'s':''}. One step at a time.`:'Your list is clear. Enjoy the calm.'}</p></div>
 <div class="hero-row">
  <div class="datetime">
   <div class="clock" role="timer"><span id="clock">${two(h)}:${two(m)}</span><span class="secs" id="secs">${two(s)}</span></div>
   <div class="date"><b>${f({weekday:'long'})}</b><span>${f({day:'numeric',month:'long',year:'numeric'})}</span><span class="muted small">Depok, West Indonesia Time (WIB)</span></div>
  </div>
  ${W?`<div class="weather">
   <div class="now" data-key="now-${w}-${night}">${wxIcon(w,night,68)}<div><b class="temp">${W.now.temp}°</b></div><div class="grow"><b>${wxName(w,night)}</b></div></div>
   ${W.source==='google'?'<span class="small muted">Source: Includes weather data from Google.</span>':''}
  </div>`:''}
 </div>
 </section>`;
}
function tick(){
 const{h,m,s}=nowParts(),c=document.getElementById('clock'),x=document.getElementById('secs');
 if(c){const v=two(h)+':'+two(m);if(c.textContent!==v)c.textContent=v;x.textContent=two(s)}
}
