import assert from 'node:assert/strict';
import {footprint,sweptPath,bucketFor} from './umbra-math.mjs';
import {ephemeris,atPoint,observer} from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';
assert.equal(bucketFor(-1),-50);assert.equal(bucketFor(0),0);assert.equal(bucketFor(2049),2000);
const state=ephemeris(new Date('2024-04-08T18:17:00Z'));
const shape=footprint(state);
assert(shape?.polygon.length>=3);
const center=shape.polygon.reduce((a,p)=>[a[0]+p[0]/shape.polygon.length,a[1]+p[1]/shape.polygon.length],[0,0]);
assert.equal(atPoint(state,observer(state,center[1],center[0])).kind,'Total');
assert.equal(footprint(ephemeris(new Date('2023-10-14T18:00:00Z'))),null);
assert.equal(footprint(ephemeris(new Date('2024-04-09T18:17:00Z'))),null);
const path=sweptPath('2024-04-08T18:17:00Z');
assert(path.length>50);
assert(path.every(p=>p.length>=3&&p.every(([x,y])=>Number.isFinite(x)&&Math.abs(y)<=90)));
console.log('PASS: totality footprint, annular exclusion, no-eclipse exclusion, swept April 2024 path, BCE buckets',path.length);
function contains(poly,lat,lon){
  const center=poly.reduce((sum,p)=>sum+p[0]/poly.length,0);
  lon=center+((lon-center+540)%360)-180;
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [x,y]=poly[i],[u,v]=poly[j];
    if((y>lat)!==(v>lat)&&lon<(u-x)*(lat-y)/(v-y)+x)inside=!inside;
  }
  return inside;
}
assert(path.some(p=>contains(p,32.7767,-96.797)), 'Dallas should be in 2024 totality');
assert(!path.some(p=>contains(p,40.7128,-74.006)), 'NYC should not be in 2024 totality');
const e2017=sweptPath('2017-08-21T18:26:00Z');
assert(e2017.some(p=>contains(p,44.9429,-123.0351)), 'Salem OR should be in 2017 totality');
const e1999=sweptPath('1999-08-11T11:03:00Z');
assert(e1999.some(p=>contains(p,48.1374,11.5755)), 'Munich should be in 1999 totality');
console.log('PASS: Dallas, NYC, Salem and Munich geographic checks');
const {footprintSamples,sweepPolygons,eclipsePeak,sarosFamily}=await import('./umbra-math.mjs');
const samples=footprintSamples('2024-04-08T18:17:00Z');
const narrow=sweepPolygons(samples,.3),full=sweepPolygons(samples,1);
function area(p){return Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2}
assert(narrow.reduce((s,p)=>s+area(p),0)<full.reduce((s,p)=>s+area(p),0)*.65);
const centerPeak=eclipsePeak('2024-04-08T18:17:00Z');
assert(centerPeak&&Math.abs(centerPeak.lat-25)<3&&Math.abs(centerPeak.lon+104)<4);
assert.equal(atPoint(state,observer(state,centerPeak.lat,centerPeak.lon)).kind,'Total');
const events=['1970-03-07','1988-03-18','2006-03-29','2024-04-08','2042-04-20','2060-04-30','2078-05-11'].map(d=>({iso:d+'T18:00:00Z',jd:Date.parse(d+'T18:00:00Z')/86400000+2440587.5}));
// Dates alone can be more than 1.5 days off over three periods; compare consecutive matches.
const family=sarosFamily(events,events[3],3);
assert.equal(family.length,7);assert.deepEqual(family.map(e=>e.step),[-3,-2,-1,0,1,2,3]);
console.log('PASS: adjustable footprint width, greatest-eclipse position and triple Saros pairing',centerPeak);
for (const [iso,lat,lon] of [
 ['2017-08-21T18:26:00Z',36.9,-87.5],
 ['1999-08-11T11:03:00Z',45.1,24.3],
 ['2021-12-04T07:33:00Z',-76.5,-45.8],
 ['-002000-06-04T19:06:10Z',-49.1,-89.4],
 ['-001999-05-25T12:19:15Z',7.8,-3.4],
 ['-001998-05-15T03:19:32Z',47.2,111.6]
]) {
 const peak=eclipsePeak(iso);
 assert(peak&&Math.abs(peak.lat-lat)<1&&Math.abs(peak.lon-lon)<1,iso+' peak');
 assert(sweptPath(iso).length>10,iso+' path');
}
console.log('PASS: northern, equatorial, southern and BCE eclipse coordinates');
