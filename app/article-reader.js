/* Shared FeistTech controls for a published article. Opt in with data-ft-reading. */
(() => {
  'use strict';
  const root = document.querySelector('[data-ft-reading]');
  if (!root || document.querySelector('#ft-reader-tools')) return;
  const article = root.dataset.ftReading;
  const mp3Name = root.hasAttribute('data-ft-mp3')
    ? root.dataset.ftMp3 || (article === 'veil-of-babel' ? 'The-Veil-of-Babel.mp3' : '')
    : '';
  const prefsKey = mp3Name
    ? (article === 'veil-of-babel' ? 'ft_veil_reader_v1' : 'ft_article_reader_v1:' + article)
    : 'ft_article_reader_v1';
  const docLang = (document.documentElement.lang || 'en').split('-')[0].toLowerCase();
  const items = Array.from(root.querySelectorAll('h1,h2,h3,p,blockquote')).filter(e =>
    !e.matches('.brand') && !e.closest('[aria-hidden="true"],footer,[data-ft-skip]') &&
    !(e.matches('p') && e.closest('blockquote')));
  const clean = e => e.textContent.trim().replace(/\s+/g, ' ');
  const segments = items.filter(e => clean(e)).flatMap(e => {
    const text = clean(e), alternate = !!e.closest('blockquote[data-narrator="2"],[data-side="right"]');
    const words = text.split(' '), result = [];
    let line = '';
    for (const word of words) {
      if (line && line.length + word.length > 240) { result.push({text: line, alternate}); line = ''; }
      line += (line ? ' ' : '') + word;
    }
    return result.concat({text: line, alternate});
  });
  if (!segments.length) return;
  const recording = root.dataset.ftRecording;
  const marksElement = root.querySelector('#ft-recording-marks');
  let marks;
  try { marks = JSON.parse(marksElement?.textContent || 'null'); } catch {}
  const hasRecording = recording && Array.isArray(marks) && marks.length === segments.length + 1;
  const words = segments.flatMap(s => s.text.split(' '));
  const st = document.createElement('div');
  st.id = 'ft-reader-tools';
  st.innerHTML = `<button type="button" class="ft-joystick" aria-expanded="false" aria-controls="ft-mode-menu" aria-label="Reading tools" title="Reading tools">🕹</button>
<div class="ft-mode-menu" id="ft-mode-menu" hidden><button type="button" id="ft-tts">TTS</button><button type="button" id="ft-rsvp">RSVP</button></div>
<section class="ft-deck" id="ft-deck" aria-label="Text to speech" hidden>
<div class="ft-deck-line"><button id="ft-prev" type="button" aria-label="Previous passage">‹</button><button id="ft-play" type="button">Play</button><button id="ft-next" type="button" aria-label="Next passage">›</button><span id="ft-pos"></span><button id="ft-voices" type="button" aria-controls="ft-voice-panel" aria-expanded="false">Voices</button><button id="ft-close" type="button" aria-label="Close text to speech">×</button></div>
<div id="ft-voice-panel" hidden><label>Narration <select id="ft-mode"><option value="single">Single</option><option value="dual">Dual</option></select></label>
<label>Engine <select id="ft-engine"><option value="browser">Device voices</option></select></label>
<label>Voice 1 <select id="ft-first"></select></label><label id="ft-second-wrap" hidden>Voice 2 <select id="ft-second"></select></label><label>Speed <input id="ft-rate" type="range" min=".7" max="1.6" step=".1" value="1"></label>
<a id="ft-room" hidden>Open in Reading Room · MP3 tools</a></div>
${mp3Name ? '<div class="ft-deck-line ft-veil-export"><button type="button" id="ft-save-mp3" title="Sends the essay to Microsoft to create audio">Save MP3</button><a id="ft-mp3-file" hidden>Download MP3</a></div>' : ''}
<div id="ft-status" role="status"></div></section>
<dialog class="ft-rsvp-dialog" id="ft-rsvp-dialog" aria-labelledby="ft-rsvp-title"><h2 id="ft-rsvp-title">RSVP</h2><div id="ft-word" aria-live="off"></div><progress id="ft-progress" value="0"></progress><div class="ft-rsvp-row">
<button id="ft-back" type="button" aria-label="Back fifteen words">−15</button><button id="ft-run" type="button">Start</button><button id="ft-forward" type="button" aria-label="Forward fifteen words">+15</button><button id="ft-rsvp-close" type="button">Close</button></div>
<label>Words per minute <input id="ft-wpm" type="range" min="120" max="750" step="15" value="300"><output id="ft-wpm-value">300</output></label></dialog>`;
  document.body.append(st);
  const $ = id => st.querySelector('#ft-' + id);
  const joystick = st.querySelector('.ft-joystick'), menu = $('mode-menu'), deck = $('deck'), speech = window.speechSynthesis;
  const mode = $('mode'), engine = $('engine'), first = $('first'), second = $('second');
  const edge = /\bEdg(?:A|iOS)?\//i.test(navigator.userAgent);
  const edgeVoices = [['en-US-AndrewMultilingualNeural','Andrew'],['en-US-AvaMultilingualNeural','Ava'],['en-GB-SoniaNeural','Sonia · English (UK)'],['en-GB-RyanNeural','Ryan'],['en-US-AriaNeural','Aria']];
  if (root.dataset.ftVoice === 'en-US-GuyNeural') edgeVoices.push(['en-US-GuyNeural', 'Guy · English (US)']);
  const primaryVoice = edgeVoices.some(([id]) => id === root.dataset.ftVoice)
    ? root.dataset.ftVoice : 'en-GB-SoniaNeural';
  const secondaryVoice = 'en-GB-RyanNeural';
  let shared = {}, saved = {};
  try { shared = JSON.parse(localStorage.getItem('feist_settings')) || {}; saved = JSON.parse(localStorage.getItem(prefsKey)) || {}; } catch {}
  $('rate').value = saved.speed ?? shared.speed ?? 1;
  mode.value = saved.mode === 'dual' ? 'dual' : 'single';
  if (hasRecording) engine.add(new Option('Recorded narration', 'recorded'));
  if (hasRecording && saved.engine === 'recorded') engine.value = 'recorded';
  if (edge) engine.add(new Option('Edge neural (sends text to Microsoft)', 'edge'));
  if (edge && (saved.engine === 'edge' || (mp3Name && !saved.engine))) engine.value = 'edge';
  if (!mp3Name && /^[a-z0-9-]+$/.test(article)) {
    $('room').href = '/reader/?article=' + encodeURIComponent(article);
    $('room').hidden = false;
  }
  const voiceKey = v => v.voiceURI || v.name;
  let browser = [];
  function refresh() {
    browser = (speech?.getVoices() || []).filter(v => v.lang.toLowerCase().split(/[-_]/)[0] === docLang);
    browser.sort((a,b) => Number(b.default)-Number(a.default));
    const old = [first.value, second.value];
    const opts = engine.value === 'edge' ? edgeVoices : browser.map(v => [voiceKey(v), v.name + ' · ' + v.lang]);
    [first, second].forEach((el, j) => {
      const proposed = [old[j],saved[engine.value]?.[j],(mp3Name&&engine.value==='edge'?(j?secondaryVoice:primaryVoice):'')].find(k=>opts.some(o=>o[0]===k));
      el.replaceChildren(new Option(j ? 'Default second voice' : 'Default narrator', ''));
      for (const [val, name] of opts) el.add(new Option(name, val));
      el.value = opts.some(o => o[0] === proposed) ? proposed : '';
    });
    $('second-wrap').hidden = mode.value !== 'dual';
  }
  speech?.addEventListener('voiceschanged', refresh);
  refresh();
  if (hasRecording && !edge && !saved.engine && !browser.length) engine.value = 'recorded';
  function persist() {
    saved = {...saved, mode:mode.value, engine:engine.value, speed:Number($('rate').value), [engine.value]:[first.value, second.value]};
    try { localStorage.setItem(prefsKey, JSON.stringify(saved)); } catch {}
  }
  let i = 0, active = false, generation = 0, playingAudio, audioUrl, edgePromise, edgeFailed = false, settle;
  const status = text => { $('status').textContent = text; };
  function display() {
    $('pos').textContent = (i + 1) + ' / ' + segments.length;
    $('play').textContent = active ? 'Pause' : 'Play';
  }
  function stop() {
    generation++;
    active = false;
    if (settle) { const done = settle; settle = null; done(); }
    if (playingAudio) { playingAudio.pause(); playingAudio.removeAttribute('src'); playingAudio.load(); playingAudio = null; }
    if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
    speech?.cancel();
    display();
  }
  function device(s, secondRole) {
    if (!speech || !window.SpeechSynthesisUtterance) return Promise.reject(new Error('Device speech unavailable'));
    const savedDevice = saved.browser?.[secondRole ? 1 : 0];
    const picked = engine.value === 'browser' ? (secondRole ? second.value : first.value) : savedDevice;
    const utterance = new SpeechSynthesisUtterance(s.text);
    const v = browser.find(x => voiceKey(x) === picked) || browser[secondRole && browser.length > 1 ? 1 : 0];
    if (v) { utterance.voice = v; utterance.lang = v.lang; } else utterance.lang = document.documentElement.lang || 'en';
    utterance.rate = Number($('rate').value);
    return new Promise((resolve,reject) => {
      settle = resolve;
      utterance.onend = resolve;
      utterance.onerror = e => reject(new Error(e.error || 'Speech unavailable'));
      speech.speak(utterance);
    });
  }
  function loadEdge() {
    if (window.EdgeTTS) return Promise.resolve();
    return edgePromise || (edgePromise = new Promise((resolve,reject) => {
      const scr = document.createElement('script');
      scr.src = '/apps/webapps/tts/reader/js/edge-tts-v2.js?v=1';
      scr.onload = resolve; scr.onerror = () => {edgePromise=null;scr.remove();reject(new Error('Neural reader unavailable'));}; document.head.append(scr);
    }));
  }
  async function neural(s, secondRole, token) {
    await loadEdge();
    if (token !== generation) return;
    const current = (secondRole ? second.value : first.value) || (mp3Name ? (secondRole ? secondaryVoice : primaryVoice) : edgeVoices[secondRole ? 1 : 0][0]);
    const {audio} = await new window.EdgeTTS(s.text, current, {
      timeoutMs: 8500, rate: `${$('rate').value >= 1 ? '+' : ''}${Math.round(($('rate').value - 1) * 100)}%`
    }).synthesize();
    if (token !== generation) return;
    if (!audio?.size) throw new Error('No neural audio received');
    audioUrl = URL.createObjectURL(audio);
    const player = playingAudio = new Audio(audioUrl);
    try {
      await new Promise((resolve,reject) => { settle=resolve; player.onended=resolve; player.onerror=reject; player.play().catch(reject); });
    } finally {
      if (player === playingAudio) { playingAudio = null; URL.revokeObjectURL(audioUrl); audioUrl = null; }
    }
  }
  async function playRecording(token) {
    const player = playingAudio = new Audio(recording);
    player.playbackRate = Number($('rate').value);
    player.currentTime = marks[i];
    player.ontimeupdate = () => {
      if (token !== generation) return;
      while (i + 1 < segments.length && player.currentTime >= marks[i + 1]) i++;
      display();
    };
    try {
      await new Promise((resolve, reject) => {
        settle = resolve;
        player.onended = resolve;
        player.onerror = reject;
        player.play().catch(reject);
      });
    } finally {
      if (player === playingAudio) playingAudio = null;
    }
    if (token !== generation) return;
    stop();
    status('End of article.');
    i = 0;
    display();
  }
  async function start() {
    active = true;
    const token = ++generation;
    display();
    if (hasRecording && engine.value === 'recorded') {
      try { await playRecording(token); }
      catch { if (token === generation) { stop(); status('Could not load recorded narration.'); } }
      return;
    }
    while (active && token === generation) {
      const s = segments[i], dual = mode.value === 'dual' && s.alternate;
      try {
        if (engine.value === 'edge' && !edgeFailed) {
          try { await neural(s, dual, token); }
          catch {
            if (token !== generation) return;
            edgeFailed = true;
            status('Edge unavailable. Using device voices.');
            await device(s, dual);
          }
        } else await device(s, dual);
      } catch {
        if (token !== generation) return;
        if (hasRecording) {
          status('Using recorded narration.');
          try { await playRecording(token); }
          catch { if (token === generation) { stop(); status('Could not load recorded narration.'); } }
        } else {
          stop();
          status('No usable speech voice. Try a device language voice or Reading Room.');
        }
        return;
      }
      if (token !== generation) return;
      settle = null;
      if (i + 1 === segments.length) { stop(); status('End of article.'); i=0; display(); return; }
      i++; display();
    }
  }
  function seek(delta) { const resume = active; stop(); i = Math.min(segments.length-1,Math.max(0,i+delta)); display(); if (resume) start(); }

  async function saveArticleMp3() {
    const btn=$('save-mp3'), link=$('mp3-file');
    if (!edge) { status('Save MP3 uses Microsoft Edge neural voices. Open this same page in Edge to export.'); return; }
    if (btn.disabled) return;
    stop(); btn.disabled=true;
    if (link.dataset.url) { URL.revokeObjectURL(link.dataset.url); delete link.dataset.url; link.hidden=true; link.removeAttribute('href'); }
    const pct=Math.round((Number($('rate').value)-1)*100), rate=(pct>=0?'+':'')+pct+'%';
    const a=engine.value==='edge'?first.value:saved.edge?.[0], b=engine.value==='edge'?second.value:saved.edge?.[1];
    const v1=edgeVoices.some(([id])=>id===a)?a:primaryVoice, v2=edgeVoices.some(([id])=>id===b)?b:secondaryVoice;
    const dual=mode.value==='dual', jobs=[];
    for(const seg of segments){
      const voice=dual&&seg.alternate?v2:v1,last=jobs.at(-1);
      if(last&&last.voice===voice&&last.text.length+seg.text.length<1250)last.text+='\n'+seg.text;
      else jobs.push({voice,text:seg.text});
    }
    try{
      await loadEdge();
      const blobs=[];
      for(const [i,job] of jobs.entries()){
        status('Preparing MP3 · '+(i+1)+' / '+jobs.length);
        let audio;
        for(let attempt=0;attempt<2;attempt++){
          try{({audio}=await new window.EdgeTTS(job.text,job.voice,{timeoutMs:14000,rate}).synthesize());if(audio?.size&&audio.type==='audio/mpeg')break;}catch(e){if(attempt===1)throw e;}
        }
        if(!(audio instanceof Blob)||!audio.size||audio.type!=='audio/mpeg')throw Error('No MP3 audio');
        blobs.push(audio);
      }
      const url=URL.createObjectURL(new Blob(blobs,{type:'audio/mpeg'}));
      link.dataset.url=url;link.href=url;link.download=mp3Name;link.hidden=false;link.click();
      status('MP3 ready. Tap Download MP3 if it did not save automatically.');
    }catch{status('Couldn’t create the MP3. Try again in Edge. Play can still use device voices.');}
    finally{btn.disabled=false;}
  }
  if (mp3Name) $('save-mp3').onclick=saveArticleMp3;

  const setMenu = open => { menu.hidden = !open; joystick.setAttribute('aria-expanded',String(open)); };
  joystick.onclick = () => setMenu(menu.hidden);
  $('tts').onclick = () => { setMenu(false); deck.hidden = false; $('play').focus(); display(); };
  $('close').onclick = () => { stop(); deck.hidden = true; joystick.focus(); };
  $('play').onclick = () => { if (active) stop(); else { status(''); start(); } };
  $('prev').onclick = () => seek(-1);
  $('next').onclick = () => seek(1);
  $('voices').onclick = () => {
    const el = $('voice-panel'); el.hidden = !el.hidden; $('voices').setAttribute('aria-expanded',String(!el.hidden));
  };
  engine.onchange = () => { stop(); edgeFailed=false; refresh(); persist(); status(''); };
  mode.onchange = () => { $('second-wrap').hidden = mode.value !== 'dual'; persist(); };
  [first,second,$('rate')].forEach(el => el.onchange = persist);
  document.addEventListener('click', e => { if (!st.contains(e.target)) setMenu(false); });

  let wordIndex = 0, timer;
  const dialog = $('rsvp-dialog');
  const drawWord = () => { $('word').textContent = words[wordIndex]; $('progress').value = wordIndex + 1; };
  function pauseWords() { clearTimeout(timer); timer=null; $('run').textContent = 'Start'; }
  function runWords() {
    $('run').textContent = 'Pause';
    timer=setTimeout(() => {
      if (wordIndex+1 >= words.length) { pauseWords(); return; }
      wordIndex++; drawWord(); runWords();
    }, 60000 / Number($('wpm').value) * (/[.!?][”’"')\]]*$/.test(words[wordIndex]) ? 1.55 : 1));
  }
  $('progress').max=words.length;
  $('rsvp').onclick = () => { setMenu(false); drawWord(); dialog.showModal(); $('run').focus(); };
  $('rsvp-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { pauseWords(); joystick.focus(); });
  $('run').onclick = () => { if (timer) pauseWords(); else { if (wordIndex+1 === words.length) wordIndex=0; drawWord(); runWords(); } };
  const shiftWord = d => { wordIndex = Math.max(0, Math.min(words.length-1,wordIndex+d)); drawWord(); };
  $('back').onclick = () => shiftWord(-15);
  $('forward').onclick = () => shiftWord(15);
  $('wpm').oninput = () => { $('wpm-value').textContent = $('wpm').value; };
  document.addEventListener('keydown', e => { if (e.key==='Escape' && !menu.hidden) { setMenu(false); joystick.focus(); } });
  window.addEventListener('pagehide', () => { stop(); pauseWords(); const url=mp3Name&&$('mp3-file').dataset.url;if(url)URL.revokeObjectURL(url); });
})();
