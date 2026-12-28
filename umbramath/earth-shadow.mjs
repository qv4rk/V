import * as THREE from 'three';
import { Astronomy, AU, EARTH_A, EARTH_B, SUN_RADIUS, MOON_RADIUS, ephemeris, shadowCenter, sceneVector } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';

// The Atlas disk-overlap model applied to the ORIGINAL Earth material.
// Physical geometry is independent of the display's enlarged body radii.
const diskGLSL = `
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
// Evaluate the two apparent disks at the surface fragment. Keep the
// penumbra continuous and reserve full extinction for actual totality.
float coverage(vec3 s, vec3 m, float radius) {
  vec3 sn=normalize(s), mn=normalize(m);
  if(dot(sn,mn)<0.99) return 0.0;
  float a=asin(${SUN_RADIUS/EARTH_A}/length(s));
  float b=asin(radius/length(m));
  return eclipseOverlap(a,b,atan(length(cross(sn,mn)),dot(sn,mn)));
}
`;
export const shadowGLSL = diskGLSL + `
uniform sampler2D uNightMap, uIrelandDayMap, uIrelandNightMap;
uniform float uIrelandDay, uIrelandNight;
vec3 irelandDetailUV() {
  vec2 geographic=vec2(vEclipseUV.x*360.0-180.0,vEclipseUV.y*180.0-90.0);
  vec2 tuv=(geographic-vec2(-12.0,50.0))/vec2(8.0,7.0);
  vec2 edge=min(tuv,1.0-tuv);
  return vec3(clamp(tuv,0.0,1.0),smoothstep(0.0,0.075,min(edge.x,edge.y)));
}
uniform float uCityLights, uSupermoon, uAtlasLight;
uniform vec3 uSupermoonSite;
vec4 moonVisibility;
float moonSite;
float nightFactor;
vec3 solarLight() {
  float latitude=(vEclipseUV.y-0.5)*3.14159265359;
  float longitude=(vEclipseUV.x-0.5)*6.28318530718+uEarthGAST;
  float f=${(EARTH_B/EARTH_A).toPrecision(16)};
  float n=1.0/sqrt(1.0-(1.0-f*f)*sin(latitude)*sin(latitude));
  vec3 p=vec3(n*cos(latitude)*cos(longitude),n*f*f*sin(latitude),-n*cos(latitude)*sin(longitude));
  vec3 s=uEclipseSun-p,m=uEclipseMoon-p;
  vec3 normal=normalize(vec3(p.x,p.y/(f*f),p.z));
  float altitude=dot(normal,normalize(s));
  nightFactor=1.0-smoothstep(-0.105,-0.0145,altitude);
  moonVisibility=vec4(0.0);
  moonSite=0.0;
  if (uSupermoon>0.0) {
    float moonAlt=dot(normal,normalize(m));
    float sunAlt=dot(normal,normalize(s));
    float visible=smoothstep(0.0,0.018,moonAlt);
    float dark=1.0-smoothstep(-0.12,-0.09,sunAlt);
    float high=smoothstep(0.48,0.94,moonAlt);
    vec3 tint=mix(vec3(0.29,0.17,0.44),vec3(0.54,0.38,0.20),high*dark);
    float opacity=visible*mix(0.04,0.16,dark);
    moonVisibility=vec4(tint,opacity);
    // Observer pin lives in Earth-fixed coordinates and rotates with the map.
    vec3 fixedNormal=vec3(cos(latitude)*cos((vEclipseUV.x-0.5)*6.28318530718),
      sin(latitude),-cos(latitude)*sin((vEclipseUV.x-0.5)*6.28318530718));
    float atSite=dot(fixedNormal,uSupermoonSite);
    moonSite=smoothstep(0.9997,0.9999,atSite);
  }
  float day=smoothstep(0.0,0.25,dot(normal,normalize(s)));
  float blocked=coverage(s,m,${MOON_RADIUS/EARTH_A});
  // Warm daylight fades into cool skylight as the photosphere disappears.
  vec3 daylight=vec3(1.0)+day*vec3(0.34,0.29,0.22);
  vec3 twilight=vec3(0.006,0.011,0.023);
  float dimming=blocked*(1.0+0.45*(1.0-blocked));
  vec3 penumbra=mix(daylight,twilight,dimming*day);
  // Apply a narrow, darker core only where the solar disc is almost entirely covered.
  float umbra=smoothstep(0.975,0.9998,blocked)*smoothstep(-0.008,0.055,altitude);
  return mix(penumbra,vec3(0.0018,0.0032,0.0070),umbra*0.92);
}`;

const lunarGLSL = diskGLSL + `
varying vec3 vMoonSurface;
vec3 lunarLight() {
  vec3 p=uEclipseMoon+normalize(vMoonSurface)*${MOON_RADIUS/EARTH_A};
  float blocked=coverage(uEclipseSun-p,-p,1.0);
  // Stylized refracted sunlight deepens toward the shadow axis.
  float offset=length(cross(p,normalize(uEclipseSun)));
  vec3 copper=vec3(0.38,0.064,0.021)*mix(0.3,1.0,smoothstep(0.0,0.85,offset));
  return vec3(1.0-blocked)+copper*blocked*blocked;
}`;

