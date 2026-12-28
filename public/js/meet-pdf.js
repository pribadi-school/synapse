/* The printed meeting report: school letterhead, meeting details, agenda, action table and sign-off. */
function mtReportPdf(r,dates,pics={}){
 const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),L=18,R=192,W=R-L,RED=[190,22,28],INK=[31,33,51],GREY=[110,113,132],RULE=[216,218,228],TINT=[246,246,249];
 const plain=s=>String(s??'').replace(/[\u2013\u2014]/g,'-').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\u2026/g,'...').normalize('NFKD').replace(/[^\x20-\x7e\n]/g,'');
 let y=0;
 const font=(size,bold,color=INK)=>{doc.setFontSize(size);doc.setFont('helvetica',bold?'bold':'normal');doc.setTextColor(...color)};
 const rule=(at,color=RULE,width=.25)=>{doc.setDrawColor(...color);doc.setLineWidth(width);doc.line(L,at,R,at)};
 const room=h=>{if(y+h>272){doc.addPage();y=20}};
 /* wrapped text; web addresses are clickable */
 const text=(t,{x=L,w=R-x,size=10,bold=false,color=INK,gap=4.8}={})=>{font(size,bold,color);plain(t).split('\n').flatMap(p=>doc.splitTextToSize(p||' ',w)).forEach(line=>{room(gap);font(size,bold,color);doc.text(line,x,y);
  mtUrls(line).forEach(u=>doc.link(x+doc.getTextWidth(line.slice(0,line.indexOf(u))),y-3.4,doc.getTextWidth(u),4.6,{url:mtHref(u)}));y+=gap})};
 const letterhead=()=>{
  const h=17,w=h*SCHOOL_LOGO.w/SCHOOL_LOGO.h;doc.addImage(SCHOOL_LOGO.src,'PNG',L,12,w,h,'logo','FAST');
  font(17,true);doc.text('Meeting Minutes',R,19.5,{align:'right'});font(10.5,false,GREY);doc.text(plain(r.name),R,25.5,{align:'right'});
  rule(33,RED,.9);y=41;
 };
 const section=t=>{room(16);y+=3;font(11.5,true,RED);doc.text(t,L,y);y+=2.2;rule(y);y+=5.5};
 dates.forEach((d,m)=>{
  if(m)doc.addPage();letterhead();
  const s=mtSession(r,d),sd=mtDoc(mtSessionId(r,d))||{},items=mtItems(r,d);
  const who=list=>MD().people.filter(u=>list.includes(sd['att_'+u.id])).map(u=>u.name).join(', ')||'-';
  [['Date',`${fmt(d)} ${d.slice(0,4)}`],['Time',`${s.start} - ${s.end}`],['Venue',s.place||'-'],['Status',s.cancelled?'Cancelled':MT_STATUS[s.status][0]],['Present',who(['present','late'])],['Excused or absent',who(['excused','absent'])]].forEach(([a,b])=>{
   font(9.5,false);const lines=doc.splitTextToSize(plain(b),W-42),h=lines.length*4.6+2.6;room(h);
   doc.setFillColor(...TINT);doc.rect(L,y-4.4,38,h,'F');font(9.5,true,GREY);doc.text(a,L+2.5,y);font(9.5,false);lines.forEach((l,i)=>doc.text(l,L+42,y+i*4.6));y+=h;rule(y-4.4)});
  section('Agenda and discussion');
  if(!items.length)text('No agenda was recorded.',{color:GREY});
  items.forEach((i,n)=>{
   room(16);font(11,true);doc.text(`${n+1}.`,L,y);text(i.title||'Untitled',{x:L+8,size:11,bold:true,gap:5.2});
   if(i.type==='note')text('Announcement',{x:L+8,size:8.5,color:GREY,gap:4.4});
   if(i.desc)text(i.desc,{x:L+8});
   mtImgs(i).forEach(p=>{const m=pics[p.id];if(!m)return text('(Picture not available)',{x:L+8,size:9,color:GREY});
    let w=Math.min(W-8,m.w*.2),h=w*m.h/m.w;if(h>110){h=110;w=h*m.w/m.h}
    room(h+3);doc.addImage(m.data,'JPEG',L+8,y-2,w,h);y+=h+4});
   if(i.type!=='note'&&i.dec){y+=1;room(5);font(10,true);doc.text('Decision',L+8,y);text(i.dec,{x:L+28})}
   y+=4;
  });
  const acts=items.filter(i=>i.type!=='note'&&i.act);
  if(acts.length){
   section('Action items');
   const cols=[[L,9,'No'],[L+9,85,'Action'],[L+94,54,'Person in charge'],[L+148,26,'Due']];
   const head=()=>{doc.setFillColor(...INK);doc.rect(L,y-4.6,W,7,'F');font(9,true,[255,255,255]);cols.forEach(([x,,t])=>doc.text(t,x+2,y));y+=7};
   head();
   acts.forEach((i,n)=>{
    font(9.5,false);const cells=[String(n+1),i.act+(mtDone(i)?' (done)':''),mtNames(mtPics(i))||'-',i.due?fmt(i.due):'-'].map((v,c)=>doc.splitTextToSize(plain(v),cols[c][1]-4)),h=Math.max(...cells.map(c=>c.length))*4.6+2.8;
    if(y+h>272){doc.addPage();y=20;head()}
    font(9.5,false);cells.forEach((c,x)=>c.forEach((l,k)=>doc.text(l,cols[x][0]+2,y+k*4.6)));y+=h;rule(y-4.4);
   });
  }
  room(38);y+=8;
  [['Prepared by',sd.sub],['Reviewed by',s.status==='reviewed'?sd.rev||sd.stamp:'']].forEach(([label,id],n)=>{const x=L+n*96;font(9.5,false,GREY);doc.text(label,x,y);doc.setDrawColor(...INK);doc.setLineWidth(.3);doc.line(x,y+18,x+70,y+18);font(10,true);doc.text(plain(id?mtUser(id).name:''),x,y+23);font(9,false,GREY);if(id)doc.text(plain(mtUser(id).title),x,y+27.5)});
  y+=30;
 });
 const pages=doc.getNumberOfPages();
 for(let p=1;p<=pages;p++){doc.setPage(p);rule(283);font(8,false,GREY);doc.text('Pribadi Depok School'+(r.mgmt?'  |  Confidential: management only':''),L,288);doc.text(`Page ${p} of ${pages}`,R,288,{align:'right'})}
 return doc;
}
