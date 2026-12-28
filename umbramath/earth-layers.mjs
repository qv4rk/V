import * as T from 'three';
const rad=Math.PI/180;
const at=(lat,lon)=>new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),-Math.cos(lat)*Math.sin(lon));
const url=name=>new URL('./vendor/'+name,import.meta.url);
async function data(name){
  const res=await fetch(url(name));
  if(!res.ok)throw Error(name);
  return res.text();
}
async function texture(name){
  const map=await new T.TextureLoader().loadAsync(url(name).href);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}
const sample=[[39.95,-75.16],[51.5,-.12],[53.35,-6.26],[30,31],[35.68,139.7],[-33.9,151.2],[-23.55,-46.63],[19.08,72.88],[-1.29,36.8],[37.77,-122.42]].map(([lat,lng])=>({lat,lng}));
export function markers(input=sample){
  const rows=input.type==='FeatureCollection'?input.features:input;
  if(!Array.isArray(rows)||rows.length>5000)throw Error('Expected up to 5000 points');
  const points=[];
  for(const row of rows){
    let {lat,lng,lon}=row||{};
    if(row?.geometry?.type==='Point')[lng,lat]=row.geometry.coordinates;
    lng??=lon;
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)continue;
    points.push({...(row.properties||row),lat,lng});
  }
  if(!points.length)throw Error('No points');
  const group=new T.InstancedMesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial(),points.length);
  points.forEach(({lat,lng,color,size,altitude},i)=>{
    const r=T.MathUtils.clamp(Number(size)||.018,.003,.05);
    const pos=at(lat*rad,lng*rad).multiplyScalar(1+r+.012+T.MathUtils.clamp(Number(altitude)||0,0,.5));
    group.setMatrixAt(i,new T.Matrix4().makeScale(r,r,r).setPosition(pos));
    group.setColorAt(i,new T.Color(color??[0xffb761,0xb39bff,0xf98099,0x85e2be][i%4]));
  });
  return group;
}
export function arrows(rows){
  const vertices=[],colors=[];
  for(const [lat,lon,u,v] of rows){
    const a=lat*rad,b=lon*rad,n=at(a,b),p=n.clone().multiplyScalar(1.022);
    const east=new T.Vector3(-Math.sin(b),0,-Math.cos(b));
    const north=new T.Vector3().crossVectors(n,east);
    const speed=Math.hypot(u,v)/10;
    if(speed<1)continue;
    const dir=east.multiplyScalar(u).addScaledVector(north,v).normalize();
    const end=p.clone().addScaledVector(dir,Math.min(.07,.014+.0025*speed));
    const wing=end.clone().addScaledVector(dir,-.009);
    const side=new T.Vector3().crossVectors(n,dir).multiplyScalar(.006);
    const color=new T.Color(0xb9caff).lerp(new T.Color(0xff9f57),Math.min(1,speed/20));
    for(const point of [p,end,end,wing.clone().add(side),end,wing.sub(side)]){
      vertices.push(...point.toArray());colors.push(...color.toArray());
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.86}));
}
export function replay(s,source,clock){
  const lines=source.split(/\r?\n/),records=[];
  for(let i=0;i<lines.length-1;i++){
    if(!lines[i].startsWith('1 ')||!lines[i+1].startsWith('2 ')||lines[i+1].length<68)continue;
    try{records.push(s.twoline2satrec(lines[i],lines[i+1]))}catch{}
  }
  const geometry=new T.BufferGeometry(),buffer=new T.BufferAttribute(new Float32Array(records.length*3),3);
  geometry.setAttribute('position',buffer);
  const dots=new T.Points(geometry,new T.PointsMaterial({color:0xffdf9a,size:1.8,sizeAttenuation:false,transparent:true,opacity:.87,depthWrite:false}));
  dots.frustumCulled=false;geometry.setDrawRange(0,0);
  const picker=document.getElementById('sat-pick');
  picker?.replaceChildren(new Option('All tracked objects',''),...records.map(r=>new Option('NORAD '+r.satnum,r.satnum)));
  let last='';
  dots.userData.step=(dt,jd)=>{
    const date=new Date(Math.round((jd-2440587.5)*86400000)),id=picker?.value||'';
    const key=Math.floor(+date/1000)+id;
    if(last===key)return;
    last=key;
    if(date.toISOString().slice(0,10)!=='2022-02-22'){
      geometry.setDrawRange(0,0);
      clock.textContent=+date<Date.parse('1957-10-04T19:28:34Z')?'0 artificial satellites · before Sputnik 1':'No orbital records for this date. Loaded coverage is 22 Feb 2022 UTC.';
      return;
    }
    const gst=s.gstime(date);
    let count=0;
    for(const r of records){if(id&&r.satnum!==id)continue;
      try{
        const p=s.propagate(r,date)?.position;
        if(!p||!Number.isFinite(p.x+p.y+p.z))continue;
        const {x,y,z}=s.eciToEcf(p,gst);
        buffer.setXYZ(count++,x/6378.137,z/6378.137,-y/6378.137);
      }catch{}
    }
    geometry.setDrawRange(0,count);buffer.needsUpdate=true;
    clock.textContent=count.toLocaleString()+' objects · '+date.toISOString().slice(11,19)+' UTC';
  };
  return dots;
}
export function mount(earth,uniforms,clock){
  const objects={},pending={};
  async function build(name){
    if(name==='night'){
      uniforms.uNightMap.value=await texture('night.jpg');
      return null;
    }
    if(name==='clouds')return new T.Mesh(new T.SphereGeometry(1.009,96,48),new T.MeshStandardMaterial({map:await texture('clouds.png'),transparent:true,depthWrite:false,opacity:.65}));
    if(name==='orbs')return markers();
    if(name==='wind')return arrows(JSON.parse(await data('wind.json')));
    const [module,source]=await Promise.all([import('../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/vendor/satellite.min.js'),data('leo.txt')]);
    return replay(globalThis.satellite||module.default,source,clock);
  }
  return {
    async change(name,input,file){
      if(file){
        if(file.size>5000000)throw Error('File too large');
        const next=markers(JSON.parse(await file.text())),old=objects.orbs;
        if(old){earth.remove(old);old.geometry.dispose();old.material.dispose();old.dispose()}
        objects.orbs=next;earth.add(next);input.checked=true;
      }
      if(input.checked&&!(name in objects)){
        pending[name]??=build(name).then(obj=>{
          objects[name]=obj;
          if(obj)earth.add(obj);
        }).finally(()=>delete pending[name]);
        await pending[name];
      }
      if(name==='night')uniforms.uCityLights.value=input.checked?1.3:0;
      if(objects[name])objects[name].visible=input.checked;
      if(name==='satellites')clock.hidden=!input.checked;
    },
    tick(dt,camera,jd){
      const near=earth.getWorldPosition(new T.Vector3()).distanceTo(camera.position)<earth.scale.x*120;
      for(const obj of Object.values(objects))if(obj)obj.layers.mask=near?1:0;
      if(near&&objects.satellites?.visible)objects.satellites.userData.step(dt,jd);
    }
  };
}

