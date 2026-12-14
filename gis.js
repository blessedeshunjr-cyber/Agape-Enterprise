// GIS CLT Map: Mecklenburg County public parcel data on a Leaflet map.
(function(){
const B='https://meckgis.mecklenburgcountync.gov/server/rest/services';
const OWN=B+'/TaxParcel_Camaownershipvalues/FeatureServer/0/query';
const CAMA=B+'/TaxParcel_camadata/FeatureServer/0/query';
const PARCEL_ZOOM=16;
const BOUND=B+'/CountyBoundary/FeatureServer/0/query';
let countyRings=null,searched=false;
let map,parcels,selected,loadCtl,moveTimer,sugTimer,sugSeq=0,current=null,bases,baseName='aerial';

const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>n==null||n===''||isNaN(n)?'—':'$'+Math.round(Number(n)).toLocaleString('en-US');
const num=n=>n==null||n===''||isNaN(n)||Number(n)===0?'—':Number(n).toLocaleString('en-US');
const date=ms=>ms?new Date(ms).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'America/New_York'}):'—';
const title=s=>String(s||'').toLowerCase().replace(/\b([a-z])/g,c=>c.toUpperCase()).replace(/\b(Nc|Llc|Lp|Inc|Ii|Iii|Iv|Ne|Nw|Se|Sw)\b/g,w=>w.toUpperCase());
const sq=s=>String(s).replace(/'/g,"''");

async function q(url,params,signal){
  const body=new URLSearchParams(Object.assign({f:'json'},params));
  const r=await fetch(url+'?'+body.toString(),{signal});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  if(d.error)throw new Error(d.error.message||'County service error');
  return d;
}

const SUFFIX={DRIVE:'DR',STREET:'ST',ROAD:'RD',AVENUE:'AVE',LANE:'LN',COURT:'CT',CIRCLE:'CIR',PLACE:'PL',BOULEVARD:'BLVD',PARKWAY:'PKWY',TRAIL:'TRL',TERRACE:'TER',HIGHWAY:'HWY',NORTH:'N',SOUTH:'S',EAST:'E',WEST:'W'};
function normAddr(t){
  let s=String(t).toUpperCase().replace(/[.,#]/g,' ').replace(/[%_]/g,'').replace(/\s+/g,' ').trim();
  s=s.replace(/\s+\d{5}(-\d{4})?$/,'').replace(/\s+NORTH CAROLINA$/,' NC');
  return s.split(' ').map(w=>SUFFIX[w]||w).join(' ');
}

function setHint(t){const h=document.getElementById('ghint');if(!h)return;h.textContent=t||'';h.hidden=!t}
function inCounty(lat,lng){
  if(!countyRings)return true;
  let inside=false;
  for(const ring of countyRings){for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];if(((yi>lat)!==(yj>lat))&&(lng<(xj-xi)*(lat-yi)/(yj-yi)+xi))inside=!inside}}
  return inside;
}
async function loadBoundary(){
  try{
    const d=await q(BOUND,{f:'geojson',where:'1=1',outFields:'',outSR:'4326',maxAllowableOffset:'0.0002'});
    const f=d.features&&d.features[0];if(!f)return;
    const g=f.geometry,polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
    countyRings=polys.map(p=>p[0]);
    const world=[[-89,-179],[-89,179],[89,179],[89,-179]];
    L.polygon([world,...countyRings.map(r=>r.map(([x,y])=>[y,x]))],{pane:'bound',stroke:false,fillColor:'#c62828',fillOpacity:.07,interactive:false}).addTo(map);
    const line=L.geoJSON(d,{pane:'bound',interactive:false,style:{color:'#d32f2f',weight:2.5,opacity:.75,fill:false}}).addTo(map);
    if(!searched)map.fitBounds(line.getBounds(),{padding:[16,16]});
    const lg=document.createElement('div');lg.className='glegend';lg.innerHTML='<i></i>Searchable area: Mecklenburg County';document.querySelector('.gmap').appendChild(lg);
  }catch(e){}
}
function outsideMsg(){showPanel('<div class="empty"><b>Outside Mecklenburg County</b>This map only has records for properties inside the red line. For other counties, use that county\'s own GIS site.</div>')}
function updateHint(){if(map.getZoom()<PARCEL_ZOOM)setHint('Zoom in to see parcel lines, or search an address');else setHint('')}

function parcelStyle(){return baseName==='aerial'?{color:'#ffffff',weight:1,opacity:.85,fillOpacity:0}:{color:'#15291f',weight:1,opacity:.75,fillOpacity:0}}

async function loadParcels(){
  if(!map)return;
  if(map.getZoom()<PARCEL_ZOOM){parcels.clearLayers();updateHint();return}
  if(loadCtl)loadCtl.abort();loadCtl=new AbortController();
  const b=map.getBounds();
  setHint('Loading parcels…');
  try{
    const d=await q(OWN,{f:'geojson',where:'1=1',geometry:JSON.stringify({xmin:b.getWest(),ymin:b.getSouth(),xmax:b.getEast(),ymax:b.getNorth(),spatialReference:{wkid:4326}}),geometryType:'esriGeometryEnvelope',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'pid,situsaddress1',outSR:'4326',resultRecordCount:'2000'},loadCtl.signal);
    parcels.clearLayers();parcels.addData(d);setHint('');
  }catch(e){if(e.name!=='AbortError')setHint('County parcel lines are not responding. Try moving the map again.')}
}

function showPanel(html){document.getElementById('gpanel').innerHTML=html}
function panelError(){showPanel('<div class="empty"><b>County data is not responding</b>Mecklenburg County\'s parcel service did not answer. Try again in a minute, or <a href="https://polaris3g.mecklenburgcountync.gov/" target="_blank" rel="noopener">open Polaris ↗</a>.</div>')}

async function selectPid(pid,fit){
  showPanel('<div class="empty"><b>Loading property…</b>Pulling county records.</div>');
  try{
    const [geo,own,cama]=await Promise.all([
      q(OWN,{f:'geojson',where:"pid='"+sq(pid)+"'",outFields:'pid',outSR:'4326',returnGeometry:'true'}),
      q(OWN,{where:"pid='"+sq(pid)+"'",outFields:'*',returnGeometry:'false'}),
      q(CAMA,{where:"pid='"+sq(pid)+"'",outFields:'*',returnGeometry:'false'})
    ]);
    if(selected)map.removeLayer(selected);
    if(geo.features&&geo.features.length){
      selected=L.geoJSON(geo,{style:{color:'#ffcc00',weight:3.5,opacity:1,fillColor:'#ffcc00',fillOpacity:.18},interactive:false}).addTo(map);
      if(fit)map.fitBounds(selected.getBounds(),{maxZoom:19,padding:[40,40]});
    }
    const o=(own.features[0]||{}).attributes||{};
    const camaRows=(cama.features||[]).map(f=>f.attributes);
    const c=camaRows.sort((a,b)=>(b.yearid||0)-(a.yearid||0))[0]||{};
    render(pid,o,c,camaRows.length,geo.features&&geo.features[0]);
  }catch(e){panelError()}
}

function render(pid,o,c,nBldg,feat){
  const juris=(o.situsaddress1juris||o.municipality_desc||'').toUpperCase();
  let street=(o.situsaddress1||c.address||'').toUpperCase().trim();
  if(juris&&street.endsWith(' '+juris+' NC'))street=street.slice(0,-(juris.length+4));
  else street=street.replace(/\s+NC$/,'');
  const streetT=title(street),cityT=title(juris||'Charlotte');
  const owner=o.full_owner_name||[c.ownrfrstnme,c.ownrlstnme].filter(Boolean).join(' ');
  const mail1=(o.txt_mailaddr1||c.mailaddr1||'').toUpperCase().trim();
  const mailLine=[o.txt_mailaddr1,o.txt_mailaddr2].filter(Boolean).map(title).join(', ')+(o.txt_city?', '+title(o.txt_city)+', '+(o.txt_state||'')+' '+(o.txt_zipcode||''):'');
  const pills=[];
  if(mail1&&street){pills.push(mail1===street?'<span class="pill good">Owner-occupied</span>':'<span class="pill info">Absentee owner</span>')}
  if(/\b(LLC|INC|LP|LLP|TRUST|CORP|COMPANY|PROPERTIES|HOLDINGS)\b/i.test(owner))pills.push('<span class="pill warn">Entity owner</span>');
  const units=Number(c.resunits)||0;
  if(units>=2)pills.push('<span class="pill good">'+units+' units</span>');
  if(nBldg>1)pills.push('<span class="pill info">'+nBldg+' building records</span>');
  const baths=[c.fullbath?c.fullbath+' full':'',c.halfbath?c.halfbath+' half':''].filter(Boolean).join(', ')||'—';
  const salePrice=o.amt_price!=null?o.amt_price:c.saleprice;
  const saleDate=o.dte_dateofsale||c.saledate;
  let lat=null,lng=null;
  if(feat){const bb=L.geoJSON(feat).getBounds().getCenter();lat=bb.lat;lng=bb.lng}
  const full=streetT+', '+cityT+', NC';
  current={street:streetT,year:c.yearbuilt||'',units:units};
  const kv=rows=>'<dl class="gkv">'+rows.filter(r=>r[1]!=null).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>';
  const zil='https://www.zillow.com/homes/'+encodeURIComponent(full.replace(/,/g,'').replace(/\s+/g,'-'))+'_rb/';
  const sv=lat!=null?'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint='+lat.toFixed(6)+','+lng.toFixed(6):'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(full);
  showPanel(
    '<h2>'+esc(streetT||'Parcel '+pid)+'</h2><div class="sub2">'+esc(cityT)+', NC · Parcel '+esc(pid)+'</div>'+
    '<div class="gpills">'+pills.join('')+'</div>'+
    '<div class="gbig"><div><div class="k">Assessed value</div><div class="v">'+money(o.amt_totalvalue!=null?o.amt_totalvalue:c.totalvalue)+'</div></div><div><div class="k">Last sale</div><div class="v">'+(salePrice?money(salePrice):'—')+'</div></div></div>'+
    '<div class="gsec">Owner</div>'+kv([['Owner',title(owner)||'—'],['Mailing address',mailLine||'—']])+
    '<div class="gsec">Building</div>'+kv([['Use',title(o.txt_propertyuse_desc||c.landuse_description)||'—'],['Type',title(c.bldgtype)||'—'],['Units',units?String(units):'—'],['Year built',c.yearbuilt?String(c.yearbuilt):'—'],['Heated sq ft',num(c.heatedarea)],['Bedrooms',num(c.bedrooms)],['Baths',baths],['Stories',title(c.storyheight)||'—'],['Exterior',title(c.extwall)||'—'],['Heat',title(c.heat)||'—'],['Grade',title(c.grade)||'—']])+
    '<div class="gsec">Value</div>'+kv([['Land',money(o.amt_landvalue!=null?o.amt_landvalue:c.totlandval)],['Building',money(o.amt_netbldgvalue!=null?o.amt_netbldgvalue:c.totalbldgval)],['Extra features',money(o.amt_extrafeaturevalue)],['Total assessed',money(o.amt_totalvalue!=null?o.amt_totalvalue:c.totalvalue)]])+
    '<div class="gsec">Sale and land</div>'+kv([['Sale date',date(saleDate)],['Sale price',salePrice?money(salePrice):'Not recorded'],['Deed type',c.typeofdeed||'—'],['Deed book / page',(o.txt_deedbook||c.deed_book||'—')+' / '+(o.txt_deedpage||c.deed_page||'—')],['Acres',o.num_totalac!=null?Number(o.num_totalac).toFixed(2):(c.totalac||'—')],['Neighborhood',title(c.neighbordesc)||'—'],['Legal',o.txt_legaldesc||c.legaldesc||'—']])+
    '<div class="gact"><button class="btn pri" type="button" id="gUse">Use in Deal Analysis</button><div class="row"><a class="btn" href="'+esc(sv)+'" target="_blank" rel="noopener">Street View ↗</a><a class="btn" href="'+esc(zil)+'" target="_blank" rel="noopener">Zillow ↗</a></div></div>'+
    '<div class="src">Source: Mecklenburg County tax parcel records. Assessed value is the county tax value, not market value.</div>'
  );
  document.getElementById('gUse').addEventListener('click',useInDeal);
}

function useInDeal(){
  if(!current)return;
  S.address=current.street;const a=document.getElementById('addr');if(a)a.value=S.address;
  if(current.year){S.year=String(current.year);const y=document.getElementById('yr');if(y)y.value=S.year}
  if(current.units>=1&&current.units<=4)S.units=current.units;
  buildControls();window.render?window.render():null;
  if(location.hash!=='#analysis')history.pushState(null,'','#analysis');
  showView('analysis');window.scrollTo({top:0,behavior:'smooth'});
}

function hideSug(){const g=document.getElementById('gsug');g.hidden=true;g.innerHTML=''}
async function suggest(text){
  const g=document.getElementById('gsug'),seq=++sugSeq,raw=text.trim();
  if(raw.length<3){hideSug();return}
  let where;
  if(/^\d{8}$/.test(raw))where="pid='"+raw+"'";
  else{const n=normAddr(raw);if(n.length<3){hideSug();return}where="situsaddress1 LIKE '"+sq(n)+"%'"}
  g.hidden=false;g.innerHTML='<div class="m">Searching county records…</div>';
  try{
    const d=await q(OWN,{where,outFields:'pid,situsaddress1',returnGeometry:'false',orderByFields:'situsaddress1',resultRecordCount:'8'});
    if(seq!==sugSeq)return;
    const f=d.features||[];
    if(!f.length){g.innerHTML='<div class="m">No match. Try the house number and street name, like "4809 Malibu Dr".</div>';return}
    g.innerHTML=f.map(x=>'<button type="button" data-pid="'+esc(x.attributes.pid)+'">'+esc(title(x.attributes.situsaddress1))+'</button>').join('');
  }catch(e){if(seq===sugSeq)g.innerHTML='<div class="m">County search is not responding. Try again in a moment.</div>'}
}

function pick(pid,label){searched=true;hideSug();if(label)document.getElementById('gq').value=label;selectPid(pid,true)}

function setBase(name){
  baseName=name;
  Object.entries(bases).forEach(([k,ls])=>ls.forEach(l=>{if(k===name){if(!map.hasLayer(l))l.addTo(map)}else if(map.hasLayer(l))map.removeLayer(l)}));
  parcels.setStyle(parcelStyle());
  document.querySelectorAll('.gbase button').forEach(b=>{const on=b.dataset.base===name;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
}

window.initGIS=function(){
  if(map){setTimeout(()=>map.invalidateSize(),50);return}
  if(!window.L){showPanel('<div class="empty"><b>Map could not load</b>Refresh the page to try again.</div>');return}
  map=L.map('gmap',{preferCanvas:true,zoomControl:true,maxZoom:20}).setView([35.2271,-80.8431],12);
  const esri='https://server.arcgisonline.com/ArcGIS/rest/services/';
  bases={
    aerial:[L.tileLayer(esri+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'}),L.tileLayer(esri+'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,opacity:.9})],
    streets:[L.tileLayer(esri+'World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:19,maxZoom:20,attribution:'Map © Esri'})]
  };
  parcels=L.geoJSON(null,{style:parcelStyle,onEachFeature:(f,l)=>{l.on('click',e=>{L.DomEvent.stopPropagation(e);pick(f.properties.pid)})}}).addTo(map);
  map.createPane('bound');map.getPane('bound').style.zIndex=390;map.getPane('bound').style.pointerEvents='none';
  setBase('aerial');
  loadBoundary();
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  map.attributionControl.addAttribution('Parcels © Mecklenburg County');
  map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(loadParcels,250)});
  map.on('click',async e=>{
    if(!inCounty(e.latlng.lat,e.latlng.lng)){outsideMsg();return}
    if(map.getZoom()<14){map.setView(e.latlng,PARCEL_ZOOM);return}
    try{const d=await q(OWN,{where:'1=1',geometry:e.latlng.lng+','+e.latlng.lat,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'pid',returnGeometry:'false',resultRecordCount:'1'});
      if(d.features&&d.features.length)pick(d.features[0].attributes.pid);else showPanel('<div class="empty"><b>No parcel here</b>Streets and public right-of-way are not tax parcels. Tap inside a lot.</div>')}catch(err){panelError()}
  });
  document.querySelectorAll('.gbase button').forEach(b=>b.addEventListener('click',()=>setBase(b.dataset.base)));
  const inp=document.getElementById('gq'),sug=document.getElementById('gsug');
  inp.addEventListener('input',()=>{clearTimeout(sugTimer);sugTimer=setTimeout(()=>suggest(inp.value),300)});
  inp.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();const f=sug.querySelector('button');if(f)f.click();else{clearTimeout(sugTimer);suggest(inp.value)}}
    else if(e.key==='ArrowDown'){const f=sug.querySelector('button');if(f){e.preventDefault();f.focus()}}
    else if(e.key==='Escape')hideSug();
  });
  sug.addEventListener('click',e=>{const b=e.target.closest('button[data-pid]');if(b)pick(b.dataset.pid,b.textContent)});
  sug.addEventListener('keydown',e=>{const bs=[...sug.querySelectorAll('button')],i=bs.indexOf(document.activeElement);if(e.key==='ArrowDown'&&i<bs.length-1){e.preventDefault();bs[i+1].focus()}else if(e.key==='ArrowUp'){e.preventDefault();i>0?bs[i-1].focus():inp.focus()}else if(e.key==='Escape'){hideSug();inp.focus()}});
  document.addEventListener('click',e=>{if(!e.target.closest('.gsearch'))hideSug()});
  if(S.address&&!inp.value)inp.value=S.address;
  updateHint();
  setTimeout(()=>map.invalidateSize(),50);
};
window.gisSelect=function(pid){pid=String(pid).trim();if(/^\d{1,7}$/.test(pid))pid=pid.padStart(8,'0');window.initGIS();setTimeout(()=>{searched=true;pick(pid)},80)};
if(!document.getElementById('view-gis').hidden)window.initGIS();
})();
