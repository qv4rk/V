import * as THREE from 'three';

// Small-body overlays used by the Atlas's existing Solar system view.
// Distances are AU and the host uses 15 scene units per AU.
const DEG = Math.PI / 180, MU = 0.0002959122082855911, SCALE = 15;
const OUMUAMUA = { q: 0.2559115812, e: 1.201133796, i: 122.7417062, O: 24.59690691, w: 241.8105360, tp: 2458006.007 };
OUMUAMUA.a = OUMUAMUA.q / (1 - OUMUAMUA.e);

function orbitPoint(el, E) {
  let x, y;
  if (el.e < 1) {
    x = el.a * (Math.cos(E) - el.e);
    y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  } else {
    x = el.a * (Math.cosh(E) - el.e);
    y = -el.a * Math.sqrt(el.e * el.e - 1) * Math.sinh(E);
  }
  const cw = Math.cos(el.w * DEG), sw = Math.sin(el.w * DEG);
  const cO = Math.cos(el.O * DEG), sO = Math.sin(el.O * DEG);
  const ci = Math.cos(el.i * DEG), si = Math.sin(el.i * DEG);
  const xp = x * cw - y * sw, yp = x * sw + y * cw;
  return new THREE.Vector3(xp * cO - yp * ci * sO, xp * sO + yp * ci * cO, yp * si);
}
function line(points, color, opacity = 0.75) {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}
function julianDay(date) { return date.getTime() / 864e5 + 2440587.5; }
const scenePoint = v => new THREE.Vector3(v.x, v.z, -v.y).multiplyScalar(SCALE);
function hyperbolicPosition(date) {
  const jd = julianDay(date), n = Math.sqrt(MU / Math.pow(-OUMUAMUA.a, 3));
  const M = n * (jd - OUMUAMUA.tp); let H = Math.asinh(M / OUMUAMUA.e);
  for (let i = 0; i < 40; i++) {
    const d = (OUMUAMUA.e * Math.sinh(H) - H - M) / (OUMUAMUA.e * Math.cosh(H) - 1);
    H -= d; if (Math.abs(d) < 1e-12) break;
  }
  return orbitPoint(OUMUAMUA, H);
}
// Single-scene adapter. The orbit is the donor's two-body approximation.
export function createSmallBodies(scene) {
  const group = new THREE.Group(); group.name = 'Small bodies'; scene.add(group);
  const points=[];
  for(let h=-2.6;h<=2.601;h+=.025) points.push(scenePoint(orbitPoint(OUMUAMUA,h)));
  group.add(line(points,0xb5a2df,.55));
  const dot=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([0,0,0],3)),
    new THREE.PointsMaterial({color:0xd5c2ff,size:8,sizeAttenuation:false}));
  dot.name='ʻOumuamua';group.add(dot);
  return {
    has: id => id === 'oumuamua',
    setVisible(value) { group.visible=value; },
    update(jd) { dot.position.copy(scenePoint(hyperbolicPosition(new Date((jd-2440587.5)*86400000)))); },
    position: () => dot.position.clone(),
    radius: () => .15,
    description: 'ʻOumuamua · donor two-body orbit approximation; marker is enlarged.'
  };
}

