import {ephemeris, cone, rayEllipsoid, geographical, shadowCenter, add, sub, mul, dot, unit, cross, EARTH_A, EARTH_B, MOON_RADIUS}
  from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';

export const bucketFor = year => Math.floor(year/50)*50;
export const yearOf = iso => new Date(iso).getUTCFullYear();
const unwrap = (lon,around) => around + ((lon-around+540)%360)-180;
function hull(points) {
  const a=points.slice().sort((p,q)=>p[0]-q[0]||p[1]-q[1]);
  const turn=(o,p,q)=>(p[0]-o[0])*(q[1]-o[1])-(p[1]-o[1])*(q[0]-o[0]);
  const lower=[],upper=[];
  for(const p of a){while(lower.length>1&&turn(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}
  for(const p of a.slice().reverse()){while(upper.length>1&&turn(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}
  return lower.slice(0,-1).concat(upper.slice(0,-1));
}
// Trace physical tangent rays from the Moon toward the umbral vertex. Discard
// the continuation beyond the vertex (antumbra) and back-side intersections.
export function footprint(state,segments=32){
  const c=cone(state,'umbra'),d=c.direction;
  const side=unit(cross(d,Math.abs(d[2])>.9?[1,0,0]:[0,0,1])),up=unit(cross(d,side));
  const points=[];
  function sample(radial,radius){
    const start=add(add(state.moon,mul(d,MOON_RADIUS*Math.sin(c.angle)*radius)),mul(radial,MOON_RADIUS*Math.cos(c.angle)*radius));
    const hit=rayEllipsoid(start,unit(sub(c.vertex,start)));
    if(!hit||dot(sub(hit,c.vertex),d)>=0)return false;
    const normal=[hit[0]/EARTH_A**2,hit[1]/EARTH_A**2,hit[2]/EARTH_B**2];
    if(dot(normal,sub(state.sun,hit))<=0)return false;
    points.push(geographical(hit,state));return true;
  }
  sample(side,0);
  let n=0;
  for(let i=0;i<segments;i++){
    const a=i*2*Math.PI/segments;
    if(sample(add(mul(side,Math.cos(a)),mul(up,Math.sin(a))),1))n++;
  }
  // A limb-clipped or grazing umbra can have missing rim intersections.
  if(n!==segments)for(const r of [.25,.5,.75])for(let i=0;i<segments;i++){
    const a=i*2*Math.PI/segments;
    sample(add(mul(side,Math.cos(a)),mul(up,Math.sin(a))),r);
  }
  if(points.length<3)return null;
  const around=Math.atan2(points.reduce((s,p)=>s+Math.sin(p.lon*Math.PI/180),0),points.reduce((s,p)=>s+Math.cos(p.lon*Math.PI/180),0))*180/Math.PI;
  const polygon=hull(points.map(p=>[unwrap(p.lon,around),p.lat]));
  return polygon.length>=3?{around,polygon}:null;
}
// Retain the actual instantaneous footprints so display width can be adjusted
// without recalculating astronomical ephemerides.
export function footprintSamples(iso,{stepSeconds=90,windowHours=4}={}){
  const peak=Date.parse(iso);
  if(!Number.isFinite(peak))throw Error('Invalid eclipse date');
  const samples=[];
  for(let t=peak-windowHours*3600000;t<=peak+windowHours*3600000;t+=stepSeconds*1000){
    const current=footprint(ephemeris(new Date(t)));
    if(current)samples.push({...current,t});
  }
  return samples;
}
export function sweepPolygons(samples,width=1){
  const polygons=[];let previous=null;
  for(let i=0;i<samples.length;i++){
    const s=samples[i];
    // Narrow each instantaneous footprint about its geographic centroid, then
    // connect adjacent slices. Scaling complete sweeps would introduce gaps.
    const center=s.polygon.reduce((a,p)=>[a[0]+p[0]/s.polygon.length,a[1]+p[1]/s.polygon.length],[0,0]);
    const cap=width<1?Math.min(1,(i+1)/3,(samples.length-i)/3):1;
    const polygon=s.polygon.map(p=>[center[0]+(p[0]-center[0])*width*cap,center[1]+(p[1]-center[1])*width*cap]);
    let poly=polygon;
    if(previous&&s.t-previous.t<=180000){
      const delta=Math.abs(unwrap(previous.around,s.around)-s.around);
      if(delta<12)poly=hull(poly.concat(previous.polygon.map(([lon,lat])=>[unwrap(lon,s.around),lat])));
    }
    polygons.push(poly);previous={...s,polygon};
  }
  return polygons;
}
export function sweptPath(iso,options={}){
  return sweepPolygons(footprintSamples(iso,options),options.width??1);
}
export function eclipsePeak(iso){
  const center=shadowCenter(ephemeris(new Date(iso)));
  return center?{lat:center.lat,lon:center.lon}:null;
}
export const SAROS_DAYS=6585.3223;
export function sarosFamily(catalog,anchor,steps=6){
  if(!anchor)return [];
  const chain=[{...anchor,step:0}];
  for(const dir of [-1,1]){
    let current=anchor;
    for(let i=1;i<=steps;i++){
      const target=current.jd+dir*SAROS_DAYS;
      let nearest=null,dist=1.5;
      for(const e of catalog){const d=Math.abs(e.jd-target);if(d<dist){nearest=e;dist=d;}}
      if(!nearest)break;
      chain.push({...nearest,step:i*dir});current=nearest;
    }
  }
  return chain.sort((a,b)=>a.jd-b.jd);
}
