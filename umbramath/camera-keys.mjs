import * as T from 'three';

export function bindCameraKeys({canvas,camera,controls,pivot,minimumDistance,canUse,beginPan}){
  const axis=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(camera.quaternion);
  function orbit(x,y){
    const center=pivot()||controls.target.clone(),speed=.075*Math.max(.18,controls.rotateSpeed);
    const q=new T.Quaternion().setFromAxisAngle(axis(0,1,0),x*speed)
      .multiply(new T.Quaternion().setFromAxisAngle(axis(1,0,0),y*speed));
    camera.position.sub(center).applyQuaternion(q).add(center);
    controls.target.sub(center).applyQuaternion(q).add(center);
    camera.up.applyQuaternion(q);
    controls.update();
  }
  function pan(x,y){
    beginPan();
    const scale=camera.position.distanceTo(controls.target)*Math.tan(camera.fov*Math.PI/360)*.09;
    const delta=axis(x,y,0).multiplyScalar(scale);
    camera.position.add(delta);controls.target.add(delta);controls.update();
  }
  function roll(angle){camera.up.applyAxisAngle(axis(0,0,1),angle);controls.update();}
  function zoom(factor){
    const target=controls.target,offset=camera.position.clone().sub(target),d=offset.length();
    if(!d)return;
    const min=Math.max(controls.minDistance,minimumDistance(),.000002);
    const max=Math.min(controls.maxDistance,15000);
    camera.position.copy(target).addScaledVector(offset,T.MathUtils.clamp(d*factor,min,max)/d);
    controls.update();
  }
  function editable(target){return target instanceof Element&&!!target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]');}
  window.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||editable(e.target)||!canUse()||!controls.enabled||e.metaKey)return;
    const key=e.key.toLowerCase();
    const arrows={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,1],arrowdown:[0,-1]};
    if(e.shiftKey&&arrows[key]){
      e.preventDefault();
      const [x,y]=arrows[key];
      if(e.ctrlKey)pan(x,y);
      else if(e.altKey)roll((x||y)*.065);
      else orbit(-x,y);
    }else if(e.shiftKey&&!e.ctrlKey&&!e.altKey&&(key==='q'||key==='e')){
      e.preventDefault();roll(key==='q'?.065:-.065);
    }else if(e.shiftKey&&!e.ctrlKey&&!e.altKey&&key==='l'){
      e.preventDefault();camera.up.set(0,1,0);controls.update();
    }else if(!e.ctrlKey&&!e.altKey&&['+','=','-','_'].includes(key)){
      e.preventDefault();zoom(key==='+'||key==='='?.88:1/.88);
    }
  });
  canvas.addEventListener('wheel',e=>{
    if(!e.shiftKey||!canUse()||!controls.enabled)return;
    e.preventDefault();e.stopImmediatePropagation();
    roll(Math.sign(e.deltaY||e.deltaX)*.07);
  },{capture:true,passive:false});
}
