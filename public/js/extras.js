/* Member card and calming music. */
const CARD_STYLES={lavender:['#5463da','#8f6fe0','Lavender'],forest:['#245c43','#3f9c74','Garden'],night:['#141a3a','#3c2f6e','Night']};
const cardCache={};
const memberNo=id=>'PDS-'+String([...id].reduce((a,c)=>(a*31+c.charCodeAt(0))%100000,7)).padStart(5,'0');
/* the school year follows the semester dates */
const schoolYear=()=>{const t=S.timetable.terms;return t.length?t[0].from.slice(0,4)+'/'+t[t.length-1].to.slice(0,4):''};
const cardTags=()=>[...new Map([ROLES[S.me.role],...unitsOf(S.me.id).map(u=>u.name)].map(t=>[t.toLowerCase(),t])).values()];
const myPhoto=()=>S.me.photo?'/api/photo/'+encodeURIComponent(S.me.id)+'?v='+S.me.photo:'';
const loadImg=src=>new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src});
async function drawCard(u,style){
 await document.fonts?.ready;
 const c=document.createElement('canvas'),W=c.width=1012,H=c.height=638,g=c.getContext('2d'),[a,b]=CARD_STYLES[style];
 const F=(w,s,fam='"Plus Jakarta Sans",sans-serif')=>g.font=`${w} ${s}px ${fam}`;
 const gr=g.createLinearGradient(0,0,W,H);gr.addColorStop(0,a);gr.addColorStop(1,b);g.fillStyle=gr;g.fillRect(0,0,W,H);
 g.fillStyle='rgba(255,255,255,.09)';[[900,90,230],[1000,520,190],[60,640,210]].forEach(([x,y,r])=>{g.beginPath();g.arc(x,y,r,0,7);g.fill()});
 g.fillStyle='#fff';F(800,40);g.fillText('Pribadi Depok School',56,86);F(500,24);g.fillText('Sekolah Pribadi Depok, member card',56,124);
 const ph=myPhoto()&&await loadImg(myPhoto());
 g.save();g.beginPath();g.arc(176,318,120,0,7);g.clip();
 if(ph)g.drawImage(ph,56,198,240,240);else{g.fillStyle='rgba(255,255,255,.22)';g.fillRect(56,198,240,240);g.fillStyle='#fff';F(800,84);g.textAlign='center';g.fillText(u.name.split(' ').map(w=>w[0]).slice(0,2).join(''),176,348)}
 g.restore();g.textAlign='left';
 g.strokeStyle='#fff';g.lineWidth=6;g.beginPath();g.arc(176,318,123,0,7);g.stroke();
 g.fillStyle='#fff';let size=52;do F(800,size--);while(g.measureText(u.name).width>620&&size>24);g.fillText(u.name,340,272);
 F(500,28);g.fillText(u.title,340,318,620);
 let x=340,y=352;F(700,22);
 for(const t of cardTags().slice(0,6)){const w=g.measureText(t).width+32;if(x+w>960){x=340;y+=52}g.fillStyle='rgba(255,255,255,.2)';g.beginPath();g.roundRect(x,y,w,40,20);g.fill();g.fillStyle='#fff';g.fillText(t,x+16,y+28);x+=w+10}
 g.fillStyle='#fff';F(500,20);g.fillText('Member number',56,544);g.fillText('School year',420,544);F(700,30);g.fillText(memberNo(u.id),56,584);g.fillText(schoolYear(),420,584);
 g.textAlign='right';F(800,24);g.fillStyle='rgba(255,255,255,.75)';g.fillText('Not an official ID',956,584);
 return c.toDataURL('image/png');
}
const dataBlob=d=>{const b=atob(d.split(',')[1]);return new Blob([Uint8Array.from(b,c=>c.charCodeAt(0))],{type:'image/png'})};
V.card=()=>{
 const u=me(),style=UI.cardstyle||'lavender',key=[u.id,style,u.name,u.title,cardTags(),u.photo,schoolYear()].join('|');
 if(!(key in cardCache)){cardCache[key]='';drawCard(u,style).then(d=>{cardCache[key]=d;render()})}
 return head('Member Card','Your Pribadi Depok School member card, filled from your school profile.')+
 card('Your card',`<div class="idcard">${cardCache[key]?`<div class="tilt-zone"><div class="tilt"><img src="${cardCache[key]}" alt="Member card of ${esc(u.name)}, ${esc(u.title)}, number ${memberNo(u.id)}" draggable="false"></div></div>`:'<span class="muted">Drawing your card…</span>'}</div>
 <div class="row wrap between" style="margin-top:14px">${tabs('cardstyle',style,Object.entries(CARD_STYLES).map(([k,v])=>[k,v[2]]))}<div class="row wrap"><label class="btn">${ic('camera')} Change photo<input type="file" accept="image/*" data-file="photo" class="vh" id="cardphoto"></label><button class="btn pri" data-act="savecard">${ic('download-simple')} Download</button></div></div>
 <p class="small muted" style="margin-top:10px">Name, position and divisions come from the school directory, so only an administrator can change them.</p>`);
}

