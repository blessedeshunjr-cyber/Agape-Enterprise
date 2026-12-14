// Relationships: people being cultivated (agents, investors, lenders, attorneys) on a drag-and-drop board.
(function(){
const $=id=>document.getElementById(id);
const esc=v=>AG.esc(v);
const STAGES=[['Cultivate','New relationship, staying in touch'],['Active','Talking regularly, deals being discussed'],['Deal','Live deal together'],['Dead','Went cold or not a fit']];
const ROLES=['Agent','Investor','Lender','Attorney','Other'];
const FIELDS=[['Name','text'],['Role','role'],['Company','text'],['Phone','tel'],['Email','email'],['Stage','stage'],['How met','textarea'],['What they bring','textarea'],['Connected deals','textarea'],['Last contact','date'],['Next follow-up','date'],['Notes','textarea']];
let started=false,roleFilter='';
const stageOf=p=>STAGES.some(s=>s[0]===p.Stage)?p.Stage:'Cultivate';
const linkedLeads=id=>AG.st.leads.filter(l=>String(l['Agent ID'])===String(id));
function street(a){return String(a||'').replace(/\s+CHARLOTTE\s+NC\s*$/i,'').toLowerCase().replace(/\b([a-z])/g,c=>c.toUpperCase())}

function card(p){
  const n=linkedLeads(p.ID).length,due=AG.dueState(p['Next follow-up']);
  return '<article class="rcard'+(due==='overdue'?' is-overdue':'')+'" draggable="true" data-id="'+esc(p.ID)+'" tabindex="0" aria-label="'+esc(p.Name)+'">'+
    '<div class="rc-top"><b>'+esc(p.Name||'Unnamed')+'</b><span class="pill role-'+esc(String(p.Role||'Other').toLowerCase())+'">'+esc(p.Role||'Other')+'</span></div>'+
    (p.Company?'<div class="rc-co">'+esc(p.Company)+'</div>':'')+
    '<div class="rc-meta">'+AG.dueChip(p['Next follow-up'])+(p['Last contact']?'<span class="rc-lc">Last contact '+esc(AG.fmtDate(p['Last contact']))+'</span>':'')+(n?'<span class="rc-ln">'+n+' lead'+(n>1?'s':'')+'</span>':'')+'</div>'+
    '<label class="rc-move">Move to <select data-move="'+esc(p.ID)+'">'+STAGES.map(([s])=>'<option'+(s===stageOf(p)?' selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
  '</article>';
}

function render(){
  AG.showSync($('rSync'));
  if(!AG.connected()){$('rBoard').innerHTML='<div class="lempty"><b>Connect your Google Sheet</b>Relationships save to your Google Sheet.</div>';return}
  if(AG.st.loaded&&AG.st.version<2){$('rBoard').innerHTML='<div class="lempty"><b>One more step in your Google Sheet</b>Paste the updated script into Extensions → Apps Script and deploy a new version. Relationships will appear here after that.</div>';return}
  const q=$('rQ').value.trim().toLowerCase();
  const list=AG.st.people.filter(p=>(!roleFilter||String(p.Role||'Other')===roleFilter)&&(!q||[p.Name,p.Role,p.Company,p.Email,p.Phone].join(' ').toLowerCase().includes(q)));
  $('rRoles').innerHTML=(['']).concat(ROLES).map(r=>'<button type="button" data-role="'+r+'" class="'+(roleFilter===r?'on':'')+'" aria-pressed="'+(roleFilter===r)+'">'+(r||'All roles')+'</button>').join('');
  $('rBoard').innerHTML=STAGES.map(([s,desc])=>{
    const col=list.filter(p=>stageOf(p)===s).sort((a,b)=>{const A=a['Next follow-up']||'9999',B=b['Next follow-up']||'9999';return A.localeCompare(B)||String(a.Name).localeCompare(String(b.Name))});
    return '<section class="rcol" data-stage="'+s+'"><header><h3>'+s+'</h3><span class="rcount">'+col.length+'</span></header><p class="rdesc">'+desc+'</p><div class="rcol-body">'+(col.map(card).join('')||'<div class="rcol-empty">Drag someone here</div>')+'</div></section>';
  }).join('');
}

async function move(id,stage){
  const p=AG.st.people.find(x=>String(x.ID)===String(id));if(!p||stageOf(p)===stage)return;
  try{await AG.saveFields('person',id,{Stage:stage})}catch(e){alert('Could not move. Check your connection and try again.')}
}

// Opens the full record. person=null creates a new one. Resolves with the saved ID (or null).
function editPerson(person,defaults){
  return new Promise(resolve=>{
    const p=Object.assign({Stage:'Cultivate',Role:'Agent'},defaults||{},person||{});
    const isNew=!person;let savedId=person?person.ID:null;
    const input=([f,t])=>{
      const v=p[f]==null?'':p[f],id='pf-'+f.replace(/\W+/g,'');
      if(t==='role')return '<label>Role<select name="'+f+'">'+ROLES.map(r=>'<option'+(r===(p.Role||'Other')?' selected':'')+'>'+r+'</option>').join('')+'</select></label>';
      if(t==='stage')return '<label>Stage<select name="'+f+'">'+STAGES.map(([s])=>'<option'+(s===stageOf(p)?' selected':'')+'>'+s+'</option>').join('')+'</select></label>';
      if(t==='textarea')return '<label class="wide">'+f+'<textarea name="'+f+'" rows="2">'+esc(v)+'</textarea></label>';
      const extra=f==='Next follow-up'?'<span class="plus7"><button type="button" class="btn sm" data-plus="7">+7 days</button><button type="button" class="btn sm" data-plus="14">+14</button></span>':'';
      return '<label>'+f+'<input type="'+t+'" name="'+f+'" value="'+esc(v)+'"'+(f==='Name'?' required':'')+'>'+extra+'</label>';
    };
    const linked=savedId?linkedLeads(savedId):[];
    const body='<form class="pform">'+FIELDS.map(input).join('')+'</form>'+
      (p.Phone||p.Email?'<div class="pquick">'+(p.Phone?'<a class="btn sm" href="tel:'+esc(p.Phone)+'">Call</a><a class="btn sm" href="sms:'+esc(p.Phone)+'">Text</a>':'')+(p.Email?'<a class="btn sm" href="mailto:'+esc(p.Email)+'">Email</a>':'')+'</div>':'')+
      (savedId?'<h4 class="psec">Linked leads</h4>'+(linked.length?'<ul class="plinks">'+linked.map(l=>'<li><a href="#leads" data-lead="'+esc(l['Parcel ID'])+'">'+esc(street(l.Address))+'</a> <span>'+esc(l.ZIP)+' · '+esc(l.Outreach||'Not contacted')+'</span></li>').join('')+'</ul>':'<p class="clog-empty">None yet. On a lead, pick this person as the agent.</p>')+
        '<h4 class="psec">Contact log</h4><div class="plog">'+AG.logHtml('person',savedId)+'</div>':'<p class="clog-empty">Save first, then you can log calls, emails and meetings.</p>')+
      '<div class="pact"><button class="btn pri" type="button" data-save>'+(isNew?'Add person':'Save changes')+'</button>'+(isNew?'':'<button class="btn danger" type="button" data-del>Delete</button>')+'<span class="lsave" aria-live="polite"></span></div>';
    const m=AG.openModal(isNew?'Add a relationship':(p.Name||'Relationship'),body,{onClose:()=>resolve(savedId)});
    const form=m.el.querySelector('.pform'),msg=m.el.querySelector('.lsave');
    m.el.querySelectorAll('[data-plus]').forEach(b=>b.addEventListener('click',()=>{form.elements['Next follow-up'].value=AG.addDays(AG.today(),Number(b.dataset.plus))}));
    m.el.querySelectorAll('[data-lead]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();m.close();window.leadsOpen&&window.leadsOpen(a.dataset.lead)}));
    if(savedId)AG.wireLog(m.el.querySelector('.plog'),'person',savedId,entry=>{
      const cur=AG.st.people.find(x=>x.ID===savedId);
      if(cur&&(!cur['Last contact']||entry.Date>cur['Last contact'])){form.elements['Last contact'].value=entry.Date;AG.saveFields('person',savedId,{'Last contact':entry.Date}).catch(()=>{})}
    });
    m.el.querySelector('[data-save]').addEventListener('click',async()=>{
      const fields={};FIELDS.forEach(([f])=>{fields[f]=form.elements[f].value.trim()});
      if(!fields.Name){msg.textContent='Add a name first.';form.elements.Name.focus();return}
      msg.textContent='Saving…';
      try{
        if(isNew){const d=await AG.post('savePerson',{fields});savedId=d.id;AG.st.people.push(Object.assign({ID:d.id,Created:AG.today()},fields));AG.emit()}
        else await AG.saveFields('person',savedId,fields);
        m.close();
      }catch(e){msg.textContent='Not saved. Check your connection and try again.'}
    });
    const del=m.el.querySelector('[data-del]');
    if(del)del.addEventListener('click',async()=>{
      if(!confirm('Delete '+(p.Name||'this person')+'? They are hidden from the site; the row stays in your Google Sheet.'))return;
      msg.textContent='Deleting…';
      try{await AG.post('deletePerson',{id:savedId});AG.st.people=AG.st.people.filter(x=>x.ID!==savedId);savedId=null;AG.emit();m.close()}catch(e){msg.textContent='Could not delete. Try again.'}
    });
  });
}

function wire(){
  $('rAdd').addEventListener('click',()=>editPerson(null));
  $('rRefresh').addEventListener('click',()=>AG.load());
  $('rQ').addEventListener('input',render);
  $('rRoles').addEventListener('click',e=>{const b=e.target.closest('[data-role]');if(!b)return;roleFilter=b.dataset.role;render()});
  const board=$('rBoard');
  board.addEventListener('click',e=>{
    if(e.target.closest('.rc-move'))return;
    const c=e.target.closest('.rcard');if(c)editPerson(AG.st.people.find(p=>p.ID===c.dataset.id));
  });
  board.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList.contains('rcard'))editPerson(AG.st.people.find(p=>p.ID===e.target.dataset.id))});
  board.addEventListener('change',e=>{const s=e.target.closest('[data-move]');if(s)move(s.dataset.move,s.value)});
  board.addEventListener('dragstart',e=>{const c=e.target.closest('.rcard');if(!c)return;e.dataTransfer.setData('text/plain',c.dataset.id);e.dataTransfer.effectAllowed='move';c.classList.add('dragging')});
  board.addEventListener('dragend',e=>{const c=e.target.closest('.rcard');c&&c.classList.remove('dragging');board.querySelectorAll('.rcol.over').forEach(x=>x.classList.remove('over'))});
  board.addEventListener('dragover',e=>{const col=e.target.closest('.rcol');if(!col)return;e.preventDefault();board.querySelectorAll('.rcol.over').forEach(x=>x!==col&&x.classList.remove('over'));col.classList.add('over')});
  board.addEventListener('drop',e=>{const col=e.target.closest('.rcol');if(!col)return;e.preventDefault();col.classList.remove('over');const id=e.dataTransfer.getData('text/plain');if(id)move(id,col.dataset.stage)});
  AG.on(()=>{if(!$('view-rel').hidden)render()});
}

window.AGRel={editPerson,ROLES};
window.initRel=function(){if(!started){started=true;wire()}render()};
if(!$('view-rel').hidden)window.initRel();
})();
