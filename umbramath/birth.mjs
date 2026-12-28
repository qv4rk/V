import * as T from 'three';
import {Astronomy as A} from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';
import './chart-core.js';
import {renderChart,exportChart} from './birth-art.mjs?v=scene3';

const $=id=>document.getElementById(id);
const core=globalThis.createNatalEngine(A);
const deg=Math.PI/180;
const assets=new Map();
function local(name){
  if(!assets.has(name)) assets.set(name,new Promise((ok,fail)=>{
    const s=document.createElement('script');
    s.src=new URL('../apps/webapps/natal-chart/lib/'+name+'.js',import.meta.url);
    s.onload=ok;
    s.onerror=()=>{assets.delete(name);fail(Error('Could not load the local '+name+' file. Try again.'))};
    document.head.append(s);
  }));
  return assets.get(name);
}
function vector(raw){
  const v=A.RotateVector(A.Rotation_EQJ_ECL(),raw);
  return new T.Vector3(v.x,v.z,-v.y).multiplyScalar(15);
}
export function calculate(date,lat,lon){
  const chart=core.computeChart(date,lat,lon,true);
  const time=A.MakeTime(date);
  if(Math.abs(lat)>=90-chart.angles.eps ||
    Math.abs(chart.angles.houses.reduce((s,c,i)=>s+core.norm(chart.angles.houses[(i+1)%12]-c),0)-360)>.01)
    throw Error('Placidus houses are unreliable at this latitude. The city pin is available, but this chart needs another house system.');
  const site=vector(A.ObserverVector(time,new A.Observer(lat,lon,0),false));
  const rotation=A.Rotation_ECT_EQJ(time);
  const radial=angle=>vector(A.RotateVector(rotation,new A.Vector(Math.cos(angle*deg),Math.sin(angle*deg),0,time))).normalize();
  for(const p of chart.planets){
    const raw=p.key==='Moon'?A.GeoMoon(time):A.GeoVector(p.key,time,true);
    p.xyz=vector(raw);
    p.distanceAU=p.xyz.length()/15;
    p.sign=core.ZODIAC[Math.floor(p.lon/30)%12];
    p.longitudeText=core.formatLongitude(p.lon);
    const observer=new A.Observer(lat,lon,0);
    const eq=A.Equator(p.key,time,observer,true,true);
    const horizon=A.Horizon(time,observer,eq.ra,eq.dec);
    p.altitude=horizon.altitude;p.azimuth=horizon.azimuth;p.aboveHorizon=p.altitude>0;
  }
  return {...chart,site,radial,jd:time.ut+2451545};
}

