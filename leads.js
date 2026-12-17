// Leads: property-owner leads with your Pursue / Maybe / Pass decision and outreach tracking.
// Data comes from AG (data.js), which syncs with the owner's Google Sheet. Nothing private is in this file.
(function(){
const $=id=>document.getElementById(id);
const esc=v=>AG.esc(v);
const money=n=>n===''||n==null||isNaN(n)||Number(n)===0?'—':'$'+Math.round(Number(n)).toLocaleString('en-US');
const title=s=>String(s||'').toLowerCase().replace(/\b([a-z])/g,c=>c.toUpperCase()).replace(/\b(Nc|Llc|Lp|Inc|Ii|Iii|Iv|Ne|Nw|Se|Sw|Po|Usa|Ste)\b/g,w=>w.toUpperCase());
const DECISIONS=['Pursue','Maybe','Pass'];
const DCOLORS={'Not reviewed':'var(--muted)',Pursue:'var(--good)',Maybe:'var(--gold)',Pass:'var(--crit)'};
const OUTREACH=['Not contacted','LOI sent','Following up','In conversation','Under contract','Closed','Dead'];
const OCLS={'Not contacted':'','LOI sent':'info','Following up':'info','In conversation':'good','Under contract':'good','Closed':'good','Dead':'bad'};
let pendingZip=null,started=false,open=new Set(),pipeFilter='all',stripFilter='',suggest={},dirty=false,msgs={};
const rows=()=>AG.st.leads;
const decisionOf=r=>DECISIONS.includes(String(r.Status||'').trim())?String(r.Status).trim():'Not reviewed';
const outreachOf=r=>OUTREACH.includes(r.Outreach)?r.Outreach:'Not contacted';
const inPlay=r=>['Pursue','Maybe'].includes(decisionOf(r));
const v2=()=>AG.st.version>=2;
// Outreach and the contact log stay visible once a lead has been worked, including after it is passed.
const showOut=r=>inPlay(r)||decisionOf(r)==='Pass'||(r.Outreach&&r.Outreach!=='Not contacted')||!!r['LOI sent date']||AG.logFor('lead',String(r['Parcel ID'])).length>0;
const oRank=o=>OUTREACH.indexOf(o);
function street(a){return title(String(a||'').replace(/\s+CHARLOTTE\s+NC\s*$/i,'').replace(/\s{2,}/g,' ').trim())}
function yearsHeld(r){const d=r['Last sale date'];if(!d)return null;const t=Date.parse(d);return isNaN(t)?null:(Date.now()-t)/31557600000}
const byId=id=>rows().find(r=>String(r['Parcel ID'])===String(id));
const person=id=>id?AG.st.people.find(p=>String(p.ID)===String(id)):null;

async function save(id,fields){
  msgs[id]='Saving…';paintMsg(id);
  try{await AG.saveFields('lead',id,fields);msgs[id]='Saved to Google Sheet'}
  catch(e){msgs[id]='Not saved. Check your connection and try again.'}
  paintMsg(id);
}
function paintMsg(id){const el=document.querySelector('.lead[data-id="'+CSS.escape(String(id))+'"] .lsave');if(el)el.textContent=msgs[id]||''}

function stripCounts(){
  const L=rows(),t=AG.today();
  return {
    loi:L.filter(r=>r['LOI sent date']||oRank(outreachOf(r))>=1&&outreachOf(r)!=='Dead').length,
    talk:L.filter(r=>outreachOf(r)==='In conversation').length,
    contract:L.filter(r=>outreachOf(r)==='Under contract').length,
    due:L.filter(AG.leadDue).length,
    overdue:L.filter(r=>AG.leadDue(r)&&r['Next follow-up']<t).length
  };
}
function renderStrip(){
  const c=stripCounts();
  const box=(k,label,n,sub)=>'<button type="button" class="ostat'+(stripFilter===k?' on':'')+(k==='due'&&c.overdue?' alert':'')+'" data-strip="'+k+'" aria-pressed="'+(stripFilter===k)+'"><span class="k">'+label+'</span><span class="v">'+n+'</span><span class="n">'+sub+'</span></button>';
  $('lStrip').innerHTML=box('loi','LOIs sent',c.loi,'leads with an LOI out')+box('talk','In conversation',c.talk,'talking now')+box('contract','Under contract',c.contract,'')+box('due','Follow-ups due',c.due,c.overdue?c.overdue+' overdue':'today');
}

function filtered(){
  const q=$('lQ').value.trim().toLowerCase(),z=$('lZip').value,u=$('lUnits').value,o=$('lOut').value,sort=$('lSort').value;
  let list=rows().filter(r=>{
    if(pipeFilter!=='all'&&decisionOf(r)!==pipeFilter)return false;
    if(stripFilter==='loi'&&!(r['LOI sent date']||oRank(outreachOf(r))>=1&&outreachOf(r)!=='Dead'))return false;
    if(stripFilter==='talk'&&outreachOf(r)!=='In conversation')return false;
    if(stripFilter==='contract'&&outreachOf(r)!=='Under contract')return false;
    if(stripFilter==='due'&&!AG.leadDue(r))return false;
    if(z&&String(r.ZIP)!==z)return false;
    if(u&&String(r.Units)!==u)return false;
    if(o&&outreachOf(r)!==o)return false;
    if(q){const ag=person(r['Agent ID']);if(!(String(r.Address)+' '+r.Owner+' '+(r['Second owner']||'')+' '+r['Parcel ID']+' '+(ag?ag.Name:'')).toLowerCase().includes(q))return false}
    return true;
  });
  const fu=r=>inPlay(r)&&!['Closed','Dead'].includes(outreachOf(r))&&r['Next follow-up']?r['Next follow-up']:'9999';
  const by={followup:(a,b)=>fu(a).localeCompare(fu(b))||(b.Score||0)-(a.Score||0),
    score:(a,b)=>(b.Score||0)-(a.Score||0)||(b['Assessed value']||0)-(a['Assessed value']||0),
    outreach:(a,b)=>oRank(outreachOf(b))-oRank(outreachOf(a))||fu(a).localeCompare(fu(b)),
    value:(a,b)=>(a['Assessed value']||0)-(b['Assessed value']||0),
    held:(a,b)=>(yearsHeld(b)||0)-(yearsHeld(a)||0),
    updated:(a,b)=>String(b.Updated||'').localeCompare(String(a.Updated||''))};
  return list.sort(by[sort]||by.followup);
}

function renderPipe(){
  const c={'all':rows().length,'Not reviewed':0,Pursue:0,Maybe:0,Pass:0};rows().forEach(r=>c[decisionOf(r)]++);
  $('lPipe').innerHTML=[['all','All leads'],['Not reviewed','Not reviewed'],['Pursue','Pursue'],['Maybe','Maybe'],['Pass','Pass']].map(([k,l])=>
    '<button type="button" data-p="'+k+'" class="'+(pipeFilter===k?'on':'')+'" aria-pressed="'+(pipeFilter===k)+'">'+(k==='all'?'':'<span class="dot" style="background:'+DCOLORS[k]+'"></span>')+l+' <b>'+c[k]+'</b></button>').join('');
}

function agentSelect(r){
  const people=AG.st.people.slice().sort((a,b)=>(a.Role==='Agent'?0:1)-(b.Role==='Agent'?0:1)||String(a.Name).localeCompare(String(b.Name)));
  const cur=String(r['Agent ID']||'');
  return '<select data-f="Agent ID" aria-label="Agent"><option value="">No agent</option>'+people.map(p=>'<option value="'+esc(p.ID)+'"'+(String(p.ID)===cur?' selected':'')+'>'+esc(p.Name)+(p.Role&&p.Role!=='Agent'?' ('+esc(p.Role)+')':'')+(p.Company?' · '+esc(p.Company):'')+'</option>').join('')+
    (cur&&!person(cur)?'<option value="'+esc(cur)+'" selected>(removed contact)</option>':'')+'</select>';
}

function card(r){
  const id=String(r['Parcel ID']),d=decisionOf(r),o=outreachOf(r),isOpen=open.has(id),ag=person(r['Agent ID']);
  const tags=[];
  if(r.Source==='Added on site')tags.push('<span class="pill info">Added by you</span>');
  if(String(r['Owner mails elsewhere']).toLowerCase()==='yes')tags.push('<span class="pill info">Absentee owner</span>');
  if(String(r['Owned 10+ yrs']).toLowerCase()==='yes')tags.push('<span class="pill good">Owned 10+ yrs</span>');
  const n=Number(r['Parcels, same owner + mail'])||0;if(n>=2)tags.push('<span class="pill warn">Owner has '+n+' parcels</span>');
  if(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='yes')tags.push('<span class="pill bad">Unpaid taxes</span>');
  if(r.Tier&&r.Tier!=='Core')tags.push('<span class="pill warn">'+esc(r.Tier)+'</span>');
  if(/verify/i.test(String(r['ZIP confidence'])))tags.push('<span class="pill warn">ZIP: verify</span>');
  const owner=[r.Owner,r['Second owner']].filter(Boolean).map(title).join(' & ');
  const mail=[r['Mailing address'],r['Mailing city']].filter(Boolean).map(title).join(', ')+(r['Mail state']?', '+r['Mail state']+' '+(r['Mail ZIP']||''):'');
  const yh=yearsHeld(r);
  const play=showOut(r);
  const lastAn=v2()?AG.analysesFor('lead',id)[0]:null;
  const allAn=v2()?AG.analysesFor('lead',id):[];const byFin={};allAn.forEach(a=>{const k=finShort(a.inputs);if(!byFin[k])byFin[k]=a});
  const anChip=Object.keys(byFin).map(k=>{const m=byFin[k].metrics||{};return '<span class="anchip '+(m.verdict==='Meets target'?'good':/Pass/.test(m.verdict||'')?'bad':'warn')+'">'+esc(k)+': CoC '+pct(m.coc)+'</span>'}).join('');
  const outRow0=play?'<div class="orow"><span class="pill '+OCLS[o]+'">'+esc(o)+'</span>'+(!['Closed','Dead'].includes(o)&&decisionOf(r)!=='Pass'?AG.dueChip(r['Next follow-up']):'')+(ag?'<span class="oag">Agent: '+esc(ag.Name)+'</span>':'')+anChip+'</div>':'';
  const outRow=outRow0||(anChip?'<div class="orow">'+anChip+'</div>':'');
  const meta=[r.ZIP,r.Units?r.Units+' units':'',r['Year built']?'built '+r['Year built']:'',r['List price']?'listed '+money(r['List price']):r['Assessed value']?'assessed '+money(r['Assessed value']):''].filter(Boolean).join(' · ');
  const sug=suggest[id];
  let body='';
  if(isOpen){
    const outreach=!v2()?'<div class="lf"><h4>Outreach</h4><p class="clog-empty">Paste the updated script into your Google Sheet (Extensions → Apps Script) and deploy a new version to start tracking outreach.</p></div>':play?
      '<div class="lf"><h4>Outreach</h4>'+
      '<label>Status<select data-f="Outreach">'+OUTREACH.map(s=>'<option'+(s===o?' selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
      '<div class="lf2"><label>LOI sent<input type="date" data-f="LOI sent date" value="'+esc(r['LOI sent date']||'')+'"></label><label>Last contact<input type="date" data-f="Last contact" value="'+esc(r['Last contact']||'')+'"></label></div>'+
      '<label>Next follow-up<span class="fuline"><input type="date" data-f="Next follow-up" value="'+esc(r['Next follow-up']||'')+'"><button type="button" class="btn sm" data-plus="7">+7 days</button></span></label>'+
      '<label>Agent<span class="fuline">'+agentSelect(r)+'<button type="button" class="btn sm" data-act="newagent">+ New</button></span></label>'+
      (ag?'<div class="aginfo"><b>'+esc(ag.Name)+'</b>'+(ag.Company?' · '+esc(ag.Company):'')+'<span>'+(ag.Phone?'<a href="tel:'+esc(ag.Phone)+'">'+esc(ag.Phone)+'</a>':'')+(ag.Email?'<a href="mailto:'+esc(ag.Email)+'">'+esc(ag.Email)+'</a>':'')+'</span><button type="button" class="linkbtn" data-act="openagent">Open in Relationships</button></div>':'')+
      '<div class="lf2"><label>Owner phone<input type="tel" data-f="Owner phone" value="'+esc(r['Owner phone']||'')+'" placeholder="from skip trace"></label><label>Owner email<input type="email" data-f="Owner email" value="'+esc(r['Owner email']||'')+'" placeholder="from skip trace"></label></div>'+
      '</div>'
      :'<div class="lf"><h4>Outreach</h4><p class="clog-empty">Mark this lead <b>Pursue</b> or <b>Maybe</b> to start tracking outreach.</p></div>';
    const log=play&&v2()?'<div class="lf"><h4>Contact log</h4>'+(sug?'<div class="osug">Move outreach to <b>'+esc(sug)+'</b>? <button type="button" class="btn sm pri" data-act="sugyes">Yes</button><button type="button" class="btn sm" data-act="sugno">Not now</button></div>':'')+'<div class="llog">'+AG.logHtml('lead',id)+'</div></div>':'';
    body='<div class="lead-body">'+
      '<div><h4>Owner</h4><dl><dt>Owner</dt><dd>'+esc(owner||'—')+'</dd><dt>Mailing address</dt><dd>'+esc(mail||'—')+'</dd><dt>Owner mails elsewhere</dt><dd>'+esc(r['Owner mails elsewhere']||'—')+'</dd><dt>Parcels, same owner</dt><dd>'+esc(r['Parcels, same owner + mail']||'—')+'</dd></dl>'+
      '<h4 style="margin-top:12px">Property</h4><dl><dt>Building type</dt><dd>'+esc(title(r['Building type'])||'—')+'</dd><dt>Last sale</dt><dd>'+esc(r['Last sale date']||'—')+' · '+money(r['Last sale price'])+'</dd><dt>Years since sale</dt><dd>'+(yh!=null?Math.floor(yh):'—')+'</dd><dt>Parcel ID</dt><dd>'+esc(id)+'</dd>'+(r['Check this']?'<dt>Check this</dt><dd>'+esc(r['Check this'])+'</dd>':'')+'</dl>'+
      '<h4 style="margin-top:14px">Saved analyses</h4>'+(v2()?analysesHtml(id):'<p class="clog-empty">Available after the sheet script update.</p>')+
      '<label class="lfl">Unpaid taxes (after checking county)<select data-f="Unpaid taxes? (Yes)"><option value=""'+(r['Unpaid taxes? (Yes)']?'':' selected')+'>Not checked</option><option value="Yes"'+(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='yes'?' selected':'')+'>Yes</option><option value="No"'+(String(r['Unpaid taxes? (Yes)']).toLowerCase()==='no'?' selected':'')+'>No</option></select></label>'+
      '<label class="lfl">Notes<textarea data-f="Notes">'+esc(r.Notes||'')+'</textarea></label>'+
      '<label class="lfl">Listing link<input type="url" data-f="Listing link" value="'+esc(r['Listing link']||'')+'" placeholder="Zillow, Redfin or MLS link"></label>'+
      '<div class="lbtn"><button class="btn" type="button" data-act="analyze">Analyze deal</button>'+(/^https?:\/\//i.test(String(r['Listing link']||''))?'<a class="btn" href="'+esc(r['Listing link'])+'" target="_blank" rel="noopener">View listing ↗</a>':'')+(/^NEW-/.test(id)?'':'<button class="btn" type="button" data-act="map">View on GIS map</button>')+'</div><div class="lsave" aria-live="polite">'+esc(msgs[id]||'')+'</div></div>'+
      outreach+log+
    '</div>';
  }
  return '<article class="lead st-'+d.toLowerCase().replace(' ','-')+'" data-id="'+esc(id)+'">'+
    '<div class="lead-top" data-toggle="1" aria-expanded="'+isOpen+'"><div class="score s'+esc(r.Score)+'" title="Score from your lead list">'+esc(r.Score===''||r.Score==null?'·':r.Score)+'</div>'+
    '<div><h3>'+esc(street(r.Address))+'</h3><div class="meta">'+esc(meta)+'</div>'+
    (owner?'<div class="meta">'+esc(owner)+'</div>':'')+'<div class="ltags">'+tags.join('')+(d!=='Not reviewed'?'':'<span class="pill" style="background:var(--accent-soft);color:var(--muted)">Not reviewed</span>')+'</div>'+outRow+'</div>'+
    '<div class="stbtns" role="group" aria-label="Your decision">'+DECISIONS.map(s=>'<button type="button" data-s="'+s+'" class="'+(d===s?'on':'')+'" aria-pressed="'+(d===s)+'">'+s+'</button>').join('')+'</div></div>'+
    body+'</article>';
}

function render(){
  AG.showSync($('lSync'));
  if(!AG.connected()){$('lPipe').innerHTML='';$('lStrip').innerHTML='';$('lList').innerHTML='<div class="lempty"><b>Connect your Google Sheet</b>Your lead list lives in your own Google Sheet.</div>';return}
  if(!AG.st.loaded){$('lList').innerHTML='<div class="lempty"><b>Loading leads…</b></div>';return}
  const a=document.activeElement;
  if(a&&$('lList').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&a.type!=='date'){dirty=true;return}
  dirty=false;
  renderStrip();renderPipe();fillZip();
  const list=filtered();
  $('lList').innerHTML=list.length?list.map(card).join(''):'<div class="lempty"><b>No leads match</b>Change the filters above.</div>';
  $('lAdd').hidden=!v2();
  list.forEach(r=>{const id=String(r['Parcel ID']);if(!open.has(id)||!showOut(r)||!v2())return;const box=document.querySelector('.lead[data-id="'+CSS.escape(id)+'"] .llog');if(box)AG.wireLog(box,'lead',id,entry=>afterLog(id,entry))});
}

// After a touch is logged: fill in dates and offer (not make) a status change.
function afterLog(id,entry){
  const r=byId(id);if(!r)return;const fields={};
  if(!r['Last contact']||entry.Date>r['Last contact'])fields['Last contact']=entry.Date;
  if(entry.Type==='LOI sent'&&!r['LOI sent date'])fields['LOI sent date']=entry.Date;
  const o=outreachOf(r);let next=null;
  if(entry.Type==='LOI sent'&&oRank(o)<1)next='LOI sent';
  else if(['Follow-up email','Call','Text'].includes(entry.Type)&&oRank(o)<2)next='Following up';
  else if(['Reply received','Meeting'].includes(entry.Type)&&oRank(o)<3)next='In conversation';
  if(next)suggest[id]=next;
  if(Object.keys(fields).length)save(id,fields).then(render);else render();
}

let zipsKey='';
function fillZip(){
  const zs=[...new Set(rows().map(r=>String(r.ZIP)))].filter(Boolean).sort();
  const key=zs.join(',');const cur=pendingZip!=null?pendingZip:$('lZip').value;
  if(key!==zipsKey){$('lZip').innerHTML='<option value="">All ZIPs</option>'+zs.map(z=>'<option value="'+z+'">'+z+'</option>').join('');zipsKey=key}
  if(pendingZip!=null){pendingZip=null}
  $('lZip').value=zs.includes(cur)?cur:'';
}

function restoreAnalysis(inputs,leadId){
  Object.keys(START).forEach(k=>{S[k]=inputs&&k in inputs?inputs[k]:START[k]});
  if(leadId)S.leadId=String(leadId);
  if($('zipSel'))$('zipSel').value=S.zip;if($('addr'))$('addr').value=S.address;if($('yr'))$('yr').value=S.year;if($('beds'))$('beds').value=S.beds;if($('baths'))$('baths').value=S.baths;
  buildControls();window.render();
  history.pushState(null,'','#analysis');showView('analysis');window.scrollTo({top:0,behavior:'smooth'});
}
function analyze(r){
  const id=String(r['Parcel ID']);const saved=AG.analysesFor('lead',id)[0];
  if(saved){restoreAnalysis(saved.inputs,id);setSaveMsg('Opened your analysis from '+AG.fmtDate(saved.entry.Date)+'.');return}
  S.leadId=id;S.beds='';S.baths='';if($('beds'))$('beds').value='';if($('baths'))$('baths').value='';
  S.address=street(r.Address);if($('addr'))$('addr').value=S.address;
  const z=String(r.ZIP||'').trim();if(/^\d{5}$/.test(z)){S.zip=Number(z);$('zipSel').value=z}
  const u=Number(r.Units);if(u>=1&&u<=4)S.units=u;
  if(r['Year built']){S.year=String(r['Year built']);$('yr').value=S.year}
  if(Number(r['List price'])>0)S.price=Number(r['List price']);
  buildControls();window.render();setSaveMsg('');
  history.pushState(null,'','#analysis');showView('analysis');window.scrollTo({top:0,behavior:'smooth'});
}

// ---- save the current Deal Analysis to a lead ----
const money0=n=>isFinite(n)?(n<0?'-$':'$')+Math.round(Math.abs(n)).toLocaleString('en-US'):'—';
const pct=n=>isFinite(n)?(n*100).toFixed(1)+'%':'—';
function finLabel(i){
  i=i||{};const down=i.downMode==='amt'?money0(i.down)+' down':(i.down)+'% down';
  if(i.fin==='seller'){const pay=i.sfType==='io'?'interest only':i.sfType==='amort'?'amortized '+i.sfTerm+' yr':'no payments';return 'Seller finance · '+down+' · '+i.sfRate+'% · '+pay+' · '+i.balloon+'-yr balloon'}
  return 'Bank loan · '+down+' · '+i.rate+'% · '+i.term+' yr';
}
const finShort=i=>i&&i.fin==='seller'?'Seller finance':'Bank loan';
function bbLabel(i){i=i||{};const b=i.beds!==''&&i.beds!=null?i.beds+' bd':'',t=i.baths!==''&&i.baths!=null?i.baths+' ba':'';return b||t?[b,t].filter(Boolean).join(' / ')+' each':''}
function setSaveMsg(html){const el=$('saveAnMsg');if(el)el.innerHTML=html||''}
function normStreet(a){return String(a||'').toUpperCase().replace(/[.,#]/g,' ').replace(/\s+CHARLOTTE\s+NC.*$/,'').replace(/\b(DRIVE)\b/g,'DR').replace(/\b(STREET)\b/g,'ST').replace(/\b(ROAD)\b/g,'RD').replace(/\b(AVENUE)\b/g,'AV').replace(/\bAVE\b/g,'AV').replace(/\b(LANE)\b/g,'LN').replace(/\b(COURT)\b/g,'CT').replace(/\b(CIRCLE)\b/g,'CR').replace(/\bCIR\b/g,'CR').replace(/\s+/g,' ').trim()}
function matchLead(){
  if(S.leadId){const r=byId(S.leadId);if(r&&(!S.address||normStreet(r.Address)===normStreet(S.address)))return r}
  const n=normStreet(S.address);if(!n)return null;
  return rows().find(r=>normStreet(r.Address)===n)||null;
}
function toConfirm(){
  const keys=['price','rent','rehab','tax','ins','util','rate'];
  const out=[];
  keys.forEach(k=>{
    if(S.fin==='seller'&&k==='rate')return;
    if(S[k]!==START[k]||(S[k+'Mode']||'pct')!==(START[k+'Mode']||'pct'))return;
    const sp=spec(k),v=S[k],isAmt=sp[3]==='$';
    out.push(LBL[k]+' ('+(isAmt?money0(v):v+(sp[4]||''))+')');
  });
  return out;
}
function snapshot(){
  const m=model(S),t=S.target/100,mo=maxOffer(S,m,t);
  const verdict=m.coc>=t?'Meets target':(isFinite(mo)&&S.price<=mo*1.1?'Negotiate':'Pass at this price');
  const inputs={};Object.keys(START).forEach(k=>inputs[k]=S[k]);
  return {v:1,inputs,metrics:{finLabel:finLabel(inputs),bb:bbLabel(inputs),coc:m.coc,cf:m.cf,cap:m.cap,dscr:isFinite(m.dscr)?m.dscr:null,noi:m.noi,cash:m.cash,maxOffer:isFinite(mo)?mo:null,target:S.target,verdict,price:S.price,rent:S.rent,units:S.units,fin:S.fin},confirm:toConfirm()};
}
function summaryText(sn){
  const m=sn.metrics;
  return 'Price '+money0(m.price)+' · '+m.units+' units'+(m.bb?' ('+m.bb+')':'')+' at '+money0(m.rent)+' · '+(m.finLabel||(m.fin==='seller'?'seller finance':'bank loan'))+' · Cash flow '+money0(m.cf)+'/yr · CoC '+pct(m.coc)+' · Cap '+pct(m.cap)+' · DSCR '+(m.dscr!=null?m.dscr.toFixed(2):'n/a')+' · Max offer at '+m.target+'%: '+(m.maxOffer!=null?money0(m.maxOffer):'none')+' · '+m.verdict+(sn.confirm.length?' · To confirm: '+sn.confirm.join('; '):'');
}
async function writeAnalysis(leadId,sn){
  const entry={Date:AG.today(),For:'lead','Ref ID':String(leadId),Type:'Analysis',Note:summaryText(sn)+'\n'+AG.AN_MARK+JSON.stringify({v:sn.v,inputs:sn.inputs,metrics:sn.metrics,confirm:sn.confirm})};
  const d=await AG.post('addLog',{fields:entry});entry.ID=d.id;entry.Created=new Date().toISOString();AG.st.log.push(entry);AG.emit();return entry;
}
async function saveAnalysis(){
  if(!AG.connected()||!AG.st.loaded){setSaveMsg('Leads are still loading. Try again in a moment.');AG.load();return}
  if(AG.st.version<2){setSaveMsg('Update the script in your Google Sheet first.');return}
  const sn=snapshot(),lead=matchLead();
  if(lead){
    const id=String(lead['Parcel ID']);setSaveMsg('Saving…');
    try{await writeAnalysis(id,sn);S.leadId=id;setSaveMsg('Saved '+(S.fin==='seller'?'seller-finance':'bank-loan')+' analysis to <a href="#leads" data-openlead="'+esc(id)+'">'+esc(street(lead.Address))+'</a> · '+AG.fmtDate(AG.today()))}
    catch(e){setSaveMsg('Not saved. Check your connection and try again.')}
    return;
  }
  const z=(typeof ORDER!=='undefined'?ORDER:[]).map(x=>'<option>'+x+'</option>').join('');
  const body='<p class="clog-empty" style="margin-top:0">No lead matches this address yet, so this creates a new one with your analysis attached.</p>'+
    '<form class="pform"><label class="wide">Property address<input name="Address" required value="'+esc(S.address||'')+'" placeholder="1234 Example St"></label>'+
    '<label>ZIP<input name="ZIP" list="zipList2" inputmode="numeric" maxlength="5" value="'+esc(S.zip||'')+'"><datalist id="zipList2">'+z+'</datalist></label><label>Units<select name="Units">'+[1,2,3,4].map(u=>'<option'+(u===S.units?' selected':'')+'>'+u+'</option>').join('')+'</select></label>'+
    '<label>Asking price<input name="List price" inputmode="numeric" placeholder="if listed"></label><label>Year built<input name="Year built" inputmode="numeric" maxlength="4" value="'+esc(S.year||'')+'"></label>'+
    '<label class="wide">Listing link<input name="Listing link" type="url" placeholder="Zillow, Redfin or MLS link"></label>'+
    '<label class="wide">Listing agent<span class="fuline">'+agentSelect({})+'<button type="button" class="btn sm" data-newagent>+ New</button></span></label>'+
    '<div class="wide psub">Where it stands</div>'+
    '<label>Your decision<select name="Status"><option value="">Not decided yet</option><option>Pursue</option><option>Maybe</option><option>Pass</option></select></label>'+
    '<label>Outreach<select name="Outreach">'+OUTREACH.map(o=>'<option>'+o+'</option>').join('')+'</select></label>'+
    '<label>LOI sent on<input name="LOI sent date" type="date"></label><label>Next follow-up<input name="Next follow-up" type="date"></label>'+
    '<label class="wide">Notes<textarea name="Notes" rows="2"></textarea></label></form>'+
    (sn.confirm.length?'<div class="osug" style="display:block;margin-top:12px"><b>Still default assumptions, to confirm:</b> '+esc(sn.confirm.join('; '))+'</div>':'')+
    '<div class="pact"><button class="btn pri" type="button" data-save>Save lead and analysis</button><span class="lsave" aria-live="polite"></span></div>';
  const md=AG.openModal('Save analysis to Leads',body);
  const form=md.el.querySelector('.pform'),msg=md.el.querySelector('.lsave');
  md.el.querySelector('[data-newagent]').addEventListener('click',async()=>{const aid=await window.AGRel.editPerson(null,{Role:'Agent'});if(aid)form.querySelector('[data-f="Agent ID"]').outerHTML=agentSelect({'Agent ID':aid})});
  form.elements['LOI sent date'].addEventListener('change',()=>{const o=form.elements.Outreach;if(form.elements['LOI sent date'].value&&o.value==='Not contacted')o.value='LOI sent'});
  md.el.querySelector('[data-save]').addEventListener('click',async()=>{
    const f={};['Address','ZIP','Units','Year built','List price','Listing link','Notes','Status','Outreach','LOI sent date','Next follow-up'].forEach(k=>f[k]=String(form.elements[k].value||'').trim());
    f['Agent ID']=form.querySelector('[data-f="Agent ID"]').value;
    if(!f.Address){msg.textContent='Add the address first.';form.elements.Address.focus();return}
    if(f['LOI sent date']&&!['Pursue','Maybe'].includes(f.Status)){msg.textContent='Choose Pursue or Maybe so outreach can be tracked.';form.elements.Status.focus();return}
    f.Address=f.Address.toUpperCase()+(/CHARLOTTE/i.test(f.Address)?'':' CHARLOTTE NC');f['List price']=f['List price'].replace(/[$,\s]/g,'');
    if(f['LOI sent date'])f['Last contact']=f['LOI sent date'];
    msg.textContent='Saving…';md.el.querySelector('[data-save]').disabled=true;
    try{
      const d=await AG.post('addLead',{fields:f});const id=String(d.id);
      AG.st.leads.push(Object.assign({'Parcel ID':id,Source:'Added on site',Updated:AG.today()},f));
      if(f['LOI sent date']){try{const lg={Date:f['LOI sent date'],For:'lead','Ref ID':id,Type:'LOI sent',Note:'LOI sent'};const r=await AG.post('addLog',{fields:lg});lg.ID=r.id;AG.st.log.push(lg)}catch(e){}}
      await writeAnalysis(id,sn);
      S.leadId=id;S.address=street(f.Address);$('addr').value=S.address;window.render();
      md.close();setSaveMsg('Saved '+(S.fin==='seller'?'seller-finance':'bank-loan')+' analysis as a new lead: <a href="#leads" data-openlead="'+esc(id)+'">'+esc(street(f.Address))+'</a>');
    }catch(e){msg.textContent='Not saved. Check your connection and try again.';md.el.querySelector('[data-save]').disabled=false}
  });
}
function analysesHtml(id){
  const list=AG.analysesFor('lead',id);
  if(!list.length)return '<p class="clog-empty">No saved analysis yet. Tap <b>Analyze deal</b>, then <b>Save to Leads</b>.</p>';
  return '<ul class="anlist">'+list.map(a=>{const m=a.metrics||{};const good=m.verdict==='Meets target',bad=/Pass/.test(m.verdict);
    const fl=m.finLabel||finLabel(a.inputs),bb=m.bb||bbLabel(a.inputs);
    return '<li class="an-'+(a.inputs&&a.inputs.fin==='seller'?'seller':'bank')+'"><div class="an-h"><b>'+esc(AG.fmtDate(a.entry.Date))+' · '+money0(m.price)+'</b><span class="pill '+(good?'good':bad?'bad':'warn')+'">'+esc(m.verdict||'')+'</span></div>'+
      '<div class="an-f">'+esc(fl)+'</div>'+
      '<div class="an-m"><span>CoC <b>'+pct(m.coc)+'</b></span><span>Cash flow <b>'+money0(m.cf)+'/yr</b></span><span>Cap <b>'+pct(m.cap)+'</b></span><span>DSCR <b>'+(m.dscr!=null?Number(m.dscr).toFixed(2):'n/a')+'</b></span><span>Max offer @'+esc(m.target)+'% <b>'+(m.maxOffer!=null?money0(m.maxOffer):'none')+'</b></span><span>'+esc(m.units)+' units @ '+money0(m.rent)+(bb?' · '+esc(bb):'')+'</span></div>'+
      (a.confirm&&a.confirm.length?'<div class="an-c">To confirm: '+esc(a.confirm.join('; '))+'</div>':'')+
      '<div class="an-b"><button type="button" class="btn sm" data-anopen="'+esc(a.entry.ID)+'">Open in Deal Analysis</button><button type="button" class="btn sm danger" data-andel="'+esc(a.entry.ID)+'">Delete</button></div></li>'}).join('')+'</ul>';
}

function addLead(){
  const z=(typeof ORDER!=='undefined'?ORDER:[]).map(x=>'<option>'+x+'</option>').join('');
  const body='<form class="pform"><label class="wide">Property address<input name="Address" required placeholder="1234 Example St"></label>'+
    '<label>ZIP<input name="ZIP" list="zipList" inputmode="numeric" maxlength="5"><datalist id="zipList">'+z+'</datalist></label><label>Units<select name="Units"><option></option><option>1</option><option>2</option><option>3</option><option>4</option></select></label>'+
    '<label>List price<input name="List price" inputmode="numeric" placeholder="if listed"></label><label>Year built<input name="Year built" inputmode="numeric" maxlength="4"></label>'+
    '<label class="wide">Listing link<input name="Listing link" type="url" placeholder="Zillow, Redfin or MLS link"></label>'+
    '<label class="wide">Listing agent<span class="fuline">'+agentSelect({})+'<button type="button" class="btn sm" data-newagent>+ New</button></span></label>'+
    '<label class="wide">Owner (if known)<input name="Owner"></label>'+
    '<div class="wide psub">Where it stands</div>'+
    '<label>Your decision<select name="Status"><option value="">Not decided yet</option><option>Pursue</option><option>Maybe</option></select></label>'+
    '<label>Outreach<select name="Outreach">'+OUTREACH.map(o=>'<option>'+o+'</option>').join('')+'</select></label>'+
    '<label>LOI sent on<input name="LOI sent date" type="date"></label>'+
    '<label>Next follow-up<span class="fuline"><input name="Next follow-up" type="date"><button type="button" class="btn sm" data-p7>+7 days</button></span></label>'+
    '<label class="wide">Notes<textarea name="Notes" rows="2" placeholder="Offer amount, terms, anything the agent said"></textarea></label></form>'+
    '<p class="clog-empty">If you enter an LOI date, it is also added to this lead\'s contact log.</p>'+
    '<div class="pact"><button class="btn pri" type="button" data-save>Add lead</button><span class="lsave" aria-live="polite"></span></div>';
  const m=AG.openModal('Add a lead',body);
  const form=m.el.querySelector('.pform'),msg=m.el.querySelector('.lsave');
  m.el.querySelector('[data-newagent]').addEventListener('click',async()=>{const id=await window.AGRel.editPerson(null,{Role:'Agent'});if(id){form.querySelector('[data-f="Agent ID"]').outerHTML=agentSelect({'Agent ID':id})}});
  m.el.querySelector('[data-p7]').addEventListener('click',()=>{form.elements['Next follow-up'].value=AG.addDays(AG.today(),7)});
  form.elements['LOI sent date'].addEventListener('change',()=>{const o=form.elements.Outreach;if(form.elements['LOI sent date'].value&&o.value==='Not contacted')o.value='LOI sent'});
  m.el.querySelector('[data-save]').addEventListener('click',async()=>{
    const f={};['Address','ZIP','Units','Year built','List price','Listing link','Owner','Notes','Status','Outreach','LOI sent date','Next follow-up'].forEach(k=>f[k]=String(form.elements[k].value||'').trim());
    f['Agent ID']=form.querySelector('[data-f="Agent ID"]').value;
    if(!f.Address){msg.textContent='Add the address first.';form.elements.Address.focus();return}
    if(f['LOI sent date']&&!f.Status){msg.textContent='Choose Pursue or Maybe so outreach can be tracked.';form.elements.Status.focus();return}
    f.Address=f.Address.toUpperCase()+(/CHARLOTTE/i.test(f.Address)?'':' CHARLOTTE NC');f.Owner=f.Owner.toUpperCase();
    f['List price']=f['List price'].replace(/[$,\s]/g,'');
    if(f['LOI sent date'])f['Last contact']=f['LOI sent date'];
    msg.textContent='Saving…';m.el.querySelector('[data-save]').disabled=true;
    try{
      const d=await AG.post('addLead',{fields:f});const id=String(d.id);
      AG.st.leads.push(Object.assign({'Parcel ID':id,Source:'Added on site',Updated:AG.today()},f));
      if(f['LOI sent date']){try{const lg={Date:f['LOI sent date'],For:'lead','Ref ID':id,Type:'LOI sent',Note:f['List price']?'LOI sent on listing at $'+Number(f['List price']).toLocaleString('en-US'):'LOI sent'};const r=await AG.post('addLog',{fields:lg});lg.ID=r.id;AG.st.log.push(lg)}catch(e){}}
      open.add(id);pipeFilter='all';stripFilter='';$('lQ').value='';$('lZip').value='';$('lUnits').value='';$('lOut').value='';m.close();AG.emit();
      setTimeout(()=>{const el=document.querySelector('.lead[data-id="'+CSS.escape(id)+'"]');el&&el.scrollIntoView({block:'start'})},60);
    }catch(e){msg.textContent='Not saved. Check your connection and try again.';m.el.querySelector('[data-save]').disabled=false}
  });
}

function wire(){
  $('lRefresh').addEventListener('click',()=>AG.load());
  $('lAdd').addEventListener('click',addLead);
  ['lQ','lZip','lUnits','lSort','lOut'].forEach(i=>$(i).addEventListener('input',render));
  $('lPipe').addEventListener('click',e=>{const b=e.target.closest('button[data-p]');if(!b)return;pipeFilter=b.dataset.p;render()});
  $('lStrip').addEventListener('click',e=>{const b=e.target.closest('[data-strip]');if(!b)return;stripFilter=stripFilter===b.dataset.strip?'':b.dataset.strip;if(stripFilter==='due')$('lSort').value='followup';render()});
  $('lList').addEventListener('focusout',()=>{if(dirty)setTimeout(()=>{const a=document.activeElement;if(!(a&&$('lList').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)))render()},0)});
  $('lList').addEventListener('click',async e=>{
    const art=e.target.closest('.lead');if(!art)return;const id=art.dataset.id,r=byId(id);if(!r)return;
    const sb=e.target.closest('.stbtns button');
    if(sb){const s=sb.dataset.s;const next=decisionOf(r)===s?'':s;const f={Status:next};if(['Pursue','Maybe'].includes(next)&&!r.Outreach)f.Outreach='Not contacted';save(id,f);return}
    const plus=e.target.closest('[data-plus]');
    if(plus){save(id,{'Next follow-up':AG.addDays(AG.today(),Number(plus.dataset.plus))});return}
    const ao=e.target.closest('[data-anopen]');
    if(ao){const an=AG.analysesFor('lead',id).find(x=>String(x.entry.ID)===ao.dataset.anopen);if(an){restoreAnalysis(an.inputs,id);setSaveMsg('Opened your analysis from '+AG.fmtDate(an.entry.Date)+'.')}return}
    const ad=e.target.closest('[data-andel]');
    if(ad){if(!confirm('Delete this saved analysis?'))return;try{await AG.post('deleteLog',{id:ad.dataset.andel});AG.st.log=AG.st.log.filter(l=>String(l.ID)!==ad.dataset.andel);AG.emit()}catch(err){msgs[id]='Could not delete. Try again.';paintMsg(id)}return}
    const act=e.target.closest('[data-act]');
    if(act){const a=act.dataset.act;
      if(a==='analyze')analyze(r);
      else if(a==='map'){history.pushState(null,'','#gis');showView('gis');if(window.gisSelect)window.gisSelect(id)}
      else if(a==='sugyes'){const s=suggest[id];delete suggest[id];save(id,{Outreach:s})}
      else if(a==='sugno'){delete suggest[id];render()}
      else if(a==='newagent'){const pid=await window.AGRel.editPerson(null,{Role:'Agent','Connected deals':street(r.Address)});if(pid)save(id,{'Agent ID':pid})}
      else if(a==='openagent'){const p=person(r['Agent ID']);if(p)window.AGRel.editPerson(p)}
      return}
    if(e.target.closest('[data-toggle]')&&!e.target.closest('button,a,select,input')){open.has(id)?open.delete(id):open.add(id);render()}
  });
  $('lList').addEventListener('change',e=>{
    const f=e.target.dataset&&e.target.dataset.f;if(!f)return;const art=e.target.closest('.lead');if(!art)return;
    save(art.dataset.id,{[f]:e.target.value});
  });
  $('lExport').addEventListener('click',()=>{
    const L=rows();if(!L.length)return;
    const cols=[...new Set(L.flatMap(r=>Object.keys(r)))];
    const csv=[cols].concat(L.map(r=>cols.map(c=>c==='Agent ID'&&person(r[c])?person(r[c]).Name:r[c]))).map(line=>line.map(v=>{v=v==null?'':String(v);if(/^[=+\-@]/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv'}));a.download='Agape_Leads_'+AG.today()+'.csv';a.click();
  });
  AG.on(()=>{if(!$('view-leads').hidden)render()});
}
(function(){
  const b=$('saveAn');if(b)b.addEventListener('click',saveAnalysis);
  const m=$('saveAnMsg');if(m)m.addEventListener('click',e=>{const a=e.target.closest('[data-openlead]');if(a){e.preventDefault();window.leadsOpen(a.dataset.openlead)}});
  const ad=$('addr');if(ad)ad.addEventListener('input',()=>setSaveMsg(''));
  if(AG.connected()&&!AG.st.loaded)AG.load();
})();

window.initLeads=function(){if(!started){started=true;wire()}render()};
window.leadsFilterZip=function(z){pipeFilter='all';stripFilter='';pendingZip=String(z);history.pushState(null,'','#leads');showView('leads');render()};
window.leadsOpen=function(id){pipeFilter='all';stripFilter='';$('lQ').value='';$('lZip').value='';$('lUnits').value='';$('lOut').value='';open.add(String(id));history.pushState(null,'','#leads');showView('leads');render();setTimeout(()=>{const el=document.querySelector('.lead[data-id="'+CSS.escape(String(id))+'"]');el&&el.scrollIntoView({block:'start'})},50)};
if(!$('view-leads').hidden)window.initLeads();
})();
