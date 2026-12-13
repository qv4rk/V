'use strict';
const GM=4.2828e13,R=3389500,G0=9.80665,H=11100;
function flight(p,record=true){
 const mass=(p.mass-p.drop)*1000, rad=p.angle*Math.PI/180;
 let y=[p.alt*1000,p.exit*Math.sin(rad),p.exit*Math.cos(rad)],time=0,peakQ=0,peakG=0,opened=[null,null],samples=[],last=-10;
 function atmosphere(y,t){
  const [h,vr,vt]=y,r=R+h,v=Math.hypot(vr,vt),rho=p.rho*Math.exp(-Math.max(0,h)/H),q=rho*v*v/2;
  const cda=[p.area1,p.area2].reduce((sum,area,i)=>sum+(opened[i]===null?0:area*Math.min(1,Math.max(0,(t-opened[i])/p.fill))),p.body);
  const k=rho*cda*v/(2*mass);
  return {v,q,g:k*v/G0,k,der:[vr,vt*vt/r-GM/(r*r)-k*vr,-vr*vt/r-k*vt]};
 }
 let status='Time limit';
 while(time<7200){
  let a=atmosphere(y,time);
  for(let i=0;i<2;i++)if(opened[i]===null&&(i===0||opened[0]!==null&&time>=opened[0]+p.fill)&&y[1]<0&&a.v<=(i?p.v2:p.v1)&&a.q<=p.openQ)opened[i]=time;
  a=atmosphere(y,time);peakQ=Math.max(peakQ,a.q);peakG=Math.max(peakG,a.g);
  if(record&&(time-last>=2||y[0]<=0)){samples.push([a.v,Math.max(0,y[0])/1000]);last=time}
  if(y[0]<=0){status='Touchdown';break}
  if(y[0]>p.alt*1000+1000&&y[1]>0){status='Climbed above exit';break}
  const dt=Math.min(.5,.1/Math.max(.01,a.k),p.fill/8);
  const mid=y.map((z,i)=>z+a.der[i]*dt/2),b=atmosphere(mid,time+dt/2);
  peakQ=Math.max(peakQ,b.q);peakG=Math.max(peakG,b.g);
  const next=y.map((z,i)=>z+b.der[i]*dt);
  const f=next[0]<=0?y[0]/(y[0]-next[0]):1;
  y=next.map((z,i)=>y[i]+f*(z-y[i]));if(f<1)y[0]=0;
  time+=dt*f;
 }
 const speed=Math.hypot(y[1],y[2]);
 return {speed,time,peakQ,peakG,status,opened,samples,pass:status==='Touchdown'&&speed<=p.target&&peakG<=p.gmax&&peakQ<=p.qmax&&opened[1]!==null&&time>=opened[1]+p.fill};
}
function corridor(p){
 const m=(p.mass-p.drop)*1000,u=p.incoming-p.swarm,w=p.exit-p.swarm,a=p.brake*G0,N=p.zones,M=p.fleet*1000/N;
 if(w<0||u<=w||u<=0)return null;
 const L=(u*u-w*w)/(2*a),T=(u-w)/a,F=m*a,J=m*(u-w);
 let recoil=0,feasible=true,first,last;
 for(let i=0;i<N;i++){
  const speed=j=>Math.sqrt(Math.max(0,w*w+(u*u-w*w)*(1-j/N)));
  const b=speed(i),e=speed(i+1),kick=m*(b-e)/M;
  recoil+=M*kick*kick/2;if(kick>e+1e-8)feasible=false;
  const item={kick,drift:kick*(T-(u-(b+e)/2)/a)};
  if(i===0)first=item;last=item;
 }
 const E=m*(u*u-w*w)/2,stored=feasible?(E-recoil)*p.eff/100:0;
 const exhaust=p.isp*G0,reset=J*exhaust/(2*p.thEff/100),seconds=p.days*86400;
 return {L,T,F,J,E,recoil,stored,first,last,feasible,peak:F*u,thrust:J/seconds,prop:J/exhaust,reset,solar:(reset-stored)/seconds};
}
function sweep(p){
 let tested=0,best=null;
 for(const alt of [p.alt-10,p.alt,p.alt+10].filter(x=>x>0))
 for(const angle of [p.angle-4,p.angle,p.angle+4].filter(x=>x>=-90&&x<0))
 for(const exit of [p.exit-250,p.exit,p.exit+250].filter(x=>x>0)){
  const trial={...p,alt,angle,exit},c=corridor(trial);
  if(!c||!c.feasible)continue;
  const f=flight(trial,false);tested++;
  if(f.pass&&(!best||c.L<best.L))best={alt,angle,exit,L:c.L};
 }
 return {best,tested};
}
