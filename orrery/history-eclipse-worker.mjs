import { Astronomy } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';
self.onmessage=({data:{lat,lon}})=>{
 try {
 const observer=new Astronomy.Observer(lat,lon,0),start=new Date(0),end=new Date(0);
 start.setUTCFullYear(-2001,0,1);end.setUTCFullYear(3001,0,1);
 let e=Astronomy.SearchLocalSolarEclipse(start,observer),events=[],n=0;
 while(e.peak.time.date<end){
  if(e.kind==='total'&&e.peak.altitude>0)events.push({iso:e.peak.time.date.toISOString(),jd:e.peak.time.ut+2451545});
  if(++n%200===0)self.postMessage({progress:'Searching… '+e.peak.time.date.getUTCFullYear()+' (astronomical year)'});
  e=Astronomy.NextLocalSolarEclipse(e.peak.time,observer);
 }
 self.postMessage({events});
 }catch(error){self.postMessage({error:String(error)});}
};
