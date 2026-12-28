import * as T from 'three';
import {epoch,legs,bands,durations,launch,descent} from './trajectory.mjs?v=6';
const $=id=>document.getElementById(id);
export function missionLayer({earth,go,frameGeo,camera,controls,bodyPosition,bodyRadius}){
 const belts=new T.Group(),flight=new T.Group();earth.add(belts,flight);belts.visible=flight.visible=false;
 for(const [i,[low,high]] of bands.entries()){
  const tube=(high-low)/12756.274;
  const ring=new T.Mesh(new T.TorusGeometry(1+low/6378.137+tube,tube,32,128),new T.MeshBasicMaterial({color:i?0x5cbdea:0xf5b860,transparent:true,opacity:.16,depthWrite:false}));
  ring.rotation.x=Math.PI/2;ring.raycast=()=>{};belts.add(ring)
 }
 const parts=[...legs,launch,descent];const lines=parts.map(rows=>{const line=new T.Line(new T.BufferGeometry().setFromPoints(rows.map(r=>new T.Vector3(...r.xyz))),new T.LineBasicMaterial({color:0xffedb7}));flight.add(line);return line});
 const dot=new T.Mesh(new T.SphereGeometry(.14,16,12),new T.MeshBasicMaterial({color:0xff804c,transparent:true,opacity:1}));dot.renderOrder=8;flight.add(dot);
 function trueScale(){if($('scale').textContent.toLowerCase().includes('show true'))$('scale').click()}
 function wide(lat,lon){
  trueScale();
  frameGeo(lat,lon);const center=bodyPosition('earth');
  camera.position.sub(center).setLength(bodyRadius('earth')*Math.max(30,29/camera.aspect)).add(center);controls.update();
 }
 function jump(i){
  const rows=legs[i],t=rows[0].t;
  $('apollo').checked=$('belts').checked=true;go(epoch+t/86400);
  const p=rows[Math.floor(rows.length/2)].xyz;
  wide(Math.atan2(p[1],Math.hypot(p[0],p[2]))*180/Math.PI,Math.atan2(-p[2],p[0])*180/Math.PI);
  $('speed').value='0.020833333333333332';
 }
 for(const [label,action] of [['Launch',()=>{trueScale();$('apollo').checked=true;go(epoch);frameGeo(28.6084,-80.6043);$('speed').value='0.0006944444444444445'}],['Entry',()=>{trueScale();$('apollo').checked=true;go(epoch+descent[0].t/86400);frameGeo(5,180);$('speed').value='0.0006944444444444445'}],['Outbound',()=>jump(0)],['Return',()=>jump(1)],['View belts',()=>{$('belts').checked=true;wide(32,-65)}]]){
  const b=document.createElement('button');b.textContent=label;b.onclick=action;$('legs').append(b)
 }
 $('duration').textContent='Approx. minutes in altitude bands (inner / outer) · Outbound '+durations[0].join(' / ')+' · Return '+durations[1].join(' / ')+'.';
 return {tick(jd,active){
  belts.visible=$('belts').checked&&!active;
  const t=(jd-epoch)*86400,i=parts.findIndex(rows=>t>=rows[0].t-.01&&t<=rows.at(-1).t+.01);
  flight.visible=$('apollo').checked&&i>=0&&!active;
  if(flight.visible){
   lines.forEach((l,j)=>l.visible=j===i);const rows=parts[i];let a=0,b=rows.length-1;while(a<b){const mid=(a+b)>>1;if(rows[mid].t<t)a=mid+1;else b=mid}const r=rows[a];dot.position.fromArray(r.xyz);dot.scale.setScalar(i>1?.12:1);
   $('mission-info').textContent=(['Outbound','Return','Launch & parking orbit','Entry & splashdown'][i])+' · '+Math.round(r.h).toLocaleString()+' km altitude · '+(bands.some(([a,b])=>r.h>=a&&r.h<=b)?'inside altitude band':'outside altitude bands');
  }else if($('mission-info').textContent!=='Choose a leg, then press Play.')$('mission-info').textContent='Choose a leg, then press Play.';
 }}
}
