// Shared data layer: loads Leads, Relationships and the Contact Log from the owner's Google Sheet
// (Apps Script web app) and saves changes back. The sheet URL and key live only inside the locked page.
(function(){
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cfg=()=>window.AGAPE_SHEET||{};
const connected=()=>!!(cfg().url&&cfg().key);
const st={leads:[],people:[],log:[],version:0,loaded:false,error:null,at:null};
const subs=[];
const DATECOLS=['Last sale date','Date mailed','Next follow-up','LOI sent date','Last contact','Date','Created','Updated'];
function norm(r){DATECOLS.forEach(k=>{const v=r[k];if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v))r[k]=v.slice(0,10)});return r}
function pad(n){return String(n).padStart(2,'0')}
function today(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function addDays(base,n){const p=String(base||today()).split('-').map(Number);const d=new Date(p[0],p[1]-1,p[2]+n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function fmtDate(s){if(!s)return '';const p=String(s).split('-').map(Number);if(p.length<3||!p[0])return String(s);return new Date(p[0],p[1]-1,p[2]).toLocaleDateString('en-US',{month:'short',day:'numeric',year:p[0]===new Date().getFullYear()?undefined:'numeric'})}
function dueState(date){if(!date)return '';const t=today();return date<t?'overdue':date===t?'today':'later'}
function dueChip(date,prefix){const s=dueState(date);if(!s)return '';const lbl=s==='overdue'?'Overdue · '+fmtDate(date):s==='today'?'Follow up today':(prefix||'Follow up')+' '+fmtDate(date);return '<span class="due due-'+s+'">'+esc(lbl)+'</span>'}
const OPEN_OUTREACH=o=>!['Closed','Dead'].includes(o);
function leadDue(r){return ['Pursue','Maybe'].includes(String(r.Status||'').trim())&&OPEN_OUTREACH(r.Outreach)&&r['Next follow-up']&&r['Next follow-up']<=today()}
function personDue(p){return p.Stage!=='Dead'&&p['Next follow-up']&&p['Next follow-up']<=today()}
function badges(){if(!window.setNavBadge)return;window.setNavBadge('nbLeads',st.leads.filter(leadDue).length);window.setNavBadge('nbRel',st.people.filter(personDue).length)}
function emit(){badges();subs.forEach(f=>{try{f(st)}catch(e){console.error(e)}})}

let inflight=null;
function load(){
  if(!connected())return Promise.resolve(st);
  if(inflight)return inflight;
  st.error=null;emit();
  inflight=(async()=>{
    try{
      const u=cfg().url+(cfg().url.includes('?')?'&':'?')+'key='+encodeURIComponent(cfg().key)+'&t='+Date.now();
      const d=await (await fetch(u)).json();
      if(!d.ok)throw new Error(d.error||'Sheet error');
      st.leads=(d.leads||d.rows||[]).map(norm);st.people=(d.people||[]).map(norm);st.log=(d.log||[]).map(norm);
      st.version=d.version||1;st.loaded=true;st.at=new Date();
    }catch(e){st.error=String(e.message||e)}
    inflight=null;emit();return st;
  })();
  return inflight;
}
async function post(action,payload){
  const r=await fetch(cfg().url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({key:cfg().key,action},payload))});
  const d=await r.json();if(!d.ok)throw new Error(d.error||'Save failed');return d;
}
// Optimistic save of fields on a lead or person; rolls back on failure.
async function saveFields(kind,id,fields){
  const list=kind==='lead'?st.leads:st.people,key=kind==='lead'?'Parcel ID':'ID';
  const row=list.find(r=>String(r[key])===String(id));if(!row)throw new Error('Not found');
  const before={};Object.keys(fields).forEach(k=>{before[k]=row[k];row[k]=fields[k]});emit();
  try{await post(kind==='lead'?'updateLead':'savePerson',{id:String(id),fields});return true}
  catch(e){Object.assign(row,before);emit();throw e}
}
function syncText(){
  if(!connected())return ['','Not connected'];
  if(st.error)return ['err','Could not reach the Google Sheet. Tap Refresh to try again.'];
  if(!st.loaded)return ['busy','Loading from Google Sheet…'];
  if(st.version<2)return ['err','Update the script in your Google Sheet to save outreach and relationships'];
  return ['ok','Synced with Google Sheet · '+st.at.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})];
}
function setSync(el,state,text){if(!el)return;el.className='sync '+(state||'');el.querySelector('span').textContent=text}
function showSync(el){const [s,t]=syncText();setSync(el,s,t)}

