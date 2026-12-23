/* Full-page living landscape, weather effects and the upper greeting area.
   The scene follows Depok time (WIB) and is independent of the user's palette. */
const nowParts=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).split(':').map(Number);return{h:p[0],m:p[1],s:p[2]}};
const period=()=>{const{h,m}=nowParts(),x=h+m/60;return x>=5&&x<10?'morning':x>=10&&x<16?'noon':x>=16&&x<18.5?'dusk':'night'};
const two=n=>String(n).padStart(2,'0');
const shownPeriod=()=>UI.scene||period();

/* ---------- weather: live forecast from the server, or none when it cannot be reached ---------- */
const WX={sunny:'Sunny',partly:'Partly cloudy',cloudy:'Cloudy',rain:'Rain',storm:'Thunderstorm'};
const wxDay=()=>S.weather?.days[UI.wxDay||0];
const shownWx=()=>UI.wx||(UI.wxDay?wxDay()?.kind:S.weather?.now.kind)||'partly';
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
function skyHTML(p,w,style){
 const c=skyColors(p,w),night=p==='night',clear=w==='sunny'||w==='partly';
 let h=`<div class="grad" style="background:linear-gradient(${c[0]},${c[1]} 72%)"></div>`;
 if(night&&clear)h+=Array.from({length:70},(_,i)=>`<i class="star" style="left:${rnd(i)*100}%;top:${rnd(i+90)*55}%;width:${i%5?2:3}px;height:${i%5?2:3}px;animation-delay:${-rnd(i+7)*4}s"></i>`).join('');
 if(w!=='storm'&&w!=='rain'&&w!=='cloudy'){
  h+=night?`<svg class="moon" viewBox="0 0 100 100"><path d="M62 12a40 40 0 1 0 26 66A36 36 0 0 1 62 12z" fill="#fdf3c9"/></svg>`
  :`<div class="sun ${p}"><i class="rays"></i><i class="disc"></i></div>`;
 }
 const n={sunny:2,partly:5,cloudy:9,rain:10,storm:11}[w];
 const fill=w==='storm'?(night?'#2b3048':'#6d7890'):w==='rain'?(night?'#39405c':'#9aa7bf'):night?'#3b4274':p==='dusk'?'#d9a0a8':'#ffffff';
 h+=Array.from({length:n},(_,i)=>`<div class="cloud" style="--x:${Math.round(rnd(i+21)*90)};top:${2+rnd(i+3)*30}%;width:${150+rnd(i+11)*190}px;opacity:${(clear?.6:(w==='rain'||w==='storm')&&p!=='night'&&p!=='dusk'?.4:.75)+rnd(i)*.25};animation-duration:${90+rnd(i+5)*110}s;animation-delay:${-(i/n)*180-rnd(i)*20}s">${cloudSVG(fill)}</div>`).join('');
 if(!night&&clear)h+=`<div class="flock">${[[0,0],[34,14],[-30,20],[62,34]].map(([x,y],i)=>`<svg style="left:${x}px;top:${y}px" width="24" height="12" viewBox="0 0 24 12"><path class="wing" style="animation-delay:${-i*.17}s" d="M1 7q6-8 11 0q5-8 11 0" fill="none" stroke="#3f3d63" stroke-width="2" stroke-linecap="round"/></svg>`).join('')}</div>`;
 let back='';
 if(style==='city'){let x=0,i=0;while(x<1000){const bw=34+(i*17)%40,bh=90+(i*67)%190;back+=`<rect x="${x}" y="${420-bh}" width="${bw-4}" height="${bh+200}" rx="4" fill="${c[2]}"/>`;if(night||p==='dusk')for(let y=436-bh;y<390;y+=26)back+=`<rect x="${x+8}" y="${y}" width="6" height="10" fill="#ffdc8a" opacity=".75"/>`;x+=bw;i++}}
 else back=`<path fill="${mix(c[2],c[1],.45)}" d="M0 330L120 240Q150 222 180 242L300 318L470 150Q500 124 530 150L600 214L648 188Q670 176 692 192L860 330L1000 276V600H0Z"/><path fill="${c[2]}" d="M0 400L170 266Q196 250 224 268L380 372L560 278Q590 262 622 280L760 362L900 300Q920 292 942 306L1000 340V600H0Z"/>`;
 h+=`<svg class="land" viewBox="0 0 1000 600" preserveAspectRatio="none">${back}<path fill="${c[3]}" d="M0 390Q190 310 420 388T790 370T1000 350V600H0Z"/>${p==='morning'?'<g class="mist" fill="#fff" opacity=".42"><ellipse cx="260" cy="385" rx="330" ry="22"/><ellipse cx="780" cy="425" rx="340" ry="26"/></g>':''}<path fill="${c[4]}" d="M0 486Q250 420 540 480T1000 452V600H0Z"/></svg>`;
 const tree=(left,bottom,size,d)=>`<svg class="tree-s" style="left:${left}%;bottom:${bottom}vh;width:${size}px" viewBox="0 0 100 120"><g class="leaf" style="animation-delay:${d}s"><rect x="45" y="68" width="10" height="52" rx="4" fill="#4d3a30"/><g fill="${mix(c[4],'#000000',.12)}"><circle cx="50" cy="42" r="36"/><circle cx="24" cy="66" r="22"/><circle cx="76" cy="64" r="23"/></g>${style==='garden'?'<g fill="#ffd45c"><circle cx="36" cy="44" r="5"/><circle cx="64" cy="30" r="5"/><circle cx="70" cy="62" r="5"/></g>':''}</g></svg>`;
 h+=tree(88,9,150,0)+tree(94,6,100,-2)+tree(17,7,90,-1)+tree(62,4,70,-3);
 if(style==='garden')h+=tree(41,5,120,-1.5)+tree(75,12,80,-2.5);
 if(night&&clear)h+=Array.from({length:14},(_,i)=>`<i class="fly" style="left:${rnd(i+40)*100}%;bottom:${rnd(i+60)*24}%;animation-delay:${-rnd(i)*9}s"></i>`).join('');
 const wet=w==='rain'||w==='storm';
 if(wet){
  /* darker ground, mist in the valleys and puddles with spreading rings */
  h+=`<svg class="land wet" viewBox="0 0 1000 600" preserveAspectRatio="none"><path fill="#0d1b3a" opacity="${w==='storm'?.28:.16}" d="M0 390Q190 310 420 388T790 370T1000 350V600H0Z"/><g class="mist" fill="#e8eefb" opacity="${night?.14:.34}"><ellipse cx="300" cy="372" rx="380" ry="24"/><ellipse cx="820" cy="348" rx="300" ry="20"/></g>${[[150,548,74],[430,566,96],[700,540,62],[900,572,70]].map(([x,y,r],i)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r/9}" fill="${c[1]}" opacity=".55"/>${[0,1].map(k=>`<ellipse class="ripple" style="animation-delay:${-(i*.37+k*.8)}s" cx="${x+(k?r*.35:-r*.3)}" cy="${y}" rx="${r*.3}" ry="${r/28}" fill="none" stroke="#fff" stroke-width="1.5"/>`).join('')}`).join('')}</svg>`;
 }
 if(w==='cloudy')h+=`<svg class="land" viewBox="0 0 1000 600" preserveAspectRatio="none"><g class="shade" fill="#1b2747" opacity=".12"><ellipse cx="240" cy="470" rx="260" ry="60"/><ellipse cx="760" cy="420" rx="240" ry="44"/></g></svg>`;
 if(!night&&w==='sunny')h+='<div class="warm"></div>';
 return h;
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
 const day=UI.wxDay||0,wd=wxDay(),w=shownWx();
 const chips=(act,cur,list)=>list.map(([v,l])=>`<button class="${(cur||'')===v?'on':''}" data-act="${act}" data-id="${v}">${l}</button>`).join('');
 return`<section class="hero" data-key="hero">
 <div class="greet"><h1>${g}, ${esc(first(me()))}.</h1><p>${open?`You have ${open} open task${open>1?'s':''}. One step at a time.`:'Your list is clear. Enjoy the calm.'}</p></div>
 <div class="hero-row">
  <div class="datetime">
   <div class="clock" role="timer"><span id="clock">${two(h)}:${two(m)}</span><span class="secs" id="secs">${two(s)}</span></div>
   <div class="date"><b>${f({weekday:'long'})}</b><span>${f({day:'numeric',month:'long',year:'numeric'})}</span><span class="muted small">Depok, West Indonesia Time (WIB)</span></div>
  </div>
  ${W?`<div class="weather">
   <div class="now" data-key="now-${day}-${w}-${night}">${wxIcon(w,night&&!day,68)}<div><b class="temp">${day?wd.hi:W.now.temp}°</b></div><div class="grow"><b>${wxName(w,night&&!day)}</b><br><span class="small muted">High ${wd.hi}°, low ${wd.lo}°<br>${wd.rain}% chance of rain</span></div></div>
   <div class="days">${W.days.map((d,i)=>`<button class="${i===day&&!UI.wx?'on':''}" data-act="wxday" data-id="${i}" aria-label="${fmt(d.date)}: ${WX[d.kind]}"><span>${i?fmt(d.date).slice(0,3):'Today'}</span>${wxIcon(d.kind,false,30)}<b>${d.hi}°</b></button>`).join('')}</div>
   <span class="small muted">${W.source==='google'?'Depok forecast. Source: Includes weather data from Google.':'Depok forecast by Open-Meteo'}</span>
  </div>`:''}
 </div>
 <div class="preview"><button class="pill" data-act="preview" aria-expanded="${!!UI.preview}">${ic('sliders-horizontal')} Preview sky</button>
 ${UI.preview?`<div class="pop" data-key="pop"><span class="small muted">Time of day</span><div class="chips">${chips('scene',UI.scene,[['','Now'],['morning','Morning'],['noon','Noon'],['dusk','Afternoon'],['night','Evening']])}</div><span class="small muted">Weather</span><div class="chips">${chips('wx',UI.wx,[['','Forecast'],['sunny','Sunny'],['partly','Partly'],['cloudy','Cloudy'],['rain','Rain'],['storm','Storm']])}</div></div>`:''}</div>
 </section>`;
}
function tick(){
 const{h,m,s}=nowParts(),c=document.getElementById('clock'),x=document.getElementById('secs');
 if(c){const v=two(h)+':'+two(m);if(c.textContent!==v)c.textContent=v;x.textContent=two(s)}
}
