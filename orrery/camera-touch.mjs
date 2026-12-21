import * as T from 'three';

// Touch uses a separate gesture per contact count. Mouse and pen stay
// with OrbitControls. Rebase on every change of fingers to avoid jumps.
export function bindCameraTouch(canvas,camera,controls,tap,anchor,pivot){
  const points=new Map();
  let base,mode,peak,origin,moved;
  const local=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(base.orientation);
  function shape(){
    const pts=[...points.values()];
    const mid=pts.reduce((s,p)=>s.add(p),new T.Vector2()).multiplyScalar(1/pts.length);
    const vectors=pts.map(p=>p.clone().sub(mid));
    return {mid,vectors,size:Math.sqrt(vectors.reduce((s,v)=>s+v.lengthSq(),0))};
  }
  function rebase(){
    if(!points.size)return;
    mode='';
    base={...shape(),pivot:pivot()||controls.target.clone(),position:camera.position.clone(),up:camera.up.clone(),
      orientation:camera.quaternion.clone(),target:controls.target.clone(),
      distance:camera.position.distanceTo(controls.target)};
  }
  function move(e){
    if(!points.has(e.pointerId))return;
    e.stopImmediatePropagation();
    const p=points.get(e.pointerId).set(e.clientX,e.clientY);
    if(p.distanceTo(origin)>6)moved=true;
    const n=points.size;
    if(!controls.enabled || n>3 || n<peak)return;
    const {mid,vectors,size}=shape(),delta=mid.sub(base.mid);
    const span=canvas.clientHeight||1;
    if(n===1){
      if(!moved)return;
      const q=new T.Quaternion().setFromAxisAngle(local(0,1,0),-delta.x*5/span)
        .multiply(new T.Quaternion().setFromAxisAngle(local(1,0,0),-delta.y*5/span));
      camera.position.copy(base.position).sub(base.pivot).applyQuaternion(q).add(base.pivot);
      controls.target.copy(base.target).sub(base.pivot).applyQuaternion(q).add(base.pivot);
      camera.up.copy(base.up).applyQuaternion(q);
    }else if(n===2){
      if(Math.abs(size-base.size)<3 && !mode)return;
      if(!mode){
        mode='zoom';
        camera.updateMatrixWorld();
        const hit=anchor(base.mid.x,base.mid.y);
        const forward=local(0,0,-1);
        if(hit){
          base.anchor=hit.position;
          base.distance=base.anchor.clone().sub(base.position).dot(forward);
          base.floor=hit.radius*1.12*base.distance/base.position.distanceTo(base.anchor);
        }else{
          const ray=new T.Raycaster();
          ray.setFromCamera({x:2*base.mid.x/canvas.clientWidth-1,y:1-2*base.mid.y/span},camera);
          base.anchor=ray.ray.at(base.distance/ray.ray.direction.dot(forward),new T.Vector3());
          base.floor=0;
        }
      }
      const distance=T.MathUtils.clamp(base.distance*Math.max(1,base.size)/Math.max(1,size),
        Math.max(controls.minDistance,base.floor,.000002),Math.min(controls.maxDistance,15000));
      camera.position.copy(base.position).sub(base.anchor).multiplyScalar(distance/base.distance).add(base.anchor);
      controls.target.copy(camera.position).addScaledVector(local(0,0,-1),distance);
    }else{
      let cross=0,dot=0;
      vectors.forEach((v,i)=>{cross+=base.vectors[i].cross(v);dot+=base.vectors[i].dot(v)});
      const angle=Math.atan2(cross,dot),twist=Math.abs(angle)*base.size/Math.sqrt(3);
      if(!mode){
        if(Math.max(delta.length(),twist)<8)return;
        mode=twist>delta.length()?'roll':'pan';
        if(mode==='pan')anchor(null,null);
      }
      if(mode==='roll'){
        camera.up.copy(base.up).applyAxisAngle(local(0,0,1),angle);
      }else{
        const scale=2*base.distance*Math.tan(camera.fov*Math.PI/360)/span;
        const shift=local(-delta.x,delta.y,0).multiplyScalar(scale);
        camera.position.copy(base.position).add(shift);
        controls.target.copy(base.target).add(shift);
      }
    }
    controls.update();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||!controls.enabled)return;
    e.stopImmediatePropagation();
    canvas.setPointerCapture(e.pointerId);
    const p=new T.Vector2(e.clientX,e.clientY);
    if(!points.size){origin=p.clone();peak=0;moved=false}
    points.set(e.pointerId,p);peak=Math.max(peak,points.size);rebase();
  },true);
  canvas.addEventListener('pointermove',move,true);
  function end(e){
    if(!points.delete(e.pointerId))return;
    e.stopImmediatePropagation();
    if(!points.size && peak===1 && !moved && e.type==='pointerup' && controls.enabled)
      tap(e.clientX,e.clientY);
    rebase();
  }
  for(const type of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(type,end,true);
}
