/* Shared FeistTech controls for a published article. Opt in with data-ft-reading. */
(() => {
  'use strict';
  const root = document.querySelector('[data-ft-reading]');
  if (!root || document.querySelector('#ft-reader-tools')) return;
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
<div id="ft-status" role="status"></div></section>
<dialog class="ft-rsvp-dialog" id="ft-rsvp-dialog" aria-labelledby="ft-rsvp-title"><h2 id="ft-rsvp-title">RSVP</h2><div id="ft-word" aria-live="off"></div><progress id="ft-progress" value="0"></progress><div class="ft-rsvp-row">
<button id="ft-back" type="button" aria-label="Back fifteen words">−15</button><button id="ft-run" type="button">Start</button><button id="ft-forward" type="button" aria-label="Forward fifteen words">+15</button><button id="ft-rsvp-close" type="button">Close</button></div>
<label>Words per minute <input id="ft-wpm" type="range" min="120" max="750" step="15" value="300"><output id="ft-wpm-value">300</output></label></dialog>`;
  document.body.append(st);
  const $ = id => st.querySelector('#ft-' + id);
  const joystick = st.querySelector('.ft-joystick'), menu = $('mode-menu'), deck = $('deck'), speech = window.speechSynthesis;
  const mode = $('mode'), engine = $('engine'), first = $('first'), second = $('second');
  const edge = /\bEdg(?:A|iOS)?\//i.test(navigator.userAgent);
  const edgeVoices = [['en-US-AndrewMultilingualNeural','Andrew'],['en-US-AvaMultilingualNeural','Ava'],['en-GB-SoniaNeural','Sonia'],['en-GB-RyanNeural','Ryan'],['en-US-AriaNeural','Aria']];
  let shared = {}, saved = {};
  try { shared = JSON.parse(localStorage.getItem('feist_settings')) || {}; saved = JSON.parse(localStorage.getItem('ft_article_reader_v1')) || {}; } catch {}
  $('rate').value = saved.speed ?? shared.speed ?? 1;
  mode.value = saved.mode === 'dual' ? 'dual' : 'single';
  if (edge) engine.add(new Option('Edge neural (sends text to Microsoft)', 'edge'));
  if (edge && saved.engine === 'edge') engine.value = 'edge';
  const article = root.dataset.ftReading;
  if (/^[a-z0-9-]+$/.test(article)) {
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
      const proposed = old[j] || saved[engine.value]?.[j];
      el.replaceChildren(new Option(j ? 'Default second voice' : 'Default narrator', ''));
      for (const [val, name] of opts) el.add(new Option(name, val));
      el.value = opts.some(o => o[0] === proposed) ? proposed : '';
    });
    $('second-wrap').hidden = mode.value !== 'dual';
  }
  speech?.addEventListener('voiceschanged', refresh);
  refresh();
  function persist() {
    saved = {...saved, mode:mode.value, engine:engine.value, speed:Number($('rate').value), [engine.value]:[first.value, second.value]};
    try { localStorage.setItem('ft_article_reader_v1', JSON.stringify(saved)); } catch {}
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
      scr.onload = resolve; scr.onerror = reject; document.head.append(scr);
    }));
  }
  async function neural(s, secondRole, token) {
    await loadEdge();
    if (token !== generation) return;
    const current = (secondRole ? second.value : first.value) || edgeVoices[secondRole ? 1 : 0][0];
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
  async function start() {
    active = true;
    const token = ++generation;
    display();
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
      } catch { if (token === generation) { stop(); status('No usable speech voice. Try a device language voice or Reading Room.'); } return; }
      if (token !== generation) return;
      settle = null;
      if (i + 1 === segments.length) { stop(); status('End of article.'); i=0; display(); return; }
      i++; display();
    }
  }
  function seek(delta) { const resume = active; stop(); i = Math.min(segments.length-1,Math.max(0,i+delta)); display(); if (resume) start(); }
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
  window.addEventListener('pagehide', () => { stop(); pauseWords(); });
})();
