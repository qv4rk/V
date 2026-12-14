
function detectSpkrs(text) {
    if (!text || typeof text !== 'string') return;
    const matches = text.matchAll(/\[(?:SPKR|SPEAKER):\s*([^\]]+)\]/gi);
    for (const match of matches) {
        if (match && typeof match[1] === 'string') detectedSpkrs.add(match[1].trim());
    }
}

function parseTextWithSpkrs(text) {
    const source = String(text || '').replace(/\r\n?/g, '\n');
    const parsed = [];
    let currentSpeaker = 'narrator';

    // Explicit tags are authoritative. They may occur at the start, end, or
    // inline; text between tags becomes a virtual TTS segment.
    const tagRe = /\[(?:SPKR|SPEAKER):[ \t]*([^\]\n]+)\]/gi;
    let last = 0;
    let match;

    const pushText = (raw, speaker) => {
        String(raw || '').split(/\n{2,}/).forEach(part => {
            const clean = part.trim();
            if (clean) parsed.push({ text: clean, spkr: speaker || 'narrator' });
        });
    };

    while ((match = tagRe.exec(source)) !== null) {
        pushText(source.slice(last, match.index), currentSpeaker);
        const speaker = String(match[1] || '').trim();
        if (speaker) {
            currentSpeaker = speaker;
            detectedSpkrs.add(speaker);
        }
        last = tagRe.lastIndex;
    }
    pushText(source.slice(last), currentSpeaker);

    if (!parsed.length && source.trim()) parsed.push({ text: source.trim(), spkr: 'narrator' });
    return parsed;
}

function renderParsedSegments(parsed) {
    return (parsed || []).map(seg => {
        const p = document.createElement('p');
        p.dataset.spkr = seg.spkr || 'narrator';
        p.textContent = seg.text || '';
        return p.outerHTML;
    }).join('');
}

// ==================== STATE ====================
let voices = [];
let segments = [];
let currentSegmentIndex = 0;
let voiceMapping = { narrator: null };
let detectedSpkrs = new Set(['narrator']);
let voiceStatusMemory = {}; // { voiceName: 'working'|'broken' }
let currentStoryTitle = 'Untitled';
let settings = { speed: 1.0, volume: 1.0, useBrowserTTS: false, voicesLoaded: false };
const audioPlayer = document.getElementById('audioPlayer');
let nativeTTSActive = false;
let voiceLoadAttempted = false;
let isPlaying = false;
let audioUnlocked = false;
let playbackGeneration = 0;
let currentAudioUrl = null;

// ==================== INIT / VOICE SYSTEM ====================
window.onload = () => {
    checkPersistence();
    waitForLib();
    setupKeyboard();
    if(window.FeistTheme) FeistTheme.mount('#themeSwitcherMount');
    loadLibrary();
    const params = new URLSearchParams(window.location.search);
    const pdfUrl = params.get('pdf');
    if (pdfUrl) loadPDFFromUrl(pdfUrl, params.get('title'));
    const articleId = params.get('article');
    if (articleId) loadArticleIntoReader(articleId, false);
};

window.addEventListener('popstate', () => {
    const id = new URLSearchParams(window.location.search).get('article');
    if (id && id !== currentArticleId) loadArticleIntoReader(id, false);
});

function waitForLib() {
    if(window.appReady) loadEdgeVoices();
    else setTimeout(waitForLib, 100);
}

function unlockAudioPlayback() {
    if(audioUnlocked) return;
    audioUnlocked = true;
    audioPlayer.muted = true;
    const p = audioPlayer.play();
    if(p && p.catch) p.catch(() => {});
    audioPlayer.pause();
    audioPlayer.muted = false;
}

const catalogByShortName = {};
(window.VOICE_CATALOG || []).forEach(v => { catalogByShortName[v.shortName] = v; });

function accentForLocale(locale) {
    const hit = (window.VOICE_CATALOG || []).find(v => v.locale === locale);
    return hit ? hit.accent : (locale || 'Unknown');
}

function annotateVoice(v) {
    const meta = catalogByShortName[v.ShortName];
    return { ...v, accent: meta ? meta.accent : accentForLocale(v.Locale), priority: meta ? meta.priority : null };
}

function sortVoicesByPriority(list) {
    const order = window.VOICE_PRIORITY_ORDER || [];
    return list.sort((a,b) => {
        const ai = a.priority ? order.indexOf(a.priority) : 999;
        const bi = b.priority ? order.indexOf(b.priority) : 999;
        if(ai !== bi) return ai - bi;
        return (a.FriendlyName || a.ShortName || '').localeCompare(b.FriendlyName || b.ShortName || '');
    });
}

async function loadEdgeVoices() {
    // Microsoft refuses its neural voices outside the Edge browser, so other
    // browsers go straight to the device's own (speechSynthesis) voices.
    if(!isEdgeBrowser()) { loadBrowserVoices(); return; }
    try {
        const manager = await window.VoicesManager.create();
        let edgeVoices;
        if(Array.isArray(manager.voices)) edgeVoices = manager.voices;
        else if(typeof manager.getVoices === 'function') edgeVoices = manager.getVoices();
        else if(typeof manager.find === 'function') edgeVoices = manager.find({});
        else edgeVoices = [];
        if(!edgeVoices || edgeVoices.length === 0) throw new Error('No Edge voices array available');
        voices = sortVoicesByPriority(edgeVoices.map(annotateVoice));
        settings.useBrowserTTS = false;
    } catch(e) {
        console.warn('Edge-TTS voice listing unavailable, using bundled catalog', e);
        voices = sortVoicesByPriority((window.VOICE_CATALOG || []).map(v => annotateVoice({
            ShortName:v.shortName, FriendlyName:v.name, Gender:v.gender, Locale:v.locale
        })));
        settings.useBrowserTTS = false;
    }
    initializeDefaultVoiceMapping();
    renderVoiceMapping();
}

let browserVoicesHooked = false;
function sortBrowserVoiceList(list) {
    return list.sort((a,b) =>
        (voiceLangRank(a.Locale) - voiceLangRank(b.Locale)) ||
        (voiceLocaleRank(a.Locale) - voiceLocaleRank(b.Locale)) ||
        String(a.Locale).localeCompare(String(b.Locale)) ||
        String(a.ShortName).localeCompare(String(b.ShortName)));
}
// Browser Voices mode: the dropdowns list exactly what speechSynthesis.getVoices() returns.
function loadBrowserVoices() {
    settings.useBrowserTTS = true;
    if(!window.speechSynthesis) { voices = []; renderVoiceMapping(); return; }
    if(!browserVoicesHooked) {
        browserVoicesHooked = true;
        speechSynthesis.addEventListener('voiceschanged', () => { if(settings.useBrowserTTS) loadBrowserVoices(); });
    }
    const bv = speechSynthesis.getVoices();
    voices = sortBrowserVoiceList(bv.map(v => ({
        ShortName: v.name, FriendlyName: v.name, VoiceURI: v.voiceURI,
        Gender: /female|woman|zira|karen|moira|tessa|fiona|allison|ava|susan|samantha|victoria/i.test(v.name) ? 'Female' : '',
        Locale: String(v.lang || '').replace('_', '-'), accent: String(v.lang || '').replace('_', '-'), _native: v
    })));
    settings.voicesLoaded = voices.length > 0;
    // Carry earlier choices over: keep a browser voice, swap an Edge name for one in the same language.
    Object.keys(voiceMapping).forEach(k => {
        const cur = voiceMapping[k];
        if(!cur || voices.some(v => v.ShortName === cur)) return;
        const m = browserVoiceFor(cur);
        if(m) voiceMapping[k] = m.name; else if(voices.length) delete voiceMapping[k];
    });
    if(!voiceMapping.narrator) voiceMapping.narrator = voices.find(v => /^en(?:[-_]|$)/i.test(v.Locale))?.ShortName || null;
    renderVoiceMapping();
    if(readerVpSpeaker) renderReaderVoicePicker();
}

// Android Chrome often returns no voices until speech is started from a tap:
// speak a silent utterance, then re-read the list.
function wakeBrowserVoices() {
    settings.useBrowserTTS = true;
    if(!window.speechSynthesis) { loadBrowserVoices(); return; }
    try {
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0; u.rate = 10;
        u.onstart = () => { speechSynthesis.cancel(); setTimeout(loadBrowserVoices, 100); };
        u.onend = () => setTimeout(loadBrowserVoices, 100);
        speechSynthesis.speak(u);
    } catch(e) {}
    loadBrowserVoices();
    setTimeout(loadBrowserVoices, 600);
    setTimeout(loadBrowserVoices, 1500);
}

function initializeDefaultVoiceMapping() {
    if(!voices.length) return;
    const femaleEN = voices.find(v => (v.Gender || '').toLowerCase() === 'female' && v.Locale && v.Locale.startsWith('en'));
    if(!voiceMapping.narrator) voiceMapping.narrator = (femaleEN || voices[0]).ShortName;
}

function triggerVoiceLoad() {
    voiceLoadAttempted = true;
    wakeBrowserVoices();
}

function edgeTTSOpts() {
    return { rate: formatEdgePct(settings.speed), pitch: '+0Hz', volume: formatEdgePct(settings.volume) };
}

async function synthesizeSegmentAudio(text, voice, opts) {
    const chunks = chunkTextForTTS(text);
    if(!chunks.length) return null;
    const blobs = [];
    for(const chunk of chunks) {
        try {
            const resolvedVoice = String(voice || 'en-US-AriaNeural');
            let result;
            try { result = await new window.EdgeTTS(String(chunk), resolvedVoice, opts || {}).synthesize(); }
            catch(first) {
                if(!isEdgeBrowser()) throw first;          // a 403 won't change on retry
                await new Promise(r => setTimeout(r, 600));  // one retry for a network blip
                result = await new window.EdgeTTS(String(chunk), resolvedVoice, opts || {}).synthesize();
            }
            const audio = result?.audio || null;
            const bytes = audio instanceof Blob ? audio.size : (audio?.byteLength || 0);
            console.info('Edge manuscript direct', { voice: resolvedVoice, audioBytes: bytes, chunkChars: String(chunk).length });
            if(!audio || !bytes) throw new Error('NoAudioReceived');
            blobs.push(audio instanceof Blob ? audio : new Blob([audio], {type:'audio/mpeg'}));
        } catch(e) {
            console.warn('Edge-TTS direct synthesis failed:', e?.message || e, 'voice=' + String(voice || ''), 'chars=' + String(chunk).length, chunk.slice(0,60));
            return null;
        }
    }
    return new Blob(blobs, {type:'audio/mpeg'});
}

// Lookahead Cache for seamless pre-buffering
const audioCache = {};
const audioCachePending = {};
let audioCacheGen = 0;
const PRELOAD_LOOKAHEAD = 4; // how many segments to keep pre-buffered ahead of playback
const MAX_WORDS_PER_TTS_CALL = 45; // long paragraphs are split into word-bounded chunks so a single call can't time out/fail

function clearAudioCache() {
    audioCacheGen++;
    Object.values(audioCache).forEach(url => {
        try { URL.revokeObjectURL(url); } catch(e) {}
    });
    for (let k in audioCache) delete audioCache[k];
    for (let k in audioCachePending) delete audioCachePending[k];
}

