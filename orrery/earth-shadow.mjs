import * as THREE from 'three';
import { Astronomy, AU, EARTH_A, EARTH_B, SUN_RADIUS, MOON_RADIUS, ephemeris, shadowCenter, sceneVector } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';

// The Atlas disk-overlap model applied to the ORIGINAL Earth material.
// Physical geometry is independent of the display's enlarged body radii.
export const shadowGLSL = `
uniform vec3 uEclipseSun, uEclipseMoon;
uniform float uEarthGAST;
varying vec2 vEclipseUV;
float eclipseOverlap(float a,float b,float d) {
  if(d>=a+b) return 0.0;
  if(d<=abs(a-b)) return b>=a ? 1.0 : b*b/(a*a);
  float x=acos(clamp((d*d+a*a-b*b)/(2.0*d*a),-1.0,1.0));
  float y=acos(clamp((d*d+b*b-a*a)/(2.0*d*b),-1.0,1.0));
  return clamp((a*a*(x-sin(x)*cos(x))+b*b*(y-sin(y)*cos(y)))/(3.14159265359*a*a),0.0,1.0);
}
float earthEclipse() {
  float latitude=(vEclipseUV.y-0.5)*3.14159265359;
  float longitude=(vEclipseUV.x-0.5)*6.28318530718+uEarthGAST;
  float f=${(EARTH_B/EARTH_A).toPrecision(16)};
  float n=1.0/sqrt(1.0-(1.0-f*f)*sin(latitude)*sin(latitude));
  vec3 p=vec3(n*cos(latitude)*cos(longitude),n*f*f*sin(latitude),-n*cos(latitude)*sin(longitude));
  vec3 s=uEclipseSun-p,m=uEclipseMoon-p;
  vec3 normal=normalize(vec3(p.x,p.y/(f*f),p.z));
  if(dot(normal,s)<=0.0) return 0.0;
  float a=asin(${SUN_RADIUS/EARTH_A}/length(s));
  float b=asin(${MOON_RADIUS/EARTH_A}/length(m));
  vec3 sn=normalize(s),mn=normalize(m);
  return eclipseOverlap(a,b,atan(length(cross(sn,mn)),dot(sn,mn)));
}`;

export function createEarthShadow(orrery) {
  const earth=orrery.bodies.earth.mesh;
  const uniforms={uEclipseSun:{value:new THREE.Vector3()},uEclipseMoon:{value:new THREE.Vector3()},uEarthGAST:{value:0}};
  earth.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec2 vEclipseUV;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvEclipseUV=uv;');
    shader.fragmentShader=shadowGLSL+'\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.985 * earthEclipse();');
  };
  earth.material.customProgramCacheKey=()=> 'physical-earth-eclipse-v1';
  earth.material.needsUpdate=true;
  let state;
  function update(jd) {
    state=ephemeris(new Date((jd-2440587.5)*86400000));
    uniforms.uEclipseSun.value.set(...sceneVector(state.sun));
    uniforms.uEclipseMoon.value.set(...sceneVector(state.moon));
    uniforms.uEarthGAST.value=state.gast*Math.PI/180;
    // EQD -> J2000 ecliptic -> orrery's X,Z,-Y axes.
    const eqj=Astronomy.Rotation_EQD_EQJ(state.time),ecl=Astronomy.Rotation_EQJ_ECL();
    const convert=v=>{
      const p=Astronomy.RotateVector(ecl,Astronomy.RotateVector(eqj,new Astronomy.Vector(...v,state.time)));
      return new THREE.Vector3(p.x,p.z,-p.y);
    };
    const angle=uniforms.uEarthGAST.value,c=Math.cos(angle),s=Math.sin(angle);
    earth.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(convert([c,s,0]),convert([0,0,1]),convert([s,-c,0])));
    // Keep the displayed Sun, Earth and Moon on the SAME ephemeris as the shadow.
    const earthPosition=convert(state.sun).multiplyScalar(-15/AU);
    orrery.bodies.earth.holder.position.copy(earthPosition);
    const moon=convert(state.moon),distance=moon.length();
    const moonDistance=orrery.mode==='true'?distance*15/AU:orrery.bodyRadius('earth')*Math.cbrt(distance/EARTH_A);
    orrery.bodies.moon.holder.position.copy(earthPosition).add(moon.normalize().multiplyScalar(moonDistance));
    const axis=Astronomy.RotationAxis('Moon',state.time);
    const north=Astronomy.RotateVector(state.rotation,axis.north);
    orrery.bodies.moon.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),convert([north.x,north.y,north.z]).normalize());
    orrery.bodies.moon.mesh.rotateY(axis.spin*Math.PI/180);
    return state;
  }
  function direction(lat,lon) {
    const p=lat*Math.PI/180,l=lon*Math.PI/180;
    return new THREE.Vector3(Math.cos(p)*Math.cos(l),Math.sin(p),-Math.cos(p)*Math.sin(l)).applyQuaternion(earth.quaternion).normalize();
  }
  return {update,direction,center:()=>shadowCenter(state),get state(){return state;},uniforms};
}
