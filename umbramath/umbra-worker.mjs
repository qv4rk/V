import {footprintSamples,eclipsePeak} from './umbra-math.mjs?v=2';
self.onmessage=({data:{bucket,events}})=>{
  try{
    let completed=0;
    for(const event of events){
      const samples=footprintSamples(event.iso);
      const peak=eclipsePeak(event.iso);
      self.postMessage({bucket,event:{...event,peak},samples,completed:++completed,total:events.length});
    }
    self.postMessage({bucket,done:true});
  }catch(error){self.postMessage({bucket,error:error.message});}
};
