import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/vendor/three.module.js';
import { Astronomy, AU, ephemeris, observer, atPoint, shadowCenter } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';
// Import the production module against the repository's vendored Three.js in Node.
async function localModule(name) {
  let source=readFileSync(new URL(name,import.meta.url),'utf8');
  source=source.replace("'three'",JSON.stringify(new URL('../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/vendor/three.module.js',import.meta.url).href));
  source=source.replace("'../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs'",JSON.stringify(new URL('../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs',import.meta.url).href));
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
const {createEarthShadow}=await localModule('./earth-shadow.mjs');
const body=()=>({mesh:new THREE.Mesh(new THREE.SphereGeometry(),new THREE.MeshStandardMaterial()),holder:new THREE.Group()});
const orrery={bodies:{earth:body(),moon:body()},mode:'visible',bodyRadius:()=>.64};
const original=orrery.bodies.earth.mesh,material=original.material;
const shadow=createEarthShadow(orrery);
const jd=d=>Date.parse(d)/86400000+2440587.5;
const state=shadow.update(jd('2024-04-08T18:42:37Z'));
assert.equal(orrery.bodies.earth.mesh,original);assert.equal(original.material,material);
assert.equal(atPoint(state,observer(state,32.7767,-96.797)).kind,'Total');
assert.equal(atPoint(state,observer(state,40.7128,-74.006)).kind,'Partial');
const first=shadowCenter(state);
const next=shadow.update(jd('2024-04-08T19:00:00Z'));const second=shadowCenter(next);
assert(Math.abs(first.lon-second.lon)>5,'Shadow moves across geography');
const eqj=Astronomy.Rotation_EQD_EQJ(next.time),ecl=Astronomy.Rotation_EQJ_ECL();
const point=observer(next,32.7767,-96.797);const v=Astronomy.RotateVector(ecl,Astronomy.RotateVector(eqj,new Astronomy.Vector(...point,next.time)));
const expected=new THREE.Vector3(v.x,v.z,-v.y).normalize();
assert(shadow.direction(32.7767,-96.797).angleTo(expected)<.004,'Earth geographic orientation agrees with observer vector');
const before=shadow.uniforms.uEclipseMoon.value.clone();orrery.mode='true';shadow.update(jd('2024-04-08T19:00:00Z'));assert(before.distanceTo(shadow.uniforms.uEclipseMoon.value)<1e-10,'Physical shadow independent of display scaling');
assert(Math.abs(orrery.bodies.moon.holder.position.distanceTo(orrery.bodies.earth.holder.position)-Math.hypot(...next.moon)*15/AU)<1e-10);
shadow.update(jd('2024-04-15T19:00:00Z'));assert.equal(shadow.center(),null);
const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};material.onBeforeCompile(shader);
assert(shader.vertexShader.includes('vEclipseUV=uv;'));assert(shader.fragmentShader.includes('diffuseColor.rgb *= solarLight()'));assert(shader.fragmentShader.includes('outgoingLight=mix(outgoingLight,moonVisibility.rgb,moonVisibility.a)'));assert.equal(shader.uniforms.uSupermoon.value,0);assert(shader.uniforms.uEclipseMoon);
const {createSmallBodies}=await localModule('./small-bodies.mjs');const scene=new THREE.Scene();const bodies=createSmallBodies(scene);bodies.update(2458006.007);assert(Math.abs(bodies.position().length()/15-.2559115812)<1e-8);const position=bodies.position();bodies.update(2458007.007);assert(position.distanceTo(bodies.position())>0);
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
assert.equal((html.match(/new THREE.Scene\(/g)||[]).length,1);assert(!html.includes('shadowMode'));assert(!html.includes('EclipseScene'));assert(html.includes('renderer.render(scene, camera)'));assert(html.includes('smallBodies.update(jd)'));
console.log('PASS: same Earth/material, moving shadow, geographic rotation, true-scale Moon, scale-independent shadow, material shader hooks, one scene, ʻOumuamua perihelion and motion.');

const {findSupermoons, localSky, submoon}=await import('./supermoon.mjs');
const events=findSupermoons(new Date('2026-12-20T00:00Z'),new Date('2027-03-01T00:00Z'));
assert.deepEqual(events.map(e=>e.full.date.toISOString().slice(0,16)),
  ['2026-12-24T01:28','2027-01-22T12:17','2027-02-20T23:24']);
assert.equal(events[0].eclipse,null);
assert.equal(events[2].eclipse.kind,'penumbral');
const fullState=ephemeris(events[0].full.date);
const sublunar=submoon(fullState);
assert(localSky(fullState.time,sublunar).moon.altitude>89);
const far={lat:-sublunar.lat,lon:(sublunar.lon+360)%360-180};
assert(localSky(fullState.time,far).moon.altitude< -89);
assert(localSky(fullState.time,{lat:40.8448,lon:-73.8648}).moon.altitude>0);
const laterPoint=submoon(ephemeris(events[0].full.AddDays(1/24).date));
assert(Math.abs(laterPoint.lon-sublunar.lon)>10,'The visibility footprint follows Earth rotation');
console.log('PASS: NASA-listed supermoon phases, penumbral overlap, Bronx visibility, and rotating sublunar point.');
