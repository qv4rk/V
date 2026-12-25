const mercatorLimit = 85.05112878;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function mapLinks(latitude, longitude, city = false) {
  const lat = clamp(latitude, -mercatorLimit, mercatorLimit);
  const lon = clamp(longitude, -180, 180);
  const dy = city ? .031 : .009;
  const dx = Math.min(.45, dy * 1.55 / Math.cos(lat * Math.PI / 180));
  const west = clamp(lon - dx, -180, 180 - 2 * dx);
  const south = clamp(lat - dy, -mercatorLimit, mercatorLimit - 2 * dy);
  const embed = new URL('https://www.openstreetmap.org/export/embed.html');
  embed.searchParams.set('bbox', [west, south, west + 2 * dx, south + 2 * dy].join(','));
  embed.searchParams.set('layer', 'mapnik');
  embed.searchParams.set('marker', [lat, lon].join(','));
  const full = new URL('https://www.openstreetmap.org/');
  full.searchParams.set('mlat', lat);
  full.searchParams.set('mlon', lon);
  full.hash = `map=${city ? 13 : 15}/${lat}/${lon}`;
  const imageryID = '39858979a6ba4cfd96005bbe9bd4cf82';
  const satellite = new URL('https://www.arcgis.com/apps/Embed/index.html');
  const satelliteFull = new URL('https://www.arcgis.com/apps/mapviewer/index.html');
  for (const url of [satellite,satelliteFull]){
    url.searchParams.set('webmap',imageryID);
    url.searchParams.set('center',`${lon},${lat}`);
    url.searchParams.set('level',city?'13':'15');
    url.searchParams.set('marker',`${lon};${lat};4326`);
  }
  satellite.searchParams.set('zoom','true');
  satellite.searchParams.set('scale','true');
  return {embed, full, satellite, satelliteFull, clipped: Math.abs(latitude) > mercatorLimit};
}

export function hybridURL(key,latitude,longitude,city=false) {
  const url=new URL('https://api.maptiler.com/maps/hybrid-v4/');
  url.searchParams.set('key',key);
  url.hash=`${city?13:15}/${clamp(latitude,-mercatorLimit,mercatorLimit)}/${clamp(longitude,-180,180)}/0/30`;
  return url;
}