/* ---------- music made in the browser, so there is nothing to stream or license ---------- */
const TRACKS={pads:['Soft pads','Slow, warm chords','waveform'],rain:['Gentle rain','Steady and soft','cloud-rain'],waves:['Ocean waves','A slow swell','waves'],chimes:['Night chimes','Quiet, scattered notes','moon-stars']};
const Music=(()=>{
 let ac,master,current=null,nodes=[],timers=[],audio=null,sleep=0,sleepAt=0;const own=[];
 const vol=()=>(prefs().volume??50)/100;
 function noise(){const b=ac.createBuffer(1,ac.sampleRate*4,ac.sampleRate),d=b.getChannelData(0);let last=0;for(let i=0;i<d.length;i++){last=(last+.02*(Math.random()*2-1))/1.02;d[i]=last*3.5}const s=ac.createBufferSource();s.buffer=b;s.loop=true;return s}
 function chain(src,...fx){[src,...fx,master].reduce((a,b)=>(a.connect(b),b))}
 const filter=(type,f)=>{const n=ac.createBiquadFilter();n.type=type;n.frequency.value=f;return n};
 const gain=v=>{const n=ac.createGain();n.gain.value=v;return n};
 function tone(f,len,peak,type='sine'){const o=ac.createOscillator(),g=gain(0),t=ac.currentTime;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+len*.3);g.gain.exponentialRampToValueAtTime(.0001,t+len);chain(o,g);o.start(t);o.stop(t+len+.1)}
 const MAKE={
  pads(){const chords=[[130.8,196,246.9,329.6],[110,164.8,261.6,329.6],[87.3,174.6,261.6,329.6],[98,146.8,246.9,329.6]];let i=0;const play=()=>chords[i++%4].forEach(f=>{tone(f,10,.09);tone(f*1.003,10,.05,'triangle')});play();timers.push(setInterval(play,8000))},
  rain(){const a=noise(),b=noise();chain(a,filter('highpass',400),filter('lowpass',5000),gain(.5));chain(b,filter('lowpass',500),gain(.35));a.start();b.start();nodes.push(a,b)},
  waves(){const s=noise(),g=gain(.45),lfo=ac.createOscillator(),depth=gain(.4);lfo.frequency.value=.09;lfo.connect(depth).connect(g.gain);chain(s,filter('lowpass',700),g);s.start();lfo.start();nodes.push(s,lfo)},
  chimes(){const notes=[523.3,587.3,659.3,784,880,1046.5];const play=()=>{tone(notes[Math.random()*6|0],4.5,.14);timers.push(setTimeout(play,1200+Math.random()*2600))};play()}
 };
 function halt(){
  timers.forEach(t=>{clearInterval(t);clearTimeout(t)});timers=[];
  const old=master,dead=nodes;master=null;nodes=[];
  if(old){old.gain.cancelScheduledValues(ac.currentTime);old.gain.setTargetAtTime(0,ac.currentTime,.15);setTimeout(()=>{dead.forEach(n=>{try{n.stop()}catch(e){}});old.disconnect()},700)}
  if(audio){audio.pause();audio=null}
  current=null;
 }
 function play(id){
  if(current===id){halt();return}
  halt();
  if(id.startsWith('own')){const t=own[+id.slice(3)];if(!t)return;audio=new Audio(t.url);audio.loop=true;audio.volume=vol();audio.play().catch(()=>{toast('This file could not be played');halt();render()})}
  else{const C=window.AudioContext||window.webkitAudioContext;if(!C)return toast('This browser cannot play the sounds');
   ac??=new C();ac.resume();master=gain(0);master.connect(ac.destination);master.gain.setTargetAtTime(vol(),ac.currentTime,.6);MAKE[id]()}
  current=id;
 }
 return{play,stop(){halt();clearTimeout(sleep);sleepAt=0},
  volume(v){prefs().volume=v;if(master)master.gain.setTargetAtTime(v/100,ac.currentTime,.05);if(audio)audio.volume=v/100},
  timer(min){clearTimeout(sleep);sleepAt=+min;if(+min)sleep=setTimeout(()=>{halt();sleepAt=0;render();toast('Music stopped by your timer')},min*60000)},
  add(files){[...files].filter(f=>f.type.startsWith('audio/')).forEach(f=>own.push({name:f.name.replace(/\.\w+$/,''),url:URL.createObjectURL(f)}))},
  get current(){return current},get sleepAt(){return sleepAt},get own(){return own}};
})();
V.music=()=>{
 const now=Music.current,tile=(id,name,desc,icon)=>`<button class="track ${now===id?'on':''}" data-act="track" data-id="${id}" data-key="${id}" aria-pressed="${now===id}">${ic(icon,true)}<span class="grow"><b>${esc(name)}</b><br><span class="small muted">${desc}</span></span>${now===id?'<span class="eq"><i></i><i></i><i></i></span>':ic('play')}</button>`;
 return head('Calm Music','Quiet sound while you work. Select again to stop.')+
 card('Sounds',`<div class="tracks">${Object.entries(TRACKS).map(([id,[n,d,i]])=>tile(id,n,d,i)).join('')}</div>`)+
 `<div class="grid">${card('Volume and timer',`<label class="f">Volume<input type="range" id="vol" min="0" max="100" value="${prefs().volume??50}" data-input="vol"></label><p class="small" style="margin:10px 0 6px">Stop after</p>${tabs('sleep',String(Music.sleepAt),[['0','No limit'],['15','15 min'],['30','30 min'],['60','1 hour']])}`)}
 ${card('Your own music',`<div class="tracks">${Music.own.map((t,i)=>tile('own'+i,t.name,'From this device','music-note')).join('')}</div><label class="f">Add audio files<input type="file" id="audioin" accept="audio/*" multiple data-file="audio"></label><p class="small muted">They play from your device for this visit and are not uploaded.</p>`)}</div>`;
}
/* a profile picture is cropped to a 256px square here, so only a small file is uploaded */
function readPhoto(file){
 if(!file)return;const bad=()=>toast('That image could not be read. Try a JPG or PNG.');
 const r=new FileReader();r.onerror=bad;
 r.onload=()=>{const img=new Image();img.onerror=bad;img.onload=()=>{
  const c=document.createElement('canvas'),s=Math.min(img.naturalWidth,img.naturalHeight);c.width=c.height=256;
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,256,256);g.drawImage(img,(img.naturalWidth-s)/2,(img.naturalHeight-s)/2,s,s,0,0,256,256);
  run(async()=>{await sync('POST','/photo',{data:c.toDataURL('image/jpeg',.86)});toast('Profile picture updated')})};img.src=r.result};
 r.readAsDataURL(file);
}
const musicButton=()=>Music.current?`<button class="ib playing" data-act="nav" data-id="music" aria-label="Music is playing"><span class="eq"><i></i><i></i><i></i></span></button>`:'';
const extraActions={
 cardstyle(id){UI.cardstyle=id},
 savecard(){return drawCard(me(),UI.cardstyle||'lavender').then(d=>saveFile('pribadi-member-card.png',dataBlob(d)))},
 track(id){Music.play(id)},sleep(v){Music.timer(v)},
 async delphoto(){await sync('DELETE','/photo');toast('Profile picture removed')}
};

