import {epoch as seedEpoch,orbit,integrator} from './dynamics.mjs';

const stride=1024;
const reference=integrator(null);
const seed=await fetch('./start.json').then(r=>r.json());
let epoch;
const baseline=[];
let run, target, busy=false;

function sample(){
  const index=Math.floor((target-epoch)/stride);
  const remainder=target-epoch-index*stride;
  if(index>=run.cache.length) return;
  const control=reference(baseline[index].slice(),remainder);
  const actual=run.advance(run.cache[index].slice(),remainder);
  postMessage({id:run.id,jd:target,control,actual});
}
function work(){
  busy=true;
  const started=performance.now();
  try {
    while(run.cache.length<=run.count){
      const i=run.cache.length;
      if(!baseline[i]) baseline.push(reference(baseline[i-1].slice(),stride));
      run.cache.push(run.advance(run.cache[i-1].slice(),stride));
      if(performance.now()-started>40) break;
    }
    sample();
    postMessage({id:run.id,through:epoch+(run.cache.length-1)*stride});
    if(run.cache.length<=run.count) return setTimeout(work,0);
  } catch(error){
    postMessage({id:run.id,error:error.message,through:epoch+(run.cache.length-1)*stride});
  }
  busy=false;
}
onmessage=({data})=>{
  target=data.jd;
  if(data.params){
    if(!baseline.length){
      epoch=data.start;
      baseline.push(reference(new Float64Array(seed),epoch-seedEpoch));
    }
    const start=baseline[0].slice();
    start.set(orbit(data.params,epoch).state,54);
    run={id:data.id,cache:[start],advance:integrator(data.params.mass),count:Math.floor((data.end-epoch)/stride)};
    if(!busy) work();
  } else if(run && data.id===run.id) {
    try {sample()} catch(error){postMessage({id:run.id,error:error.message})}
  }
};
