import * as THREE from 'three';
import {bucketFor,yearOf,sweepPolygons,sarosFamily,footprint} from './umbra-math.mjs?v=2';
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
  const cycles=['#42c5ff','#f6c265','#c295ff'];
  const isTotal=e=>['total','hybrid'].includes(e.kind);
  let width=.30, cycle=false, family=[], cycleEntry=null, preview=null, solarCatalog=[], widthTimer, previewMask, liveState=null, lastLiveJd=NaN;
  const visibleEntries=()=>cycle?(cycleEntry?[cycleEntry]:[]):[...entries.values()];
  const visibleEvents=()=>cycle?family:catalog.filter(e=>entries.get(bucketFor(e.year))?.level>0);
  const findEvent=()=>visibleEvents().find(e=>e.jd===Number(select.value));
  const phase=e=>((e.step??0)%3+3)%3;
  const pathColor=(v,e)=>v.bucket==='saros'?cycles[phase(e)]:colorFor(v.bucket);
  function colorPath(v,e,samples){
    v.ctx.fillStyle=pathColor(v,e);
    for(const poly of sweepPolygons(samples,width))drawPolygon(v.ctx,poly);
  }
  function redraw(v){
    if(!v.ctx)return;
    v.ctx.clearRect(0,0,W,H);
    for(const path of v.paths??[])colorPath(v,path.event,path.samples);
  }
  function peakFor(e){
    if(!e)return null;
    for(const v of visibleEntries()){
      const computed=v.paths?.find(p=>p.event.jd===e.jd)?.event.peak;
      if(computed)return computed;
    }
    return e.peak;
  }
  function dot(peak,color,r=3){
    if(!peak||!Number.isFinite(peak.lat)||!Number.isFinite(peak.lon))return;
    const x=(peak.lon+180)*W/360,y=(90-peak.lat)*H/180;
    ctx.fillStyle=color;ctx.strokeStyle='#172331';ctx.lineWidth=1.1;
    for(const dx of [-W,0,W]){ctx.beginPath();ctx.arc(x+dx,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }
  function details(){
    const e=findEvent(),p=peakFor(e);
    $('umbra-peak').textContent=e?(e.iso.replace('T',' ').replace('Z',' UTC')+(p?(' · '+Math.abs(p.lat).toFixed(2)+'° '+(p.lat<0?'S':'N')+' / '+Math.abs(p.lon).toFixed(2)+'° '+(p.lon<0?'W':'E')):' · Shadow axis has no central Earth intersection')):'Choose an eclipse to see its greatest-eclipse time and position.';
    $('umbra-replay').disabled=!e;$('umbra-at-peak').disabled=!e;
  }
  function cancelWorker(){worker?.terminate();worker=null;busy=null;}
  function enableCycle(){
    const e=findEvent()??solarCatalog.find(x=>x.iso.startsWith('2024-04-08'));
    if(!e){$('umbra-cycle').checked=false;return;}
    cancelWorker();cycle=true;preview=null;family=sarosFamily(solarCatalog,e,3);
    cycleEntry={bucket:'saros',mask:null,ctx:null,level:55,done:false,events:[],paths:[]};
    $('umbra-periods').hidden=true;$('umbra-cycle-info').hidden=false;$('umbra-restore').hidden=true;
    $('umbra-family').replaceChildren();
    for(const member of family){
      const item=document.createElement('button');item.type='button';item.className='umbra-family-member';
      item.style.borderLeft='4px solid '+cycles[phase(member)];
      item.textContent=(member.step===0?'Selected':(member.step>0?'+':'')+member.step+' Saros')+' · '+member.iso.split('T')[0]+' · '+member.kind;
      item.onclick=()=>{select.value=String(member.jd);details();composite();};
      $('umbra-family').append(item);
    }
    eventsList();select.value=String(e.jd);details();composite();schedule();
  }
  function disableCycle(){
    cancelWorker();cycle=false;cycleEntry=null;preview=null;family=[];
    $('umbra-periods').hidden=false;$('umbra-cycle-info').hidden=true;$('umbra-restore').hidden=true;
    for(const v of visibleEntries())redraw(v);eventsList();composite();schedule();
  }
  $('umbra-recenter-cycle').onclick=enableCycle;
  $('umbra-cycle').onchange=()=>{$('umbra-cycle').checked?enableCycle():disableCycle();};
  $('umbra-width').oninput=()=>{
    width=Number($('umbra-width').value)/100;
    $('umbra-width-value').textContent=$('umbra-width').value+'%';
    clearTimeout(widthTimer);widthTimer=setTimeout(()=>{for(const v of visibleEntries())redraw(v);composite();},100);
  };
  $('umbra-peaks').onchange=composite;
  $('umbra-solo').onchange=composite;
  $('umbra-restore').onclick=()=>{preview=null;$('umbra-restore').hidden=true;composite();};

  for(let y=-2500;y<=3000;y+=500){block.add(new Option(rangeLabel(y,Math.min(y+499,3000)),String(y)));}
  block.value=String(anchor);
  const entry=b=>{
    if(!entries.has(b))entries.set(b,{bucket:b,mask:null,ctx:null,level:b===2000&&!location.pathname.startsWith('/orrery/')?55:0,done:false,events:[],paths:[],progress:0});
    return entries.get(b);
  };
  function composite(){
    if(updatePending)return;
    updatePending=true;
    requestAnimationFrame(()=>{
      updatePending=false;ctx.clearRect(0,0,W,H);
      if(preview!==null){
        const path=visibleEntries().flatMap(v=>v.paths??[]).find(p=>p.event.jd===preview);
        if(path){previewMask??=canvas();const pctx=previewMask.getContext('2d');pctx.clearRect(0,0,W,H);pctx.fillStyle='#a4dfff';for(const poly of sweepPolygons(path.samples,width))drawPolygon(pctx,poly);ctx.globalAlpha=.18;ctx.drawImage(previewMask,0,0);}
        // Render a physically sized dark umbra above the faint historical trace.
        // The original Earth shader still supplies the continuous penumbra.
        const live=liveState?footprint(liveState):null;
        if(live){ctx.globalAlpha=.94;ctx.fillStyle='#02040a';drawPolygon(ctx,live.polygon);}
      }else{
        const selected=findEvent();
        if($('umbra-solo').checked&&selected){
          const path=visibleEntries().flatMap(v=>v.paths??[]).find(p=>p.event.jd===selected.jd);
          if(path){ctx.globalAlpha=.8;ctx.fillStyle='#a4dfff';for(const poly of sweepPolygons(path.samples,width))drawPolygon(ctx,poly);}
        }else for(const v of visibleEntries())if(v.level>0&&v.mask){ctx.globalAlpha=v.level/100;ctx.drawImage(v.mask,0,0);}
        ctx.globalAlpha=1;
        if($('umbra-peaks').checked&&!$('umbra-solo').checked)for(const e of visibleEvents())if(isTotal(e))dot(peakFor(e),cycle?cycles[phase(e)]:'#f3d39a',2.4);
        if(selected)dot(peakFor(selected),'#fff1bb',4);
      }
      ctx.globalAlpha=1;texture.needsUpdate=true;
    });
  }
  function eventsList(){
    const old=select.value;select.replaceChildren(new Option('Select an eclipse to replay…',''));
    const events=visibleEvents().slice().sort((a,b)=>a.jd-b.jd);
    for(const e of events)select.add(new Option(e.iso.slice(0,e.iso.indexOf('T'))+' · '+e.kind,e.jd));
    if([...select.options].some(o=>o.value===old))select.value=old;
    details();
  }
  function schedule(){
    if(!ready||busy!==null)return;
    const v=visibleEntries().find(e=>e.level>0&&!e.done);
    if(!v){status.textContent=visibleEntries().some(e=>e.level>0)?'Selected paths ready. Historical positions are approximate.':'Choose a period to display.';return;}
    const events=v.bucket==='saros'?family.filter(isTotal):catalog.filter(e=>bucketFor(e.year)===v.bucket);
    if(!events.length){v.done=true;schedule();return;}
    busy=v.bucket;if(!v.mask){v.mask=canvas();v.ctx=v.mask.getContext('2d');}v.ctx.clearRect(0,0,W,H);v.events=[];v.paths=[];
    status.textContent='Calculating '+(v.bucket==='saros'?'Saros family':rangeLabel(v.bucket,v.bucket+49))+'…';
    worker??=new Worker(new URL('./umbra-worker.mjs?v=2',import.meta.url),{type:'module'});
    worker.onerror=event=>{status.textContent='Path worker failed: '+event.message;worker.terminate();worker=null;busy=null;};
    worker.onmessage=({data})=>{
      const item=data.bucket==='saros'?cycleEntry:entries.get(data.bucket);if(!item)return;
      if(data.error){status.textContent=data.error;busy=null;return;}
      if(data.done){item.done=true;busy=null;composite();eventsList();schedule();return;}
      if(data.samples.length){item.events.push(data.event);item.paths.push({event:data.event,samples:data.samples});colorPath(item,data.event,data.samples);}
      item.progress=data.completed;
      status.textContent=(item.bucket==='saros'?'Saros family':rangeLabel(item.bucket,item.bucket+49))+' · '+data.completed+'/'+data.total+' eclipses';
      details();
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
    entries.clear();preview=null;$('umbra-restore').hidden=true;renderBuckets();setLevel(anchor,55);renderBuckets();
  };
  $('umbra-all').onclick=()=>{const active=[...entries.values()].some(e=>e.level===0);for(const e of entries.values())setLevel(e.bucket,active?55:0);renderBuckets();};
  $('umbra-clear').onclick=()=>{for(const e of entries.values())e.level=0;worker?.terminate();worker=null;busy=null;for(const e of entries.values())if(!e.done){e.ctx?.clearRect(0,0,W,H);e.events=[];e.paths=[];}preview=null;$('umbra-restore').hidden=true;renderBuckets();composite();eventsList();status.textContent='Choose a period to display.';};
  select.onchange=()=>{preview=null;$('umbra-restore').hidden=true;details();composite();};
  function openEclipse(replay){
    const e=findEvent();if(!e)return;
    $('paths-visible').checked=true;mesh.visible=true;preview=e.jd;$('umbra-restore').hidden=false;$('umbra-details').open=false;composite();
    chooseEclipse(e.jd,replay,peakFor(e));
  }
  $('umbra-at-peak').onclick=()=>openEclipse(false);
  $('umbra-replay').onclick=()=>openEclipse(true);
  // Search sends only explicit submitted queries. Selecting a result pans the existing Earth.
  const form=$('umbra-search'),results=$('umbra-places'),searchStatus=$('umbra-search-status');
  let controller;
  form.onsubmit=async event=>{
    event.preventDefault();controller?.abort();controller=new AbortController();const current=controller;
    results.replaceChildren();searchStatus.textContent='Finding places…';
    const query=$('umbra-query').value.trim();
    function offer(name,lat,lon){
      const b=document.createElement('button');b.type='button';b.textContent=name;
      b.onclick=()=>{controller?.abort();frame(lat,lon,name);$('umbra-query').value=name;results.replaceChildren();searchStatus.textContent='';$('umbra-details').open=false;};results.append(b);
    }
    const coords=query.split(',').map(s=>s.trim());
    if(coords.length===2&&coords.every(v=>v&&Number.isFinite(+v))&&Math.abs(+coords[0])<=90&&Math.abs(+coords[1])<=180){offer(query,+coords[0],+coords[1]);searchStatus.textContent='Latitude, longitude';return;}
    for(const [name,lat,lon] of [['Youghal, County Cork, Ireland',51.9495,-7.8432],['Cork, Ireland',51.8985,-8.4756],['Philadelphia, Pennsylvania',39.9526,-75.1652],['Bronx, New York',40.8448,-73.8648],['New York City, New York',40.7128,-74.006]])if(name.toLowerCase().includes(query.toLowerCase()))offer(name,lat,lon);
    if(results.children.length)searchStatus.textContent='Choose a place';

    try{
      const url=new URL('https://photon.komoot.io/api/');url.searchParams.set('q',$('umbra-query').value.trim());url.searchParams.set('limit','6');
      const response=await fetch(url,{signal:current.signal});if(!response.ok)throw Error('Search service unavailable');
      const data=await response.json();if(current!==controller)return;
      for(const f of data.features??[]){
        const [lon,lat]=f.geometry?.coordinates??[];if(!Number.isFinite(lon)||!Number.isFinite(lat))continue;
        const p=f.properties??{},name=[...new Set([p.name,p.city,p.state,p.country].filter(Boolean))].join(', ');if(!name)continue;
        const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=()=>{frame(lat,lon,name);$('umbra-query').value=name;results.replaceChildren();searchStatus.textContent='';$('umbra-details').open=false;};results.append(b);
      }
      searchStatus.textContent=results.children.length?'Choose a place':'No matches found.';
    }catch(error){if(error.name!=='AbortError'&&current===controller&&!results.children.length)searchStatus.textContent='Online search unavailable. Enter latitude, longitude.';}
  };
  renderBuckets();
  fetch('../data/eclipses.json').then(r=>{if(!r.ok)throw Error('Catalog HTTP '+r.status);return r.json();}).then(rows=>{
    solarCatalog=rows.filter(r=>r[0]==='S').map(r=>({kind:r[1],iso:r[2],year:yearOf(r[2]),jd:Date.parse(r[2])/86400000+2440587.5,peak:Number.isFinite(r[3])&&Number.isFinite(r[4])?{lat:r[3],lon:r[4]}:null}));
    catalog=solarCatalog.filter(isTotal);ready=true;eventsList();schedule();
  }).catch(error=>status.textContent='Catalog unavailable: '+error.message);
  return {mesh,update(state){liveState=state;if(preview!==null&&(!Number.isFinite(lastLiveJd)||Math.abs(state.jd-lastLiveJd)>=1/1440)){lastLiveJd=state.jd;composite();}}};
}

