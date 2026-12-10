// Leads: reads and saves the lead list in the owner's Google Sheet (via its Apps Script web app).
// The sheet URL and key are set inside the locked page (window.AGAPE_SHEET); nothing private is in this file.
(function(){
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>n===''||n==null||isNaN(n)||Number(n)===0?'—':'$'+Math.round(Number(n)).toLocaleString('en-US');
const title=s=>String(s||'').toLowerCase().replace(/\b([a-z])/g,c=>c.toUpperCase()).replace(/\b(Nc|Llc|Lp|Inc|Ii|Iii|Iv|Ne|Nw|Se|Sw|Po|Usa|Ste)\b/g,w=>w.toUpperCase());
const STATUSES=['Pursue','Maybe','Pass'];
const COLORS={'Not reviewed':'var(--muted)',Pursue:'var(--good)',Maybe:'var(--gold)',Pass:'var(--crit)'};
const FIELDS=[['Contact name','text'],['Date mailed','date'],['Response','text'],['Next follow-up','date']];
let pendingZip=null,rows=[],started=false,open=new Set(),pipeFilter='all',lastSync=null;

const cfg=()=>window.AGAPE_SHEET||{};
const connected=()=>!!(cfg().url&&cfg().key);
const statusOf=r=>STATUSES.includes(String(r.Status||'').trim())?String(r.Status).trim():'Not reviewed';
function street(a){return title(String(a||'').replace(/\s+CHARLOTTE\s+NC\s*$/i,'').replace(/\s{2,}/g,' ').trim())}
function yearsHeld(r){const d=r['Last sale date'];if(!d)return null;const t=Date.parse(d);return isNaN(t)?null:(Date.now()-t)/31557600000}

function setSync(state,text){const el=$('lSync');el.className='sync '+(state||'');el.querySelector('span').textContent=text}

async function load(){
  if(!connected()){render();return}
  setSync('busy','Loading from Google Sheet…');
  try{
    const u=cfg().url+(cfg().url.includes('?')?'&':'?')+'key='+encodeURIComponent(cfg().key)+'&t='+Date.now();
    const r=await fetch(u);const d=await r.json();
    if(!d.ok)throw new Error(d.error||'Sheet error');
    rows=d.rows;lastSync=new Date();
    rows.forEach(r=>['Last sale date','Date mailed','Next follow-up'].forEach(k=>{const v=r[k];if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v))r[k]=v.slice(0,10)}));
    setSync('ok','Synced with Google Sheet · '+lastSync.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
  }catch(e){setSync('err','Could not reach the Google Sheet. Tap Refresh to try again.')}
  render();
}

async function save(id,fields,el){
  const row=rows.find(r=>String(r['Parcel ID'])===String(id));if(!row)return;
  const before={};Object.keys(fields).forEach(k=>{before[k]=row[k];row[k]=fields[k]});
  row.Updated=new Date().toISOString();
  if(el)el.textContent='Saving…';
  setSync('busy','Saving…');
  try{
    const r=await fetch(cfg().url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({key:cfg().key,id:String(id),fields})});
    const d=await r.json();if(!d.ok)throw new Error(d.error||'Save failed');
    if(el)el.textContent='Saved to Google Sheet';
    setSync('ok','Saved · '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
  }catch(e){
    Object.assign(row,before);
    if(el)el.textContent='Not saved. Check your connection and try again.';
    setSync('err','Last change was not saved');
  }
  renderPipe();
}

function filtered(){
  const q=$('lQ').value.trim().toLowerCase(),z=$('lZip').value,u=$('lUnits').value,sort=$('lSort').value;
  let list=rows.filter(r=>{
    if(pipeFilter!=='all'&&statusOf(r)!==pipeFilter)return false;
    if(z&&String(r.ZIP)!==z)return false;
    if(u&&String(r.Units)!==u)return false;
    if(q&&!(String(r.Address)+' '+r.Owner+' '+(r['Second owner']||'')+' '+r['Parcel ID']).toLowerCase().includes(q))return false;
    return true;
  });
  const by={score:(a,b)=>(b.Score||0)-(a.Score||0)||(b['Assessed value']||0)-(a['Assessed value']||0),
    value:(a,b)=>(a['Assessed value']||0)-(b['Assessed value']||0),
    held:(a,b)=>(yearsHeld(b)||0)-(yearsHeld(a)||0),
    followup:(a,b)=>String(a['Next follow-up']||'9999').localeCompare(String(b['Next follow-up']||'9999')),
    updated:(a,b)=>String(b.Updated||'').localeCompare(String(a.Updated||''))};
  return list.sort(by[sort]||by.score);
}

function renderPipe(){
  const c={'all':rows.length,'Not reviewed':0,Pursue:0,Maybe:0,Pass:0};rows.forEach(r=>c[statusOf(r)]++);
  $('lPipe').innerHTML=[['all','All leads'],['Not reviewed','Not reviewed'],['Pursue','Pursue'],['Maybe','Maybe'],['Pass','Pass']].map(([k,l])=>
    '<button type="button" data-p="'+k+'" class="'+(pipeFilter===k?'on':'')+'" aria-pressed="'+(pipeFilter===k)+'">'+(k==='all'?'':'<span class="dot" style="background:'+COLORS[k]+'"></span>')+l+' <b>'+c[k]+'</b></button>').join('');
}

function card(r){
  const id=String(r['Parcel ID']),st=statusOf(r),isOpen=open.has(id);
  const tags=[];
  if(String(r['Owner mails elsewhere']).toLowerCase()==='yes')tags.push('<span class="pill info">Absentee owner</span>');
  if(String(r['Owned 10+ yrs']).toLowerCase()==='yes')tags.push('<span class="pill good">Owned 10+ yrs</span>');
  const n=Number(r['Parcels, same owner + mail'])||0;if(n>=2)tags.push('<span class="pill warn">Owner has '+n+' parcels</span>');
  if(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='yes')tags.push('<span class="pill bad">Unpaid taxes</span>');
  if(r.Tier&&r.Tier!=='Core')tags.push('<span class="pill warn">'+esc(r.Tier)+'</span>');
  if(/verify/i.test(String(r['ZIP confidence'])))tags.push('<span class="pill warn">ZIP: verify</span>');
  const owner=[r.Owner,r['Second owner']].filter(Boolean).map(title).join(' & ');
  const mail=[r['Mailing address'],r['Mailing city']].filter(Boolean).map(title).join(', ')+(r['Mail state']?', '+r['Mail state']+' '+(r['Mail ZIP']||''):'');
  const yh=yearsHeld(r);
  return '<article class="lead st-'+st.toLowerCase().replace(' ','-')+'" data-id="'+esc(id)+'">'+
    '<div class="lead-top" data-toggle="1" aria-expanded="'+isOpen+'"><div class="score s'+esc(r.Score)+'" title="Score from your lead list">'+esc(r.Score)+'</div>'+
    '<div><h3>'+esc(street(r.Address))+'</h3><div class="meta">'+esc(r.ZIP)+' · '+esc(r.Units)+' units · built '+esc(r['Year built'])+' · assessed '+money(r['Assessed value'])+'</div>'+
    '<div class="meta">'+esc(owner)+'</div><div class="ltags">'+tags.join('')+(st!=='Not reviewed'?'':'<span class="pill" style="background:var(--accent-soft);color:var(--muted)">Not reviewed</span>')+'</div></div>'+
    '<div class="stbtns" role="group" aria-label="Your decision">'+STATUSES.map(s=>'<button type="button" data-s="'+s+'" class="'+(st===s?'on':'')+'" aria-pressed="'+(st===s)+'">'+s+'</button>').join('')+'</div></div>'+
    (isOpen?'<div class="lead-body">'+
      '<div><h4>Owner</h4><dl><dt>Owner</dt><dd>'+esc(owner||'—')+'</dd><dt>Mailing address</dt><dd>'+esc(mail||'—')+'</dd><dt>Owner mails elsewhere</dt><dd>'+esc(r['Owner mails elsewhere']||'—')+'</dd><dt>Parcels, same owner</dt><dd>'+esc(r['Parcels, same owner + mail']||'—')+'</dd></dl>'+
      '<h4 style="margin-top:12px">Property</h4><dl><dt>Building type</dt><dd>'+esc(title(r['Building type'])||'—')+'</dd><dt>Last sale</dt><dd>'+esc(r['Last sale date']||'—')+' · '+money(r['Last sale price'])+'</dd><dt>Years since sale</dt><dd>'+(yh!=null?Math.floor(yh):'—')+'</dd><dt>Parcel ID</dt><dd>'+esc(id)+'</dd>'+(r['Check this']?'<dt>Check this</dt><dd>'+esc(r['Check this'])+'</dd>':'')+'</dl></div>'+
      '<div class="lf"><h4>Your follow-up</h4>'+FIELDS.map(([f,t])=>'<label>'+f+'<input type="'+t+'" data-f="'+esc(f)+'" value="'+esc(r[f]||'')+'"></label>').join('')+
      '<label>Unpaid taxes (after checking county)<select data-f="Unpaid taxes? (Yes)" style="font:inherit;font-size:14px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink)"><option value=""'+(r['Unpaid taxes? (Yes)']?'':' selected')+'>Not checked</option><option value="Yes"'+(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='yes'?' selected':'')+'>Yes</option><option value="No"'+(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='no'?' selected':'')+'>No</option></select></label>'+
      '<label>Notes<textarea data-f="Notes">'+esc(r.Notes||'')+'</textarea></label>'+
      '<div class="lbtn"><button class="btn" type="button" data-act="analyze">Analyze deal</button><button class="btn" type="button" data-act="map">View on GIS map</button></div><div class="lsave" aria-live="polite"></div></div>'+
    '</div>':'')+
  '</article>';
}

function render(){
  if(!connected()){
    $('lPipe').innerHTML='';
    $('lList').innerHTML='<div class="lempty"><b>Connect your Google Sheet</b>Your lead list lives in your own Google Sheet so your decisions sync on every device. Once the sheet is set up, its link goes here and all 83 leads appear.</div>';
    setSync('','Not connected');return;
  }
  renderPipe();
  const list=filtered();
  $('lList').innerHTML=list.length?list.map(card).join(''):'<div class="lempty"><b>No leads match</b>Change the filters above.</div>';
}

function fillZip(){
  const zs=[...new Set(rows.map(r=>String(r.ZIP)))].sort();
  const cur=pendingZip!=null?pendingZip:$('lZip').value;pendingZip=null;
  $('lZip').innerHTML='<option value="">All ZIPs</option>'+zs.map(z=>'<option value="'+z+'">'+z+'</option>').join('');
  $('lZip').value=zs.includes(cur)?cur:'';render();
}

function analyze(r){
  S.address=street(r.Address);if(typeof $('addr')!=='undefined'&&$('addr'))$('addr').value=S.address;
  const z=Number(r.ZIP);if(window.Z&&Z[z]||typeof Z!=='undefined'&&Z[z]){S.zip=z;$('zipSel').value=z}
  const u=Number(r.Units);if(u>=1&&u<=4)S.units=u;
  if(r['Year built']){S.year=String(r['Year built']);$('yr').value=S.year}
  buildControls();window.render();
  history.pushState(null,'','#analysis');showView('analysis');window.scrollTo({top:0,behavior:'smooth'});
}

function wire(){
  $('lRefresh').addEventListener('click',()=>load().then(fillZip));
  ['lQ','lZip','lUnits','lSort'].forEach(i=>$(i).addEventListener('input',render));
  $('lPipe').addEventListener('click',e=>{const b=e.target.closest('button[data-p]');if(!b)return;pipeFilter=b.dataset.p;render()});
  $('lList').addEventListener('click',e=>{
    const art=e.target.closest('.lead');if(!art)return;const id=art.dataset.id,r=rows.find(x=>String(x['Parcel ID'])===id);
    const sb=e.target.closest('.stbtns button');
    if(sb){const s=sb.dataset.s;const next=statusOf(r)===s?'':s;save(id,{Status:next},art.querySelector('.lsave'));render();return}
    const act=e.target.closest('[data-act]');
    if(act){if(act.dataset.act==='analyze')analyze(r);else{history.pushState(null,'','#gis');showView('gis');if(window.gisSelect)window.gisSelect(id)}return}
    if(e.target.closest('[data-toggle]')&&!e.target.closest('button')){open.has(id)?open.delete(id):open.add(id);render()}
  });
  $('lList').addEventListener('change',e=>{
    const f=e.target.dataset&&e.target.dataset.f;if(!f)return;const art=e.target.closest('.lead');
    save(art.dataset.id,{[f]:e.target.value},art.querySelector('.lsave'));
  });
  $('lExport').addEventListener('click',()=>{
    if(!rows.length)return;
    const cols=Object.keys(rows[0]);
    const csv=[cols].concat(rows.map(r=>cols.map(c=>r[c]))).map(line=>line.map(v=>{v=v==null?'':String(v);if(/^[=+\-@]/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv'}));a.download='Agape_Leads_'+new Date().toISOString().slice(0,10)+'.csv';a.click();
  });
}

window.initLeads=function(){if(started)return;started=true;wire();render();load().then(fillZip)};
window.leadsFilterZip=function(z){pipeFilter='all';z=String(z);if(!started)window.initLeads();if(rows.length){fillZip();$('lZip').value=z;render()}else pendingZip=z};
if(!$('view-leads').hidden)window.initLeads();
})();