// Splits text into chunks of at most maxWords words, breaking at sentence
// boundaries where possible (and mid-sentence only as a last resort) so
// nothing gets cut off inside a word. Kept separate from a single overlong
// paragraph -- Edge-TTS is far more likely to fail/time out on one huge
// request than on several small ones.
function chunkTextForTTS(text, maxWords = MAX_WORDS_PER_TTS_CALL) {
    const trimmed = String(text || '').trim();
    if(!trimmed) return [];
    const words = trimmed.split(/\s+/);
    if(words.length <= maxWords) return [trimmed];

    const sentences = trimmed.match(/[^.!?]+[.!?]*(?:\s+|$)/g) || [trimmed];
    const chunks = [];
    let current = [];
    let count = 0;
    sentences.forEach(rawSentence => {
        const sentence = rawSentence.trim();
        if(!sentence) return;
        const sWords = sentence.split(/\s+/);
        if(sWords.length > maxWords) {
            if(current.length) { chunks.push(current.join(' ')); current = []; count = 0; }
            for(let i = 0; i < sWords.length; i += maxWords) {
                chunks.push(sWords.slice(i, i + maxWords).join(' '));
            }
            return;
        }
        if(count && count + sWords.length > maxWords) {
            chunks.push(current.join(' '));
            current = [];
            count = 0;
        }
        current.push(sentence);
        count += sWords.length;
    });
    if(current.length) chunks.push(current.join(' '));
    return chunks.filter(Boolean);
}

// One Edge-TTS call, with a single silent retry -- an empty/failed response
// is often just a blip from firing requests back-to-back, and a beat later
// usually clears it without bothering the reader with an error.
async function synthesizeEdgeChunk(text, voice, opts) {
    // 1. Check local on-device Kokoro TTS first
    try {
        const localUrl = 'http://127.0.0.1:5005/synthesize?text=' + encodeURIComponent(text) + '&voice=' + encodeURIComponent(voice || '');
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch(localUrl, { signal: ctrl.signal });
        clearTimeout(tid);
        if(res.ok) {
            const buf = await res.arrayBuffer();
            if(buf && buf.byteLength > 0) return buf;
        }
    } catch(err) {}

    // 2. Remote Edge-TTS
    for (let attempt = 0; attempt < 2; attempt++) {
        if(attempt > 0) await new Promise(resolve => setTimeout(resolve, 500));
        try {
            const result = await new window.EdgeTTS(String(text || ' '), String(voice || 'en-US-AriaNeural'), opts || {}).synthesize();
            if(result && result.audio && result.audio.byteLength > 0) return result.audio;
        } catch(e) {
            console.warn('Edge-TTS chunk failed, attempt', attempt, e?.message || e);
        }
    }
    return null;
}

function formatEdgePct(val) {
    const num = Math.round((val - 1.0) * 100);
    return (num >= 0 ? '+' : '') + num + '%';
}

// Briefly swaps a button's label to show a result/warning without an
// alert() or on-screen toast -- the button already owns its own text
// slot (⏳ / ✅ / ❌ during export), so reusing it keeps feedback out of
// the way for anyone who isn't looking for it.
function flashBtnText(btn, text, dur = 2500) {
    if(!btn) return;
    const original = btn.innerText;
    btn.innerText = text;
    setTimeout(() => { btn.innerText = original; }, dur);
}

async function synthesizeSegmentForExport(seg) {
    const voice = String(voiceMapping[seg.spkr] || voiceMapping.narrator || voices[0]?.ShortName || 'en-US-AriaNeural');
    // Deliberately conservative: the chunk synthesizer performs one retry only.
    // Export never silently substitutes a browser/robot voice.
    const blob = await synthesizeSegmentAudio(seg.text, voice, edgeTTSOpts());
    if(!blob) throw new Error(isEdgeBrowser()
        ? 'No audio for segment ' + (seg.index + 1) + ' — check your connection'
        : 'MP3 export needs the Microsoft Edge browser');
    return { blob, voice };
}

function exportSegmentFilename(seg, ordinal, voice) {
    const story = safeFilePart(storyTitleFromContent());
    const chapter = safeFilePart(seg.chapterTitle || ('chapter_' + seg.chapter));
    const actor = safeFilePart(cleanVoiceActorName({ShortName:voice, FriendlyName:voice}));
    return String(ordinal + 1).padStart(4, '0') + '_' + actor + '_' + story + '_' + chapter + '.mp3';
}

async function chooseStoryExportDirectory() {
    if(!window.showDirectoryPicker) return null;
    const root = await window.showDirectoryPicker({mode:'readwrite'});
    return root.getDirectoryHandle(safeFilePart(storyTitleFromContent()), {create:true});
}

async function writeBlobFile(dir, name, blob) {
    const handle = await dir.getFileHandle(name, {create:true});
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
}

async function exportSegmentsToFolder(targetSegments, btn) {
    if(!targetSegments.length) return;
    if(settings.useBrowserTTS && !isEdgeBrowser()) throw new Error('MP3 export needs the Microsoft Edge browser');
    if(settings.useBrowserTTS) throw new Error('Switch to Edge-TTS (Studio panel) before MP3 export');

    let dir = null;
    try { dir = await chooseStoryExportDirectory(); }
    catch(e) { if(e?.name === 'AbortError') throw e; }

    const chapterBlobs = new Map();
    for(let i=0; i<targetSegments.length; i++) {
        const seg = targetSegments[i];
        if(btn) btn.innerText = `⏳ Segment ${i+1} / ${targetSegments.length}`;
        const {blob, voice} = await synthesizeSegmentForExport(seg);
        const name = exportSegmentFilename(seg, i, voice);

        // With a folder (desktop Chrome/Edge) every segment is saved; without one
        // (phones) only the stitched chapter MP3 below is downloaded.
        if(dir) await writeBlobFile(dir, name, blob);
        const key = String(seg.chapter);
        if(!chapterBlobs.has(key)) chapterBlobs.set(key, []);
        chapterBlobs.get(key).push(blob);
        await new Promise(resolve => setTimeout(resolve, 250));
    }

    // Also write one stitched MP3 per chapter, while preserving every numbered segment.
    for(const [chapter, blobs] of chapterBlobs) {
        const chapterBlob = new Blob(blobs, {type:'audio/mp3'});
        const name = safeFilePart(storyTitleFromContent()) + '_chapter_' + safeFilePart(chapter) + '_FULL.mp3';
        if(dir) await writeBlobFile(dir, name, chapterBlob);
        else {
            const url = URL.createObjectURL(chapterBlob);
            const a = document.createElement('a'); a.href=url; a.download=name; a.click();
            setTimeout(()=>URL.revokeObjectURL(url), 60000);
            await new Promise(resolve => setTimeout(resolve, 400));
        }
    }
}

async function saveCurrentChapterAudio() {
    const btn = document.getElementById('saveChapterBtn');
    if(!segments.length) { flashBtnText(btn, '⚠ Load a story first'); return; }
    const targetChapter = segments[currentSegmentIndex].chapter;
    const chapterSegments = segments.filter(s => s.chapter === targetChapter);
    const original = btn?.innerText || '';
    if(btn) btn.disabled = true;
    try {
        await exportSegmentsToFolder(chapterSegments, btn);
        if(btn) btn.innerText = '✅ CHAPTER EXPORTED';
    } catch(e) {
        console.error('Chapter export failed:', e);
        if(btn) btn.innerText = e?.name === 'AbortError' ? original : '❌ ' + (e?.message || 'ERROR');
    } finally {
        setTimeout(()=>{ if(btn){btn.innerText=original;btn.disabled=false;} }, 3000);
    }
}

async function saveAllChaptersAudio() {
    const btn = document.getElementById('saveAllBtn');
    if(!segments.length) { flashBtnText(btn, '⚠ Load a story first'); return; }
    const original = btn?.innerText || '';
    if(btn) btn.disabled = true;
    try {
        await exportSegmentsToFolder(segments, btn);
        if(btn) btn.innerText = '✅ MANUSCRIPT EXPORTED';
    } catch(e) {
        console.error('Manuscript export failed:', e);
        if(btn) btn.innerText = e?.name === 'AbortError' ? original : '❌ ' + (e?.message || 'ERROR');
    } finally {
        setTimeout(()=>{ if(btn){btn.innerText=original;btn.disabled=false;} }, 3000);
    }
}

