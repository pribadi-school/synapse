/* Feedback & Suggestions: a star rating everyone can change at any time, and a friendly box for advice. */
const FB_KINDS={advice:'Advice',feature:'New feature',problem:'Problem',other:'Other'};
const FB_WORDS=['Tap a star to rate','Not good yet','Could be better','It’s okay','Good','Love it!'];
const FB_MAX=5*1024*1024;

V.feedback=()=>{
 const f=S.feedback,hi=esc(first(me()));
 const title=head('Feedback & Suggestions',`Hi ${hi}, your ideas make Synapse better for everyone.`);
 if(!f)return title+(S.failed?.feedback?card('Could not load',`<p class="muted">${esc(S.failed.feedback)}</p><button class="btn" data-act="reload" data-id="feedback">Try again</button>`):card('One moment','<p class="muted">Loading…</p>'));
 const stars=`<div class="stars" role="group" aria-label="Your rating">${[1,2,3,4,5].map(n=>`<button class="${n<=f.stars?'on':''}" data-act="rate" data-id="${n}" aria-label="${n} of 5 stars" aria-pressed="${n===f.stars}"><span aria-hidden="true">★</span></button>`).join('')}</div>`;
 const form=`<form data-form="feedback" class="stack">
  <label class="f">What is it about?<select name="kind">${Object.entries(FB_KINDS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
  <label class="f">Your message<textarea name="text" rows="5" maxlength="4000" required placeholder="Anything that would make your work easier. Feel free!"></textarea></label>
  <label class="f">Attachment (optional, up to 5 MB)<input type="file" name="file"></label>
  <label class="row"><input type="checkbox" name="anonymous"> Send anonymously</label>
  <p class="small muted">Goes to the Synapse administrators, with your name unless you tick the box. We read every one.</p>
  <button class="btn pri">${ic('paper-plane-tilt')} Send</button></form>`;
 const entry=e=>`<div class="fbitem" data-key="fb-${e.id}"><div class="row between wrap"><span class="tag">${FB_KINDS[e.kind]||'Other'}</span><span class="small muted">${e.name?esc(e.name)+' · ':e.anonymous?'Sent anonymously · ':''}${ago(e.at)}</span></div>
  <p>${esc(e.text)}</p>${e.file?`<a class="small" href="/api/feedback/${encodeURIComponent(e.id)}/file" download>${ic('paperclip')} ${esc(e.file)}</a>`:''}</div>`;
 const list=f.entries.length?card(me().admin?'All messages':'What you have sent',f.entries.map(entry).join('')):'';
 return title+
  card('How do you like Synapse?',`<div class="stack" style="align-items:center;text-align:center">${stars}<b>${FB_WORDS[f.stars]}</b><p class="small muted">${f.stars?'Thank you! You can change your rating at any time.':'One rating each, and you can change it later.'}</p></div>`)+
  card('Tell us your idea',form)+
  (f.rating?card('Ratings so far',f.rating.count?`<p><b style="font-size:28px">${f.rating.average.toFixed(1)}</b> <span class="muted">out of 5, from ${f.rating.count} ${f.rating.count===1?'person':'people'}</span></p>`:'<p class="muted">No ratings yet.</p>'):'')+
  list;
};

const feedbackForms={
 async feedback(d,form){
  const file=d.file&&d.file.size?d.file:null;
  if(file&&file.size>FB_MAX)return toast('That file is larger than 5 MB. Please choose a smaller one.');
  const j=await api('POST','/feedback',{kind:d.kind,text:d.text,anonymous:!!d.anonymous});S.feedback=j.feedback;form.reset();
  if(file){
   try{Object.assign(S,await api('POST',`/feedback/${j.id}/file?name=${encodeURIComponent(file.name)}`,undefined,{body:file,headers:{'X-Synapse':'1','Content-Type':'application/octet-stream'}}))}
   catch(e){return toast('Your message was sent, but the attachment was not: '+e.message)}
  }
  toast('Thank you! Your idea has been sent. 🙏');
 },
};
