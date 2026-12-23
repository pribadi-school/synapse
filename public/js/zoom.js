/* Pinch to zoom is switched off, as in an installed app. iPhone ignores the page setting, so the gesture is stopped here too. */
for(const type of ['gesturestart','gesturechange'])document.addEventListener(type,e=>e.preventDefault(),{passive:false});
document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false});
/* a pinch on a laptop trackpad arrives as a wheel turn with Ctrl held */
document.addEventListener('wheel',e=>{if(e.ctrlKey)e.preventDefault()},{passive:false});
