
const $=id=>document.getElementById(id);
export function mountDesk({orrery,camera,controls,frameGeo,bodyPosition,bodyRadius,read,go,home,q,sharedView}){
 const drawer=$('drawer'),contents=$('contents'),root=$('umbra-tools'),panel=$('panel-orrery'),actions=$('main-actions');
 
 $('fields').append($('when'),$('clock-zone'),$('clock-now'),$('play'),$('speed'));
 $('gear').onclick=()=>{const t=$('when');t.focus();try{t.showPicker()}catch{}};
 const pane=(id,html)=>{let n=document.createElement('div');n.id=id;n.innerHTML=html;contents.append(n);return n};
 const bodies=pane('bodies-box','<label><input id="all-bodies" type="checkbox" checked> All celestial bodies</label><div id="body-list"></div>');
 const sats=pane('human-box','<select aria-label="Tracked satellite" id="sat-pick"><option value="">All tracked objects</option></select><button id="sat-date">Go to 22 Feb 2022</button><p>Low Earth orbit sample · one day of coverage</p>');
 sats.prepend($('satellites').parentElement);$('sat-clock').hidden=!$('satellites').checked;sats.append($('sat-clock'));
 $('sat-date').onclick=()=>{go(2459633.25);if(!$('satellites').checked)$('satellites').click()};
 const flights=pane('flight-box','<label><input type="checkbox" id="belts"> Van Allen belts</label><label><input type="checkbox" id="apollo"> Apollo 11 reconstruction</label><div id="legs"></div><output id="mission-info"></output><p id="duration"></p><p>Near-Earth coast reconstructed from NASA flight states. Launch, powered flight and descent are illustrative. Wide views use true scale. Bands show illustrative equatorial altitude ranges. Time in these ranges is not a measured radiation dose. The Moon leg is omitted.</p><a href="https://www.nasa.gov/wp-content/uploads/static/apollo50th/pdf/A11_MissionReport.pdf#page=117" target="_blank" rel="noopener">NASA mission report · Table 7-II</a>');
 let flight;
 import('./flight.mjs?v=6').then(({missionLayer})=>{flight=missionLayer({earth:orrery.bodies.earth.mesh,go,frameGeo,camera,controls,bodyPosition,bodyRadius})}).catch(()=>{$('mission-info').textContent='Flight layer unavailable. Reload to retry.'});
 $('clock-zone').options[0].textContent='Local';const opts=pane('options-box','<label>Theme <select id="skin"><option>Midnight</option><option>Bronze</option><option>High contrast</option></select></label>');
 $('skin').onchange=()=>root.dataset.skin=$('skin').value;
 for(const el of [...root.querySelectorAll('.atlas-row')])opts.append(el);
 opts.append($('figures').parentElement,$('desktop-shortcuts'),root.querySelector('.stage-tag'));
 const paths=pane('path-box','');paths.append($('paths-visible').parentElement,$('umbra-details'));
 const sites=pane('site-box','');sites.append($('history-visible').parentElement,$('history-details'));
 $('paths-settings').remove();$('history-settings').remove();
 const earth=pane('surface-box','');earth.append($('earth-layers'));$('earth-layers').open=true;
 contents.append(panel);$('atlas-menu').hidden=true;
 $('astro-tools').removeAttribute('open');
 for(const id of ['history-details','umbra-details','desktop-shortcuts','astro-tools'])$(id).ontoggle=null;
 const buttons={},entries=Object.entries(orrery.bodies),boxes=[];
 function sync(){for(const [k,b] of entries)$('vis-'+k).checked=b.holder.visible;const n=boxes.filter(x=>x.checked).length;$('all-bodies').checked=n===boxes.length;$('all-bodies').indeterminate=n>0&&n<boxes.length;}
 function visible(k,v){orrery.bodies[k].holder.visible=v;sync()}
 for(const [k,b] of entries){
  const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.id='vis-'+k;c.onchange=()=>visible(k,c.checked);boxes.push(c);l.append(c,k[0].toUpperCase()+k.slice(1));$('body-list').append(l);
 }
 $('all-bodies').onchange=e=>{for(const [,b] of entries)b.holder.visible=e.target.checked;sync()};sync();
 $('focus').addEventListener('change',()=>{if(orrery.bodies[$('focus').value])visible($('focus').value,true)});
 function close(){drawer.hidden=true;root.scrollTop=0;for(const b of Object.values(buttons))b.setAttribute('aria-expanded','false')}
 $('close-tool').onclick=close;
 function open(label,id,mode){
  close();drawer.hidden=false;buttons[label].setAttribute('aria-expanded','true');$('drawer-name').textContent=label;
  for(const child of contents.children)child.hidden=child.id!==id;
  panel.classList.remove('collapsed');panel.dataset.tool=mode||'';
  if(mode)$(mode).click();
  if(id==='site-box'){$('history-details').open=true;$('history-visible').checked=true}
  if(id==='path-box'){$('umbra-details').open=true;if(!$('paths-visible').checked)$('paths-visible').click();if(!$('umbra-event').options[1]&&location.pathname.startsWith('/orrery/'))$('umbra-block').dispatchEvent(new Event('change'))}
  if(id==='bodies-box')sync();if(id==='flight-box' || id==='human-box'){if($('sculpt').getAttribute('aria-pressed')==='true'||$('birth-open').getAttribute('aria-pressed')==='true')home()}
  contents.scrollTop=0;root.scrollTop=0;
 }
 for(const [label,id,mode] of [['Earth'],['Birth chart','panel-orrery','birth-open'],['Eclipses','panel-orrery','events-mode'],['Eclipse paths','path-box'],['Earth layers','surface-box'],['History','site-box'],['Solar system','bodies-box'],['Human objects','human-box'],['Apollo & belts','flight-box'],['Camera','panel-orrery','observe'],['Orbit lab','panel-orrery','sculpt'],['Appearance','options-box']]){
  const b=document.createElement('button');buttons[label]=b;b.textContent=label;b.type='button';actions.append(b);
  b.onclick=()=>{if(!id){home();sync();close();return}if(!drawer.hidden&&$('drawer-name').textContent===label){close();return}open(label,id,mode)};
 }
 bodies.prepend(Object.assign(document.createElement('button'),{textContent:'View solar system',onclick:()=>{$('observe').click();$('focus').value='';$('focus').dispatchEvent(new Event('change'));close()}}));
 $('history-markers').addEventListener('click',()=>open('History','site-box'));
 $('umbra-query').addEventListener('focus',close);
 $('umbra-restore').addEventListener('click',()=>open('Eclipse paths','path-box'));
 $('umbra-search').addEventListener('submit',()=>{$('street-direct').hidden=true});
 $('paths-visible').checked=!location.pathname.startsWith('/orrery/');$('paths-visible').onchange();
 $('umbra-restore').before($('drawer'));
 if(q.get('tool')==='birth')open('Birth chart','panel-orrery');
 if(q.get('tool')==='sculpt')open('Orbit lab','panel-orrery');
 if(q.get('tool')==='eclipses')open('Eclipses','panel-orrery','events-mode');
 const hand=$('gear').querySelector('.pointer'),ring=$('gear').querySelector('.rotating-ring');
 let last;
 return {tick(jd,active){
  if(last!==jd+$('clock-zone').selectedIndex*1e7){last=jd+$('clock-zone').selectedIndex*1e7;const t=new Date((jd-2440587.5)*864e5);const hours=$('clock-zone').value==='utc'?t.getUTCHours()+t.getUTCMinutes()/60:t.getHours()+t.getMinutes()/60;
   hand.style.transform='rotate('+hours*15+'deg)';ring.style.transform='rotate('+((jd-2451550.26)/29.530588853%1*360)+'deg)';
   $('gear').title='Antikythera · 24-hour hand · mean lunar cycle ring · '+t.toISOString();
  }
  flight?.tick(jd,active);
 }};
}