export function createEarthShadow(orrery,anisotropy=1) {
  const earth=orrery.bodies.earth.mesh;
  const textureLoader=new THREE.TextureLoader();
  const uniforms={uAtlasLight:{value:1},uIrelandDayMap:{value:null},uIrelandNightMap:{value:null},uIrelandDay:{value:0},uIrelandNight:{value:0},uNightMap:{value:null},uCityLights:{value:0},uSupermoon:{value:0},uSupermoonSite:{value:new THREE.Vector3()},uEclipseSun:{value:new THREE.Vector3()},uEclipseMoon:{value:new THREE.Vector3()},uEarthGAST:{value:0}};
  earth.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec2 vEclipseUV;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvEclipseUV=uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    if (uCityLights>0.0) {
      vec3 lamps=texture2D(uNightMap,vEclipseUV).rgb;
      if(uIrelandNight>0.0) {
        vec3 detail=irelandDetailUV();
        float radiance=texture2D(uIrelandNightMap,detail.xy).r;
        float signal=smoothstep(0.009,0.60,radiance);
        lamps=mix(lamps,vec3(1.0,0.79,0.53)*signal,detail.z*uIrelandNight);
      }
      totalEmissiveRadiance+=lamps*nightFactor*uCityLights;
    }`);
    shader.fragmentShader=shadowGLSL+'\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    if(uIrelandDay>0.0) {
      vec3 detail=irelandDetailUV();
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(uIrelandDayMap,detail.xy).rgb*1.15,detail.z*uIrelandDay);
    }
    diffuseColor.rgb *= solarLight();`);
    // Composite the visibility tint over the finished globe shader. The shadow,
    // surface texture and city lights remain in the base color.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    outgoingLight=mix(outgoingLight,diffuseColor.rgb,0.68*uAtlasLight);
    outgoingLight=mix(outgoingLight,moonVisibility.rgb,moonVisibility.a);
    outgoingLight=mix(outgoingLight,vec3(0.88,0.78,0.62),0.85*moonSite);
    #include <opaque_fragment>`);
  };
  earth.material.customProgramCacheKey=()=> 'physical-earth-eclipse-atlas-v7';
  earth.material.needsUpdate=true;
  const lunar=orrery.bodies.moon.mesh.material;
  const lunarUniforms={uEclipseSun:{value:new THREE.Vector3()},uEclipseMoon:{value:new THREE.Vector3()}};
  lunar.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,lunarUniforms);
    shader.vertexShader='varying vec3 vMoonSurface;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvMoonSurface=mat3(modelMatrix)*position;');
    shader.fragmentShader=lunarGLSL+'\n'+shader.fragmentShader.replace(
      '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= lunarLight();');
  };
  lunar.customProgramCacheKey=()=> 'physical-lunar-eclipse-v1';
  lunar.needsUpdate=true;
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
    lunarUniforms.uEclipseMoon.value.copy(moon).divideScalar(EARTH_A);
    lunarUniforms.uEclipseSun.value.copy(earthPosition).multiplyScalar(-AU/(15*EARTH_A));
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
  function partialDirection() {
    // When the shadow axis misses Earth, look toward the closest limb
    // with enough sunward tilt to show the crescent of partial coverage.
    const sun=uniforms.uEclipseSun.value.clone().normalize();
    const limb=uniforms.uEclipseMoon.value.clone().projectOnPlane(sun);
    return limb.normalize().addScaledVector(sun,0.6).normalize().applyAxisAngle(
      new THREE.Vector3(0,1,0),-uniforms.uEarthGAST.value
    ).applyQuaternion(earth.quaternion);
  }
  const eye=new THREE.Vector3(), earthCenter=new THREE.Vector3();
  let dayRequested=false,nightRequested=false;
  function loadDetail(kind,map,ready) {
    textureLoader.load(new URL(`./vendor/ireland-${kind}.webp`,import.meta.url).href,texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;
      texture.anisotropy=anisotropy;
      map.value=texture;
      ready.value=1;
    });
  }
  function updateDetail(camera) {
    if(dayRequested&&nightRequested)return;
    earth.getWorldPosition(earthCenter);
    eye.copy(camera.position).sub(earthCenter);
    if(eye.length()>earth.scale.x*5 || eye.normalize().dot(direction(53.35,-8))<0.8)return;
    if(!dayRequested){
      dayRequested=true;
      loadDetail('day',uniforms.uIrelandDayMap,uniforms.uIrelandDay);
    }
    if(!nightRequested&&uniforms.uCityLights.value>0){
      nightRequested=true;
      loadDetail('night',uniforms.uIrelandNightMap,uniforms.uIrelandNight);
    }
  }
  return {update,updateDetail,direction,partialDirection,center:()=>shadowCenter(state),get state(){return state;},uniforms};
}

