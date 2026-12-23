/* URL Whitelist: the sites students may open on school Chromebooks. */
const canWhitelist=()=>S.me.admin||['teacher','counselor','divhead','leader'].includes(S.me.role);
function wlEntries(){
 const d=S.whitelist.data,q=(UI.wsearch||'').trim().toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0];
 if(!q)return empty(`Type above to check whether a site is allowed. ${d.entries.length} of ${d.max} places are used.`);
 const hit=d.entries.filter(x=>x.toLowerCase().includes(q)||(!x.includes('/')&&q.endsWith('.'+x)));
 if(!hit.length)return empty(`<b>${esc(q)}</b> is not on the list.`);
 return`<div class="list">${hit.slice(0,60).map(x=>`<div class="row" data-key="w-${esc(x)}"><span class="grow">${esc(x)}</span>${S.whitelist.admin?`<button class="btn ghost" data-act="wlremove" data-id="${esc(x)}">Remove</button>`:''}</div>`).join('')}</div>${hit.length>60?`<p class="small muted">${hit.length-60} more. Type more letters to narrow it.</p>`:''}`;
}
V.whitelist=()=>{
 const title=head('URL Whitelist','Websites students can open on school Chromebooks.',`<button class="btn" data-act="reload" data-id="whitelist">Refresh</button>`);
 if(!canWhitelist())return head('URL Whitelist','Only teachers and school leadership can use this page.');
 const w=S.whitelist;if(!w)return title+card('Whitelist',loadState('whitelist'));
 const setup=w.admin?card(w.ready?'Sheet connection':'Connect the whitelist sheet',`<p class="muted">${w.ready?'Connecting again makes a new key; paste it into the sheet’s script properties.':'Paste the web app address of the sheet’s script. Synapse then gives you a key for it.'}</p><form class="row wrap" data-form="wlsetup"><input id="wl-url" name="url" type="url" class="grow" placeholder="https://script.google.com/…/exec" required aria-label="Web app address"><button class="btn">${w.ready?'Reconnect':'Connect'}</button></form>`):'';
 if(!w.data)return title+(w.error?card('Whitelist',`<p class="muted">${esc(w.error)}</p>`):w.ready?'':card('Not set up yet',empty('An administrator needs to connect the whitelist sheet first.')))+setup;
 const d=w.data,exam=d.exam.active;
 return title+
 (exam?card('Exam mode is ON',`<p>Chromebooks can open only these: ${d.exam.sites.map(x=>`<span class="tag">${esc(x)}</span>`).join(' ')}</p><p class="small muted">Sites you add now take effect after the exam.</p>`):'')+
 card('Add a website',`<form class="row wrap" data-form="wladd"><input id="wl-site" name="site" class="grow" placeholder="khanacademy.org" required autocapitalize="none" autocomplete="off" aria-label="Website address"><button class="btn pri">Add</button></form><p class="small muted">It opens for all students about a minute after you add it. Your name is recorded.</p>`)+
 card('Check the list',`<input id="wl-find" type="search" value="${esc(UI.wsearch||'')}" data-input="wsearch" placeholder="Search websites" autocapitalize="none" aria-label="Search websites"><div style="margin-top:8px">${wlEntries()}</div>`)+
 (w.admin?card('Exam mode',`<div class="row wrap"><p class="muted grow">${d.exam.manual?'Switched on by hand.':exam?'On by the schedule in the sheet.':'Off. A schedule can be set on the sheet’s Exam tab.'}</p><button class="btn" data-act="wlexam" data-id="${d.exam.manual?'0':'1'}">${d.exam.manual?'Turn exam mode off':'Turn exam mode on'}</button></div>`):'')+
 card('Recent changes',`<div class="list">${d.log.map(l=>`<div class="row wrap small"><span class="muted" style="width:90px;flex:none">${isNaN(Date.parse(l.time))?esc(l.time):ago(Date.parse(l.time))}</span><span class="grow">${esc(l.site)}</span><span class="tag ${l.result==='added'?'ok':''}">${esc(l.result)}</span><span class="muted">${esc(l.by||'from the document')}</span></div>`).join('')||empty('No changes yet.')}</div>`)+setup;
};
const wlSend=async(path,body)=>{const j=await api('POST','/whitelist/'+path,body);S.whitelist=j.whitelist;return j};
const whitelistActions={
 wlremove(site){confirmBox('Remove this website?',site+' will be blocked on student Chromebooks, unless a wider entry still covers it.','Remove',async()=>{await wlSend('remove',{site});toast('Removed')})},
 wlexam(v){const on=v==='1';confirmBox(on?'Turn exam mode on?':'Turn exam mode off?',on?'Students will only be able to open the exam sites.':'Students get the normal list back.',on?'Turn on':'Turn off',async()=>{await wlSend('exam',{on});toast(on?'Exam mode on':'Exam mode off')})}
};
const whitelistForms={
 async wladd(d,f){const j=await wlSend('add',{site:d.site});f.reset();toast(j.result==='added'?'Added. Live in about a minute.':'Already allowed, nothing to add.')},
 async wlsetup(d,f){const j=await api('POST','/whitelist/setup',{url:d.url});f.reset();S.whitelist=null;UI.modal={type:'wlkey',key:j.key}}
};
