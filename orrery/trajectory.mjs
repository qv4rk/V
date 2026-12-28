// NASA Apollo 11 Mission Report, tables 7-II and 7-VII. Mission elapsed seconds,
// latitude, east longitude, nautical miles, inertial ft/s, flight path and heading.
export const epoch=Date.parse('1969-07-16T13:32:00Z')/86400000+2440587.5;
export const bands=[[1000,12000],[19000,57000]];
const deg=Math.PI/180,R=6378.137;
function coast([start,la,lo,h,s,g,az],sign){
 const phi=la*deg,lambda=lo*deg,v=s*.0003048;
 const u=[Math.cos(phi)*Math.cos(lambda),Math.cos(phi)*Math.sin(lambda),Math.sin(phi)];
 const e=[-Math.sin(lambda),Math.cos(lambda),0],n=[-u[2]*Math.cos(lambda),-u[2]*Math.sin(lambda),Math.cos(phi)];
 let p=u.map(x=>x*(R+h*1.852)),vel=u.map((x,i)=>v*(x*Math.sin(g*deg)+Math.cos(g*deg)*(n[i]*Math.cos(az*deg)+e[i]*Math.sin(az*deg))));
 const rows=[],dt=sign*4;
 const acc=p=>p.map(x=>-398600.4418*x/Math.hypot(...p)**3);
 for(let i=0;i<7200;i++){
  const a=-dt*i*7.292115e-5,c=Math.cos(a),b=Math.sin(a),[x,y,z]=p,r=Math.hypot(...p);
  rows.push({t:start+i*dt,xyz:[(x*c-y*b)/R,z/R,-(x*b+y*c)/R],h:r-R});
  if(r-R>61000)break;
  const old=acc(p);p=p.map((x,j)=>x+vel[j]*dt+.5*old[j]*dt*dt);
  const next=acc(p);vel=vel.map((x,j)=>x+.5*dt*(old[j]+next[j]));
 }
 return sign===1?rows:rows.reverse()
}
export const legs=[coast([10213.2,9.98,-164.84,180.6,35546,7.37,60.07],1),coast([702185.7,-3.19,171.96,65.8,36194.4,-6.48,50.18],-1)];
export const durations=legs.map(rows=>bands.map(([a,b])=>Math.round(rows.filter(r=>r.h>=a&&r.h<=b).length*4/60)));
