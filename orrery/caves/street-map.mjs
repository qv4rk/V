import {loadIrelandCaves} from './ireland.mjs?v=cave-list1';

let leaflet;
function asset(element, url, checksum) {
  return new Promise((resolve,reject)=>{
    element.integrity=checksum;
    element.crossOrigin='anonymous';
    if(element.tagName==='LINK'){
      element.rel='stylesheet';
      element.href=url;
    }else element.src=url;
    element.onload=resolve;
    element.onerror=()=>{element.remove();reject(new Error('Could not load the street map renderer.'));};
    document.head.append(element);
  });
}
function renderer() {
  leaflet ??= Promise.all([
    asset(document.createElement('link'),'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
      'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='),
    asset(document.createElement('script'),'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
      'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=')
  ]).then(()=>globalThis.L).catch(error=>{leaflet=null;throw error;});
  return leaflet;
}

export async function mountCaveStreetMap(container) {
  const [L,caves]=await Promise.all([renderer(),loadIrelandCaves()]);
  const map=L.map(container,{maxZoom:19,scrollWheelZoom:true});
  const street=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  });
  const imagery=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
    maxZoom:19,attribution:'Imagery © <a href="https://goto.arcgisonline.com/maps/World_Imagery">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community'
  });
  let basemap=street,hybrid,hybridKey;
  street.addTo(map);
  map.attributionControl.addAttribution('Caves © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  const markers=new Map();
  for(const cave of caves){
    const pin=L.circleMarker([cave.latitude,cave.longitude],{
      radius:cave.hasPhoto?6:5,color:'#241a2f',weight:1.5,fillOpacity:.98,
      fillColor:cave.hasPhoto?'#ffc76e':'#c08ef0'
    }).addTo(map);
    const popup=document.createElement('div');
    const title=document.createElement('strong');
    const link=document.createElement('a');
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('cave',cave.source_id);
    title.textContent=cave.label;
    link.textContent='Open cave details';
    link.href=url.href;
    popup.append(title,document.createElement('br'),link);
    pin.bindPopup(popup);
    markers.set(cave.source_id,pin);
  }
  const centerPin=L.circleMarker([0,0],{
    radius:5,color:'#fff',weight:2,fillColor:'#346c87',fillOpacity:1,interactive:false
  });
  return {
    setBasemap(satellite,key){
      if(key&&key!==hybridKey){
        hybridKey=key;
        const params=new URLSearchParams({key});
        hybrid=L.tileLayer('https://api.maptiler.com/maps/hybrid-v4/256/{z}/{x}/{y}.png?'+params,{
          maxZoom:19,attribution:'© <a href="https://www.maptiler.com/copyright/">MapTiler</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        });
      }
      const next=satellite?(key?hybrid:imagery):street;
      if(next!==basemap){next.addTo(map);basemap.remove();basemap=next;}
    },
    getCenter(){return map.getCenter();},
    center(latitude,longitude,{city=false,regional=false,caveId=null,label='Map center'}={}){
      map.closePopup();
      centerPin.remove();
      map.invalidateSize({pan:false});
      const center=L.latLng(latitude,longitude);
      const zoom=regional ? Math.min(11,map.getBoundsZoom(
        L.latLngBounds([latitude-.20,longitude-.19],[latitude+.20,longitude+.19]),false,[28,28]
      )) : city?13:15;
      map.setView(center,zoom,{animate:false});
      if(caveId&&markers.has(caveId))markers.get(caveId).openPopup();
      else{
        const title=document.createElement('span');
        title.textContent=label;
        centerPin.setLatLng(center).unbindTooltip().bindTooltip(title,{direction:'bottom',opacity:1});
        centerPin.addTo(map);
        if(regional)centerPin.openTooltip();
      }
    },
    refresh(){map.invalidateSize({animate:false});}
  };
}
