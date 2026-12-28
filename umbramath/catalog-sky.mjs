import * as THREE from 'three';

// Hipparcos/XHIP via d3-celestial (Olaf Frohn, BSD-3-Clause).
// Additional figures from Stellarium skycultures, AGPL-3.0, vendored in Orrery Lab.
const data = '../necronomy-atlas/public/d3-celestial/data/';
const rad = Math.PI/180;
const obliquity = new THREE.Vector3(1,0,0);
function direction([ra,dec]) {
  const r = Math.cos(dec*rad);
  return new THREE.Vector3(r*Math.cos(ra*rad), Math.sin(dec*rad), -r*Math.sin(ra*rad))
    .applyAxisAngle(obliquity, -23.4392911*rad);
}

export function mountSky(camera, canvas, menu, names) {
  const ctx = canvas.getContext('2d');
  let stars = [], labels = {}, dirty = true;
  const groups = {};
  async function read(path) {
    const response = await fetch(path);
    if (!response.ok) throw Error(path);
    return response.json();
  }
  function load(request, install) {
    request.then(result => {
      install(result);
      dirty = true;
    }).catch(error => {
      console.warn('Sky layer unavailable', error);
      menu.title = 'Some sky data unavailable. Reload to retry.';
    });
  }
  load(read(data+'stars.6.json'), catalog => {
    stars = catalog.features.map(f => ({
      point:direction(f.geometry.coordinates), id:f.id, mag:f.properties.mag,
      color:+f.properties.bv > 0.85 ? '#ffdbac' : '#dbe8ff'
    })).sort((a,b)=>a.mag-b.mag);
  });
  load(read(data+'starnames.json'), result => { labels = result; });
  function figures(rows) {
    return rows.filter(f=>f.lines.length && f.lines[0].length).map(f=>({
      name:[f.native, f.name].filter(Boolean).join(' '),
      lines:f.lines.map(line=>line.map(direction)),
      center:f.lines.flat().reduce((sum,p)=>sum.add(direction(p)),new THREE.Vector3()).normalize()
    }));
  }
  load(Promise.all(['constellations.lines','constellations'].map(file=>read(data+file+'.json'))),
    ([lines,places])=>{
      const titles = new Map(places.features.map(f=>[f.id,f.properties.name]));
      groups.west = figures(lines.features.map(f=>({name:titles.get(f.id),lines:f.geometry.coordinates})));
    });
  load(read('../orrery-lab/shared/cultures/stellarium-figures.json'), pack=>{
    for (const [key,value] of Object.entries(pack.cultures)) groups[key]=figures(value.figures);
  });

  const last = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  const view = new THREE.Vector3();
  let previous;
  return function draw(force=false) {
    const w=innerWidth, h=innerHeight, scale=Math.min(devicePixelRatio,2);
    const ox=camera.view?.enabled?camera.view.offsetX:0,oy=camera.view?.enabled?camera.view.offsetY:0;
    const key=[w,h,ox,oy,scale,camera.fov,menu.value,names.checked].join('/');
    if (!force && !dirty && previous===key && last.angleTo(camera.quaternion)<1e-6) return;
    dirty=false;
    previous=key;
    last.copy(camera.quaternion);
    inverse.copy(last).invert();
    if (canvas.width!==Math.round(w*scale) || canvas.height!==Math.round(h*scale)) {
      canvas.width=Math.round(w*scale);
      canvas.height=Math.round(h*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,w,h);
    const focal=h/(2*Math.tan(camera.fov*rad/2));
    function project(point) {
      view.copy(point).applyQuaternion(inverse);
      if (view.z>=-0.01) return null;
      return [w/2-ox-focal*view.x/view.z,h/2-oy+focal*view.y/view.z];
    }
    const region=groups[menu.value] || [];
    ctx.strokeStyle='rgba(158,173,226,.32)';
    ctx.beginPath();
    for (const figure of region) {
      for (const line of figure.lines) {
        let started=false;
        for (const point of line) {
          const xy=project(point);
          if (xy) started ? ctx.lineTo(...xy) : ctx.moveTo(...xy);
          started=!!xy;
        }
      }
    }
    ctx.stroke();
    const occupied=[];
    function label(name,x,y,color) {
      if (!names.checked || !name || y<18 || y>h-8 || x<4) return;
      const end=x+ctx.measureText(name).width;
      if (end>w-4 || occupied.some(([a,b,c])=>Math.abs(y-c)<17 && a<end+6 && b>x-6)) return;
      occupied.push([x,end,y]);
      ctx.fillStyle=color;
      ctx.fillText(name,x,y);
    }
    ctx.font='13px system-ui';
    for (const star of stars) {
      const xy=project(star.point);
      if (!xy) continue;
      const [x,y]=xy;
      if (x<0 || x>w || y<0 || y>h) continue;
      ctx.globalAlpha=Math.min(1,1.12-star.mag*0.135);
      ctx.fillStyle=star.color;
      ctx.beginPath();
      ctx.arc(x,y,Math.max(.55,1.8-star.mag*.24),0,2*Math.PI);
      ctx.fill();
      ctx.globalAlpha=1;
      if (star.mag<3 || camera.fov<15) {
        const entry=labels[star.id];
        label((menu.value==='stellarium-chinese' && entry?.zh) || entry?.name,x+6,y-4,'#d1d8ea');
      }
    }
    ctx.font='italic 15px Georgia, serif';
    for (const figure of region) {
      const xy=project(figure.center);
      if (xy) label(figure.name,xy[0]-ctx.measureText(figure.name).width/2,xy[1]+14,'#d9bc90');
    }
    return true;
  };
}
