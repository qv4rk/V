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
