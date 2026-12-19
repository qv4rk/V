// JPL Horizons, targets 1..8 relative to 500@10, ecliptic J2000, JD 2451545 TDB, AU and AU/day.
const seed = [
  [-0.1300936053754522,-0.4472876181353563,-0.02459830695805179,0.02136639566801616,-0.006447989743836899,-0.002487863414837162],
  [-0.718302296345389,-0.03265430819980606,0.04101418202684621,0.0007981175157753219,-0.02029521870223381,-0.0003234515157278357],
  [-0.1771587841839055,0.9672193524609504,-0.000001139275508446145,-0.01720310905522688,-0.003163911860749114,2.424167134816753e-8],
  [1.390715921746287,-0.01341631815233992,-0.03446766277585426,0.000671499521033585,0.0151872480911503,0.0003016517626039734],
  [4.001177161126058,2.938576106966103,-0.101785276633744,-0.004568313526752718,0.006443206010221308,0.0000755795202577445],
  [6.406408859532809,6.569989616912557,-0.3690764262448534,-0.00429235187384325,0.003890315698014864,0.0001029478493989804],
  [14.43185661438178,-13.73432146877096,-0.2381416877992503,0.00267810559142015,0.002672695895712686,-0.00002477206355505103],
  [16.81204696805288,-24.99176288928469,0.1272228799202476,0.002579274259047737,0.001776900820016126,-0.00009590961498591593]
];
export const epoch=2451545-4704000;
export const year=365.25;
export const mu=0.0002959122082855911;
const earthMass=3.00349e-6;
const masses=[1,1.66012e-7,2.44784e-6,3.04043e-6,3.22715e-7,0.000954792,0.000285886,0.0000436624,0.0000515139];
const total=masses.reduce((a,b)=>a+b);
export function initial(){
  const state=new Float64Array(60);
  state.set(seed.flat(),6);
  for(let k=0;k<6;k++){
    let mean=0;
    for(let j=1;j<9;j++) mean+=masses[j]*state[6*j+k]/total;
    for(let j=0;j<9;j++) state[6*j+k]-=mean;
  }
  return state;
}

// Rotate an ellipse from its orbital plane into the ecliptic frame.
export function orbit({period,q,tilt,node,peri,pass,mass},jd){
  const rad=Math.PI/180;
  const n=2*Math.PI/(period*year);
  const a=Math.cbrt(mu*(total+mass*earthMass)/(n*n));
  const e=1-q/a;
  const M=n*(jd-pass)%(2*Math.PI);
  let lo=-2*Math.PI,hi=2*Math.PI;
  for(let j=0;j<55;j++){
    const mid=(lo+hi)/2;
    if(mid-e*Math.sin(mid)<M) lo=mid;
    else hi=mid;
  }
  const E=(lo+hi)/2;
  const angle=peri*rad,axis=node*rad,i=tilt*rad;
  function rotate(x,y){
    const u=x*Math.cos(angle)-y*Math.sin(angle);
    const v=x*Math.sin(angle)+y*Math.cos(angle);
    return [u*Math.cos(axis)-v*Math.cos(i)*Math.sin(axis),
            u*Math.sin(axis)+v*Math.cos(i)*Math.cos(axis),v*Math.sin(i)];
  }
  const b=a*Math.sqrt(1-e*e);
  const point=t=>rotate(a*(Math.cos(t)-e),b*Math.sin(t));
  const rate=n/(1-e*Math.cos(E));
  return {a,e,point,state:[...point(E),...rotate(-a*Math.sin(E)*rate,b*Math.cos(E)*rate)]};
}

// Fourth-order symmetric composition of leapfrog. Use fixed two-day steps
// and only shorten the final sample. Stop when a close encounter is unresolved.
const outer=1/(2-Math.cbrt(2)),inner=1-2*outer;
export function integrator(mass){
  const gm=[...masses,mass*earthMass].map(m=>m*mu);
  const size=mass===null?54:60;
  function drift(s,dt){
    for(let i=0;i<size;i+=6){
      s[i]+=dt*s[i+3]; s[i+1]+=dt*s[i+4]; s[i+2]+=dt*s[i+5];
    }
  }
  function kick(s,dt){
    for(let i=0;i<size;i+=6){
      const m=gm[i/6];
      for(let j=i+6;j<size;j+=6){
        const x=s[j]-s[i],y=s[j+1]-s[i+1],z=s[j+2]-s[i+2];
        const r2=x*x+y*y+z*z;
        if(!(r2>(i===0?0.04:0.0025))) throw Error('Close encounter exceeds resolution');
        const f=dt/(r2*Math.sqrt(r2));
        const u=gm[j/6]*f,v=m*f;
        s[i+3]+=x*u; s[i+4]+=y*u; s[i+5]+=z*u;
        s[j+3]-=x*v; s[j+4]-=y*v; s[j+5]-=z*v;
      }
    }
  }
  return function advance(s,days){
    const sign=Math.sign(days);
    for(let left=Math.abs(days);left>0;left-=2){
      const h=sign*Math.min(2,left);
      drift(s,h*outer/2);
      kick(s,h*outer);
      drift(s,h*(outer+inner)/2);
      kick(s,h*inner);
      drift(s,h*(outer+inner)/2);
      kick(s,h*outer);
      drift(s,h*outer/2);
    }
    return s;
  };
}
