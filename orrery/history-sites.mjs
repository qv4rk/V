import * as THREE from 'three';

export const categories={science:['Tesla & electrical history','#69d8eb'],history:['Documented historical sites','#dfba83'],rock:['Rock-cut sacred sites','#8bd8ab'],ancient:['Ancient monuments & alignments','#c5a4fa'],tradition:['Religious traditions','#f59cae']};
// [id, name, longitude, latitude, category, date, description, source URL, coordinate provenance]
const records=[
['wardenclyffe','Wardenclyffe Tower, New York',-72.898194,40.947583,'science','1901–1917','Tesla’s wireless research site. Laboratory and tower foundation survive.','https://teslasciencecenter.org/','User-supplied coordinates'],
['colorado','Tesla Experimental Station, Colorado Springs',-104.782211,38.838230,'science','1899–1900','Tesla conducted high-voltage experiments here; the laboratory was subsequently removed.','','User-supplied coordinates'],
['niagara','Adams Transformer House, Niagara Falls',-79.042836,43.081764,'science','1895–1961','Surviving building of the hydroelectric project associated with the polyphase AC system.','','User-supplied coordinates'],
['berghof','Berghof / Haus Wachenfeld',13.04182,47.63349,'history','1930s–1945','Former Nazi leadership residence, now demolished; the earlier chalet and its expansion shared this footprint.','https://www.obersalzberg.de/','User-supplied coordinates'],
['barracks','Former SS barracks, Obersalzberg',13.044814,47.633032,'history','1937–1945','Former Nazi-era barracks site, subsequently demolished.','https://www.obersalzberg.de/','User-supplied coordinates'],
['documentation','Dokumentation Obersalzberg',13.04078,47.63167,'history','1943–1945; present museum','Historical documentation center and publicly interpreted bunker remains.','https://www.obersalzberg.de/','User-supplied coordinates'],
['berchtesgaden','Berchtesgaden town center',13.00417,47.63139,'history','Historic town','Bavarian market town below Obersalzberg.','','User-supplied coordinates'],
['phugtal','Phugtal Monastery, Ladakh',77.179542,33.268364,'rock','Tibetan Buddhist tradition','Monastery built against a cliff around a natural cave in the Zanskar region.','https://commons.wikimedia.org/wiki/Category:Phuktal_Monastery','Approximate monastery location'],
['lalibela','Rock-Hewn Churches of Lalibela',38.816667,12.033333,'rock','Medieval period','Churches carved into the living rock in Ethiopia.','https://whc.unesco.org/en/list/18/','UNESCO property reference point'],
['ajanta','Ajanta Caves, India',75.70025,20.553111,'rock','Ancient and early medieval','Buddhist rock-cut monasteries and sanctuaries.','https://whc.unesco.org/en/list/242/','UNESCO property reference point'],
['ellora','Ellora Caves, India',75.17917,20.02639,'rock','6th–10th centuries CE','Buddhist, Hindu and Jain rock-cut monuments, including the monolithic Kailasa temple.','https://whc.unesco.org/en/list/243/','UNESCO property reference point'],
['longmen','Longmen Grottoes, China',112.466667,34.466667,'rock','From the late 5th century CE','Buddhist cliff-cut niches and sculptures near Luoyang.','https://whc.unesco.org/en/list/1003/','UNESCO property reference point'],
['nazca','Nazca and Palpa Lines, Peru',-75.149,-14.726,'ancient','c. 500 BCE–500 CE','Geoglyphs made by removing surface material; ritual and astronomical interpretations have been proposed.','https://whc.unesco.org/en/list/700/','UNESCO regional property point'],
['stonehenge','Stonehenge, England',-1.82556,51.17889,'ancient','Neolithic–Bronze Age','Prehistoric stone monument with solstitial orientation; also used in modern alignment investigations.','https://whc.unesco.org/en/list/373/','UNESCO monument reference point'],
['avebury','Avebury, England',-1.853917,51.428667,'ancient','Neolithic','Prehistoric stone circles and associated monuments; useful for comparison with other landscape alignments.','https://whc.unesco.org/en/list/373/','UNESCO property reference point'],
['glastonbury','Glastonbury Tor, England',-2.700114,51.144179,'ancient','Prehistoric occupation; medieval church','Historic hill and church tower, often discussed in modern landscape alignment traditions.','https://historicengland.org.uk/listing/heritage-gateway/results/record/7ae57b43-b498-445d-8bed-e1e4f9b8947c/22946','Historic England location'],
['tatsunokuchi','Tatsunokuchi / Ryūkō-ji, Japan',139.489358,35.311714,'tradition','1271 CE','Nichiren Buddhist tradition relates that a luminous object appeared when Nichiren was threatened with execution. Its astronomical identity is uncertain.','https://temple.nichiren.or.jp/0061029-ryukoji/','Approximate temple location']
];
export const sites={type:'FeatureCollection',features:records.map(([id,name,lon,lat,category,date,description,source,provenance])=>({type:'Feature',id,geometry:{type:'Point',coordinates:[lon,lat]},properties:{name,category,date,description,source,provenance}}))};
const $=id=>document.getElementById(id);
export function mountHistory({earth,frame,showEclipse,direction}){
 const enabled=$('history-visible'), details=$('history-details'), filter=$('history-filter'), select=$('history-select'), compare=$('history-compare'), info=$('history-info'), scan=$('history-scan'), results=$('history-results');
 const layer=document.createElement('div');layer.id='history-markers';document.body.append(layer);
 const list=sites.features, named=id=>list.find(x=>x.id===id);let selected=null,worker=null,arc=null;
 const color=f=>categories[f.properties.category][1];
 const coord=f=>[f.geometry.coordinates[1],f.geometry.coordinates[0]];
 const radius=earth.geometry.boundingSphere?.radius??(earth.geometry.computeBoundingSphere(),earth.geometry.boundingSphere.radius);
 // Use the same geographic transform as the existing Earth shadow.
 const point=f=>{const [lat,lon]=coord(f);return direction(lat,lon).clone().applyQuaternion(earth.quaternion.clone().invert()).normalize();};
 const markers=list.map(f=>{const b=document.createElement('button');b.type='button';b.className='history-pin';b.style.setProperty('--pin',color(f));b.title=f.properties.name;b.setAttribute('aria-label',f.properties.name);b.hidden=true;b.onclick=()=>choose(f,true);layer.append(b);return {f,b};});
 for(const [key,[name]] of Object.entries(categories))filter.add(new Option(name,key));
 function fill(){const old=select.value;select.replaceChildren(new Option('Choose a historical site…',''));for(const f of list)if(filter.value===''||filter.value===f.properties.category)select.add(new Option(f.properties.name,f.id));if([...select.options].some(o=>o.value===old))select.value=old;}
 fill();filter.onchange=()=>{fill();if(selected&&select.value!==selected.id)choose(null,false);};
 for(const f of list)compare.add(new Option(f.properties.name,f.id));
 function updateArc(){if(arc){earth.remove(arc);arc.geometry.dispose();arc.material.dispose();arc=null;}
 const other=named(compare.value);$('history-distance').textContent='';
 if(!selected||!other||other===selected)return;
 const a=point(selected),b=point(other),angle=a.angleTo(b);
 if(angle<1e-8||Math.PI-angle<1e-7)return;
 const tangent=b.clone().addScaledVector(a,-Math.cos(angle)).normalize();
 const pts=Array.from({length:129},(_,i)=>a.clone().multiplyScalar(Math.cos(angle*i/128)).addScaledVector(tangent,Math.sin(angle*i/128)).multiplyScalar(radius*1.004));
 arc=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:'#ffd88b',transparent:true,opacity:.8,depthWrite:false}));arc.raycast=()=>{};arc.renderOrder=4;earth.add(arc);
 $('history-distance').textContent=Math.round(angle*6371).toLocaleString()+' km · shortest great-circle arc; candidate alignment.';
 }
 function choose(f,center){worker?.terminate();worker=null;scan.disabled=false;scan.textContent='Find total eclipses';results.replaceChildren();selected=f;
 info.hidden=!f;select.value=f?.id??'';if(!f){updateArc();return;}
 $('history-name').textContent=f.properties.name;$('history-date').textContent=f.properties.date;$('history-description').textContent=f.properties.description;
 $('history-coords').textContent=coord(f).map(n=>n.toFixed(5)+'°').join(', ')+' · '+f.properties.provenance;
 const link=$('history-source');link.hidden=!f.properties.source;if(f.properties.source)link.href=f.properties.source;
 if(center){enabled.checked=true;details.open=true;$('atlas-menu').open=true;frame(...coord(f));}
 updateArc();}
 select.onchange=()=>choose(named(select.value),true);compare.onchange=updateArc;
 $('history-center').onclick=()=>{if(selected)frame(...coord(selected));};
 enabled.onchange=()=>{if(enabled.checked)details.open=true;};
 scan.onclick=()=>{if(worker){worker.terminate();worker=null;scan.textContent='Find total eclipses';results.textContent='Search canceled.';return;}if(!selected)return;
 results.textContent='Calculating local totality…';scan.textContent='Cancel search';
 worker=new Worker(new URL('./history-eclipse-worker.mjs?v=1',import.meta.url),{type:'module'});
 const [lat,lon]=coord(selected);
 worker.onmessage=({data})=>{if(data.progress){results.textContent=data.progress;return;}worker?.terminate();worker=null;scan.textContent='Find total eclipses';results.replaceChildren();
 if(data.error){results.textContent=data.error;return;}
 const p=document.createElement('p');p.textContent=data.events.length+' modeled total eclipses · 2002 BCE–3000 CE. Ancient dates depend on Earth rotation estimates.';results.append(p);
 for(const e of data.events){const b=document.createElement('button');b.type='button';b.textContent=e.iso.replace('T',' ').slice(0,-5)+' UTC';b.onclick=()=>showEclipse(e.jd,{lat,lon,name:selected.properties.name});results.append(b);}};
 worker.onerror=()=>{worker?.terminate();worker=null;scan.textContent='Find total eclipses';results.textContent='Eclipse calculation unavailable.';};worker.postMessage({lat,lon});};
 const center=new THREE.Vector3(),world=new THREE.Vector3(),cam=new THREE.Vector3(),delta=new THREE.Vector3(),projection=new THREE.Vector3();
 return {tick(camera,active){const visible=enabled.checked&&!active;layer.hidden=!visible;if(arc)arc.visible=visible;if(!visible)return;earth.getWorldPosition(center);camera.getWorldPosition(cam);
 for(const {f,b} of markers){world.copy(point(f)).multiplyScalar(radius*1.001);earth.localToWorld(world);delta.copy(world).sub(center);projection.copy(world).project(camera);
 const front=delta.dot(cam.clone().sub(world))>0;
 const shown=front&&projection.z>=-1&&projection.z<=1&&Math.abs(projection.x)<1&&Math.abs(projection.y)<1&&(filter.value===''||filter.value===f.properties.category);
 b.hidden=!shown;if(shown){b.style.left=(projection.x+1)*innerWidth/2+'px';b.style.top=(1-projection.y)*innerHeight/2+'px';b.classList.toggle('selected',selected===f);}}
 }};
}