// Microsoft only serves its neural (Edge) voices to the Microsoft Edge browser;
// Chrome/Safari/Firefox get HTTP 403, so those fall back to the device's own voices.
function isEdgeBrowser() { return /\bEdg(e|A|iOS)?\//.test(navigator.userAgent || ''); }

function localeOfVoice(name) {
    const m = String(name || '').match(/^([a-z]{2,3})-([A-Z]{2})/);
    return m ? m[1] + '-' + m[2] : '';
}
// Exact browser voice by name, else one speaking the same language (ar-SY -> any ar-*).
function browserVoiceFor(voiceName) {
    if(!window.speechSynthesis) return null;
    const all = speechSynthesis.getVoices();
    const exact = all.find(v => v.name === voiceName) || all.find(v => v.voiceURI === voiceName);
    if(exact) return exact;
    const loc = localeOfVoice(voiceName);
    if(!loc) return null;
    const norm = l => String(l || '').replace('_', '-');
    return all.find(v => norm(v.lang) === loc) || all.find(v => norm(v.lang).split('-')[0] === loc.split('-')[0]) || null;
}

// Voice menu order: English (en-GB, en-US first), Chinese, Arabic, Hebrew, then A-Z.
const VOICE_LANG_ORDER = ['en', 'zh', 'ar', 'he'];
function voiceLangRank(locale) {
    const lang = String(locale || '').toLowerCase().split(/[-_]/)[0];
    const i = VOICE_LANG_ORDER.indexOf(lang);
    return i === -1 ? VOICE_LANG_ORDER.length : i;
}
function voiceLocaleRank(locale) {
    const l = String(locale || '').replace('_', '-');
    return l === 'en-GB' ? 0 : l === 'en-US' ? 1 : 2;
}

// Preview text in the voice's own language.
const PREVIEW_SAMPLES = {
    zh: '你好，欢迎来到阅读室。这是这个声音的试听。',
    ar: 'مرحباً بكم في غرفة القراءة. هذا مثال قصير لهذا الصوت.',
    he: 'שלום וברוכים הבאים לחדר הקריאה. זו דוגמה קצרה של הקול הזה.'
};
function previewTextFor(voiceName) {
    const lang = localeOfVoice(voiceName).split('-')[0] ||
        String((speechSynthesis.getVoices().find(v => v.name === voiceName) || {}).lang || '').split(/[-_]/)[0];
    if(lang === 'en') return pickRandomSentence();
    return PREVIEW_SAMPLES[lang] || 'Welcome to the Reading Room. This is a short sample of this voice.';
}

async function playWithBrowserTTS(seg, generation) {
    return new Promise((resolve, reject) => {
        if(speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(seg.text);
        const voiceName = voiceMapping[seg.spkr] || voiceMapping.narrator;
        const selectedVoice = browserVoiceFor(voiceName);
        if(selectedVoice) utterance.voice = selectedVoice;
        else utterance.lang = localeOfVoice(voiceName) || 'en-US';
        utterance.rate = parseFloat(settings.speed);
        utterance.volume = parseFloat(settings.volume);
        const browserSegIndex = currentSegmentIndex;
        utterance.onboundary = e => { if(e.name === 'word' || e.charIndex >= 0) rsvpSyncBrowserBoundary(browserSegIndex, e.charIndex || 0); };
        utterance.onstart = () => {
            nativeTTSActive = true;
            const playBtn = document.getElementById('playBtn');
            if (playBtn) playBtn.innerText = '⏸ PAUSE';
            showTTSStatus(`🎙 ${seg.spkr}`, 0);
            if(document.getElementById('rsvpOverlay')?.classList.contains('open')){
                if(!rsvpQueue.length || !rsvpQueue.some(e=>e.segIdx===browserSegIndex)) rsvpBuildQueueFrom(browserSegIndex);
                rsvpPlaying=true; const rb=document.getElementById('rsvpPlayBtn'); if(rb) rb.innerText='⏸ PAUSE RSVP';
            }
        };
        utterance.onend = () => {
            nativeTTSActive = false; hideTTSStatus();
            if(!isPlaying || generation !== playbackGeneration) { resolve(); return; }
            currentSegmentIndex++; saveState(); updateProgress();
            if(currentSegmentIndex < segments.length) play();
            else {
                isPlaying = false;
                const playBtn = document.getElementById('playBtn');
                if (playBtn) playBtn.innerText = '▶ PLAY';
            }
            resolve();
        };
        utterance.onerror = (e) => {
            nativeTTSActive = false; hideTTSStatus();
            if(e.error === 'interrupted' || e.error === 'canceled') { resolve(); return; }
            reject(e);
        };
        setTimeout(() => {
            if(generation !== playbackGeneration) { resolve(); return; }
            try { speechSynthesis.speak(utterance); updateMediaSession(seg); }
            catch(e) { nativeTTSActive = false; reject(e); }
        }, 50);
    });
}

async function play() {
    if(!segments.length) return;
    if(currentSegmentIndex >= segments.length) currentSegmentIndex = 0;

    const generation = ++playbackGeneration;
    isPlaying = true;
    const playBtn = document.getElementById('playBtn');
    if(playBtn) playBtn.innerText = '⏳';

    const seg = segments[currentSegmentIndex];
    highlight(seg);

    try {
        if(settings.useBrowserTTS) await playWithBrowserTTS(seg, generation);
        else await playWithEdgeTTS(seg, generation);
    } catch(e) {
        if(generation !== playbackGeneration) return;
        console.error('Playback error:', e);
        if(!settings.useBrowserTTS) {
            if (!window.speechSynthesis) { handlePlayError(e, generation); return; }
            audioPlayer.onerror = null;
            audioPlayer.onended = null;
            audioPlayer.pause();
            audioPlayer.removeAttribute('src');
            audioPlayer.load();
            if (currentAudioUrl) { URL.revokeObjectURL(currentAudioUrl); currentAudioUrl = null; }
            clearAudioCache();
            loadBrowserVoices();
            showTTSStatus(isEdgeBrowser() ? '⚠ Edge voices unreachable — using this device\'s voices for now' : '⚠ Neural voices & MP3 export need the Microsoft Edge browser — using this device\'s voices', 6000);
            try { await playWithBrowserTTS(seg, generation); }
            catch(e2) { handlePlayError(e2, generation); }
        } else {
            handlePlayError(e, generation);
        }
    }
}

function handlePlayError(e, generation = playbackGeneration) {
    if(generation !== playbackGeneration) return;
    isPlaying = false;
    const playBtn = document.getElementById('playBtn');
    if(playBtn) playBtn.innerText = '⚠ ERR';
    showTTSStatus('Playback failed: ' + (e?.message || e?.error || 'unknown'), 4000);
}

function preloadAhead(currentIndex) {
    if(settings.useBrowserTTS || !window.EdgeTTS) return;
    const gen = audioCacheGen;
    for(let offset = 1; offset <= PRELOAD_LOOKAHEAD; offset++) {
        const idx = currentIndex + offset;
        if(idx >= segments.length || audioCache[idx] || audioCachePending[idx]) continue;
        const seg = segments[idx];
        if(!seg || !String(seg.text || '').trim()) continue;
        const voice = voiceMapping[seg.spkr] || voiceMapping.narrator || voices[0]?.ShortName || 'en-US-AriaNeural';
        audioCachePending[idx] = (async () => {
            try {
                const blob = await synthesizeSegmentAudio(seg.text, voice, edgeTTSOpts());
                if(blob && gen === audioCacheGen) audioCache[idx] = URL.createObjectURL(blob);
            } catch(e) {
                console.warn('Preload failed for segment', idx, e?.message || e);
            } finally {
                delete audioCachePending[idx];
            }
        })();
    }
}

// Bound foreground playback even if a remote synthesizer never settles.
// This is playback-only: browser speech does not produce an exportable MP3.
async function edgePlaybackAudio(text, voice, opts, timeoutMs = 10000) {
    let timer;
    try {
        return await Promise.race([
            synthesizeSegmentAudio(text, voice, opts),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Edge playback timed out')), timeoutMs);
            })
        ]);
    } finally {
        clearTimeout(timer);
    }
}

