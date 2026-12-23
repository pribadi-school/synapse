/* Expense tracking. Personal to the signed-in person: nothing here is read by management views,
   reports or the assistant. */
const FUNDS={personal:'Personal',school:'School related'};
const MCATS={
 personal:{'Food and drink':'hamburger','Transport':'car','House rent':'house','Utilities':'lightning','Health':'first-aid','Rest and relax':'flower-lotus','Family':'users-three','Other':'dots-three'},
 school:{'Teaching supplies':'books','School events':'calendar-star','School travel':'bus','Student activities':'trophy','Printing':'printer','Other school':'dots-three'}};
const PIE=['#6d4ae0','#d957b8','#21b8d6','#f0668a','#f2a33c','#3fae7a','#5479e8','#9b8cf0'];
const rp=n=>(n<0?'-':'')+'Rp '+Math.round(Math.abs(n)).toLocaleString('id-ID');
const catIcon=(f,c)=>MCATS[f]?.[c]||(c==='Income'?'arrow-down-left':'dots-three');
const wallet=()=>S.money;
const moneyMonth=()=>{const t=today(),d=new Date(Date.UTC(+t.slice(0,4),+t.slice(5,7)-1+(UI.mmonth||0),1));return d.toISOString().slice(0,7)};
const monthName=m=>new Date(m+'-01T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
function summary(tx){
 const out=tx.filter(x=>x.type==='expense'),sum=a=>a.reduce((s,x)=>s+x.amount,0),by={};
 out.forEach(x=>{const k=x.fund+'|'+x.cat;by[k]=(by[k]||0)+x.amount});
 return{spent:sum(out),income:sum(tx.filter(x=>x.type==='income')),cats:Object.entries(by).map(([k,v])=>({fund:k.split('|')[0],cat:k.split('|')[1],v})).sort((a,b)=>b.v-a.v)};
}
const monthTx=(month,fund)=>wallet().tx.filter(x=>x.date.startsWith(month)&&(fund==='all'||x.fund===fund)).sort((a,b)=>b.date.localeCompare(a.date));
function donut(cats,total){
 let at=0;const C=2*Math.PI*70;
 return`<svg viewBox="0 0 180 180" class="donut" role="img" aria-label="Spending by category, ${rp(total)} in total"><circle cx="90" cy="90" r="70" fill="none" stroke="var(--line)" stroke-width="20"/>${cats.map((c,i)=>{const len=c.v/total*C,s=`<circle cx="90" cy="90" r="70" fill="none" stroke="${PIE[i%8]}" stroke-width="20" stroke-dasharray="${Math.max(0,len-2)} ${C-len+2}" stroke-dashoffset="${-at}" transform="rotate(-90 90 90)"><title>${esc(c.cat)}: ${rp(c.v)}</title></circle>`;at+=len;return s}).join('')}<text x="90" y="84" text-anchor="middle" font-size="11" fill="currentColor">Spent</text><text x="90" y="104" text-anchor="middle" font-size="17" font-weight="800" fill="currentColor">${rp(total)}</text></svg>`;
}
function moneyView(){
 const w=wallet(),month=moneyMonth(),fund=UI.fund||'all',tx=monthTx(month,fund),s=summary(tx);
 const budgets=Object.entries(w.budgets).filter(([c])=>fund==='all'||c in MCATS[fund]);
 const spentIn=c=>monthTx(month,'all').filter(x=>x.type==='expense'&&x.cat===c).reduce((a,x)=>a+x.amount,0);
 const limit=budgets.reduce((a,[,v])=>a+v,0);
 return head('Expense Tracking','Your own money records.',`<div class="row wrap"><button class="btn pri" data-act="addtx">${ic('plus')} Add entry</button><button class="btn" data-act="report">${ic('file-text')} Generate report</button></div>`)+
 `<p class="private">${ic('lock-simple',true)}<span><b>Only you can see this.</b> Not colleagues, and not management.</span></p>
 <div class="row wrap between">${tabs('fund',fund,[['all','All funds'],['personal','Personal'],['school','School related']])}<span class="row"><button class="ib" data-act="mmonth" data-id="-1" aria-label="Previous month">${ic('caret-left')}</button><b>${monthName(month)}</b><button class="ib" data-act="mmonth" data-id="1" aria-label="Next month">${ic('caret-right')}</button></span></div>
 <div class="moneyhero"><span>Spent in ${monthName(month)}</span><b>${rp(s.spent)}</b><span>Income ${rp(s.income)} · Balance ${rp(s.income-s.spent)}${limit?' · Budgets '+rp(limit):''}</span></div>
 <div class="cols">
 ${card('Expenses',s.spent?donut(s.cats,s.spent)+`<div class="legend">${s.cats.map((c,i)=>`<span><i style="background:${PIE[i%8]}"></i>${esc(c.cat)} <b>${Math.round(c.v/s.spent*100)}%</b></span>`).join('')}</div>`:empty('No expenses this month.'))}
 ${card('Budgets',budgets.map(([c,v])=>{const used=spentIn(c),over=used>v;return`<div class="budget" data-key="${esc(c)}"><div class="row between"><span class="row">${ic(catIcon(c in MCATS.school?'school':'personal',c),true)}<b>${esc(c)}</b></span><span class="small muted">${rp(v)} a month</span></div><div class="track ${over?'over':''}"><i style="width:${Math.min(100,used/v*100)}%"></i></div><div class="row between small"><span>${rp(used)} spent</span><b class="${over?'bad':'good'}">${over?'Over by '+rp(used-v):'On track, '+rp(v-used)+' left'}</b></div></div>`}).join('')||empty('No budgets for this fund yet.'),`<button class="btn ghost" data-act="budget">Set budget</button>`)}
 </div>
 ${s.cats.length?card('Top categories',`<div class="topcats">${s.cats.slice(0,4).map(c=>`<div data-key="${esc(c.fund+c.cat)}"><div class="arc">${ring(Math.round(c.v/s.spent*100))}</div>${ic(catIcon(c.fund,c.cat),true)}<b class="small">${esc(c.cat)}</b><span class="small muted">${rp(c.v)}</span></div>`).join('')}</div>`):''}
 ${card('Entries',`<div class="list">${tx.map(x=>`<div data-key="${x.id}"><span class="txicon">${ic(catIcon(x.fund,x.cat),true)}</span><span class="grow"><b>${esc(x.note||x.cat)}</b><br><span class="small muted">${esc(x.cat)}, ${FUNDS[x.fund]}, ${fmt(x.date)}</span></span><b class="${x.type==='income'?'good':'bad'}">${x.type==='income'?'+':'−'} ${rp(x.amount)}</b><button class="ib" data-act="deltx" data-id="${x.id}" aria-label="Delete entry">${ic('trash')}</button></div>`).join('')||empty('Nothing recorded for this month.')}</div>`)}`;
}
function moneyModal(m){
 if(m.type==='tx'){const fund=UI.txfund||'personal';
  return{title:'Add entry',body:`<form class="stack" data-form="tx"><div class="two"><label class="f">Fund<select id="tx-f" name="fund" data-change="txfund" data-v="${fund}">${opt(Object.entries(FUNDS),fund)}</select></label><label class="f">Type<select id="tx-t" name="type" data-v="expense">${opt([['expense','Expense'],['income','Money received']],'expense')}</select></label></div><label class="f">Category (for expenses)<select id="tx-c" name="cat" data-key="cat-${fund}" data-v="${Object.keys(MCATS[fund])[0]}">${opt(Object.keys(MCATS[fund]).map(c=>[c,c]),Object.keys(MCATS[fund])[0])}</select></label><div class="two"><label class="f">Amount (Rp)<input id="tx-a" name="amount" type="number" min="1" max="10000000000" step="1" inputmode="numeric" required></label><label class="f">Date<input id="tx-d" name="date" type="date" value="${today()}" required></label></div><label class="f">Note<input id="tx-n" name="note" maxlength="80"></label><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="closem">Cancel</button><button class="btn pri">Save</button></div></form>`}}
 if(m.type==='budget'){const list=Object.entries(MCATS).flatMap(([f,c])=>Object.keys(c).map(n=>[n,`${n} (${FUNDS[f]})`]));
  return{title:'Monthly budget',body:`<form class="stack" data-form="budget"><label class="f">Category<select id="bg-c" name="cat" data-v="Food and drink">${opt(list,'Food and drink')}</select></label><label class="f">Limit per month (Rp), 0 removes it<input id="bg-a" name="amount" type="number" min="0" step="1" required></label><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="closem">Cancel</button><button class="btn pri">Save</button></div></form>`}}
 const r=reportData();
 return{title:'Report',body:`<div class="stack"><label class="f">Period<select id="rp-p" data-change="rperiod" data-v="${r.period}">${opt([['month',monthName(moneyMonth())],...TT().terms.map(t=>[t.id,t.name]),['all','Everything']],r.period)}</select></label><p class="small muted">Fund: ${r.fundName}</p>
 <table class="report"><tr><th>Category</th><th>Fund</th><th>Amount</th></tr>${r.s.cats.map(c=>`<tr><td>${esc(c.cat)}</td><td>${FUNDS[c.fund]}</td><td>${rp(c.v)}</td></tr>`).join('')}<tr><th colspan="2">Total spent</th><th>${rp(r.s.spent)}</th></tr><tr><td colspan="2">Money received</td><td>${rp(r.s.income)}</td></tr><tr><th colspan="2">Balance</th><th>${rp(r.s.income-r.s.spent)}</th></tr></table>
 <div class="row wrap" style="justify-content:flex-end"><button class="btn" data-act="rcsv">${ic('file-csv')} Excel (CSV)</button><button class="btn pri" data-act="rpdf">${ic('printer')} Print or save as PDF</button></div></div>`};
}
function reportData(){
 const period=UI.rperiod||'month',fund=UI.fund||'all',t=TT().terms.find(x=>x.id===period);
 const tx=wallet().tx.filter(x=>(fund==='all'||x.fund===fund)&&(period==='all'||(t?x.date>=t.from&&x.date<=t.to:x.date.startsWith(moneyMonth())))).sort((a,b)=>a.date.localeCompare(b.date));
 return{period,tx,s:summary(tx),label:t?t.name:period==='all'?'All records':monthName(moneyMonth()),fundName:fund==='all'?'All funds':FUNDS[fund]};
}
const moneyActions={
 fund(id){UI.fund=id},mmonth(n){UI.mmonth=(UI.mmonth||0)+ +n},
 addtx(){UI.txfund=UI.fund==='school'?'school':'personal';UI.modal={type:'tx'}},budget(){UI.modal={type:'budget'}},report(){UI.rperiod='month';UI.modal={type:'report'}},
 deltx(id){confirmBox('Delete this entry?','This cannot be undone.','Delete',()=>sync('DELETE','/money/entries/'+id))},
 rcsv(){const r=reportData(),q=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
  saveFile(`expenses-${r.label.replace(/\s+/g,'-')}.csv`,'\ufeff'+[['date','type','fund','category','note','amount_rp'],...r.tx.map(x=>[x.date,x.type,FUNDS[x.fund],x.cat,x.note,x.amount])].map(a=>a.map(q).join(',')).join('\r\n'))},
 rpdf(){window.print()}
};
const moneyForms={
 async tx(d){const amount=Math.round(+d.amount);if(!(amount>0))return toast('Enter an amount above zero');
  await sync('POST','/money/entries',{...d,amount});UI.mmonth=(+d.date.slice(0,4)-+today().slice(0,4))*12+(+d.date.slice(5,7)-+today().slice(5,7));UI.modal=null;toast('Saved')},
 async budget(d){const v=Math.round(+d.amount);await sync('PUT','/money/budget',{cat:d.cat,amount:v});UI.modal=null;toast(v>0?'Budget saved':'Budget removed')}
};
V.money=moneyView;
