/* The opening animation. It plays once per visit and a tap skips it. A still logo stands in when motion
   is switched off, data is being saved, or the video will not start quickly. */
(()=>{
 const splash=document.querySelector('.splash'),box=splash.querySelector('.intro');
 const v=new URL(document.currentScript.src).searchParams.get('v');
 let gone=false,stilled=false;
 const leave=()=>{if(gone)return;gone=true;splash.classList.add('bye')};
 const still=ms=>{if(stilled)return;stilled=true;box.innerHTML=`<img src="/media/intro.webp?v=${v}" alt="">`;setTimeout(leave,ms)};
 let seen=false,calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 try{seen=!!sessionStorage.getItem('intro');sessionStorage.setItem('intro','1');calm=calm||localStorage.getItem('calm')==='1'}catch{}
 splash.addEventListener('pointerdown',leave);
 if(seen||calm||navigator.connection?.saveData)return still(600);
 const film=document.createElement('video');
 film.muted=film.autoplay=film.playsInline=true;
 film.setAttribute('muted','');film.setAttribute('playsinline','');
 film.src=`/media/intro.mp4?v=${v}`;
 box.append(film);
 // a slow network, or a phone saving battery, must not hold anyone at a blank screen
 const wait=setTimeout(()=>{if(!film.currentTime)still(600)},1500);
 film.addEventListener('ended',()=>setTimeout(leave,400));
 film.addEventListener('error',()=>still(600));
 film.play().catch(()=>{clearTimeout(wait);still(900)});
 setTimeout(leave,5000);
})();