async function playWithEdgeTTS(seg, generation) {
    if(!seg || !String(seg.text || '').trim()) throw new Error('Segment text is empty');

    let url = audioCache[currentSegmentIndex] || null;
    if(url) delete audioCache[currentSegmentIndex];

    if(!url) {
        const voice = voiceMapping[seg.spkr] || voiceMapping.narrator || voices[0]?.ShortName || 'en-US-AriaNeural';
        const blob = await edgePlaybackAudio(seg.text, voice, edgeTTSOpts());
        if(!blob) throw new Error('NoAudioReceived');
        url = URL.createObjectURL(blob);
    }

    if(generation !== playbackGeneration) { URL.revokeObjectURL(url); return; }

    if(currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = url;
    preloadAhead(currentSegmentIndex);

    audioPlayer.src = url;
    audioPlayer.volume = settings.volume;
    audioPlayer.playbackRate = 1.0;

    audioPlayer.onended = () => {
        if(currentAudioUrl === url) currentAudioUrl = null;
        URL.revokeObjectURL(url);
        if(!isPlaying || generation !== playbackGeneration) return;
        currentSegmentIndex++;
        saveState();
        updateProgress();
        if(currentSegmentIndex < segments.length) play();
        else {
            isPlaying = false;
            const btn = document.getElementById('playBtn');
            if(btn) btn.innerText = '▶ PLAY';
        }
    };

    audioPlayer.onerror = () => {
        if(generation !== playbackGeneration) return;
        const mediaErr = audioPlayer.error;
        const codeNames = {1:'ABORTED',2:'NETWORK',3:'DECODE',4:'SRC_NOT_SUPPORTED'};
        const detail = mediaErr
            ? `${codeNames[mediaErr.code] || mediaErr.code}: ${mediaErr.message || 'no message'}`
            : 'no MediaError available';
        handlePlayError(new Error('Edge-TTS audio error — ' + detail), generation);
    };

    window.dispatchEvent(new CustomEvent('FeistTech_Audio_Start', {detail:{chapter:seg.chapter}}));
    await audioPlayer.play();
    if(generation !== playbackGeneration) return;
    if(document.getElementById('rsvpOverlay')?.classList.contains('open')){
        if(!rsvpQueue.length || !rsvpQueue.some(e=>e.segIdx===currentSegmentIndex)) rsvpBuildQueueFrom(currentSegmentIndex);
        rsvpPlaying=true; rsvpAudioSyncActive=true;
        const rb=document.getElementById('rsvpPlayBtn'); if(rb) rb.innerText='⏸ PAUSE RSVP';
        rsvpAudioSyncTick();
    }
    const btn = document.getElementById('playBtn');
    if(btn) btn.innerText = '⏸ PAUSE';
    updateMediaSession(seg);
}

// ==================== CONTROLS ====================
function togglePlay() {
    unlockAudioPlayback();
    const playBtn = document.getElementById('playBtn');
    if(settings.useBrowserTTS) {
        if(speechSynthesis.speaking && !speechSynthesis.paused) {
            speechSynthesis.pause(); isPlaying = false;
            if (playBtn) playBtn.innerText = '▶ PLAY';
        } else if(speechSynthesis.paused) {
            speechSynthesis.resume(); isPlaying = true;
            if (playBtn) playBtn.innerText = '⏸ PAUSE';
        } else { play(); }
    } else {
        if(!audioPlayer.paused) {
            audioPlayer.pause(); isPlaying = false;
            if (playBtn) playBtn.innerText = '▶ PLAY';
        } else if(isPlaying && audioPlayer.src && audioPlayer.src !== window.location.href) {
            audioPlayer.play(); isPlaying = true;
            if (playBtn) playBtn.innerText = '⏸ PAUSE';
        } else if(audioPlayer.src && audioPlayer.src !== window.location.href && currentAudioUrl) {
            audioPlayer.play(); isPlaying = true;
            if (playBtn) playBtn.innerText = '⏸ PAUSE';
        } else if(isPlaying) { stopPlayback(); }
        else { play(); }
    }
}

function stopPlayback() {
    playbackGeneration++;
    isPlaying = false;
    if(window.speechSynthesis) speechSynthesis.cancel();
    audioPlayer.pause();
    audioPlayer.removeAttribute('src');
    audioPlayer.load();
    if(currentAudioUrl) { URL.revokeObjectURL(currentAudioUrl); currentAudioUrl = null; }
    const playBtn = document.getElementById('playBtn');
    if (playBtn) playBtn.innerText = '▶ PLAY';
    hideTTSStatus();
    window.dispatchEvent(new CustomEvent('FeistTech_Audio_Stop'));
}

function skipSegment(dir) {
    if(!segments.length) return;
    stopPlayback();
    currentSegmentIndex = Math.max(0, Math.min(segments.length - 1, currentSegmentIndex + dir));
    saveState();
    play();
}

function jumpToChapter(v) {
    if (v && String(v).startsWith('article:')) {
        const id = String(v).slice(8);
        if (id !== currentArticleId) loadArticleIntoReader(id, true);
        return;
    }
    if(!v || isNaN(parseInt(v)) || !segments[parseInt(v)]) return;
    stopPlayback();
    currentSegmentIndex = parseInt(v);
    saveState();
    play();
}

function updateStatusDot(dot, spkr, voiceName) {
    if (!dot) return;
    const status = voiceStatusMemory[voiceName] || 'unknown';
    dot.className = 'voice-status-dot ' + status;
    dot.title = status === 'working' ? '✓ Verified working' : status === 'broken' ? '✗ Not working (geo-locked or unavailable)' : 'Unknown — click ▶ to test';
}

function cleanVoiceActorName(v) {
    let name = String(v?.FriendlyName || v?.name || v?.ShortName || v?.shortName || 'Voice');
    name = name.replace(/^Microsoft\s+/i, '').replace(/\s+Online\s*\(Natural\).*$/i, '').replace(/\s+Neural$/i, '');
    const short = String(v?.ShortName || v?.shortName || '');
    const m = short.match(/^[a-z]{2,3}-[A-Z]{2}-([A-Za-z]+)Neural$/);
    if(m && (/^Microsoft/i.test(String(v?.FriendlyName || '')) || name === short)) name = m[1];
    return name.trim();
}

function safeFilePart(s) {
    return String(s || 'Untitled').trim().replace(/[^a-z0-9._-]+/gi, '_').replace(/^_+|_+$/g, '') || 'Untitled';
}

function storyTitleFromContent(fallback='Untitled') {
    const heading = document.querySelector('#storyContainer h1, #storyContainer article h2');
    return (heading?.textContent || currentStoryTitle || fallback || 'Untitled').trim();
}

// ==================== VOICE MAPPING ====================
function getAvailableVoices() {
    if (settings.useBrowserTTS || (Array.isArray(voices) && voices.length)) {
        return voices.map(v => ({
            ShortName: v.ShortName || v.shortName || v.name,
            FriendlyName: v.FriendlyName || v.name || v.ShortName || v.shortName,
            Gender: v.Gender || v.gender || '',
            Locale: v.Locale || v.locale || ''
        })).filter(v => v.ShortName);
    }
    return (window.VOICE_CATALOG || []).map(v => ({
        ShortName: v.shortName,
        FriendlyName: v.name || v.shortName,
        Gender: v.gender || '',
        Locale: v.locale || ''
    })).filter(v => v.ShortName);
}

function autoAssignVoices() {
    const available = getAvailableVoices().filter(v => /^en(?:[-_]|$)/i.test(v.Locale));
    if (!available.length) return; // Let browser speech request English rather than assigning an unrelated voice.
    const narrator = available.find(v => v.ShortName === voiceMapping.narrator);
    const alternates = available.filter(v => v !== narrator);
    let i = 0;
    for (const spkr of detectedSpkrs) {
        if (voiceMapping[spkr]) continue;
        const pool = spkr !== 'narrator' && alternates.length ? alternates : available;
        voiceMapping[spkr] = pool[i++ % pool.length].ShortName;
    }
}

function setSpeakerVoice(spkr, voiceName) {
    voiceMapping[spkr] = voiceName || null;
    clearAudioCache();
    saveState();
    renderVoiceMapping();
}

function renderVoiceMapping() {
    const container = document.getElementById('voiceMappingContainer');
    const engineDiv = document.getElementById('engineStatus');
    if(!container || !engineDiv) return;
    container.innerHTML = '';
    engineDiv.innerHTML = '';
    const available = getAvailableVoices();
    if(available.length) autoAssignVoices();

    const badge = document.createElement('div');
    badge.className = 'engine-badge ' + (settings.useBrowserTTS ? 'browser' : 'edge');
    badge.innerText = settings.useBrowserTTS
        ? '🌐 Browser Voices (' + voices.length + ')'
        : '⚡ Edge Neural Voices (' + voices.length + ')';
    engineDiv.appendChild(badge);

    if(settings.useBrowserTTS) {
        const refresh = document.createElement('button');
        refresh.className = 'btn';
        refresh.style.cssText = 'width:100%; font-size:0.75rem; margin:0.35rem 0;';
        refresh.innerText = '🔄 Load / Refresh Browser Voices';
        refresh.onclick = () => wakeBrowserVoices();
        engineDiv.appendChild(refresh);
        const note = document.createElement('div');
        note.style.cssText = 'font-size:0.7rem;color:#999;margin:0.2rem 0 0.4rem;';
        note.textContent = (voices.length ? '' : 'No voices yet — tap Load / Refresh. ') +
            (isEdgeBrowser() ? 'MP3 export uses Edge Neural Voices.' : 'MP3 export needs the Microsoft Edge browser.');
        engineDiv.appendChild(note);
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn';
    toggleBtn.style.cssText = 'width:100%; font-size:0.7rem;';
    toggleBtn.innerText = settings.useBrowserTTS ? '⚡ SWITCH TO EDGE-TTS' : '🌐 SWITCH TO BROWSER TTS';
    toggleBtn.onclick = async () => {
        stopPlayback();
        if(settings.useBrowserTTS) await loadEdgeVoices();
        else loadBrowserVoices();
        clearAudioCache();
        saveState();
        renderVoiceMapping();
    };
    if(isEdgeBrowser()) engineDiv.appendChild(toggleBtn);

    [...detectedSpkrs].forEach(spkr => {
        const row = document.createElement('div');
        row.className = 'voice-map-row';

        const label = document.createElement('span');
        label.className = 'voice-map-speaker';
        label.textContent = spkr === 'narrator' ? 'Narrator' : spkr;

        const picker = document.createElement('button');
        picker.type = 'button';
        picker.className = 'btn';
        picker.style.cssText = 'flex:1;text-align:left;min-width:0;';
        const selected = available.find(v => v.ShortName === voiceMapping[spkr]);
        picker.textContent = selected ? [cleanVoiceActorName(selected), selected.accent || selected.Locale].filter(Boolean).join(' · ') : 'Choose voice…';
        picker.onclick = () => openReaderVoicePicker(spkr);

        const dot = document.createElement('span');
        dot.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#666;display:inline-block;flex:0 0 auto;';
        updateStatusDot(dot, spkr, voiceMapping[spkr]);

        const preview = document.createElement('button');
        preview.type = 'button';
        preview.className = 'btn';
        preview.textContent = '▶';
        preview.title = 'Preview selected voice';
        preview.onclick = async () => {
            const voiceName = voiceMapping[spkr];
            if (!voiceName) return;
            const ok = await previewVoice(voiceName, spkr);
            voiceStatusMemory[voiceName] = ok ? 'working' : 'broken';
            try { localStorage.setItem('feist_voiceStatus', JSON.stringify(voiceStatusMemory)); } catch(e) {}
            updateStatusDot(dot, spkr, voiceName);
        };

        row.append(label, picker, dot, preview);
        container.appendChild(row);
    });
}


let readerVpSpeaker = null;
let readerVpShowAll = false;

function voiceLocaleLabels(locale) {
    const raw = String(locale || '').trim();
    if(!raw) return { country: 'Unknown', language: 'Unknown' };
    const normalized = raw.replace('_', '-');
    const parts = normalized.split('-');
    const languageCode = parts[0].toLowerCase();
    const regionCode = parts.length > 1 ? parts[1].toUpperCase() : '';
    let language = languageCode.toUpperCase();
    let country = regionCode || 'Unknown';
    try {
        if(typeof Intl !== 'undefined' && Intl.DisplayNames) {
            const languageNames = new Intl.DisplayNames(['en'], {type:'language'});
            language = languageNames.of(languageCode) || language;
            if(regionCode) {
                const regionNames = new Intl.DisplayNames(['en'], {type:'region'});
                country = regionNames.of(regionCode) || country;
            }
        }
    } catch(e) {}
    return { country, language };
}

function openReaderVoicePicker(spkr) {
    readerVpSpeaker = spkr;
    readerVpShowAll = false;
    const title = document.getElementById('vpTitle');
    if(title) title.textContent = 'Voice for ' + (spkr === 'narrator' ? 'Narrator' : spkr);
    renderReaderVoicePicker();
    document.getElementById('voicePickerBackdrop')?.classList.add('open');
    document.getElementById('voicePicker')?.classList.add('open');
}

function closeVoicePicker() {
    document.getElementById('voicePickerBackdrop')?.classList.remove('open');
    document.getElementById('voicePicker')?.classList.remove('open');
    readerVpSpeaker = null;
}

function renderReaderVoicePicker() {
    const body = document.getElementById('vpBody');
    if(!body) return;
    body.innerHTML = '';
    const available = getAvailableVoices();
    if(!readerVpSpeaker || !available.length) {
        body.innerHTML = settings.useBrowserTTS
            ? '<p style="color:#888;font-size:0.85rem;">No browser voices yet.</p><button class="btn" onclick="wakeBrowserVoices()">🔄 Load / Refresh Browser Voices</button>'
            : '<p style="color:#888;font-size:0.85rem;">Loading voices…</p>';
        return;
    }
    const groups = {};
    available.forEach(v => {
        const key = voiceLocaleLabels(v.Locale).language;
        (groups[key] || (groups[key] = [])).push(v);
    });
    const groupLocale = key => groups[key][0].Locale;
    const keys = Object.keys(groups).sort((a,b) =>
        (voiceLangRank(groupLocale(a)) - voiceLangRank(groupLocale(b))) || a.localeCompare(b));
    keys.forEach(key => groups[key].sort((a,b) =>
        (voiceLocaleRank(a.Locale) - voiceLocaleRank(b.Locale)) ||
        String(a.Locale).localeCompare(String(b.Locale)) ||
        cleanVoiceActorName(a).localeCompare(cleanVoiceActorName(b))));
    const visible = readerVpShowAll ? keys : keys.slice(0,12);
    visible.forEach(key => {
        const head = document.createElement('div');
        head.className = 'vp-group-head';
        head.textContent = key;
        body.appendChild(head);
        groups[key].forEach(v => {
            const row = document.createElement('div');
            row.className = 'vp-voice-row';
            const main = document.createElement('div');
            main.className = 'vp-voice-main';
            const selected = voiceMapping[readerVpSpeaker] === v.ShortName;
            const labels = voiceLocaleLabels(v.Locale);
            main.innerHTML = '<span class="vn' + (selected ? ' selected' : '') + '">' + cleanVoiceActorName(v) + '</span><span class="va">' + [v.Gender, labels.country, labels.language].filter(Boolean).join(' · ') + '</span>';
            main.onclick = () => { setSpeakerVoice(readerVpSpeaker, v.ShortName); closeVoicePicker(); };
            const dot = document.createElement('span');
            dot.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#666;display:inline-block;margin:0 6px;';
            updateStatusDot(dot, readerVpSpeaker, v.ShortName);
            const test = document.createElement('button');
            test.className = 'vp-test-btn';
            test.textContent = '🔊 Test';
            test.onclick = async e => {
                e.stopPropagation();
                test.textContent = '⏳';
                const ok = await previewVoice(v.ShortName, readerVpSpeaker);
                voiceStatusMemory[v.ShortName] = ok ? 'working' : 'broken';
                try { localStorage.setItem('feist_voiceStatus', JSON.stringify(voiceStatusMemory)); } catch(err) {}
                updateStatusDot(dot, readerVpSpeaker, v.ShortName);
                test.textContent = ok ? '✓ Test' : '✗ Test';
                setTimeout(()=>{ test.textContent='🔊 Test'; },1400);
            };
            row.append(main,dot,test);
            body.appendChild(row);
        });
    });
    if(!readerVpShowAll && keys.length > visible.length) {
        const more = document.createElement('button');
        more.className = 'vp-showmore';
        more.textContent = 'Show ' + (keys.length-visible.length) + ' more languages ▾';
        more.onclick = () => { readerVpShowAll=true; renderReaderVoicePicker(); };
        body.appendChild(more);
    }
}

// ==================== VOICE PREVIEW ====================
const SAMPLE_SENTENCES = [
    "The quick brown fox jumps over the lazy dog while the owl watches quietly.",
    "Could you really believe what happened at the harbor last night?",
    "She whispered a secret beneath the flickering candlelight.",
    "Thunder rolled across the valley as the storm approached the old mill.",
    "Why does the market close so early on Tuesdays?",
    "A curious squirrel darted between the twisted roots of the ancient oak.",
    "He shouted with joy when the letter finally arrived.",
    "The scientist measured every variable twice before recording the result.",
    "Golden leaves drifted slowly across the quiet, empty street.",
    "Is it true that the bridge collapsed during the flood?",
    "The chef added a pinch of saffron to the simmering broth.",
    "Nobody expected the negotiations to end so abruptly.",
    "The lantern swung above the doorway while rain rattled against the glass.",
    "I knew the answer before he finished asking the question.",
    "By sunrise, every boat in the harbor had turned toward open water.",
    "Please leave the papers on my desk and close the door behind you.",
    "There was a long silence before Maisey finally began to speak.",
    "Luke counted the footsteps in the corridor, waiting for the lock to turn.",
    "Andrew read the telegram twice, then folded it carefully into his coat.",
    "The train crossed the river just as the first lights appeared in the city.",
    "We can try again tomorrow, but tonight the road belongs to the storm.",
    "A small brass key rested beneath the book where no one thought to look.",
    "She laughed softly and said, Are you always this certain?",
    "At half past midnight the telephone rang for the third and final time.",
    "Beyond the garden wall, church bells marked the beginning of another day."
];
let lastSampleIndex = -1;
function pickRandomSentence() {
    let i;
    do { i = Math.floor(Math.random() * SAMPLE_SENTENCES.length); }
    while(SAMPLE_SENTENCES.length > 1 && i === lastSampleIndex);
    lastSampleIndex = i;
    return SAMPLE_SENTENCES[i];
}

async function previewVoice(voiceName, spkr) {
    const previewText = previewTextFor(voiceName);
    const looksLikeEdgeVoice = /^[a-z]{2,3}-[A-Z]{2}-.+Neural$/.test(String(voiceName || ''));
    const useEdgePreview = !settings.useBrowserTTS && !!window.EdgeTTS && looksLikeEdgeVoice;
    console.info('Voice preview route', { voice: voiceName, engine: useEdgePreview ? 'edge' : 'browser', browserMode: settings.useBrowserTTS, edgeLoaded: !!window.EdgeTTS });
    return new Promise(resolve => {
        if(!useEdgePreview) {
            console.info('Voice preview using browser speechSynthesis', { voice: voiceName });
            const u = new SpeechSynthesisUtterance(previewText);
            const v = browserVoiceFor(voiceName);
            if(v) u.voice = v; else if(localeOfVoice(voiceName)) u.lang = localeOfVoice(voiceName);
            u.rate = settings.speed;
            u.volume = settings.volume;
            let started = false;
            u.onstart = () => { started = true; };
            u.onend = () => resolve(started);
            u.onerror = () => resolve(false);
            speechSynthesis.cancel();
            setTimeout(() => speechSynthesis.speak(u), 50);
            setTimeout(() => { if(!started) resolve(false); }, 2000);
        } else {
            (async () => {
                try {
                    const opts = edgeTTSOpts();
                    const tts = new window.EdgeTTS(String(previewText), String(voiceName), opts);
                    const result = await tts.synthesize();
                    const audio = result?.audio || null;
                    const bytes = audio instanceof Blob ? audio.size : (audio?.byteLength || 0);
                    console.info('Voice preview using EdgeTTS', { voice: voiceName, audioBytes: bytes });
                    if(!audio || !bytes) { resolve(false); return; }
                    const blob = audio instanceof Blob ? audio : new Blob([audio], { type:'audio/mpeg' });
                    const url = URL.createObjectURL(blob);
                    const tmp = new Audio(url);
                    tmp.volume = settings.volume;
                    tmp.onended = () => { URL.revokeObjectURL(url); resolve(true); };
                    tmp.onerror = () => { URL.revokeObjectURL(url); resolve(false); };
                    await tmp.play();
                } catch(e) {
                    console.warn('Edge voice preview failed', { voice: voiceName, error: e?.message || String(e) });
                    // Not Microsoft Edge (or offline): say the sample with this device's voice for that language.
                    showTTSStatus('Neural voices need the Microsoft Edge browser — previewing with this device\'s voice', 3500);
                    try {
                        const u = new SpeechSynthesisUtterance(previewText);
                        const bv = browserVoiceFor(voiceName);
                        if(bv) u.voice = bv; else if(localeOfVoice(voiceName)) u.lang = localeOfVoice(voiceName);
                        u.onend = () => resolve(false);
                        u.onerror = () => resolve(false);
                        speechSynthesis.cancel();
                        speechSynthesis.speak(u);
                        setTimeout(() => resolve(false), 8000);
                    } catch(e2) { resolve(false); }
                }
            })();
        }
    });
}

// ==================== SLIDERS ====================
function onSpeedChange(v) {
    settings.speed = parseFloat(v);
    const speedVal = document.getElementById('speedVal');
    if (speedVal) speedVal.innerText = parseFloat(v).toFixed(1) + 'x';
    clearAudioCache();
    syncDeckSpeedControls();
    saveState();
}
function onVolumeChange(v) {
    settings.volume = parseFloat(v);
    const volumeVal = document.getElementById('volumeVal');
    if (volumeVal) volumeVal.innerText = Math.round(v * 100) + '%';
    audioPlayer.volume = settings.volume;
    clearAudioCache();
    saveState();
}

// ==================== COMMAND DECK ====================
function currentDeckSpkr() {
    return (segments[currentSegmentIndex] && segments[currentSegmentIndex].spkr) || 'narrator';
}

function updateDeckSpeakerChip(seg) {
    const icon = document.getElementById('deckSpeakerIcon');
    const label = document.getElementById('deckSpeakerLabel');
    if(!icon || !label) return;
    const spkr = (seg && seg.spkr) || 'narrator';
    icon.innerText = spkr === 'narrator' ? '📖' : '💬';
    label.innerText = spkr === 'narrator' ? 'Narrator' : spkr;
}

function syncDeckSpeedControls() {
    const pill = document.getElementById('speedPill');
    const deckSlider = document.getElementById('speedSliderDeck');
    if(pill) pill.innerText = parseFloat(settings.speed).toFixed(2).replace(/0$/,'').replace(/\.$/,'.0') + '×';
    if(deckSlider) deckSlider.value = settings.speed;
    document.querySelectorAll('#speedPresets button').forEach(b => {
        b.classList.toggle('active', Math.abs(parseFloat(b.dataset.speed) - settings.speed) < 0.001);
    });
    const studioSlider = document.getElementById('speedSlider');
    if(studioSlider) studioSlider.value = settings.speed;
}

function setQuickSpeed(v) {
    onSpeedChange(v);
}

function toggleSpeedPopover() {
    const pop = document.getElementById('speedPopover');
    if (!pop) return;
    const wasOpen = pop.classList.contains('open');
    closeAllPopovers();
    if(!wasOpen) pop.classList.add('open');
}

function toggleExportPopover() {
    const pop = document.getElementById('exportPopover');
    if (!pop) return;
    const wasOpen = pop.classList.contains('open');
    closeAllPopovers();
    if(!wasOpen) pop.classList.add('open');
}

function closeAllPopovers() {
    document.getElementById('speedPopover')?.classList.remove('open');
    document.getElementById('exportPopover')?.classList.remove('open');
}

document.addEventListener('click', (e) => {
    if(!e.target.closest('.speed-wrap')) document.getElementById('speedPopover')?.classList.remove('open');
    if(!e.target.closest('.export-dropdown-wrap')) document.getElementById('exportPopover')?.classList.remove('open');
});

// ==================== MEDIA SESSION ====================
function updateMediaSession(seg) {
    if('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: seg.spkr === 'narrator' ? 'Narrator' : seg.spkr,
            artist: 'The Reading Room — FeistTech',
            album: settings.useBrowserTTS ? 'Browser TTS' : 'Edge TTS'
        });
        navigator.mediaSession.setActionHandler('nexttrack', () => skipSegment(1));
        navigator.mediaSession.setActionHandler('previoustrack', () => skipSegment(-1));
        navigator.mediaSession.setActionHandler('play', togglePlay);
        navigator.mediaSession.setActionHandler('pause', togglePlay);
    }
}