/* ---------- member card tilts toward the pointer, with a thin glint ---------- */
(()=>{
 const still=()=>prefs().motion==='off'||matchMedia('(prefers-reduced-motion:reduce)').matches;
 const reset=el=>{el.classList.remove('on');el.removeAttribute('style')};
 let cur=null;
 document.addEventListener('pointermove',e=>{
  const box=e.target.closest?.('.idcard'),el=box?.querySelector('.tilt');
  if(cur&&cur!==el){reset(cur);cur=null}
  if(!el||still())return;
  const r=box.querySelector('.tilt-zone').getBoundingClientRect(),clamp=v=>Math.max(0,Math.min(1,v));
  const x=clamp((e.clientX-r.left)/r.width),y=clamp((e.clientY-r.top)/r.height);
  cur=el;el.classList.add('on');
  el.style.cssText=`--rx:${(.5-y)*16}deg;--ry:${(x-.5)*20}deg;--gx:${x*100}%;--gy:${y*100}%`;
 },{passive:true});
 const leave=()=>{if(cur){reset(cur);cur=null}};
 ['pointerup','pointercancel'].forEach(t=>document.addEventListener(t,e=>{if(e.pointerType==='touch')leave()},{passive:true}));
 document.addEventListener('pointerleave',leave);
})();