// ---- modal ----
function openModal(title,bodyHtml,opts){
  opts=opts||{};
  const wrap=document.createElement('div');wrap.className='ag-modal';
  wrap.innerHTML='<div class="ag-modal-box" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="ag-modal-head"><h2>'+esc(title)+'</h2><button type="button" class="ag-x" aria-label="Close">×</button></div><div class="ag-modal-body">'+bodyHtml+'</div></div>';
  document.body.appendChild(wrap);document.body.style.overflow='hidden';
  const close=()=>{wrap.remove();document.body.style.overflow='';document.removeEventListener('keydown',onKey);opts.onClose&&opts.onClose()};
  const onKey=e=>{if(e.key==='Escape')close()};
  document.addEventListener('keydown',onKey);
  wrap.addEventListener('click',e=>{if(e.target===wrap||e.target.closest('.ag-x'))close()});
  setTimeout(()=>{const f=wrap.querySelector('input,select,textarea');f&&f.focus()},30);
  return {el:wrap.querySelector('.ag-modal-body'),close};
}

// ---- contact log ----
const LOG_TYPES={lead:['LOI sent','Follow-up email','Call','Text','Reply received','Meeting','Other'],person:['Call','Email','Text','Meeting','Other']};
const AN_MARK='\u27E6ANALYSIS\u27E7';
function parseAnalysis(l){const i=String(l.Note||'').indexOf(AN_MARK);if(i<0)return null;try{const d=JSON.parse(String(l.Note).slice(i+AN_MARK.length));d.entry=l;d.summary=String(l.Note).slice(0,i).trim();return d}catch(e){return null}}
function analysesFor(kind,id){return st.log.filter(l=>l.Type==='Analysis'&&l.For===kind&&String(l['Ref ID'])===String(id)).sort((a,b)=>String(b.Date).localeCompare(String(a.Date))||String(b.Created).localeCompare(String(a.Created))).map(parseAnalysis).filter(Boolean)}
function logFor(kind,id){return st.log.filter(l=>l.Type!=='Analysis'&&l.For===kind&&String(l['Ref ID'])===String(id)).sort((a,b)=>String(b.Date).localeCompare(String(a.Date))||String(b.Created).localeCompare(String(a.Created)))}
function logHtml(kind,id){
  const items=logFor(kind,id);
  return '<div class="clog"><form class="clog-add"><input type="date" name="d" value="'+today()+'" aria-label="Date"><select name="t" aria-label="Type">'+LOG_TYPES[kind].map(t=>'<option>'+t+'</option>').join('')+'</select><input type="text" name="n" placeholder="Short note" aria-label="Note" maxlength="300"><button class="btn" type="submit">Log it</button></form>'+
    '<div class="clog-msg" aria-live="polite"></div>'+
    (items.length?'<ul class="clog-list">'+items.map(l=>'<li><span class="clog-d">'+esc(fmtDate(l.Date))+'</span><span class="clog-t">'+esc(l.Type)+'</span><span class="clog-n">'+esc(l.Note)+'</span><button type="button" class="clog-del" data-log="'+esc(l.ID)+'" aria-label="Delete entry" title="Delete entry">×</button></li>').join('')+'</ul>':'<p class="clog-empty">No contact logged yet.</p>')+'</div>';
}
// Wires a rendered logHtml() block. onAdded(entry) runs after a touch is saved.
function wireLog(root,kind,id,onAdded){
  const form=root.querySelector('.clog-add');if(!form)return;
  const msg=root.querySelector('.clog-msg');
  form.addEventListener('submit',async e=>{
    e.preventDefault();const f=new FormData(form);
    const entry={Date:f.get('d')||today(),For:kind,'Ref ID':String(id),Type:f.get('t'),Note:String(f.get('n')||'').trim()};
    msg.textContent='Saving…';form.querySelector('button').disabled=true;
    try{const d=await post('addLog',{fields:entry});entry.ID=d.id;entry.Created=new Date().toISOString();st.log.push(entry);root.innerHTML=logHtml(kind,id);wireLog(root,kind,id,onAdded);onAdded&&onAdded(entry);emit()}
    catch(err){msg.textContent='Not saved. Check your connection and try again.';form.querySelector('button').disabled=false}
  });
  root.querySelectorAll('.clog-del').forEach(b=>b.addEventListener('click',async()=>{
    if(!confirm('Delete this log entry?'))return;
    const lid=b.dataset.log;
    try{await post('deleteLog',{id:lid});st.log=st.log.filter(l=>String(l.ID)!==String(lid));root.innerHTML=logHtml(kind,id);wireLog(root,kind,id,onAdded);emit()}catch(err){msg.textContent='Could not delete. Try again.'}
  }));
}

window.AG={AN_MARK,analysesFor,st,load,post,saveFields,connected,today,addDays,fmtDate,dueState,dueChip,leadDue,personDue,on(fn){subs.push(fn)},emit,esc,showSync,openModal,logHtml,wireLog,logFor};
if(connected())load();
})();