// ==================== PROGRESS ====================
function updateProgress() {
    const bar = document.getElementById('progressBar');
    if(bar && segments.length > 0)
        bar.style.width = (currentSegmentIndex / segments.length * 100) + '%';
}

// ==================== HIGHLIGHT ====================
function highlight(seg) {
    document.querySelectorAll('.reading').forEach(e => e.classList.remove('reading'));
    if(seg && seg.element) {
        seg.element.classList.add('reading');
        if (window.LeatherSkin && window.LeatherSkin.getSkin() === 'leather') {
            window.LeatherSkin.gotoSegment(seg);
        } else if (!anyDrawerOpen()) {
            seg.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }
    updateDeckSpeakerChip(seg);
    updateProgress();
}

function anyDrawerOpen() {
    return ['settingsPanel','savePanel','libraryPanel','inputPanel','helpPanel'].some(id => {
        const el = document.getElementById(id);
        return el && el.classList.contains('open');
    });
}

// ==================== KEYBOARD ====================
function setupKeyboard() {
    document.addEventListener('keydown', e => {
        const tag = document.activeElement.tagName;
        if(tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

        // Null-safe overlay check
        const rsvpOverlay = document.getElementById('rsvpOverlay');
        const rsvpOpen = !!rsvpOverlay && rsvpOverlay.classList.contains('open');

        if(rsvpOpen) {
            if(e.code === 'Escape') { e.preventDefault(); closeRsvp(); }
            if(e.code === 'Space') { e.preventDefault(); rsvpToggle(); }
            if(e.code === 'ArrowRight') { e.preventDefault(); rsvpSkip(15); }
            if(e.code === 'ArrowLeft') { e.preventDefault(); rsvpSkip(-15); }
            return;
        }
        if(e.code === 'Space') { e.preventDefault(); togglePlay(); }
        if(e.code === 'ArrowRight') { e.preventDefault(); skipSegment(1); }
        if(e.code === 'ArrowLeft') { e.preventDefault(); skipSegment(-1); }
        if(e.code === 'KeyS' && e.ctrlKey) { e.preventDefault(); saveToSlot(); }
    });
}

// ==================== TTS STATUS ====================
let ttsStatusTimer = null;
function showTTSStatus(msg, dur=0) {
    const textEl = document.getElementById('ttsStatusText');
    const boxEl = document.getElementById('ttsStatus');
    if (textEl) textEl.innerText = msg;
    if (boxEl) boxEl.classList.add('active');
    if(ttsStatusTimer) clearTimeout(ttsStatusTimer);
    if(dur > 0) ttsStatusTimer = setTimeout(hideTTSStatus, dur);
}

function hideTTSStatus() {
    const boxEl = document.getElementById('ttsStatus');
    if (boxEl) boxEl.classList.remove('active');
}

// ==================== SAVE STATE ====================
function saveState() {
    try {
        localStorage.setItem('feist_settings', JSON.stringify(settings));
        localStorage.setItem('feist_progress', currentSegmentIndex);
        localStorage.setItem('feist_spkrs', JSON.stringify([...detectedSpkrs]));
        localStorage.setItem('feist_voiceMapping', JSON.stringify(voiceMapping));
        const storyEl = document.getElementById('storyContainer');
        if (storyEl) {
            const content = storyEl.innerHTML;
            if(content && content.length < 500000) {
                localStorage.setItem('feist_content', content);
            }
        }
    } catch(e) {
        console.warn('State save partial failure:', e);
    }
}

function loadVoiceStatusMemory() {
    try {
        const stored = localStorage.getItem('feist_voiceStatus');
        if(stored) voiceStatusMemory = JSON.parse(stored);
    } catch(e) {}
}

function checkPersistence() {
    loadVoiceStatusMemory();
    const hasContent = !!localStorage.getItem('feist_content');
    const progress = parseInt(localStorage.getItem('feist_progress') || '0');
    if(hasContent) {
        const banner = document.getElementById('resumeBanner');
        if (banner) banner.classList.add('visible');
        const detail = document.getElementById('resumeDetail');
        if (detail) detail.innerText = `Segment ${progress + 1} — tap to continue`;
        expandInputPanel();
    }
}

function resumeSession() {
    const c = localStorage.getItem('feist_content');
    const s = localStorage.getItem('feist_settings');
    const p = localStorage.getItem('feist_progress');
    const sp = localStorage.getItem('feist_spkrs');
    const vm = localStorage.getItem('feist_voiceMapping');
    if(!c) { alert('No saved session found.'); return; }
    if(s) { try { settings = {...settings, ...JSON.parse(s)}; } catch(e) {} }
    if(sp) { try { detectedSpkrs = new Set(JSON.parse(sp)); } catch(e) {} }
    if(vm) { try { voiceMapping = JSON.parse(vm); } catch(e) {} }

    const speedSlider = document.getElementById('speedSlider');
    const speedVal = document.getElementById('speedVal');
    const volumeSlider = document.getElementById('volumeSlider');
    const volumeVal = document.getElementById('volumeVal');

    if (speedSlider) speedSlider.value = settings.speed;
    if (speedVal) speedVal.innerText = parseFloat(settings.speed).toFixed(1) + 'x';
    if (volumeSlider) volumeSlider.value = settings.volume || 1;
    if (volumeVal) volumeVal.innerText = Math.round((settings.volume || 1) * 100) + '%';

    syncDeckSpeedControls();
    initReader(c, true);
    if(p) {
        currentSegmentIndex = Math.max(0, Math.min(segments.length - 1, parseInt(p) || 0));
        setTimeout(() => {
            if(segments[currentSegmentIndex]) highlight(segments[currentSegmentIndex]);
        }, 400);
    }
}

// ==================== SAVE SLOTS ====================
const MAX_SLOTS = 10;

function saveToSlot() {
    const slots = getSaveSlots();
    const progress = currentSegmentIndex;
    const seg = segments[progress];
    const now = new Date();
    const slot = {
        id: Date.now(),
        timestamp: now.toLocaleString(),
        progress,
        total: segments.length,
        preview: seg ? seg.text.slice(0, 80) + '...' : 'Position ' + progress,
        voiceMapping: {...voiceMapping},
        settings: {...settings},
        spkrs: [...detectedSpkrs]
    };
    slots.unshift(slot);
    const trimmed = slots.slice(0, MAX_SLOTS);
    localStorage.setItem('feist_slots', JSON.stringify(trimmed));
    renderSaveSlots();
    showTTSStatus('💾 Saved slot ' + (trimmed.indexOf(slot)+1), 2000);
}

function getSaveSlots() {
    try { return JSON.parse(localStorage.getItem('feist_slots') || '[]'); }
    catch(e) { return []; }
}

function renderSaveSlots() {
    const container = document.getElementById('saveSlotsContainer');
    const slots = getSaveSlots();
    if(!container) return;
    container.innerHTML = '';
    if(!slots.length) {
        container.innerHTML = '<p style="color:#444;font-size:0.8rem;">No saves yet. Press + above to save your current position.</p>';
        return;
    }
    slots.forEach((slot, i) => {
        const pct = Math.round((slot.progress / (slot.total || 1)) * 100);
        const div = document.createElement('div');
        div.className = 'save-slot';
        div.innerHTML = `
            <div class="save-slot-info">
                <strong>Slot ${i+1} · ${slot.timestamp}</strong>
                <span>Seg ${slot.progress+1}/${slot.total} (${pct}%) — ${slot.preview}</span>
            </div>
            <div class="save-slot-actions">
                <button onclick="loadSlot(${slot.id})">▶ LOAD</button>
                <button onclick="deleteSlot(${slot.id})" style="color:#ff6b6b;">✕</button>
            </div>`;
        container.appendChild(div);
    });
}

function loadSlot(id) {
    const slots = getSaveSlots();
    const slot = slots.find(s => s.id === id);
    if(!slot) return;
    currentSegmentIndex = Math.max(0, Math.min(segments.length - 1, slot.progress));
    voiceMapping = {...(slot.voiceMapping || {})};
    if(slot.settings) settings = {...settings, ...slot.settings};
    if(slot.spkrs) detectedSpkrs = new Set(slot.spkrs);
    clearAudioCache();
    saveState();
    closeSavePanel();
    if(segments[currentSegmentIndex]) highlight(segments[currentSegmentIndex]);
    showTTSStatus('✅ Slot loaded — Seg ' + (currentSegmentIndex+1), 2000);
}

function deleteSlot(id) {
    const slots = getSaveSlots().filter(s => s.id !== id);
    localStorage.setItem('feist_slots', JSON.stringify(slots));
    renderSaveSlots();
}

function openSavePanel() {
    closeAllPanels();
    renderSaveSlots();
    const panel = document.getElementById('savePanel');
    if (panel) panel.style.right = '0';
}
function closeSavePanel() {
    const panel = document.getElementById('savePanel');
    if (panel) panel.style.right = '-460px';
}

// ==================== LOADING ====================
function loadFromPaste() {
    const pasteEl = document.getElementById('pasteArea');
    if (!pasteEl) return;
    const text = pasteEl.value.trim();
    if(!text) { alert('Paste some content first!'); return; }
    detectSpkrs(text);
    const parsed = parseTextWithSpkrs(text);
    const html = renderParsedSegments(parsed);
    initReader(html);
}

function handleFileSelect(input) {
    if (!input.files || !input.files[0]) return;
    currentStoryTitle = input.files[0].name.replace(/\.[^.]+$/, '') || 'Untitled';
    const r = new FileReader();
    r.onload = e => {
        const text = e.target.result;
        detectSpkrs(text);
        const parsed = parseTextWithSpkrs(text);
        const html = renderParsedSegments(parsed);
        initReader(html);
    };
    r.readAsText(input.files[0]);
}

async function parseAndLoadPDF(arrayBuffer) {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let txt = '';
    for(let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const tc = await page.getTextContent();
        txt += tc.items.map(it => it.str).join(' ') + '\n\n';
    }
    hideTTSStatus();
    const parsed = parseTextWithSpkrs(txt).flatMap(seg => {
        const words = seg.text.match(/\S+/g) || [];
        const chunks = [];
        for (let i = 0; i < words.length; i += 90) {
            chunks.push({ ...seg, text: words.slice(i, i + 90).join(' ') });
        }
        return chunks;
    });
    const html = renderParsedSegments(parsed);
    initReader(html);
}

async function handlePDFSelect(input) {
    if (!input.files || !input.files[0]) return;
    currentStoryTitle = input.files[0].name.replace(/\.[^.]+$/, '') || 'Untitled';
    showTTSStatus('⏳ Parsing PDF...', 0);
    try {
        const arrayBuffer = await input.files[0].arrayBuffer();
        await parseAndLoadPDF(arrayBuffer);
    } catch(e) {
        console.error('PDF error:', e);
        hideTTSStatus();
        alert('Error parsing PDF: ' + e.message);
    }
}

async function loadPDFFromUrl(url, label) {
    showTTSStatus('⏳ Fetching ' + (label || 'PDF') + '...', 0);
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const arrayBuffer = await res.arrayBuffer();
        showTTSStatus('⏳ Parsing PDF...', 0);
        await parseAndLoadPDF(arrayBuffer);
        const label_el = document.getElementById('inputPanelLabel');
        if (label_el && label) label_el.textContent = '📄 ' + label;
    } catch(e) {
        console.error('PDF fetch error:', e);
        hideTTSStatus();
        alert('Could not load "' + (label || url) + '": ' + e.message);
    }
}

// ==================== LIBRARY ====================
const LIBRARY_BASE = '../../../../data/reading-room/';
let libraryArticles = {};
let libraryManifestLoaded = false;
let libraryReady = null;          // Promise from loadLibrary()
let currentArticleId = null;
let currentBookId = null;         // set while a chapter of a book is open
let libraryLoadInProgress = false; // true while loadArticleIntoReader calls initReader

// Chapters of a book carry `book`, `bookTitle` and `chapter`. Until every
// chapter JSON has those fields, sotm-chNN ids fall back to this book.
const BOOK_FALLBACKS = [
    { re: /^sotm-ch(\d+)$/, book: 'smoke-on-the-mediterranean', bookTitle: 'Smoke on the Mediterranean' },
];
const TITLE_SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);

