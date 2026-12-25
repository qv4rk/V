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

export function mountEarthMap(dialog, setup, setupButton, allowSetup=false) {
  const title = dialog.querySelector('h2');
  const satellite = dialog.querySelector('[data-imagery]');
  const streets = dialog.querySelector('[data-map]');
  const satelliteButton = dialog.querySelector('[data-satellite]');
  const streetButton = dialog.querySelector('[data-streets]');
  const sourceButton=dialog.querySelector('[data-imagery-source]');
  const link = dialog.querySelector('header a');
  const note = dialog.querySelector('[data-polar-limit]');
  const credit = dialog.querySelector('[data-hybrid-credit]');
  const storageKey='feisttech.hybrid-key';
  let key='';
  try{key=sessionStorage.getItem(storageKey)||'';}catch{}
  let links, view, useHybrid;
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
  function select(useSatellite) {
    if (!links) return;
    satelliteButton.setAttribute('aria-pressed',useSatellite);
    streetButton.setAttribute('aria-pressed',!useSatellite);
    satellite.hidden = !useSatellite;
    streets.hidden = useSatellite;
    const hybrid=useSatellite && useHybrid;
    const hybridMap=hybrid ? hybridURL(key,...view) : null;
    link.href = (useSatellite ? (hybridMap||links.satelliteFull) : links.full).href;
    link.textContent = useSatellite ? (hybrid ? 'Open in MapTiler' : 'Open in ArcGIS') : 'Open in OpenStreetMap';
    credit.hidden=!hybrid;
    sourceButton.hidden=!key || !useSatellite;
    sourceButton.textContent=hybrid?'Use Esri imagery':'Use Satellite Hybrid';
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
  dialog.addEventListener('close', () => { if (!dialog.open) clearMaps(); });
  return (latitude, longitude, name = 'Earth map', city = false) => {
    links = mapLinks(latitude, longitude, city);
    view=[latitude,longitude,city];
    useHybrid=!!key;
    title.textContent = name;
    satellite.title = `Satellite imagery near ${name}`;
    streets.title = `OpenStreetMap near ${name}`;
    note.hidden = !links.clipped;
    clearMaps();
    if (!dialog.open) dialog.showModal();
    select(false);
  };
}
