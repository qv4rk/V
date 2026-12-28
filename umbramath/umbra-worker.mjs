import {sweptPath} from './umbra-math.mjs';
self.onmessage=({data:{bucket,events}})=>{
  try{
    let completed=0;
    for(const event of events){
      const polygons=sweptPath(event.iso);
      self.postMessage({bucket,event,polygons,completed:++completed,total:events.length});
    }
    self.postMessage({bucket,done:true});
  }catch(error){self.postMessage({bucket,error:error.message});}
};
