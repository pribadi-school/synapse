/* A person's own records (Qur'an Tahfiz, Brain Break). Kept apart from S, so no other page,
   report or the assistant can read them. Changes are saved shortly after they are made. */
const loadScript=(()=>{const v=(document.currentScript?.src.match(/\?.*$/)||[''])[0],seen={};
 return src=>seen[src]??=new Promise((ok,no)=>{const s=document.createElement('script');s.src=src+v;s.onload=ok;s.onerror=()=>{delete seen[src];s.remove();no(new Error('load'))};document.head.append(s)})})();
function vault(kind,blank){
 let data=null,saved='',at=0,loading=null,timer=0,failed=false;
 const flush=keep=>{clearTimeout(timer);timer=0;if(!data)return;const now=JSON.stringify(data);if(now===saved)return;const before=saved;saved=now;
  fetch('/api/private/'+kind,{method:'PUT',keepalive:!!keep,headers:{'Content-Type':'application/json','X-Synapse':'1'},body:`{"data":${now}}`})
   .then(r=>{if(!r.ok)throw 0}).catch(()=>{saved=before;toast('Could not save. It will be tried again.');timer=setTimeout(flush,8000)})};
 addEventListener('pagehide',()=>flush(true));
 return{
  get data(){return data},get failed(){return failed},
  load(){
   if(loading||timer||(data&&Date.now()-at<6e4))return;
   loading=api('GET','/private/'+kind).then(j=>{data={...blank(),...(j.data||{})};saved=JSON.stringify(data);failed=false;at=Date.now()})
    .catch(()=>{failed=!data}).finally(()=>{loading=null;render()});
  },
  retry(){failed=false;this.load()},
  save(){if(data&&JSON.stringify(data)!==saved){clearTimeout(timer);timer=setTimeout(flush,600)}}
 };
}
/* every action on a private page saves what it changed, including the ones confirmed in a dialog */
const saving=(actions,store)=>Object.fromEntries(Object.entries(actions).map(([k,fn])=>[k,(...a)=>{const r=fn(...a);store.save();return r}]));
