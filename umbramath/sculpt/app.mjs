import * as T from 'three';
import {orbit,year} from './dynamics.mjs';

export function mountSculptor({camera, controls, canvas, sky, drawSky, anchor}) {
const $=id=>document.getElementById(id);
const ctx=sky.getContext('2d');
let active=false, tiltMode=true;
const end=Number.isFinite(anchor) && Math.abs(anchor-2440587.5)<1000000 ? anchor : Date.now()/86400000+2440587.5;
const ancient=new Date((end-2440587.5)*86400000);
ancient.setUTCFullYear(ancient.getUTCFullYear()-12900);
const start=ancient.getTime()/86400000+2440587.5;
const calendarYear=(end-start)/12900;
let jd=start,through=start-1,revision=0,playing=false,model,frame,changing,stopped=false;
let width,height,dirty=true;
const names=['Sun','Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune','Visitor'];
const colors=['#ffca70','#c6beb7','#f5bc82','#79beff','#ed8c65','#edba99','#ead8b1','#8cdccc','#9098ff','#ffd07f'];
const axes=[0,.387,.723,1,1.524,5.203,9.54,19.19,30.07];
const fields=[
  ['mass','Earth masses',0,30,.1,6],
  ['tilt','Inclination',0,180,.1,90],
  ['node','Ascending node',0,360,.1,35],
  ['peri','Perihelion angle',0,360,.1,0],
  ['q','Nearest radius · AU',.5,100,.01,1.05],
  ['period','Period · years',2000,30000,10,12000],
  ['pass','Passage · years ago',0,12900,1,12900]
];
const params={};
for(const [key,title,min,max,step,value] of fields){
  $('params').insertAdjacentHTML('beforeend','<label for="'+key+'">'+title+'<output id="'+key+'Out"></output></label><input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">');
  $(key).oninput=edit;
}
let worker;
const targets=[];
function startWorker(){
worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
worker.onerror=()=>{$('status').textContent='Simulation unavailable. Reload to retry.'};
worker.onmessage=receive;
}
function pause(){
  playing=false;
  $('sim-play').textContent='Play';
}
function edit(){
  pause();
  revision++;
  frame=null;
  stopped=false;
  through=start-1;
  $('status').textContent='Updating orbit…';
  $('info').textContent='Calculating planetary response…';
  $('stats').replaceChildren();
  for(const [key] of fields){
    params[key]=Number($(key).value);
    $(key+'Out').textContent=params[key].toLocaleString('en-US')+(['tilt','node','peri'].includes(key)?'°':'');
  }
  params.pass=end-params.pass*calendarYear;
  model=orbit(params,jd);
  $('shape').textContent='Eccentricity '+model.e.toFixed(5)+' · farthest radius '+(2*model.a-params.q).toFixed(1)+' AU';
  dirty=true;
  clearTimeout(changing);
  changing=setTimeout(()=>{
    worker.postMessage({params,jd,start,end,id:revision});
    changing=null;
  },160);
}
function readout(){
  $('time').value=(jd-start)/calendarYear;
  const date=new Date((jd-2440587.5)*86400000);
  const y=date.getUTCFullYear();
  $('date').textContent=(y<1?(1-y)+' BCE':y+' CE')+' · '+date.toISOString().split('T')[0].slice(-5);
  if(stopped) $('status').textContent='Resolution limit reached. Scrub earlier or edit the path.';
  else if(through<end) $('status').textContent='Simulating '+Math.floor(100*Math.max(0,through-start)/(end-start))+'%'+(jd>through?' · waiting for selected date':'');
  else $('status').textContent='Paired runs ready · '+Math.round((end-jd)/year).toLocaleString('en-US')+' years ago';
}
function seek(time){
  jd=Math.max(start,Math.min(time,end));
  if(!changing) worker.postMessage({jd,id:revision});
  if(!playing && (!frame || jd!==frame.jd)){
    frame=null;
    $('info').textContent='Waiting for selected date…';
    $('stats').replaceChildren();
  }
  dirty=true;
  readout();
}
function relative(s,i){
  return new T.Vector3(s[i*6]-s[0],s[i*6+2]-s[2],s[1]-s[i*6+1]);
}
function format(d){
  return d<.01?Math.round(d*149597870.7).toLocaleString('en-US')+' km':d.toFixed(4)+' AU';
}
function receive({data}){
  if(data.id!==revision) return;
  if(data.error){stopped=true;pause()}
  if(data.through!==undefined){
    through=data.through+1024>end && !data.error?end:data.through;
    readout();
  }
  if(data.error) readout();
  if(data.actual && data.jd===jd){
    frame=data;
    const earth=relative(data.actual,3);
    $('info').textContent='Earth to visitor · '+format(earth.distanceTo(relative(data.actual,9)))+
      '   /   Earth shift · '+format(earth.distanceTo(relative(data.control,3)));
    $('stats').innerHTML=names.slice(1,9).map((name,j)=>{
      const shift=relative(data.actual,j+1).distanceTo(relative(data.control,j+1));
      return '<div>'+name+'<span>'+format(shift)+'</span></div>';
    }).join('');
    dirty=true;
  }
};
function mode(tilt){
  tiltMode=tilt;
  controls.enabled=!tilt;
  $('turn').setAttribute('aria-pressed',tilt);
  $('camera').setAttribute('aria-pressed',!tilt);
}
$('turn').onclick=()=>mode(true);
$('camera').onclick=()=>mode(false);
let drag;
canvas.onpointerdown=e=>{
  if(!active || controls.enabled || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,tilt:params.tilt,node:params.node};
};
canvas.onpointermove=e=>{
  if(!drag || e.pointerId!==drag.id) return;
  if(!drag.moving && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7)return;
  drag.moving=true;
  $('tilt').value=drag.tilt+(drag.y-e.clientY)*180/height;
  $('node').value=((drag.node+(e.clientX-drag.x)*360/width)%360+360)%360;
  edit();
};
canvas.onlostpointercapture=()=>{drag=null};
$('time').oninput=()=>{pause();seek(start+Number($('time').value)*calendarYear)};
$('first').onclick=()=>{pause();seek(start)};
$('nearest').onclick=()=>{pause();seek(params.pass)};
$('last').onclick=()=>{pause();seek(end)};
$('sim-play').onclick=()=>{
  if(playing) return pause();
  if(jd>=end) seek(start);
  playing=true;
  $('sim-play').textContent='Pause';
};
function frameView(){
  const distance=[5.6,85,model.a*2.85,5,.7][$('view').selectedIndex];
  controls.target.set(0,0,0);
  camera.position.set(0,.59,1).normalize().multiplyScalar(distance/Math.min(1,camera.aspect));
  controls.update();
  dirty=true;
}
$('view').onchange=frameView;
$('reset').onclick=()=>{
  for(const [key,,,,,value] of fields) $(key).value=value;
  $('view').selectedIndex=0;
  mode(true);edit();seek(start);frameView();
};
controls.addEventListener('change',()=>{dirty=true});
const vec=([x,y,z])=>new T.Vector3(x,z,-y);
function project(v){
  const p=v.clone().project(camera);
  if(p.z>1 || p.z< -1) return null;
  return [(p.x+1)*width/2,(1-p.y)*height/2];
}
function curve(fn,steps,color){
  ctx.strokeStyle=color;
  ctx.beginPath();
  let previous=false;
  for(let i=0;i<=steps;i++){
    const p=project(fn(2*Math.PI*i/steps));
    if(p) previous?ctx.lineTo(...p):ctx.moveTo(...p);
    previous=!!p;
  }
  ctx.stroke();
}
function draw(){
  const view=$('view').selectedIndex;
  const visitor=frame?relative(frame.actual,9):vec(orbit(params,jd).state);
  const target=new T.Vector3();
  if(view===2) target.copy(vec(model.point(Math.PI))).add(vec(model.point(0))).multiplyScalar(.5);
  if(view===3) target.copy(visitor);
  if(view===4 && frame) target.copy(relative(frame.actual,3));
  camera.position.add(target.clone().sub(controls.target));
  controls.target.copy(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const span=camera.position.distanceTo(target)*2*Math.tan(camera.fov*Math.PI/360);
  $('sim-scale').textContent=span.toPrecision(3)+' AU high';
  for(const r of axes.slice(1)){
    if(r<span/300) continue;
    curve(t=>new T.Vector3(r*Math.cos(t),0,-r*Math.sin(t)),180,'#989aca48');
  }
  ctx.lineWidth=1.6;
  curve(t=>vec(model.point(t)),900,'#efba74');
  ctx.lineWidth=1;
  const occupied=[];targets.length=0;
  ctx.font='13px system-ui';
  function marker(v,i,hollow=false){
    const p=project(v);
    if(!p) return;
    const [x,y]=p;
    if(x<0||y<0||x>width||y>height) return;
    targets.push({x,y,name:names[i]+(hollow?" · control":"")});
    ctx.strokeStyle=ctx.fillStyle=colors[i];
    ctx.beginPath();
    ctx.arc(x,y,hollow?7:i===0?8:i===9?6:4,0,Math.PI*2);
    if(hollow){ctx.stroke();return}
    ctx.fill();
    if(occupied.some(([a,b])=>Math.abs(a-x)<75&&Math.abs(b-y)<17)) return;
    occupied.push(p);
    ctx.fillText(names[i],x+10,y-7);
  }
  if(frame) for(let i=1;i<=8;i++) marker(relative(frame.control,i),i,true);
  marker(visitor,9);
  marker(new T.Vector3(),0);
  if(frame) for(const i of [3,1,2,4,5,6,7,8]) marker(relative(frame.actual,i),i);
}
return {
  snapshot(){return {anchor:end,jd,tiltMode,view:$('view').selectedIndex,rate:$('rate').value,
    fields:Object.fromEntries(fields.map(([id])=>[id,$(id).value]))};},
  restore(saved){
    if(!saved || typeof saved!=='object')return;
    for(const [id] of fields){if(typeof saved.fields?.[id]==='string')$(id).value=saved.fields[id];}
    if(Number.isInteger(saved.view)&&saved.view>=0&&saved.view<$('view').options.length)$('view').selectedIndex=saved.view;
    if([...$('rate').options].some(option=>option.value===saved.rate))$('rate').value=saved.rate;
    if(typeof saved.tiltMode==='boolean')mode(saved.tiltMode);
    edit();
    if(Number.isFinite(saved.jd))seek(saved.jd);
  },
  pick(x,y){
    let best=18,hit;
    for(const p of targets){
      const distance=Math.hypot(x-p.x,y-p.y);
      if(distance<=best){best=distance;hit=p.name}
    }
    return hit;
  },
  enter(){
    active=true;
    startWorker();edit();readout();
    controls.enableDamping=false;
    controls.enablePan=false;
    controls.minDistance=.03;
    controls.maxDistance=12000;
    controls.update();
    mode(tiltMode);
    frameView();
  },
  leave(){
    active=false;
    clearTimeout(changing);worker.terminate();targets.length=0;
    drag=null;
    pause();
  },
  tick(dt){
    if(playing && frame && frame.jd===jd && through>jd){
      seek(Math.min(through,jd+dt*Number($('rate').value)*year));
      if(jd>=end) pause();
    }
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    if(!width || !height) return;
    controls.update();
    if(drawSky(dirty)){
      ctx.save();
      draw();
      ctx.restore();
      dirty=false;
    }
  }
};
}
