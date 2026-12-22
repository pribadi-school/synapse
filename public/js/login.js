/* The sign-in page: the living landscape, one Google button, and clear reasons when an account is refused. */
S.prefs={...PREFS};S.weather=null;
const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const dark=['night','dusk'].includes(period());
document.documentElement.dataset.look=document.documentElement.dataset.sky=dark?'dark':'light';
if(dark){document.documentElement.style.setProperty('--tint','#141838');document.documentElement.style.setProperty('--primary','#adb4ff');document.documentElement.style.setProperty('--on-primary','#1d1c30')}
updateSky();
const q=new URLSearchParams(location.search),next=q.get('next');
fetch('/auth/options').then(r=>r.json()).then(o=>{
 const REASON={domain:`Use your school account, the one ending in @${o.domain}.`,student:'Synapse is for teachers and staff. Student accounts cannot sign in here.',suspended:'This account is suspended. Ask the Synapse administrator for help.',mismatch:'This address belongs to a different Google account. Ask the Synapse administrator for help.',expired:'The sign-in page was open too long. Please try again.',cancelled:'Google sign-in was cancelled.',google:'Google sign-in did not finish. Please try again.',setup:'Google sign-in is not set up yet.'};
 const say=t=>{$('#notice').textContent=t;$('#notice').hidden=false};
 if(q.get('error'))say(REASON[q.get('error')]||REASON.google);
 if(o.google){$('#google').hidden=false;if(next)$('#google').href='/auth/google?next='+encodeURIComponent(next);$('#hint').textContent=`Use your @${o.domain} account.`}
 else if(!q.get('error'))say(REASON.setup);
 if(o.people){
  $('#people').innerHTML='<p class="small muted">Development sign-in, sample people</p>'+o.people.map(p=>`<button class="click" data-user="${esc(p.id)}"><span class="grow"><b>${esc(p.name)}</b><br><span class="small muted">${esc(p.title)}</span></span></button>`).join('');
  $('#people').onclick=async e=>{const b=e.target.closest('[data-user]');if(!b)return;const r=await fetch('/auth/dev',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user:b.dataset.user}),redirect:'manual'});if(r.type==='opaqueredirect'||r.ok)location.href=next&&/^\/(?![\/\\])/.test(next)?next:'/'};
 }
}).catch(()=>{$('#notice').textContent='No connection. Check your internet and reload.';$('#notice').hidden=false});
