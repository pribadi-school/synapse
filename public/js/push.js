/* Phone notifications: asking to be allowed, and keeping this device signed up. */
const Push={
 on:false,
 /* an iPhone only offers them to the app on the Home Screen */
 can:()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window,
 async save(){
  const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();
  if(!s){
   const {key}=await api('GET','/push/key'),raw=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:raw});
  }
  await api('POST','/push/subscribe',s.toJSON());Push.on=true;
 },
 async enable(){
  if(!Push.can()){toast(/iP(hone|ad)/.test(navigator.userAgent)?'On iPhone and iPad, first add Synapse to your Home Screen and open it from there':'This browser has no notifications');return false}
  if(await Notification.requestPermission()!=='granted'){toast('Allow notifications for Synapse in your device settings first');return false}
  try{await Push.save();await api('POST','/push/test');toast('Notifications are on');return true}
  catch(e){toast('Notifications could not be switched on here');return false}
 },
 async disable(){
  try{const s=await(await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();if(s){await api('POST','/push/unsubscribe',{endpoint:s.endpoint});await s.unsubscribe()}}catch(e){/* already gone */}
  Push.on=false;
 },
 /* once signed in: the worker is registered and an allowed device is kept on the list */
 async start(){
  if(!Push.can())return;
  await navigator.serviceWorker.register('/sw.js');
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.open)openFrom(e.data.open)});
  if(Notification.permission==='granted'&&prefs().alerts)await Push.save().catch(()=>{});
  render();
 }
};
function openFrom(path){
 const u=new URL(path,location.origin),task=u.searchParams.get('task'),view=u.hash.slice(1);
 if(view)A.nav(view);
 refresh().then(()=>{if(task&&S.tasks.some(t=>t.id===task))UI.drawer=task;render()});
}
/* a gentle card on the home page until the person answers */
const pushAsk=()=>{
 let later=false;try{later=!!localStorage.getItem('pushlater')}catch{}
 if(later||!Push.can()||Notification.permission!=='default')return'';
 return`<section class="card row wrap">${ic('bell-ringing',true)}<div class="grow"><b>Get notifications on this device</b><div class="small muted">New tasks, comments, medication and meetings, even when Synapse is closed.</div></div><button class="btn ghost" data-act="pushlater">Not now</button><button class="btn pri" data-act="pushon">Allow</button></section>`;
};
