import * as THREE from 'three';
import {bucketFor,yearOf} from './umbra-math.mjs';
const palette=['#42c5ff','#00d9b5','#a2dd43','#fbd34d','#ffa13a','#ff686c','#f78dd1','#c295ff','#8799ff','#d5e0eb'];
const W=2048,H=1024;
const canvas=()=>Object.assign(document.createElement('canvas'),{width:W,height:H});
const yearLabel=y=>y<=0?(`${1-y} BCE`):String(y);
const rangeLabel=(a,b)=>`${yearLabel(a)}–${yearLabel(b)}`;
const colorFor=b=>palette[((b/50)%10+10)%10];
function drawPolygon(ctx,poly){
  // Each footprint has an unwrapped longitude. Draw translated copies at the seam.
  for(const shift of [-360,0,360]){
    ctx.beginPath();
    for(let i=0;i<poly.length;i++){
      const x=(poly[i][0]+shift+180)*W/360,y=(90-poly[i][1])*H/180;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.closePath();ctx.fill();
  }
}
export function mountUmbra({earth,frame,chooseEclipse}){
  const $=id=>document.getElementById(id),status=$('umbra-status');
  const surface=canvas(),ctx=surface.getContext('2d');
  const texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const mesh=new THREE.Mesh(earth.geometry,material);mesh.scale.setScalar(1.0015);
  mesh.renderOrder=3;mesh.raycast=()=>{};earth.add(mesh);
  const bucketList=$('umbra-buckets'),block=$('umbra-block'),select=$('umbra-event');
  let anchor=2000, catalog=[],worker=null,busy=null,ready=false,updatePending=false;
  const entries=new Map();
  for(let y=-2500;y<=3000;y+=500){block.add(new Option(rangeLabel(y,Math.min(y+499,3000)),String(y)));}
  block.value=String(anchor);
  const entry=b=>{
    if(!entries.has(b))entries.set(b,{bucket:b,mask:null,ctx:null,level:b===2000?55:0,done:false,events:[],progress:0});
    return entries.get(b);
  };
  function composite(){
    if(updatePending)return;
    updatePending=true;
    requestAnimationFrame(()=>{
      updatePending=false;ctx.clearRect(0,0,W,H);
      for(const v of entries.values())if(v.level>0&&v.mask){ctx.globalAlpha=v.level/100;ctx.drawImage(v.mask,0,0);}
      ctx.globalAlpha=1;texture.needsUpdate=true;
    });
  }
  function eventsList(){
    const old=select.value;select.replaceChildren(new Option('Select an eclipse to replay…',''));
    const events=[...entries.values()].filter(e=>e.level>0).flatMap(e=>e.events).sort((a,b)=>a.jd-b.jd);
    for(const e of events)select.add(new Option(e.iso.slice(0,e.iso.indexOf('T'))+' · '+e.kind,e.jd));
    if([...select.options].some(o=>o.value===old))select.value=old;
    $('umbra-replay').disabled=!select.value;
  }
  function schedule(){
    if(!ready||busy!==null)return;
    const v=[...entries.values()].find(e=>e.level>0&&!e.done);
    if(!v){status.textContent=[...entries.values()].some(e=>e.level>0)?'Selected paths ready. Historical positions are approximate.':'Choose a period to display.';return;}
    const events=catalog.filter(e=>bucketFor(e.year)===v.bucket);
    if(!events.length){v.done=true;schedule();return;}
    busy=v.bucket;if(!v.mask){v.mask=canvas();v.ctx=v.mask.getContext('2d');}v.ctx.clearRect(0,0,W,H);v.events=[];
    status.textContent='Calculating '+rangeLabel(v.bucket,v.bucket+49)+'…';
    worker??=new Worker(new URL('./umbra-worker.mjs',import.meta.url),{type:'module'});
    worker.onerror=event=>{status.textContent='Path worker failed: '+event.message;worker.terminate();worker=null;busy=null;};
    worker.onmessage=({data})=>{
      const item=entries.get(data.bucket);if(!item)return;
      if(data.error){status.textContent=data.error;busy=null;return;}
      if(data.done){item.done=true;busy=null;composite();eventsList();schedule();return;}
      item.ctx.fillStyle=colorFor(item.bucket);
      for(const poly of data.polygons)drawPolygon(item.ctx,poly);
      if(data.polygons.length)item.events.push(data.event);
      item.progress=data.completed;
      status.textContent=rangeLabel(item.bucket,item.bucket+49)+' · '+data.completed+'/'+data.total+' eclipses';
      composite();
    };
    worker.postMessage({bucket:v.bucket,events});
  }
  function setLevel(b,level){entry(b).level=Number(level);composite();eventsList();schedule();}
  function renderBuckets(){
    bucketList.replaceChildren();
    for(let i=0;i<10;i+=2){
      const b=anchor+i*50;if(b>3000)break;
      const group=document.createElement('div');group.className='umbra-group';
      const groupButton=document.createElement('button');groupButton.type='button';groupButton.textContent=rangeLabel(b,Math.min(b+99,3000));groupButton.title='Toggle this 100-year period';
      groupButton.onclick=()=>{const on=[b,b+50].some(x=>x<=3000&&!entry(x).level);for(const x of [b,b+50])if(x<=3000)setLevel(x,on?55:0);renderBuckets();};
      group.append(groupButton);
      for(const x of [b,b+50]){
        if(x>3000)continue;
        const e=entry(x),label=document.createElement('label');label.className='umbra-bucket';
        const check=document.createElement('input');check.type='checkbox';check.checked=e.level>0;check.setAttribute('aria-label',rangeLabel(x,Math.min(x+49,3000))+' visibility');
        const swatch=document.createElement('span');swatch.className='umbra-swatch';swatch.style.background=colorFor(x);
        const name=document.createElement('span');name.textContent=rangeLabel(x,Math.min(x+49,3000));
        const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=100;slider.value=e.level;slider.style.accentColor=colorFor(x);slider.setAttribute('aria-label',name.textContent+' opacity');
        const value=document.createElement('output');value.textContent=e.level+'%';
        slider.oninput=()=>{setLevel(x,slider.value);check.checked=Number(slider.value)>0;value.textContent=slider.value+'%';};
        check.onchange=()=>{setLevel(x,check.checked?55:0);slider.value=e.level;value.textContent=e.level+'%';};
        label.append(check,swatch,name,slider,value);group.append(label);
      }
      bucketList.append(group);
    }
  }
  block.onchange=()=>{
    anchor=Number(block.value);worker?.terminate();worker=null;busy=null;
    entries.clear();renderBuckets();setLevel(anchor,55);renderBuckets();
  };
  $('umbra-all').onclick=()=>{const active=[...entries.values()].some(e=>e.level===0);for(const e of entries.values())setLevel(e.bucket,active?55:0);renderBuckets();};
  $('umbra-clear').onclick=()=>{for(const e of entries.values())e.level=0;worker?.terminate();worker=null;busy=null;for(const e of entries.values())if(!e.done){e.ctx?.clearRect(0,0,W,H);e.events=[];}renderBuckets();composite();eventsList();status.textContent='Choose a period to display.';};
  select.onchange=()=>{$('umbra-replay').disabled=!select.value;};
  $('umbra-replay').onclick=()=>{if(select.value){$('umbra-details').open=false;chooseEclipse(Number(select.value));}};
  // Search sends only explicit submitted queries. Selecting a result pans the existing Earth.
  const form=$('umbra-search'),results=$('umbra-places'),searchStatus=$('umbra-search-status');
  let controller;
  form.onsubmit=async event=>{
    event.preventDefault();controller?.abort();controller=new AbortController();const current=controller;
    results.replaceChildren();searchStatus.textContent='Finding places…';
    try{
      const url=new URL('https://photon.komoot.io/api/');url.searchParams.set('q',$('umbra-query').value.trim());url.searchParams.set('limit','6');
      const response=await fetch(url,{signal:current.signal});if(!response.ok)throw Error('Search service unavailable');
      const data=await response.json();if(current!==controller)return;
      for(const f of data.features??[]){
        const [lon,lat]=f.geometry?.coordinates??[];if(!Number.isFinite(lon)||!Number.isFinite(lat))continue;
        const p=f.properties??{},name=[...new Set([p.name,p.city,p.state,p.country].filter(Boolean))].join(', ');if(!name)continue;
        const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=()=>{frame(lat,lon);$('umbra-query').value=name;results.replaceChildren();searchStatus.textContent='';$('umbra-details').open=false;};results.append(b);
      }
      searchStatus.textContent=results.children.length?'Choose a place':'No matches found.';
    }catch(error){if(error.name!=='AbortError'&&current===controller)searchStatus.textContent=error.message;}
  };
  renderBuckets();
  fetch('../data/eclipses.json').then(r=>{if(!r.ok)throw Error('Catalog HTTP '+r.status);return r.json();}).then(rows=>{
    catalog=rows.filter(r=>r[0]==='S'&&['total','hybrid'].includes(r[1])).map(r=>({kind:r[1],iso:r[2],year:yearOf(r[2]),jd:Date.parse(r[2])/86400000+2440587.5}));
    ready=true;schedule();
  }).catch(error=>status.textContent='Catalog unavailable: '+error.message);
  return {mesh};
}
