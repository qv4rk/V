'use strict';
const el=id=>document.getElementById(id);
const fields={
landing:[['target','Touchdown cap · m/s',10,.1,200],['alt','Exit altitude · km',125,5,500],['angle','Exit angle · degrees',-12,-90,-.1],['exit','Exit speed · m/s',3264,1,9000],['gmax','Peak drag cap · g',10,.1,200],['qmax','Peak pressure cap · Pa',20000,10,1e6]],
vehicle:[['mass','Approach mass · t',100,1,10000],['drop','Jettisoned mass · t',0,0,9999],['rho','Ground density · kg/m³',.02,.003,.05],['body','Body drag area · m²',250,1,1e5],['area1','Canopy 1 drag area · m²',5000,1,1e7],['area2','Canopy 2 drag area · m²',10000,1,1e7],['v1','Canopy 1 speed gate · m/s',450,1,6000],['v2','Canopy 2 speed gate · m/s',180,1,6000],['openQ','Opening pressure cap · Pa',1800,1,1e5],['fill','Inflation time each · s',10,1,180]],
magnetic:[['incoming','Arrival speed · m/s',5500,1,15000],['swarm','Swarm speed · m/s',3000,0,10000],['brake','Braking · g',3,.1,30],['zones','Interaction zones',500,1,10000],['fleet','Prepositioned fleet · t',10000,1,1e6],['eff','Storage efficiency · %',90,1,100],['isp','Thruster Isp · s',3000,100,10000],['thEff','Thruster efficiency · %',60,1,100],['days','Reset time · days',30,.1,2000],['sun','Sunlight fraction',1,.01,1],['cell','Solar efficiency · %',25,1,100],['flux','Solar flux · W/m²',590,1,2000]],
cluster:[['unit','One seed module · t',2,.001,1000],['burst','Separation speed · m/s',1,0,100],['lead','Time after release · h',1,0,24]]
};
for(const [group,list] of Object.entries(fields))for(const [id,label,val,min,max] of list){
 const node=document.createElement('label');node.textContent=label;
 const input=document.createElement('input');Object.assign(input,{id,type:'number',step:id==='zones'?'1':'any',min,max,value:val,required:true});
 node.append(input);el(group).append(node);
}
const fmt=(x,d=1)=>x.toLocaleString('en-US',{maximumFractionDigits:d});
function inputs(){
 if(!el('scenario').reportValidity())return null;
 const p=Object.fromEntries(Object.values(fields).flat().map(([id])=>[id,el(id).valueAsNumber]));
 if(p.drop>=p.mass){el('message').textContent='Jettisoned mass must leave a positive landing mass.';return null}return p;
}
function draw(data){
 const V=Math.max(1,...data.map(d=>d[0])),h=Math.max(1,...data.map(d=>d[1]));
 const pts=data.map(([v,z])=>(58+522*v/V).toFixed(1)+','+(165-140*z/h).toFixed(1)).join(' ');
 el('plot').innerHTML='<g fill="#c7c2d1" font-family="system-ui" font-size="14"><text x="4" y="26">'+fmt(h,0)+' km</text><text x="12" y="166">0 km</text><text x="55" y="190">0</text><text x="260" y="195">Speed (m/s)</text><text x="535" y="190">'+fmt(V,0)+'</text></g><path d="M58 25V165H580" fill="none" stroke="#797887"/><polyline fill="none" stroke="#d2adff" stroke-width="3" points="'+pts+'"/>';
}
function run(p){
 const f=flight(p),c=corridor(p),m=(p.mass-p.drop)*1000,g=GM/(R*R),need=2*m*g/(p.rho*p.target**2),term=Math.sqrt(2*m*g/(p.rho*(p.body+p.area1+p.area2)));
 const failures=[];
 if(f.status!=='Touchdown')failures.push(f.status);
 if(f.speed>p.target)failures.push('speed above touchdown cap');
 if(f.peakQ>p.qmax)failures.push('pressure above cap');
 if(f.peakG>p.gmax)failures.push('drag acceleration above cap');
 if(f.opened[1]===null||f.time<f.opened[1]+p.fill)failures.push('second canopy did not fully inflate');
 el('verdict').textContent=f.pass?'Passes the selected descent screens. Thermal and structural margins remain unknown.':'Outside selected envelope · '+failures.join(' · ');
 const metrics=[['Final speed',fmt(f.speed)+' m/s'],['Surface terminal estimate',fmt(term)+' m/s'],['Required total drag area at target',fmt(need,0)+' m²'],['Peak dynamic pressure',fmt(f.peakQ,0)+' Pa'],['Peak drag acceleration',fmt(f.peakG,2)+' g'],['Descent duration',fmt(f.time,0)+' s']];
 el('metrics').innerHTML=metrics.map(([a,b])=>'<div class="metric"><small>'+a+'</small><b>'+b+'</b></div>').join('');
 draw(f.samples);
 el('events').textContent='Canopy opening times after exit · '+f.opened.map((t,i)=>(i+1)+' / '+(t===null?'never opened':fmt(t)+' s')).join('   ·   ');
 const launchAlt=p.alt-(p.incoming+p.exit)/2*(c?.T||0)*Math.sin(p.angle*Math.PI/180)/1000;
 el('catcher').innerHTML=!c?'Select collinear speeds with arrival > exit ≥ swarm. The descent plot still uses the chosen exit.':
 '<strong>'+fmt(c.L/1000,2)+' km of relative braking path · '+fmt(c.T)+' s</strong><p>Local straight-line start near '+fmt(launchAlt)+' km altitude, ending at '+fmt(p.alt)+' km. Force '+fmt(c.F/1e6,2)+' MN. Peak mechanical power '+fmt(c.peak/1e9,2)+' GW. Impulse '+fmt(c.J/1e6)+' million N·s.</p><p>First / last zone recoil '+fmt(c.first.kick)+' / '+fmt(c.last.kick)+' m/s. Drift by exit '+fmt(c.first.drift)+' / '+fmt(c.last.drift)+' m. Zone spacing '+fmt(c.L/p.zones)+' m.</p><p>'+(c.feasible?'Ship energy removed '+fmt(c.E/3.6e9,2)+' MWh. Recoil '+fmt(c.recoil/3.6e9,2)+' MWh. Stored '+fmt(c.stored/3.6e9,2)+' MWh. Velocity reset consumes '+fmt(c.reset/3.6e9,1)+' MWh, '+fmt(c.prop/1000,2)+' t propellant and '+fmt(c.thrust)+' N average thrust. After storage credit, solar output '+fmt(c.solar/1e6,3)+' MW or '+fmt(c.solar/(p.flux*p.cell/100*p.sun),0)+' m² of cells.':'Passive handoff fails. A module overtakes the ship under this force schedule. Increase reaction mass or change the exit speed. Energy recovery and reset are unverified.')+'</p>';
 const n=Math.floor(p.drop/p.unit);
 el('seed').textContent=fmt(p.mass-p.drop)+' t enters the atmosphere. Jettisoned mass supplies up to '+fmt(n,0)+' seed modules, or '+Math.floor(n/12)+' full 12-face groups / '+Math.floor(n/20)+' full 20-vertex groups, before allowance for adapters and propulsion. Burst radius after '+fmt(p.lead)+' h is approximately '+fmt(p.burst*p.lead*3.6)+' km in free drift. Fixed-area terminal speed is '+fmt(100*Math.sqrt(1-p.drop/p.mass))+'% of the gross-mass value.';
}
el('scenario').onsubmit=e=>{e.preventDefault();el('message').textContent='';const p=inputs();if(p)run(p)};
el('search').onclick=async()=>{
 const p=inputs();if(!p)return;const btn=el('search');btn.disabled=true;el('message').textContent='Testing exit states…';await new Promise(r=>setTimeout(r,30));
 try{const {best,tested}=sweep(p);
 if(best){for(const key of ['alt','angle','exit'])el(key).value=best[key];run({...p,...best});el('message').textContent='Shortest passing sampled corridor selected from '+tested+' eligible trials. Other exit states may also work.'}
 else{run(p);el('message').textContent='No passing exit among '+tested+' eligible trials. Inspect the touchdown speed, canopy events and load limits below.'}
 }finally{btn.disabled=false}
};
run(inputs());

el('example').onclick=()=>{
 for(const row of Object.values(fields).flat())el(row[0]).value=row[2];
 for(const [key,value] of Object.entries({body:2000,area1:30000,area2:400000,v2:70,fill:20}))el(key).value=value;
 el('message').textContent='Illustrative 100-ton case loaded. These very large drag areas have no demonstrated structural or thermal margin.';
 run(inputs());
};
