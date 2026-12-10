// Market Snapshot: the nine target ZIPs, drawn from the ZIP data inside the locked page (Z and ORDER).
(function(){
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'$'+Math.round(n).toLocaleString('en-US');
let started=false,sortKey='tierRank',sortDir=1;
const tierCls=t=>t==='Tier 1'?'good':t.startsWith('Tier 2')?'info':t==='Tier 3'?'warn':'bad';
const tierRank=t=>t==='Tier 1'?1:t.startsWith('Tier 2')?2:t==='Tier 3'?3:4;

function data(){
  return ORDER.map(zip=>{const z=Z[zip];return Object.assign({zip,tierRank:tierRank(z.tier),rentPct:z.rent*12/z.income,p2r:z.value/(z.rent*12)},z)});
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

function cards(){
  $('snCards').innerHTML=data().map(z=>'<div class="zc"><div class="zc-h"><b>'+z.zip+'</b><span class="pill '+tierCls(z.tier)+'">'+esc(z.tier)+'</span></div>'+
    '<div style="font-size:12px;color:var(--muted)">Demand: '+esc(z.demand)+' · '+esc(z.feel)+'</div>'+
    '<div class="kv"><div><div class="k">Median rent</div><div class="v">'+money(z.rent)+'</div></div><div><div class="k">Home value</div><div class="v">'+money(z.value)+'</div></div>'+
    '<div><div class="k">Household income</div><div class="v">'+money(z.income)+'</div></div><div><div class="k">Renters</div><div class="v">'+z.renters+'%</div></div>'+
    '<div><div class="k">Rent ÷ income</div><div class="v">'+(z.rentPct*100).toFixed(0)+'%</div></div><div><div class="k">Price-to-rent</div><div class="v">'+z.p2r.toFixed(1)+'</div></div>'+
    '<div><div class="k">Occupancy</div><div class="v">'+z.occ+'%</div></div><div><div class="k">Housing age</div><div class="v">'+z.age+' yrs</div></div></div>'+
    '<div class="gr"><span>Nightlife<b>'+esc(z.night)+'</b></span><span>Commute<b>'+esc(z.commute)+'</b></span><span>Jobs<b>'+esc(z.jobs)+'</b></span><span>Schools<b>'+esc(z.schools)+'</b></span></div>'+
    '<p>'+esc(z.note)+'</p>'+
    '<div class="zb"><button class="btn" type="button" data-an="'+z.zip+'">Analyze here</button><button class="btn" type="button" data-ld="'+z.zip+'">View leads</button></div></div>').join('');
}

const COLS=[['zip','ZIP',x=>x.zip],['tierRank','Tier',x=>'<span class="pill '+tierCls(x.tier)+'">'+esc(x.tier)+'</span>'],['rent','Rent',x=>money(x.rent)],['value','Home value',x=>money(x.value)],['income','Income',x=>money(x.income)],['renters','Renters',x=>x.renters+'%'],['rentPct','Rent ÷ income',x=>(x.rentPct*100).toFixed(0)+'%'],['p2r','Price-to-rent',x=>x.p2r.toFixed(1)],['occ','Occupancy',x=>x.occ+'%'],['age','Housing age',x=>x.age],['pop','People / acre',x=>x.pop],['jpa','Jobs / acre',x=>x.jpa.toFixed(2)],['newc','New construction',x=>x.newc],['rented','Rented houses',x=>x.rented+'%']];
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

function renderAll(){bars();cards();table()}
window.initSnapshot=function(){
  if(!started){started=true;
    $('snTable').addEventListener('click',e=>{const th=e.target.closest('th[data-k]');if(!th)return;const k=th.dataset.k;sortDir=k===sortKey?-sortDir:1;sortKey=k;table()});
    $('snCards').addEventListener('click',e=>{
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
