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
 const form=`<form class="row wrap" data-form="wlconnect"><input id="wl-ou" name="orgUnit" class="grow" value="${esc(w.orgUnit||'')}" placeholder="/Students" required autocapitalize="none" autocomplete="off" aria-label="Students’ org unit in Google Admin"><button class="btn">${w.ready?'Read from Google':'Connect'}</button></form>`;
 const setup=!w.admin?'':card(w.ready?'Google connection':'Connect to Google Admin',!w.configured?'<p class="muted">The server does not have the Google key yet. Follow the whitelist setup guide, then press Refresh.</p>':`<p class="muted">${w.ready?`Changes go to the org unit ${esc(w.orgUnit)}. “Read from Google” replaces this list with what Google has now.`:'Type the org unit the current whitelist is set on. Synapse copies that list; nothing changes on the Chromebooks.'}</p>${form}`);
 if(!w.data)return title+card('Not set up yet',empty('An administrator needs to connect Google first.'))+setup;
 const d=w.data;
 return title+
 card('Add a website',`<form class="row wrap" data-form="wladd"><input id="wl-site" name="site" class="grow" placeholder="khanacademy.org" required autocapitalize="none" autocomplete="off" aria-label="Website address"><button class="btn pri">Add</button></form><p class="small muted">It opens for all students. Chromebooks usually pick it up within a few minutes. Your name is recorded.</p>`)+
 card('Check the list',`<input id="wl-find" type="search" value="${esc(UI.wsearch||'')}" data-input="wsearch" placeholder="Search websites" autocapitalize="none" aria-label="Search websites"><div style="margin-top:8px">${wlEntries()}</div>`)+
 card('Recent changes',`<div class="list">${d.log.map(l=>`<div class="row wrap small"><span class="muted" style="width:90px;flex:none">${ago(Date.parse(l.time))}</span><span class="grow">${esc(l.site)}</span><span class="tag ${l.result==='added'?'ok':''}">${esc(l.result)}</span><span class="muted">${esc(l.by)}</span></div>`).join('')||empty('No changes yet.')}</div>`)+setup;
};
const wlSend=async(path,body)=>{const j=await api('POST','/whitelist/'+path,body);S.whitelist=j.whitelist;return j};
const whitelistActions={
 wlremove(site){confirmBox('Remove this website?',site+' will be blocked on student Chromebooks, unless a wider entry still covers it.','Remove',async()=>{await wlSend('remove',{site});toast('Removed')})}
};
const whitelistForms={
 async wladd(d,f){const j=await wlSend('add',{site:d.site});f.reset();toast(j.result==='added'?'Added. Live in a few minutes.':'Already allowed, nothing to add.')},
 async wlconnect(d){const go=async()=>{await wlSend('connect',{orgUnit:d.orgUnit});toast('Connected. The list was read from Google.')};S.whitelist.ready?confirmBox('Read the list from Google again?','Synapse’s list is replaced with the one set on '+d.orgUnit+'.','Read it',go):await go()}
};
