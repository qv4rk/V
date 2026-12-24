import * as T from 'three';

const outsideIreland = new Set(['node/283359560', 'node/5030843421', 'node/14076949234']);
const unrelatedPhotos = new Set([
  'mitchelstown_cave_1.jpg', 'the_grotto_1.jpg', 'the_grotto_2.jpg',
  'pollnagollum_1.jpg', 'pollnagollum_2.jpg'
]);

async function read(name) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw Error(`Could not load ${name}`);
  return (await response.json()).features;
}

export async function mountCaves({earth, camera, canvas, select, card, frame, pixelRatio}) {
  const [raw, enriched] = await Promise.all([
    read('./ireland_caves_osm.geojson'), read('./ireland_caves_enriched.geojson')
  ]);
  const annotations = new Map(enriched.map(({properties}) => [properties.source_id, properties]));
  const caves = [...new Map(raw.filter(row => !outsideIreland.has(row.properties.source_id))
    .map(row => [row.properties.source_id, row])).values()].map(({geometry, properties}) => {
    const [longitude, latitude] = geometry.coordinates;
    const lon = T.MathUtils.degToRad(longitude), lat = T.MathUtils.degToRad(latitude);
    const point = new T.Vector3(Math.cos(lat)*Math.cos(lon), Math.sin(lat), -Math.cos(lat)*Math.sin(lon));
    return {...properties, ...annotations.get(properties.source_id), latitude, longitude, point};
  });

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(caves.flatMap(cave => cave.point.clone().multiplyScalar(1.001).toArray()), 3));
  const material = new T.ShaderMaterial({
    uniforms: {size: {value: 6 * pixelRatio}},
    vertexShader: `
      uniform float size;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main(){
        if(length(gl_PointCoord - 0.5) > 0.48) discard;
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(0.83, 0.66, 0.94, 0.92);
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });

  const dots = new T.Points(geometry, material);
  dots.name = 'Ireland cave locations';
  dots.visible = false;
  earth.add(dots);

  const named = caves.map((cave, index) => ({cave, index})).filter(({cave}) => cave.name)
    .sort((a,b) => a.cave.name.localeCompare(b.cave.name, 'en'));
  const counts = new Map();
  for (const {cave} of named) counts.set(cave.name, (counts.get(cave.name) ?? 0) + 1);
  for (const {cave, index} of named) {
    const label = counts.get(cave.name) > 1 ? `${cave.name} (${cave.latitude.toFixed(4)}, ${cave.longitude.toFixed(4)})` : cave.name;
    select.add(new Option(label, String(index)));
  }

  const title = card.querySelector('h2');
  const summary = card.querySelector('p');
  const sources = card.querySelector('.cave-sources');
  const photos = card.querySelector('.cave-photos');
  const link = (label, href) => Object.assign(document.createElement('a'), {textContent: label, href, target: '_blank', rel: 'noopener'});
  function show(cave) {
    title.textContent = cave.name || 'Unnamed cave entrance';
    const description = cave.summary || cave.details;
    summary.textContent = typeof description === 'string' ? description : 'Cave entrance mapped by OpenStreetMap.';
    sources.replaceChildren(link('OpenStreetMap', `https://www.openstreetmap.org/${cave.source_id}`));
    if (cave.info_url?.startsWith('https://en.wikipedia.org/')) sources.append(' · ', link('Wikipedia', cave.info_url));
    photos.replaceChildren();
    for (const photo of cave.images ?? []) {
      const filename = photo.local_path?.match(/^images\/([a-z0-9_]+\.jpg)$/)?.[1];
      if (!filename || unrelatedPhotos.has(filename)) continue;
      const figure = document.createElement('figure');
      const img = document.createElement('img');
      const caption = document.createElement('figcaption');
      img.alt = photo.caption || cave.name;
      img.decoding = 'async';
      figure.hidden = true;
      img.onload = () => { figure.hidden = false; };
      img.src = new URL(`./images/${filename}`, import.meta.url).href;
      caption.append(link(photo.caption || 'Photo source', photo.source_page_url), document.createElement('br'),
        photo.author, ' · ', link(photo.license, photo.license_url));
      figure.append(img, caption);
      photos.append(figure);
    }
    card.hidden = false;
  }
  card.querySelector('button').onclick = () => { card.hidden = true; };
  select.onchange = () => {
    if (select.value === '') return;
    const cave = caves[Number(select.value)];
    frame(cave.latitude, cave.longitude);
    show(cave);
  };

  const eye = new T.Vector3(), projected = new T.Vector3();
  return {
    setEnabled(enabled) {
      dots.visible = enabled;
      if (!enabled) { card.hidden = true; select.value = ''; }
    },
    pick(x, y) {
      if (!dots.visible) return false;
      earth.worldToLocal(eye.copy(camera.position));
      const rect = canvas.getBoundingClientRect();
      let distance = 13, closest;
      for (const cave of caves) {
        if (cave.point.dot(eye) <= 1) continue;
        projected.copy(cave.point).multiplyScalar(1.001).applyMatrix4(earth.matrixWorld).project(camera);
        if (projected.z < -1 || projected.z > 1) continue;
        const d = Math.hypot(rect.left + (projected.x + 1)*rect.width/2 - x,
          rect.top + (1 - projected.y)*rect.height/2 - y);
        if (d < distance) { distance = d; closest = cave; }
      }
      if (!closest) return false;
      show(closest);
      return true;
    }
  };
}