function titleCaseIfLower(s) {
    s = String(s || '').trim();
    if (!s || s !== s.toLowerCase()) return s;
    return s.split(/(\s+)/).map((w, i) => {
        if (/^\s+$/.test(w) || (i > 0 && TITLE_SMALL_WORDS.has(w))) return w;
        return w.charAt(0).toUpperCase() + w.slice(1);
    }).join('');
}

// Book info for an article, or null if it is not part of a book.
function bookInfoFor(a) {
    if (!a) return null;
    if (a.book) {
        const n = parseInt(a.chapter, 10);
        return { book: a.book, bookTitle: a.bookTitle || a.book, chapter: isNaN(n) ? null : n };
    }
    for (const f of BOOK_FALLBACKS) {
        const m = String(a.id || '').match(f.re);
        if (m) return { book: f.book, bookTitle: f.bookTitle, chapter: parseInt(m[1], 10) };
    }
    return null;
}

// "Chapter N: Name" for a chapter. Uses chapterTitle when present, then the
// first "# " heading of the content, then the stored title.
function chapterLabelFor(a) {
    const info = bookInfoFor(a);
    const n = info && info.chapter;
    let name = a.chapterTitle || '';
    if (!name) {
        const h1 = String(a.content || '').match(/^#[ \t]+(.+?)[ \t]*$/m);
        if (h1) {
            const m = h1[1].match(/^Chapter\s+\d+\s*[:.\u2014-]\s*(.+)$/i);
            name = m ? m[1] : h1[1];
        }
    }
    name = titleCaseIfLower(name || a.title || '');
    return n ? 'Chapter ' + n + ': ' + name : name;
}

function chaptersOfBook(bookId) {
    return Object.values(libraryArticles)
        .filter(a => { const b = bookInfoFor(a); return b && b.book === bookId; })
        .sort((x, y) => (bookInfoFor(x).chapter || 0) - (bookInfoFor(y).chapter || 0));
}

function fmtLibraryDate(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00Z');
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function loadLibrary() {
    if (!libraryReady) libraryReady = fetchLibrary();
    return libraryReady;
}

async function fetchLibrary() {
    const list = document.getElementById('libraryList');
    try {
        const manifestRes = await fetch(LIBRARY_BASE + 'manifest.json');
        if (!manifestRes.ok) throw new Error('HTTP ' + manifestRes.status);
        const ids = await manifestRes.json();
        const articles = (await Promise.all(ids.map(async (id) => {
            const r = await fetch(LIBRARY_BASE + 'articles/' + id + '.json');
            if (!r.ok) { console.warn('Library: skipping ' + id + ' (HTTP ' + r.status + ')'); return null; }
            return r.json();
        }))).filter(Boolean);
        articles.forEach(a => { libraryArticles[a.id] = a; });
        libraryManifestLoaded = true;
        renderLibrary(articles);
        if (currentBookId) populateChapters();
    } catch(e) {
        console.error('Library load error:', e);
        if (list) list.innerHTML = '<div class="library-loading">Could not load the library: ' + e.message + '</div>';
    }
}

function renderLibrary(articles) {
    const list = document.getElementById('libraryList');
    if (!list) return;
    if (!articles.length) { list.innerHTML = '<div class="library-loading">No articles yet.</div>'; return; }

    // One entry per book (its chapters in order), one per standalone article.
    const books = {};
    const entries = [];
    articles.forEach(a => {
        const info = bookInfoFor(a);
        if (!info) { entries.push({ kind: 'article', article: a, published: a.published || '' }); return; }
        if (!books[info.book]) {
            books[info.book] = { kind: 'book', id: info.book, title: info.bookTitle, chapters: [], published: '' };
            entries.push(books[info.book]);
        }
        const b = books[info.book];
        b.chapters.push(a);
        if ((a.published || '') > b.published) b.published = a.published || '';
    });
    entries.sort((x, y) => (y.published || '').localeCompare(x.published || ''));

    list.innerHTML = '';
    entries.forEach(entry => {
        if (entry.kind === 'article') {
            const a = entry.article;
            const btn = document.createElement('button');
            btn.className = 'library-item';
            btn.dataset.articleId = a.id;
            btn.innerHTML =
                '<div class="library-item-date">' + fmtLibraryDate(a.published) + '</div>' +
                '<div class="library-item-title">' + escapeLibraryHtml(a.title) + '</div>' +
                '<div class="library-item-excerpt">' + escapeLibraryHtml(a.excerpt || '') + '</div>';
            btn.onclick = () => loadArticleIntoReader(a.id, true);
            list.appendChild(btn);
            return;
        }
        entry.chapters.sort((x, y) => (bookInfoFor(x).chapter || 0) - (bookInfoFor(y).chapter || 0));
        const box = document.createElement('details');
        box.className = 'library-book';
        box.dataset.bookId = entry.id;
        if (entry.id === currentBookId) box.open = true;
        const sum = document.createElement('summary');
        sum.className = 'library-item library-book-head';
        sum.innerHTML =
            '<div class="library-item-date">Book · ' + entry.chapters.length + ' chapters</div>' +
            '<div class="library-item-title">' + escapeLibraryHtml(entry.title) + '</div>';
        box.appendChild(sum);
        const ol = document.createElement('ol');
        ol.className = 'library-chapters';
        entry.chapters.forEach(a => {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.className = 'library-chapter';
            btn.dataset.articleId = a.id;
            btn.textContent = chapterLabelFor(a);
            btn.onclick = () => loadArticleIntoReader(a.id, true);
            li.appendChild(btn);
            ol.appendChild(li);
        });
        box.appendChild(ol);
        list.appendChild(box);
    });
    markActiveLibraryItem();
}

function markActiveLibraryItem() {
    document.querySelectorAll('.library-item[data-article-id], .library-chapter').forEach(el => {
        el.classList.toggle('active', el.dataset.articleId === currentArticleId);
    });
}

function escapeLibraryHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Old links to the Chapter 22 drafts open the book chapter.
const LIBRARY_ARTICLE_ALIASES = { 'sotm0022-ps-ar': 'sotm-ch22', 'sotm0006-ps-ar': 'sotm-ch22' };

async function loadArticleIntoReader(id, pushState) {
    id = LIBRARY_ARTICLE_ALIASES[id] || id;
    closeAllPanels();
    let article = libraryArticles[id];
    if (!article) {
        showTTSStatus('⏳ Fetching article...', 0);
        try {
            const r = await fetch(LIBRARY_BASE + 'articles/' + id + '.json');
            if (!r.ok) throw new Error('HTTP ' + r.status);
            article = await r.json();
            libraryArticles[id] = article;
        } catch(e) {
            hideTTSStatus();
            showTTSStatus('That article is not in the library. Opening the library instead.', 4000);
            document.getElementById('libraryPanel')?.classList.add('open');
            return;
        }
        hideTTSStatus();
    }
    const prepared = prepareLibraryText(article.content || '');
    const text = prepared.text;
    const book = bookInfoFor(article);
    currentArticleId = id;
    currentBookId = book ? book.book : null;
    const displayTitle = book ? chapterLabelFor(article) : (article.title || '');
    currentStoryTitle = displayTitle || currentStoryTitle;
    // Each article carries the narrator accent for its place (Irish,
    // Arabic, Chinese, Hebrew...); fall back to the reader's default.
    if (article.voice) {
        if(settings.useBrowserTTS) { const m = browserVoiceFor(article.voice); if(m) voiceMapping.narrator = m.name; }
        else voiceMapping.narrator = article.voice;
        if (typeof renderVoiceMapping === 'function') renderVoiceMapping();
    }
    detectSpkrs(text);
    const parsed = parseTextWithSpkrs(text);
    const html = insertLibraryImages(renderParsedSegments(parsed), prepared.images);
    libraryLoadInProgress = true;
    try { initReader(html); } finally { libraryLoadInProgress = false; }
    const label_el = document.getElementById('inputPanelLabel');
    if (label_el) label_el.textContent = book ? book.bookTitle : (article.title || '');
    markActiveLibraryItem();
    if (book) {
        const box = document.querySelector('.library-book[data-book-id="' + book.book + '"]');
        if (box) box.open = true;
        if (!libraryManifestLoaded) loadLibrary();   // fills the chapter list when it arrives
    }
    if (pushState && history.pushState) {
        const url = new URL(window.location.href);
        url.searchParams.set('article', id);
        history.pushState({ articleId: id }, '', url);
    }
}

// Library articles are Markdown that may hold pictures (Markdown ![alt](src),
// <img>, or <figure>) and simple HTML tags. Pictures are pulled out before the
// speaker parser runs (it would read "[alt]" as a speaker tag), shown as
// figures that TTS skips, and leftover tags are dropped so they aren't read.
const LIBRARY_IMG_TOKEN = '\u2063IMG';
function resolveLibraryImageSrc(src) {
    src = String(src || '').trim();
    if (/^data:image\//i.test(src) || /^https?:\/\//i.test(src) || src.startsWith('/')) return src;
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return '';   // no javascript: etc.
    return '/articles/' + src.replace(/^\.\//, '');   // node paths are relative to /articles/
}
function prepareLibraryText(raw) {
    const images = [];
    const keep = (src, alt, caption) => {
        const url = resolveLibraryImageSrc(src);
        if (!url) return '\n\n';
        images.push({ src: url, alt: alt || '', caption: caption || '' });
        return '\n\n' + LIBRARY_IMG_TOKEN + (images.length - 1) + '\n\n';
    };
    const attr = (tag, name) => { const m = tag.match(new RegExp('\\b' + name + '\\s*=\\s*(["\'])([\\s\\S]*?)\\1', 'i')); return m ? m[2] : ''; };
    const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').trim();
    let text = String(raw || '');
    text = text.replace(/<figure\b[^>]*>([\s\S]*?)<\/figure>/gi, (all, inner) => {
        const img = inner.match(/<img\b[^>]*>/i);
        if (!img) return all;
        const cap = inner.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
        return keep(attr(img[0], 'src'), attr(img[0], 'alt'), cap ? strip(cap[1]) : '');
    });
    text = text.replace(/<img\b[^>]*>/gi, (tag) => keep(attr(tag, 'src'), attr(tag, 'alt'), ''));
    text = text.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (all, alt, src) => keep(src, alt, ''));
    text = text.replace(/<\/(p|h[1-6]|li|blockquote|div)>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n').replace(/<hr\b[^>]*>/gi, '\n\n');
    text = text.replace(/<\/?[a-z][a-z0-9]*\b[^>]*>/gi, '');
    text = text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
    // Editorial brackets inside a quotation ("[as the mutasallim of their town]")
    // are not speaker tags; the speaker parser would otherwise swallow them and
    // hand every later paragraph to a bogus "speaker". Only [SPKR: Name] stays a tag.
    text = text.replace(/\[(?!\s*(?:SPKR|SPEAKER)\s*:)([^\]\n]*)\]/gi, '($1)');
    // Markdown heading markers ("# ", "## ") are shown and spoken as plain text.
    text = text.replace(/^[ \t]*#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/gm, '$1');
    text = text.replace(/\n{3,}/g, '\n\n');
    return { text, images };
}
function insertLibraryImages(html, images) {
    if (!images || !images.length) return html;
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    wrap.querySelectorAll('p').forEach(p => {
        const m = (p.textContent || '').trim().match(new RegExp('^' + LIBRARY_IMG_TOKEN + '(\\d+)$'));
        if (!m || !images[+m[1]]) return;
        const info = images[+m[1]];
        const fig = document.createElement('figure');
        fig.className = 'library-figure';
        fig.style.cssText = 'margin:1.5rem 0;text-align:center';
        const img = document.createElement('img');
        img.src = info.src; img.alt = info.alt; img.loading = 'lazy';
        img.style.cssText = 'max-width:100%;height:auto;display:block;margin:0 auto;border-radius:4px';
        fig.appendChild(img);
        if (info.caption || info.alt) {
            const cap = document.createElement('figcaption');
            cap.textContent = info.caption || info.alt;
            cap.style.cssText = 'font-size:.85em;opacity:.7;margin-top:.4rem';
            fig.appendChild(cap);
        }
        p.replaceWith(fig);
    });
    return wrap.innerHTML;
}

function toggleLibrary() { document.getElementById('libraryPanel')?.classList.toggle('open'); }

function initReader(html, isResume=false) {
    if(!html) return;
    if (!libraryLoadInProgress) { currentArticleId = null; currentBookId = null; markActiveLibraryItem(); }
    stopPlayback();
    clearAudioCache();
    const storyEl = document.getElementById('storyContainer');
    if (storyEl) storyEl.innerHTML = html;
    processContent();
    populateChapters();
    if(!isResume) {
        if(voices.length > 0) autoAssignVoices();
        currentSegmentIndex = 0;
    }
    renderVoiceMapping();
    saveState();
    collapseInputPanel();
    if (window.LeatherSkin) window.LeatherSkin.refresh();
}

function processContent() {
    segments = [];
    detectedSpkrs = new Set(['narrator']);
    document.querySelectorAll('#storyContainer p').forEach((p, i) => {
        const txt = p.getAttribute('data-text') || p.innerText.trim();
        if(!txt) return;
        const spkr = p.dataset.spkr || 'narrator';
        detectedSpkrs.add(spkr);
        const ch = p.closest('article')?.dataset.chapter || '1';
        const index = segments.length;
        segments.push({ index, element: p, text: txt, chapter: ch, spkr });
        p.onclick = () => { stopPlayback(); currentSegmentIndex = index; play(); };
    });
}

// Previous / next chapter of the open book.
function goToAdjacentChapter(dir) {
    if (!currentBookId) return;
    const list = chaptersOfBook(currentBookId);
    const i = list.findIndex(a => a.id === currentArticleId);
    const next = list[i + dir];
    if (i !== -1 && next) loadArticleIntoReader(next.id, true);
}

function updateChapterNavButtons(list) {
    const prev = document.getElementById('prevChapterBtn');
    const next = document.getElementById('nextChapterBtn');
    const i = list ? list.findIndex(a => a.id === currentArticleId) : -1;
    [[prev, i > 0], [next, i !== -1 && i < (list || []).length - 1]].forEach(([btn, ok]) => {
        if (!btn) return;
        btn.hidden = !list;
        btn.disabled = !ok;
    });
}

function populateChapters() {
    const sel = document.getElementById('chapterSelect');
    if (!sel) return;
    if (currentBookId) {
        const list = chaptersOfBook(currentBookId);
        if (!list.some(a => a.id === currentArticleId) && libraryArticles[currentArticleId]) list.push(libraryArticles[currentArticleId]);
        sel.innerHTML = '';
        list.forEach(a => {
            const option = document.createElement('option');
            option.value = 'article:' + a.id;
            option.textContent = chapterLabelFor(a);
            if (a.id === currentArticleId) option.selected = true;
            sel.appendChild(option);
        });
        updateChapterNavButtons(list);
        return;
    }
    updateChapterNavButtons(null);
    sel.innerHTML = '<option value="">— Chapter —</option>';
    const seen = new Set();
    segments.forEach((seg, idx) => {
        if(!seen.has(seg.chapter)) {
            seen.add(seg.chapter);
            const firstIdx = segments.findIndex(s => s.chapter === seg.chapter);
            const art = document.querySelector(`article[data-chapter="${seg.chapter}"] h2`);
            const title = art ? art.innerText : `Chapter ${seg.chapter}`;
            const option = document.createElement('option');
            option.value = firstIdx;
            option.textContent = title;
            sel.appendChild(option);
        }
    });
}

function closeAllPanels() {
    document.getElementById('settingsPanel')?.classList.remove('open');
    const savePanel = document.getElementById('savePanel');
    if (savePanel) savePanel.style.right = '-460px';
}

function togglePanel() {
    const panel = document.getElementById('settingsPanel');
    if (!panel) return;
    const wasOpen = panel.classList.contains('open');
    closeAllPanels();
    if(!wasOpen) panel.classList.add('open');
}

const EMPTY_STATE_HTML = `
<div class="intake-launchpad" id="intakeLaunchpad">
    <h2>Welcome to the Reading Room</h2>
    <p class="launchpad-sub">Multi-voice neural text-to-speech engine</p>
    <div class="launchpad-grid">
        <button class="launch-card" onclick="toggleLibrary()">
            <span class="icon">📚</span>
            <strong>Article Library</strong>
            <p>Browse curated FeistTech essays</p>
        </button>
        <button class="launch-card" onclick="toggleInputPanel()">
            <span class="icon">📄</span>
            <strong>Paste / Script</strong>
            <p>Type or paste text tagged with [Name] or [SPKR: Name]</p>
        </button>
        <button class="launch-card" onclick="toggleInputPanel()">
            <span class="icon">📕</span>
            <strong>Upload Doc</strong>
            <p>PDF or TXT, parsed right in your browser</p>
        </button>
    </div>
    <div id="resumeBanner">
        <div class="resume-info">
            <strong>SESSION RESTORED</strong>
            <span id="resumeDetail">Continue where you left off?</span>
        </div>
        <button class="btn" style="background:#00ff41;color:#000;border:none;flex-shrink:0;" onclick="resumeSession()">RESUME ▶</button>
    </div>
</div>`;

function startNewStory() {
    if(!confirm('Start a new story? Your current position is saved and can be resumed later from the Load panel.')) return;
    saveState();
    stopPlayback();
    clearAudioCache();
    segments = [];
    currentSegmentIndex = 0;
    detectedSpkrs = new Set(['narrator']);
    const storyEl = document.getElementById('storyContainer');
    if (storyEl) storyEl.innerHTML = EMPTY_STATE_HTML;
    localStorage.removeItem('feist_content');
    populateChapters();
    renderVoiceMapping();
    const banner = document.getElementById('resumeBanner');
    if (banner) banner.classList.add('visible');
    expandInputPanel();
}

function toggleInputPanel() { document.getElementById('inputPanel')?.classList.toggle('open'); }
function expandInputPanel() {}
function collapseInputPanel() {
    document.getElementById('inputPanel')?.classList.remove('open');
    const label = document.getElementById('inputPanelLabel');
    if(label) label.innerText = `✎ EDIT TEXT — ${segments.length} segments, ${new Set(segments.map(s=>s.chapter)).size} chapter(s)`;
}

function toggleHelp() { document.getElementById('helpPanel')?.classList.toggle('open'); }
function expandHelp() { document.getElementById('helpPanel')?.classList.add('open'); }

function saveToDisk() {
    const ts = new Date().toISOString().slice(0,16).replace(/[:T]/g,'-');
    const fn = `FeistTech_${ts}.html`;
    const blob = new Blob([document.documentElement.outerHTML], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fn; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showTTSStatus('💾 ' + fn, 2500);
}

// ==================== RSVP ====================
let rsvpQueue = [];
let rsvpPos = 0;
let rsvpWpm = 300;
let rsvpPlaying = false;
let rsvpTimer = null;

function rsvpBuildQueueFrom(startSegIdx) {
    rsvpQueue = [];
    for(let i = Math.max(0, startSegIdx); i < segments.length; i++) {
        const words = segments[i].text.split(/\s+/).filter(Boolean);
        words.forEach(word => rsvpQueue.push({ word, segIdx: i }));
    }
}

function openRsvp() {
    if(segments.length === 0) { showTTSStatus('⚠️ Load a story first', 2000); return; }
    rsvpBuildQueueFrom(currentSegmentIndex);
    rsvpPos = 0;
    const overlay = document.getElementById('rsvpOverlay');
    if (overlay) overlay.classList.add('open');
    rsvpShowWord();
    rsvpPlaying = !!isPlaying;
    const playBtn = document.getElementById('rsvpPlayBtn');
    if (playBtn) playBtn.innerText = rsvpPlaying ? '⏸ PAUSE RSVP' : '▶ START';
    if (rsvpPlaying && !settings.useBrowserTTS && audioPlayer && !audioPlayer.paused) {
        rsvpAudioSyncActive = true;
        rsvpAudioSyncTick();
    }
}

function closeRsvp() {
    rsvpPause();
    const overlay = document.getElementById('rsvpOverlay');
    if (overlay) overlay.classList.remove('open');
}

function rsvpToggle() {
    if(rsvpPlaying) rsvpPause(); else rsvpPlay();
}

function rsvpPlay() {
    if(rsvpQueue.length === 0) return;
    if(rsvpPos >= rsvpQueue.length) rsvpPos = 0;
    rsvpPlaying = true;
    const playBtn = document.getElementById('rsvpPlayBtn');
    if (playBtn) playBtn.innerText = '⏸ PAUSE RSVP';
    if (isPlaying && !settings.useBrowserTTS && audioPlayer && !audioPlayer.paused) {
        rsvpAudioSyncActive = true; rsvpAudioSyncTick(); return;
    }
    if (isPlaying && settings.useBrowserTTS) { rsvpAudioSyncActive = false; return; }
    rsvpAudioSyncActive = false; rsvpTick();
}
function rsvpPause() {
    rsvpPlaying = false; rsvpAudioSyncActive = false;
    if(rsvpTimer) { clearTimeout(rsvpTimer); rsvpTimer = null; }
    const btn = document.getElementById('rsvpPlayBtn'); if(btn) btn.innerText = '▶ START';
}
let rsvpAudioSyncActive = false;
function rsvpFirstIndexForSegment(segIdx) { return rsvpQueue.findIndex(entry => entry.segIdx === segIdx); }
function rsvpAudioSyncTick() {
    if (!rsvpAudioSyncActive || !rsvpPlaying || settings.useBrowserTTS) return;
    if (!audioPlayer || audioPlayer.paused || !Number.isFinite(audioPlayer.duration) || audioPlayer.duration <= 0) {
        requestAnimationFrame(rsvpAudioSyncTick); return;
    }
    const first = rsvpFirstIndexForSegment(currentSegmentIndex); if (first < 0) return;
    let count = 0; for (let i=first;i<rsvpQueue.length && rsvpQueue[i].segIdx===currentSegmentIndex;i++) count++;
    if (!count) return;
    const progress=Math.max(0,Math.min(.999999,audioPlayer.currentTime/audioPlayer.duration));
    const target=first+Math.min(count-1,Math.floor(progress*count));
    if(target!==rsvpPos){rsvpPos=target;rsvpShowWord();}
    requestAnimationFrame(rsvpAudioSyncTick);
}
function rsvpSyncBrowserBoundary(segIdx,charIndex) {
    if(!rsvpPlaying || !settings.useBrowserTTS) return;
    const first=rsvpFirstIndexForSegment(segIdx); if(first<0)return;
    const text=String(segments[segIdx]?.text||'');
    const upto=text.slice(0,Math.max(0,charIndex));
    const wordOffset=upto.trim()?upto.trim().split(/\s+/).length:0;
    let count=0; for(let i=first;i<rsvpQueue.length&&rsvpQueue[i].segIdx===segIdx;i++)count++;
    rsvpPos=first+Math.min(Math.max(0,count-1),wordOffset); rsvpShowWord();
}
function rsvpTick() {
    if(!rsvpPlaying)return;
    if(rsvpPos>=rsvpQueue.length){rsvpPause();return;}
    rsvpShowWord(); rsvpPos++;
    rsvpTimer=setTimeout(rsvpTick,60000/rsvpWpm);
}

function rsvpShowWord() {
    const entry = rsvpQueue[rsvpPos];
    if(!entry) return;
    const seg = segments[entry.segIdx];
    const stage = document.getElementById('rsvpStage');
    const tag = document.getElementById('rsvpSpeakerTag');
    const bar = document.getElementById('rsvpProgressBar');

    if (stage) stage.innerText = entry.word;
    if (tag) tag.innerText = (seg?.spkr || 'narrator').toUpperCase();
    if (bar) bar.style.width = (rsvpPos / rsvpQueue.length * 100) + '%';
}

function rsvpSkip(n) {
    rsvpPos = Math.max(0, Math.min(rsvpQueue.length - 1, rsvpPos + n));
    rsvpShowWord();
}

function rsvpUpdateWpm(v) {
    rsvpWpm = parseInt(v);
    const disp = document.getElementById('rsvpWpmDisplay');
    if (disp) disp.innerText = rsvpWpm;
}

// The deck's speaker chip calls openVoicePicker(); motion-comic.js (which defined it) is not loaded here.
function openVoicePicker(spkr) { openReaderVoicePicker(spkr || 'narrator'); }
