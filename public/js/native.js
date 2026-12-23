/* Behaving like an installed app: the back gesture closes what is on top, and the keyboard covers nothing. */

// Safari only shows pressed states once the page listens for touches.
document.addEventListener('touchstart',()=>{},{passive:true});

/* ---------- back ---------- */
/* While something is open over a page there is one extra history entry, so "back" closes that thing
   instead of leaving the page. Closing it with its own button gives the entry back. */
const layered=()=>Reader.isOpen()||!!(UI.account||UI.modal||UI.drawer||UI.sub||UI.room);
let returning=false,queued=false;
function syncLayers(){
 if(queued)return;queued=true;
 setTimeout(()=>{queued=false;if(returning)return;
  const has=!!history.state?.layer;
  if(layered()&&!has)history.pushState({layer:true},'');
  else if(!layered()&&has){returning=true;history.back()}
 },0);
}
/* true when this "back" has been used up here */
function backLayer(){
 if(returning){returning=false;syncLayers();return true}
 if(!layered())return false;
 if(Reader.isOpen())Reader.back();
 else if(UI.account)UI.account=false;else if(UI.modal)UI.modal=null;else if(UI.drawer)UI.drawer=null;else if(UI.sub)UI.sub=null;else roomLeaveView();
 render();syncLayers();return true;
}

/* ---------- keyboard ---------- */
(()=>{
 const vv=window.visualViewport,root=document.documentElement;if(!vv)return;
 const typing=()=>document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select');
 const show=()=>{const el=document.activeElement;if(typing())el.scrollIntoView({block:'center'})};
 function fit(){
  root.toggleAttribute('data-zoomed',vv.scale>1.05);
  const covered=Math.round(innerHeight-vv.height-vv.offsetTop),up=vv.scale<1.05&&covered>120&&typing();
  if(up===root.hasAttribute('data-kb')&&!up)return;
  root.toggleAttribute('data-kb',!!up);root.style.setProperty('--kb',(up?covered:0)+'px');
  if(up)requestAnimationFrame(show);else if(scrollY)scrollTo(0,0); // Safari can leave the page shifted
 }
 vv.addEventListener('resize',fit);
 document.addEventListener('focusout',()=>setTimeout(fit,100));
 document.addEventListener('focusin',()=>setTimeout(()=>{fit();if(root.hasAttribute('data-kb'))show()},300));
})();
