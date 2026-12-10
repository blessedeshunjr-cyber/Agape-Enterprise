// Market Snapshot: the nine target ZIPs, drawn from the ZIP data inside the locked page (Z and ORDER).
(function(){
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'$'+Math.round(n).toLocaleString('en-US');
let started=false,sortKey='tierRank',sortDir=1;
const tierCls=t=>t==='Tier 1'?'good':t.startsWith('Tier 2')?'info':t==='Tier 3'?'warn':'bad';
const tierRank=t=>t==='Tier 1'?1:t.startsWith('Tier 2')?2:t==='Tier 3'?3:4;

function data(){
  const g=v=>{const m={'A+':1,'A':2,'A-':3,'B+':4,'B':5,'B-':6,'C+':7,'C':8,'C-':9,'D+':10,'D':11,'D-':12,'F':13};return m[v]||99};
  return ORDER.map(zip=>{const z=Z[zip];return Object.assign({zip,tierRank:tierRank(z.tier),rentPct:z.rent*12/z.income,p2r:z.value/(z.rent*12),nightN:g(z.night),commuteN:g(z.commute),jobsN:g(z.jobs),schoolsN:g(z.schools)},z)});
}

function bars(){
  const d=data().slice().sort((a,b)=>b.rent-a.rent),W=720,rowH=30,top=8,left=64,right=70,H=top+d.length*rowH+30;
  const max=Math.max(...d.map(x=>x.rent),S.rent)*1.08,X=v=>left+v/max*(W-left-right);
  let g='';
  d.forEach((x,i)=>{const y=top+i*rowH;
    g+='<text x="'+(left-10)+'" y="'+(y+18)+'" text-anchor="end" class="lbl">'+x.zip+'</text>'+
      '<rect x="'+left+'" y="'+(y+5)+'" width="'+(X(x.rent)-left).toFixed(1)+'" height="18" rx="3" fill="'+(x.tier==='Skip'?'var(--line)':'var(--brand)')+'"/>'+
      '<text x="'+(X(x.rent)+6).toFixed(1)+'" y="'+(y+18)+'">'+money(x.rent)+'</text>';});
  const ux=X(S.rent),yb=top+d.length*rowH;
  g+='<line x1="'+ux+'" x2="'+ux+'" y1="'+top+'" y2="'+yb+'" stroke="var(--gold)" stroke-width="2" stroke-dasharray="4 3"/><text x="'+ux+'" y="'+(yb+18)+'" text-anchor="middle" class="lbl">Your rent per unit '+money(S.rent)+'</text>';
  const svg=$('snBars');svg.setAttribute('viewBox','0 0 '+W+' '+(H+4));svg.innerHTML=g;
}

const COLS=[['zip','ZIP',x=>'<b title="'+esc(x.note)+'">'+x.zip+'</b><div class="zact"><button type="button" data-ld="'+x.zip+'">Leads</button><button type="button" data-an="'+x.zip+'">Analyze</button></div>'],['tierRank','Tier',x=>'<span class="pill '+tierCls(x.tier)+'">'+esc(x.tier)+'</span>'],['rent','Rent',x=>money(x.rent)],['value','Home value',x=>money(x.value)],['income','Income',x=>money(x.income)],['renters','Renters',x=>x.renters+'%'],['rentPct','Rent ÷ income',x=>(x.rentPct*100).toFixed(0)+'%'],['p2r','Price-to-rent',x=>x.p2r.toFixed(1)],['occ','Occupancy',x=>x.occ+'%'],['age','Housing age',x=>x.age],['pop','People / acre',x=>x.pop],['jpa','Jobs / acre',x=>x.jpa.toFixed(2)],['newc','New construction',x=>x.newc],['rented','Rented houses',x=>x.rented+'%'],['nightN','Nightlife',x=>'<span class="gr">'+esc(x.night)+'</span>'],['commuteN','Commute',x=>'<span class="gr">'+esc(x.commute)+'</span>'],['jobsN','Jobs',x=>'<span class="gr">'+esc(x.jobs)+'</span>'],['schoolsN','Schools',x=>'<span class="gr">'+esc(x.schools)+'</span>']];
function table(){
  const d=data().sort((a,b)=>{const A=a[sortKey],B=b[sortKey];return (A>B?1:A<B?-1:0)*sortDir});
  $('snTable').innerHTML='<thead><tr>'+COLS.map(([k,l])=>'<th data-k="'+k+'"'+(k===sortKey?' aria-sort="'+(sortDir>0?'ascending':'descending')+'"':'')+'>'+l+(k===sortKey?(sortDir>0?' ▲':' ▼'):'')+'</th>').join('')+'</tr></thead><tbody>'+
    d.map(x=>'<tr'+(x.zip===S.zip?' class="hl"':'')+'>'+COLS.map(([,,f])=>'<td>'+f(x)+'</td>').join('')+'</tr>').join('')+'</tbody>';
}

function exportCsv(){
  const head=['ZIP','Tier','Demand','Median monthly rent','Median home value','Median household income','Renters %','Rent as % of income','Price-to-annual-rent','Nightlife','Commute','Jobs','Schools','Area feel','Housing age (yrs)','Occupancy %','People per acre','Jobs per acre','New construction (median)','Rented houses %','Notes'];
  const rows=data().map(z=>[z.zip,z.tier,z.demand,z.rent,z.value,z.income,z.renters,(z.rentPct*100).toFixed(1),z.p2r.toFixed(1),z.night,z.commute,z.jobs,z.schools,z.feel,z.age,z.occ,z.pop,z.jpa,z.newc,z.rented,z.note]);
  const csv=[head].concat(rows).map(r=>r.map(v=>{v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv'}));a.download='Agape_Market_Snapshot.csv';a.click();
}

function renderAll(){bars();table()}
window.initSnapshot=function(){
  if(!started){started=true;
    $('snTable').addEventListener('click',e=>{const th=e.target.closest('th[data-k]');if(!th)return;const k=th.dataset.k;sortDir=k===sortKey?-sortDir:1;sortKey=k;table()});
    $('snTable').addEventListener('click',e=>{
      const an=e.target.closest('[data-an]'),ld=e.target.closest('[data-ld]');
      if(an){S.zip=Number(an.dataset.an);$('zipSel').value=S.zip;window.render();history.pushState(null,'','#analysis');showView('analysis');window.scrollTo({top:0,behavior:'smooth'})}
      if(ld){history.pushState(null,'','#leads');showView('leads');window.leadsFilterZip&&window.leadsFilterZip(ld.dataset.ld)}
    });
    $('snExport').addEventListener('click',exportCsv);
  }
  renderAll();
};
if(!$('view-snapshot').hidden)window.initSnapshot();
})();
