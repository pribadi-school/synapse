/* Shows notifications, even while Synapse is closed. It caches nothing. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('push',e=>{
 let m={};try{m=e.data.json()}catch{}
 e.waitUntil(self.registration.showNotification(m.title||'Pribadi Synapse',{body:m.body||'',tag:m.tag,icon:'/img/logo-192.png',badge:'/img/logo-192.png',data:{url:m.url||'/'}}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const url=e.notification.data?.url||'/';
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async list=>{
  const open=list[0];
  if(!open)return clients.openWindow(url);
  await open.focus();open.postMessage({open:url});
 }));
});