export async function mountBirth({camera,controls,orrery,earthShadow,setJd,panel,travel,capture,openEarthMap}){
  await Promise.all(['cities','atlas-places','tz-lookup','atlas-time'].map(local));
  const city=$('birth-city'),matches=$('birth-matches'),zone=$('birth-zone'),fold=$('birth-fold');
  const pick=$('birth-pick'),error=$('birth-error'),overlay=$('birth-overlay');
  let selected,chart,info,art,view='scene',key='',timer,version=0,visible=false;
  const earth=()=>orrery.bodyPosition('earth');
  const point=()=>earthShadow.direction(selected[3],selected[4]);
  const invalidate=()=>{version++};
  function frame(next){
    view=next;
    travel('earth',next==='city'?'pin':'chart');
    const center=earth(),aspect=camera.aspect;
    if(chart && next!=='city'){
      const target=chart.planets.find(p=>p.key===pick.value);
      chart.radius=1.13*(next==='trace'&&target ? target.xyz.length() : Math.max(...chart.planets.map(p=>p.xyz.length())));
    }
    const available=innerWidth<=760?.51:1;
    const fit=Math.max(1/available,1/Math.max(.1,aspect*(innerWidth<=760?1:1-345/innerWidth)));
    controls.target.copy(center);
    if(view==='city'){
      if(!selected)return;
      camera.position.copy(center).addScaledVector(point(),orrery.bodyRadius('earth')*3.6*fit);
    }else{
      const normal=new T.Vector3().crossVectors(chart.radial(0),chart.radial(90)).normalize();
      const direction=normal.clone().multiplyScalar(view==='top'?1:.82).addScaledVector(chart.radial(270),view==='top'?.0001:.56).normalize();
      camera.position.copy(center).addScaledVector(direction,chart.radius*3.25*fit);
    }
    controls.update();invalidate();
  }
  function resetForm(){
    $('birth-form').hidden=false;$('birth-result').hidden=true;
    panel.scrollTop=0;
    chart=art=null;view='scene';invalidate();
    $('visit-pin').hidden=$('birth-map-preview').hidden=!selected;
  }
  function resolve(){
    const parts=$('birth-local').value.split(/[-T:]/).map(Number);
    $('birth-utc').textContent='';error.textContent='';
    if(parts.length<5 || !zone.value.trim())return;
    const [year,month,day,hour,minute,second=0]=parts;
    const choices=AtlasTime.resolve({year,month,day,hour,minute,second},zone.value.trim());
    fold.hidden=choices.length===1;
    const label=c=>c.date.toISOString().replace('T',' ').replace('.000Z',' UTC');
    if(choices.length>1 && !fold.value){
      fold.replaceChildren(new Option('Choose the recorded hour…',''),...choices.map((c,i)=>new Option((i?'Second · ':'First · ')+label(c),String(i))));
      $('birth-utc').textContent='The clocks went back. This local time occurred twice.';
      return;
    }
    const choice=choices[+fold.value||0];
    $('birth-utc').textContent=label(choice)+' · UTC'+(choice.offsetHours>=0?'+':'')+(+choice.offsetHours.toFixed(4))+' h';
    return choice;
  }
  function preview(e){
    if(e?.target!==fold){fold.value='';fold.hidden=true}
    try{resolve()}catch(e){error.textContent=e.message}
  }
  function choose(row){
    clearTimeout(timer);selected=row;matches.replaceChildren();
    city.value=AtlasPlaces.placeLabel(row);
    zone.value=tzlookup(row[3],row[4]);
    $('birth-zone-label').textContent=zone.value+' · edit time zone';
    $('birth-place').textContent='City center pinned · '+city.value;
    $('visit-pin').hidden=$('birth-map-preview').hidden=false;invalidate();preview();
  }
  city.oninput=()=>{
    $('visit-pin').hidden=$('birth-map-preview').hidden=true;clearTimeout(timer);selected=null;zone.value='';matches.replaceChildren();invalidate();
    $('birth-place').textContent='';$('birth-zone-label').textContent='Time zone from birthplace';preview();
    if(city.value.trim().length<2)return;
    timer=setTimeout(()=>{
      const rows=AtlasPlaces.searchPlaces(NATAL_CITIES,city.value);
      if(!rows.length)matches.textContent='No match. Try another spelling or a nearby town.';
      for(const row of rows){
        const b=document.createElement('button');b.type='button';
        b.textContent=AtlasPlaces.placeLabel(row);b.onclick=()=>choose(row);matches.append(b);
      }
    },180);
  };
  city.onkeydown=e=>{
    if(e.key==='Escape')matches.replaceChildren();
    if((e.key==='ArrowDown'||e.key==='Enter')&&matches.firstElementChild){
      e.preventDefault();matches.firstElementChild.focus();
    }
  };
  $('birth-local').oninput=zone.oninput=fold.onchange=preview;
  function explain(){
    const planet=chart.planets.find(p=>p.key===pick.value);
    const {houses,asc,mc}=chart.angles;
    const fmt=n=>n.toFixed(2)+'°';
    $('birth-trace').hidden=!planet;
    if(planet)$('birth-trace').textContent='Zoom to '+planet.key+' and its house';

    $('birth-why').textContent=planet?
      planet.name+' at '+fmt(planet.lon)+' lies in house '+planet.house+', between '+fmt(houses[planet.house-1])+' and '+fmt(houses[planet.house%12])+' in zodiac order.':
      'Ascendant '+core.formatLongitude(asc)+' · Midheaven '+core.formatLongitude(mc)+'. Tap a planet or symbol to trace its house.';
    $('birth-aspects').replaceChildren();
    for(const a of chart.aspects){
      if(planet&&a.a!==planet&&a.b!==planet)continue;
      const line=document.createElement('p');
      line.textContent=a.a.name+' '+a.aspect.name.toLowerCase()+' '+a.b.name+' · '+fmt(a.exact)+' · orb '+fmt(a.orb);
      $('birth-aspects').append(line);
    }
    if(!$('birth-aspects').children.length)$('birth-aspects').textContent='No major aspect within the selected orbs.';
    invalidate();
  }
  function align(){
    // The host alone updates the clock, planet positions, scale and Moon.
    setJd(chart.jd);
    invalidate();
  }
  $('visit-pin').onclick=()=>{if(selected)frame('city')};
  $('show-lines').onchange=invalidate;
  $('birth-form').onsubmit=e=>{
    e.preventDefault();
    try{
      if(!selected)throw Error('Choose a matching birth city first.');
      if(!zone.value.trim())throw Error('Enter a time zone for this city.');
      const choice=resolve();if(!choice)return;
      const data=calculate(choice.date,selected[3],selected[4]);
      info={city:city.value,latitude:selected[3],longitude:selected[4],zone:zone.value.trim(),local:$('birth-local').value,utc:choice.date.toISOString(),offsetHours:choice.offsetHours};
      chart=data;chart.radius=Math.max(...chart.planets.map(p=>p.xyz.length()))*1.13;
      align();
      $('birth-summary').textContent=info.city+' · '+info.local.replace('T',' ')+' '+info.zone+' · '+info.utc.replace('T',' ').replace('.000Z',' UTC')+' · Tropical / Placidus';
      pick.replaceChildren(new Option('All placements',''),...chart.planets.map(p=>new Option(p.symbol+' '+p.key+' · '+p.longitudeText+' · H'+p.house+(p.retro?' ℞':''),p.key)));
      $('birth-form').hidden=true;$('birth-result').hidden=false;
      view='scene';explain();panel.scrollTop=0;
    }catch(err){error.textContent=err.message||String(err)}
  };
  $('birth-edit').onclick=resetForm;
  $('birth-trace').onclick=()=>frame('trace');
  $('birth-home').onclick=()=>frame('city');
  $('birth-map-preview').onclick=$('birth-map').onclick=()=>{
    if(selected)openEarthMap(selected[3],selected[4],city.value,true);
  };
  $('birth-fit').onclick=()=>frame('all');
  $('birth-top').onclick=()=>frame('top');
  $('birth-layers').onchange=invalidate;pick.onchange=explain;
  const layers=()=>Object.fromEntries(['pin','rays','house','sign','aspect','guide'].map(k=>[k,$('bc-'+k).checked]));
  function draw(){
    if(!visible)return;
    const w=innerWidth,h=innerHeight,small=w<=760,collapsed=panel.classList.contains('collapsed');
    const stamp=[w,h,collapsed,version,orrery.mode,camera.fov,...camera.position.toArray(),...camera.quaternion.toArray()].map(v=>typeof v==='number'?v.toFixed(10):v).join();
    if(stamp===key)return;
    key=stamp;camera.updateMatrixWorld();
    const center=earth(),radius=orrery.bodyRadius('earth');
    const pin=selected?center.clone().addScaledVector(point(),radius*1.002):null;
    const visibleChart=chart&&$('show-lines').checked;
    if(visibleChart&&view==='scene'){
      chart.radius=Math.min(1.13*Math.max(...chart.planets.map(p=>p.xyz.length())),
        Math.max(radius*3,camera.position.distanceTo(center)*.26*Math.min(camera.aspect,1)));
    }
    const displayed=p=>orrery.bodies[p.key.toLowerCase()]?orrery.bodyPosition(p.key.toLowerCase()):center.clone().add(p.xyz);
    const close=camera.position.distanceTo(controls.target)<Math.max(4*radius,8);
    art=renderChart({camera,w,h,center,chart:visibleChart?chart:null,selected:pick.value,layers:layers(),
      city:!visibleChart,displayed,pin:!chart||visibleChart?pin:null,close});
    overlay.innerHTML=art.svg;
  }
  for(const ext of ['svg','png','json','scene'])$('bc-'+ext).onclick=async()=>{
    try{
      error.textContent='';draw();
      if(ext!=='scene'&&!$('show-lines').checked)throw Error('Turn on the chart overlay for line art and data.');
      await exportChart(ext,art,chart,info,layers(),pick.value,camera,capture);
    }catch(e){error.textContent=e.message}
  };
  return {
    snapshot(){
      return {place:selected?.slice(0,5), query:city.value, zone:zone.value,
        date:$('birth-local').value, fold:fold.value, chart:!!chart, view, placement:pick.value,
        lines:$('show-lines').checked, layers:layers()};
    },
    restore(saved){
      if(!saved || typeof saved!=='object')return;
      if(Array.isArray(saved.place)&&saved.place.length===5 &&
        saved.place.slice(0,3).every(text=>typeof text==='string') &&
        Number.isFinite(saved.place[3])&&Math.abs(saved.place[3])<=90 &&
        Number.isFinite(saved.place[4])&&Math.abs(saved.place[4])<=180) choose(saved.place);
      else if(typeof saved.query==='string')city.value=saved.query;
      if(typeof saved.zone==='string')zone.value=saved.zone;
      if(typeof saved.date==='string')$('birth-local').value=saved.date;
      for(const key of Object.keys(layers())){
        if(typeof saved.layers?.[key]==='boolean')$('bc-'+key).checked=saved.layers[key];
      }
      if(typeof saved.lines==='boolean')$('show-lines').checked=saved.lines;
      preview();
      if(!fold.hidden && ['0','1'].includes(saved.fold)){fold.value=saved.fold;preview({target:fold});}
      if(saved.chart&&selected)$('birth-form').requestSubmit();
      if(['scene','city','trace','top','all'].includes(saved.view)&& (saved.view==='city'?selected:chart))view=saved.view;
      if([...pick.options].some(option=>option.value===saved.placement)){pick.value=saved.placement;explain();}
      invalidate();
    },
    show(){visible=true;key='';if(chart)align()},
    hide(){visible=false;overlay.replaceChildren();key=''},
    visit(){frame('city')},
    reframe(){frame(view)},
    normal(){view='scene';invalidate()},
    draw,
    select(x,y,body){
      const hit=art?.hits.filter(p=>Math.hypot(p.x-x,p.y-y)<15)
        .sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
      const name=hit?.name||body;
      if(chart&&chart.planets.some(p=>p.key===name)){
        pick.value=name;explain();
      }
      return name;
    }
  };
}
