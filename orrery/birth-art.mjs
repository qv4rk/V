import * as T from 'three';
const gold='#ffce79',violet='#c0a4ff',rose='#ff91a6',ink='#fff2d4';
const zodiac=Array.from('♈♉♊♋♌♍♎♏♐♑♒♓');
const round=n=>Math.round(n*100)/100;
export function renderChart({camera,w,h,center,chart,selected,layers,city,pin,displayed,close}){
  const hits=[],paths=[],marks=[],texts=[],strokes=[];
  function project(v){
    const p=v.clone().project(camera);
    if(p.z>1||p.z< -1||!Number.isFinite(p.x+p.y))return null;
    return [round((1+p.x)*w/2),round((1-p.y)*h/2)];
  }
  function line(points,color,opacity,width=1,dash=false){
    if(points.some(p=>!p))return;
    if(close)opacity*=.29;
    paths.push('<polyline points="'+points.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-opacity="'+opacity+'"'+(dash?' stroke-dasharray="3 5"':'')+'/>');
    strokes.push({points,color,width});
  }
  function dot(p,r,color,opacity=1){
    if(p)marks.push('<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+r+'" fill="'+color+'" opacity="'+opacity+'"/>');
  }
  function label(p,text,color,size=13,alpha=1){
    if(p)texts.push('<text x="'+p[0]+'" y="'+p[1]+'" font-size="'+size+'" fill="'+color+'" opacity="'+alpha+'">'+text+'</text>');
  }
  function hit(p,name){if(p)hits.push({x:p[0],y:p[1],name})}
  const earth=project(center);
  if(city||displayed){
    if(pin&&(!chart||layers.pin)&&pin.clone().sub(center).dot(camera.position.clone().sub(pin))>0){
      const p=project(pin);
      if(p){
        dot(p,12,gold,.22);dot(p,6,'#20142b');dot(p,4,gold);
        line([p,[p[0],p[1]-24]],gold,.88);
        label([p[0],p[1]-35],'Birthplace',ink,14);
        hit(p,'Earth');
      }
    }
  }
  if(!city&&chart){
    const site=project(pin||center.clone().add(chart.site));
    const radius=chart.radius;
    const ring=(angle,r)=>project(center.clone().addScaledVector(chart.radial(angle),radius*r));
    const arc=(a,b,r,color,opacity,width=1)=>line(Array.from({length:Math.ceil((b-a)/3)+1},(_,i)=>ring(Math.min(b,a+i*3),r)),color,opacity,width);
    const chosen=chart.planets.find(p=>p.key===selected);
    const angular=p=>ring(p.lon,.77);
    const body=p=>project(displayed?displayed(p):center.clone().add(p.xyz));
    const strong=p=>!chosen||p===chosen;
    if(layers.sign){
      arc(0,360,1.08,violet,.32);arc(0,360,.965,violet,.28);
      zodiac.forEach((z,i)=>{
        line([ring(30*i,.965),ring(30*i,1.08)],violet,.43);
        label(ring(30*i+15,1.02),z+'︎',violet,16);
      });
    }
    const occupied=[];
    if(layers.house){
      arc(0,360,.77,ink,.25);
      const cusps=chart.angles.houses;
      cusps.forEach((a,i)=>{
        const b=a+(cusps[(i+1)%12]-a+360)%360;
        const bright=chosen?.house===i+1;
        const edge=bright||chosen?.house===(i||12);
        line([earth,ring(a,.96)],edge?gold:ink,edge?.78:.19,edge?1.5:.8);
        if(bright)arc(a,b,.96,gold,.95,2);
        const houseTag=ring((a+b)/2,.911);
        if(houseTag)occupied.push(houseTag);
        label(houseTag,String(i+1),bright?gold:ink,13,bright?1:.8);
      });
    }
    if(layers.aspect)for(const {a,b,aspect} of chart.aspects){
      const on=!chosen||a===chosen||b===chosen;
      const color=aspect.angle===0?gold:[90,180].includes(aspect.angle)?rose:violet;
      line([angular(a),angular(b)],color,on?(chosen?.87:.51):.065,on&&chosen?1.65:1);
    }
    for(const p of [...chart.planets].sort((a,b)=>Number(b===chosen)-Number(a===chosen))){
      const actual=body(p),projected=angular(p),on=strong(p);
      if(layers.rays)line([site,actual],gold,on?(chosen?.95:.42):.08,on&&chosen?1.7:1);
      if(layers.guide)line([actual,projected],ink,on?(chosen?.82:.34):.08,1,true);
      if(!displayed||p.key==='Pluto')dot(actual,p===chosen?5:p.key==='Sun'?4:2.8,p===chosen?gold:ink,on?1:.55);
      hit(actual,p.key);
      if(!projected)continue;
      dot(projected,2.3,gold,on?1:.4);hit(projected,p.key);
      let tag=projected;
      for(const shift of [0,1,-1,2,-2,3,-3,4,-4,5,-5]){
        const candidate=ring(p.lon+shift*6,.816);
        if(candidate&&!occupied.some(o=>Math.hypot(candidate[0]-o[0],candidate[1]-o[1])<17)){tag=candidate;break}
      }
      occupied.push(tag);hit(tag,p.key);
      line([projected,tag],gold,.38,.75);
      label(tag,p.symbol+'︎',on?gold:ink,p===chosen?21:16,on?1:.52);
      if(p===chosen&&actual)label([actual[0],actual[1]-17],p.key,ink,14);
    }
    if(!displayed&&layers.pin){dot(site,5,gold,.82);dot(site,2,'#382546');hit(site,'Earth')}
  }
  const inner=paths.join('')+marks.join('')+'<g font-family="DejaVu Sans, Arial Unicode MS, sans-serif" text-anchor="middle" dominant-baseline="central" stroke="#0d1021" stroke-width="2.4" paint-order="stroke">'+texts.join('')+'</g>';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+inner+'</svg>';
  return {svg,hits,strokes,w,h};
}

export function record(art,chart,info,layers,selected,camera){
  const cfg={gridMode:0,mirrors:1,patternIndex:0,paletteIndex:6,stampSize:50,thickness:1,param1:.3,param2:.3};
  const history=[];
  for(const stroke of art.strokes){
    const colorIndex=stroke.color===violet?4:stroke.color===rose?1:0;
    for(const [x,y] of stroke.points)history.push({layer:0,x,y,colorIndex,cfg:{...cfg,thickness:stroke.width},ts:history.length*10});
    history.push({layer:0,end:colorIndex},{layer:0,brk:true});
  }
  const au=v=>[v.x/15,-v.z/15,v.y/15];
  return {meta:{date:new Date().toISOString(),config:{...cfg,rotation:0,fadeRate:0,ghostReplay:false},width:art.w,height:art.h},
    history,chart:{version:1,birth:info,julianDay:chart.jd,system:'Tropical, geocentric ecliptic of date, Placidus, degrees',
    vectorFrame:'Earth centered J2000 ecliptic AU, apparent positions',observerAU:au(chart.site),
    angles:chart.angles,placements:chart.planets.map(({xyz,...p})=>({...p,positionAU:au(xyz),sightlineAU:au(xyz.clone().sub(chart.site))})),
    aspects:chart.aspects.map(({a,b,aspect,orb,exact})=>({from:a.key,to:b.key,type:aspect.name,target:aspect.angle,allowedOrb:aspect.orb,orb,separation:exact})),
    view:{layers,selected,ringRadiusAU:chart.radius/15,cameraPosition:camera.position.toArray(),orientation:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray()},svg:art.svg}};
}
export async function exportChart(ext,art,chart,info,layers,selected,camera,capture){
  let blob=new Blob([art.svg],{type:'image/svg+xml;charset=utf-8'});
  if(ext==='json')blob=new Blob([JSON.stringify(record(art,chart,info,layers,selected,camera))],{type:'application/json'});
  if(ext==='png'||ext==='scene'){
    const scene=ext==='scene'?capture():null;
    const img=new Image(),url=URL.createObjectURL(blob);
    try{
      img.src=url;await img.decode();
      const canvas=scene||document.createElement('canvas'),scale=3072/Math.max(art.w,art.h);
      if(!scene){canvas.width=Math.round(art.w*scale);canvas.height=Math.round(art.h*scale)}
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('PNG encoding failed.');
    }finally{URL.revokeObjectURL(url)}
  }
  const a=document.createElement('a');
  a.download=ext==='scene'?'FeistTech-Orrery.png':'FeistTech-Birth-Chart.'+ext;a.href=URL.createObjectURL(blob);
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