export function mountEarthMap(dialog, setup, setupButton, allowSetup=false, caveLayerEnabled=()=>false) {
  const title = dialog.querySelector('h2');
  const satellite = dialog.querySelector('[data-imagery]');
  const streets = dialog.querySelector('[data-map]');
  const streetCanvas=dialog.querySelector('#street-cave-map');
  const satelliteButton = dialog.querySelector('[data-satellite]');
  const streetButton = dialog.querySelector('[data-streets]');
  const sourceButton=dialog.querySelector('[data-imagery-source]');
  const link = dialog.querySelector('header a');
  const note = dialog.querySelector('[data-polar-limit]');
  const credit = dialog.querySelector('[data-hybrid-credit]');
  const storageKey='feisttech.hybrid-key';
  let key='';
  try{key=sessionStorage.getItem(storageKey)||'';}catch{}
  const caveButton=dialog.querySelector('[data-cave-list]');
  const cavePanel=dialog.querySelector('#map-cave-panel');
  const caveFilter=dialog.querySelector('#map-cave-filter');
  const caveStatus=dialog.querySelector('#map-cave-status');
  const caveResults=dialog.querySelector('#map-cave-results');
  let links,view,useHybrid,satelliteSelected=false,caves,caveRequest=0;
  let streetMap,streetLoading,streetVersion=0,streetCentered=false;
  let withCaves=false,locationName='',regional=false,caveId=null;
  const nearIreland=(lat,lon)=>lat>=51.35&&lat<=55.5&&lon>=-10.7&&lon<=-5.4;
  function configure(value){
    key=value;
    try{
      if(key)sessionStorage.setItem(storageKey,key);
      else sessionStorage.removeItem(storageKey);
    }catch{}
    setup.querySelector('input').value='';
    const url=new URL(location.href);
    url.searchParams.delete('maptiler');
    history.replaceState(null,'',url);
    setup.close();
  }
  setup.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    const input=setup.querySelector('input');
    const value=input.value.trim();
    if(value)configure(value);
  };
  setup.querySelector('[data-use-esri]').onclick=()=>configure('');
  setupButton.hidden=!allowSetup;
  setupButton.onclick=()=>setup.showModal();
  async function showCaveMap(useSatellite) {
    const version=++streetVersion;
    streetCanvas.hidden=false;
    streets.hidden=true;
    satellite.hidden=true;
    try{
      if(!streetMap){
        streetLoading??=import('./caves/street-map.mjs?v=layer2')
          .then(({mountCaveStreetMap})=>mountCaveStreetMap(streetCanvas))
          .finally(()=>{streetLoading=null;});
        streetMap=await streetLoading;
      }
      if(version!==streetVersion||!dialog.open)return;
      streetMap.setBasemap(useSatellite,useSatellite&&useHybrid?key:'');
      if(!streetCentered){
        streetMap.center(view[0],view[1],{city:view[2],regional,caveId,label:locationName});
        streetCentered=true;
      }else streetMap.refresh();
    }catch{
      if(version!==streetVersion||!dialog.open)return;
      streetCanvas.hidden=true;
      const fallback=useSatellite?satellite:streets;
      const hybrid=useSatellite&&useHybrid;
      fallback.hidden=false;
      fallback.referrerPolicy=hybrid?'origin':'no-referrer';
      fallback.src=useSatellite?(hybrid?hybridURL(key,...view):links.satellite).href:links.embed.href;
    }
  }
  function select(useSatellite) {
    if (!links) return;
    satelliteSelected=useSatellite;
    streetVersion++;
    streetCanvas.hidden=true;
    satelliteButton.setAttribute('aria-pressed',useSatellite);
    streetButton.setAttribute('aria-pressed',!useSatellite);
    satellite.hidden = !useSatellite||withCaves;
    streets.hidden = useSatellite||withCaves;
    const hybrid=useSatellite && useHybrid;
    const hybridMap=hybrid ? hybridURL(key,...view) : null;
    link.href = (useSatellite ? (hybridMap||links.satelliteFull) : links.full).href;
    link.textContent = useSatellite ? (hybrid ? 'Open in MapTiler' : 'Open in ArcGIS') : 'Open in OpenStreetMap';
    credit.hidden=!hybrid||withCaves;
    sourceButton.hidden=!key || !useSatellite;
    sourceButton.textContent=hybrid?'Use Esri imagery':'Use Satellite Hybrid';
    if(withCaves){
      showCaveMap(useSatellite);
      return;
    }
    const frame = useSatellite ? satellite : streets;
    if (!frame.hasAttribute('src')){
      frame.referrerPolicy=hybrid?'origin':'no-referrer';
      frame.src=(useSatellite?(hybridMap||links.satellite):links.embed).href;
    }
  }
  satelliteButton.onclick = () => select(true);
  streetButton.onclick = () => select(false);
  sourceButton.onclick=()=>{
    useHybrid=!useHybrid;
    satellite.removeAttribute('src');
    select(true);
  };
  const clearMaps = () => { satellite.removeAttribute('src'); streets.removeAttribute('src'); };
  function center(latitude,longitude,name,city,area=false,id=null) {
    links=mapLinks(latitude,longitude,city);
    view=[latitude,longitude,city];
    regional=area;
    caveId=id;
    locationName=name;
    streetCentered=false;
    title.textContent=name;
    satellite.title=`Satellite imagery near ${name}`;
    streets.title=`OpenStreetMap near ${name}`;
    note.hidden=!links.clipped;
    clearMaps();
  }
  function closeCaveList() {
    caveRequest++;
    cavePanel.hidden=true;
    caveFilter.value='';
    caveButton.setAttribute('aria-expanded','false');
  }
  function renderCaves() {
    if(!caves||!view)return;
    const query=caveFilter.value.trim().toLocaleLowerCase();
    const position=streetMap&&streetCentered?streetMap.getCenter():null;
    const [lat,lon]=position?[position.lat,position.lng]:view;
    const lonScale=Math.cos(lat*Math.PI/180);
    const distance=cave=>(cave.latitude-lat)**2+((cave.longitude-lon)*lonScale)**2;
    const matches=caves.filter(cave=>cave.label.toLocaleLowerCase().includes(query)).sort((a,b)=>distance(a)-distance(b));
    const rows=document.createDocumentFragment();
    for(const cave of matches){
      const row=document.createElement('li');
      const button=document.createElement('button');
      const dot=document.createElement('span');
      button.type='button';
      dot.className=cave.hasPhoto?'cave-dot photo':'cave-dot';
      dot.setAttribute('aria-hidden','true');
      if(cave.hasPhoto)button.setAttribute('aria-label',`${cave.label}, photo available`);
      button.append(dot,cave.label);
      button.onclick=()=>{
        center(cave.latitude,cave.longitude,cave.label,false,false,cave.source_id);
        select(satelliteSelected);
        closeCaveList();
        caveButton.focus();
      };
      row.append(button);
      rows.append(row);
    }
    caveResults.replaceChildren(rows);
    caveResults.scrollTop=0;
    caveStatus.textContent=matches.length ? `${matches.length} ${matches.length===1?'cave':'caves'} · nearest first` : 'No caves match your search.';
  }
  caveFilter.oninput=renderCaves;
  caveButton.onclick=async()=>{
    if(!cavePanel.hidden){closeCaveList();return;}
    cavePanel.hidden=false;
    caveButton.setAttribute('aria-expanded','true');
    const request=++caveRequest;
    if(!caves){
      caveStatus.textContent='Loading Ireland caves…';
      try{
        const {loadIrelandCaves}=await import('./caves/ireland.mjs?v=cave-list1');
        caves=await loadIrelandCaves();
      }catch{
        if(request===caveRequest)caveStatus.textContent='Could not load caves. Close and reopen the list to retry.';
        return;
      }
    }
    if(request===caveRequest)renderCaves();
  };
  dialog.addEventListener('close', () => {
    if(!dialog.open){
      streetVersion++;
      clearMaps();
      closeCaveList();
      streetCanvas.hidden=true;
    }
  });
  return (latitude, longitude, name = 'Earth map', city = false, area = false) => {
    useHybrid=!!key;
    withCaves=caveLayerEnabled()||nearIreland(latitude,longitude);
    center(latitude,longitude,name,city,area);
    closeCaveList();
    caveButton.hidden=!withCaves;
    if(!dialog.open)dialog.showModal();
    select(false);
  };
}
