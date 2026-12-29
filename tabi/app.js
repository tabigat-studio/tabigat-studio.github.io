"use strict";
const $ = (id) => document.getElementById(id);
let mode = "login";
let conversationId = null;
let me = null;

// Голоса Tabi: совершенно новый собственный синтезатор речи в браузере на Web Audio
// (русские фонемы, форманты, ритм и интонация) и, по выбору, голос устройства.
// Собственный голос звучит как робот: это не клонирование и не нейросеть.
const voiceSupported = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const ownVoiceSupported = Boolean(window.AudioContext || window.webkitAudioContext);
let voiceEngine = "own"; // own — наш синтезатор, device — голос устройства
let autoVoice = false;
let selectedVoiceKey = "";
let voiceRate = 1;
let voicePreset = "tabi";
const VOICE_PRESETS = {
  // f0 — высота нашего синтезатора в герцах, formant — размер «голосового тракта»,
  // bright — яркость, energy — бодрость интонации. pitch/prefer нужны голосу устройства.
  malik: { label: "Малик молодой", f0: 142, formant: 1.03, bright: 1.02, energy: 1.08, breath: 0.05, vibrato: 0.012, warmth: 5200, pitch: 1.12, rate: 1.02, prefer: ["yuri","pavel","dmitry","dmitri","male","муж"], phrase: "Привет, Даниэль! Это наш собственный голос «Малик молодой»: молодой, бодрый и командный." },
  tabi: { label: "Таби дружелюбный", f0: 168, formant: 1.1, bright: 1.05, energy: 1.0, breath: 0.07, vibrato: 0.016, warmth: 5600, pitch: 1.18, rate: 0.98, prefer: ["milena","katya","anna","elena","female","жен"], phrase: "Привет! Я Tabi, дружелюбный помощник Tabigat Studio. Так звучит мой совершенно новый собственный голос." },
  daniel: { label: "Даниэль руководитель", f0: 110, formant: 0.94, bright: 0.92, energy: 0.85, breath: 0.04, vibrato: 0.008, warmth: 4400, pitch: 0.88, rate: 0.94, prefer: ["yuri","pavel","dmitry","dmitri","male","муж"], phrase: "Говорит наш собственный голос «Даниэль руководитель»: спокойно, уверенно и по делу." },
  custom: { label: "Свой вручную", f0: 138, formant: 1, bright: 1, energy: 1, breath: 0.05, vibrato: 0.012, warmth: 5000, pitch: 1, rate: 1, prefer: [], phrase: "Привет! Это ручной выбор голоса." },
};
try {
  autoVoice = localStorage.getItem("tabi-auto-voice") === "1";
  selectedVoiceKey = localStorage.getItem("tabi-voice") || "";
  const savedRate = Number(localStorage.getItem("tabi-voice-rate"));
  if ([0.8, 0.9, 0.94, 0.98, 1, 1.02, 1.1, 1.25].includes(savedRate)) voiceRate = savedRate;
  const savedPreset = localStorage.getItem("tabi-voice-preset");
  if (savedPreset && VOICE_PRESETS[savedPreset]) voicePreset = savedPreset;
  const savedEngine = localStorage.getItem("tabi-voice-engine");
  if (savedEngine === "own" || savedEngine === "device") voiceEngine = savedEngine;
} catch { /* localStorage может быть недоступен */ }
let speakingToken = 0;
let activeSpeakButton = null;

function voiceKey(voice) {
  return voice ? `${voice.voiceURI || voice.name}|${voice.lang || ""}` : "";
}
function availableVoices() {
  if (!voiceSupported) return [];
  const seen = new Set();
  const voices = window.speechSynthesis.getVoices().filter((voice) => {
    const key = voiceKey(voice);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Русские голоса первыми, затем голос устройства по умолчанию и остальные по имени.
  return voices.sort((a, b) => {
    const aRu = (a.lang || "").toLowerCase().startsWith("ru") ? 0 : 1;
    const bRu = (b.lang || "").toLowerCase().startsWith("ru") ? 0 : 1;
    if (aRu !== bRu) return aRu - bRu;
    if (Boolean(a.default) !== Boolean(b.default)) return a.default ? -1 : 1;
    return String(a.name).localeCompare(String(b.name), "ru");
  });
}
function selectedVoice() {
  const voices = availableVoices();
  const preset = VOICE_PRESETS[voicePreset];
  if (preset && voicePreset !== "custom") {
    const russian = voices.filter((voice) => (voice.lang || "").toLowerCase().startsWith("ru"));
    const preferred = russian.find((voice) => preset.prefer.some((word) => String(voice.name).toLowerCase().includes(word)));
    if (preferred) return preferred;
    if (russian.length) return russian[0];
  }
  return voices.find((voice) => voiceKey(voice) === selectedVoiceKey)
    || voices.find((voice) => (voice.lang || "").toLowerCase() === "ru-ru")
    || voices.find((voice) => (voice.lang || "").toLowerCase().startsWith("ru"))
    || voices.find((voice) => voice.default)
    || voices[0]
    || null;
}
function friendlyVoiceName(voice) {
  const cleanName = String(voice.name || "Голос устройства")
    .replace(/^Microsoft\s+/i, "")
    .replace(/\s*-\s*(Russian|Русский).*$/i, "")
    .trim();
  let language = voice.lang || "";
  try {
    const names = new Intl.DisplayNames(["ru"], { type: "language" });
    language = names.of((voice.lang || "").split("-")[0]) || language;
    language = language.charAt(0).toUpperCase() + language.slice(1);
  } catch { /* покажем код языка как есть */ }
  const marks = [];
  if ((voice.lang || "").toLowerCase().startsWith("ru")) marks.push("русский");
  if (voice.default) marks.push("по умолчанию");
  const details = [language, ...marks].filter(Boolean).join(" · ");
  return details ? `${cleanName} — ${details}` : cleanName;
}
function renderVoiceSettings() {
  const select = $("voice-select");
  const engineSelect = $("voice-engine");
  const presetSelect = $("voice-preset");
  const rateSelect = $("voice-rate");
  const preview = $("voice-preview");
  const hint = $("voice-hint");
  if (!select || !rateSelect || !preview || !hint) return;
  rateSelect.value = String(voiceRate);
  if (presetSelect) presetSelect.value = voicePreset;
  if (engineSelect) engineSelect.value = voiceEngine;
  if (voiceEngine === "own") {
    // Наш синтезатор не зависит от голосов устройства.
    select.innerHTML = "";
    const option = document.createElement("option");
    option.textContent = "Не нужен: говорит наш синтезатор";
    select.appendChild(option);
    select.disabled = true;
    rateSelect.disabled = false;
    preview.disabled = !ownVoiceSupported;
    const presetLabel = VOICE_PRESETS[voicePreset]?.label || "Таби дружелюбный";
    hint.textContent = ownVoiceSupported
      ? `Сейчас говорит совершенно новый собственный голос Tabi: «${presetLabel}». Он собирается прямо в браузере из русских фонем и формант на Web Audio, без голоса устройства. Мы научили его звучать естественнее: плавные переходы, интонация, ритм и лёгкое дыхание. Честно: это всё равно синтезатор, не клонирование и не нейросеть, качество ниже настоящего голоса.`
      : "Этот браузер не умеет Web Audio, наш синтезатор недоступен. Выбери голос устройства.";
    return;
  }
  if (!voiceSupported) {
    select.innerHTML = "";
    const option = document.createElement("option");
    option.textContent = "Голоса недоступны";
    select.appendChild(option);
    select.disabled = true;
    rateSelect.disabled = true;
    preview.disabled = true;
    hint.textContent = "Этот браузер не умеет озвучивать текст. Открой Tabi в Safari, Chrome или Edge.";
    return;
  }
  const voices = availableVoices();
  select.innerHTML = "";
  if (!voices.length) {
    const option = document.createElement("option");
    option.textContent = "Голоса ещё загружаются…";
    select.appendChild(option);
    select.disabled = true;
    preview.disabled = true;
    hint.textContent = "Список голосов устройства пока пустой. Подожди несколько секунд, обнови страницу или выбери выше наш собственный голос Tabi — ему список не нужен.";
    return;
  }
  select.disabled = false;
  preview.disabled = false;
  for (const voice of voices) {
    const option = document.createElement("option");
    option.value = voiceKey(voice);
    option.textContent = friendlyVoiceName(voice);
    select.appendChild(option);
  }
  const current = selectedVoice();
  if (current) select.value = voiceKey(current);
  const russianCount = voices.filter((voice) => (voice.lang || "").toLowerCase().startsWith("ru")).length;
  const presetLabel = VOICE_PRESETS[voicePreset]?.label || "Таби дружелюбный";
  hint.textContent = (russianCount
    ? `Наш голос: «${presetLabel}». Русских голосов на этом устройстве: ${russianCount}, выбор сохраняется в этом браузере. `
    : `Наш голос: «${presetLabel}», но русского голоса на устройстве не нашлось. На iPhone его можно добавить в Настройки → Универсальный доступ → Устный контент → Голоса. `)
    + "Сейчас выбран голос устройства с нашими настройками высоты и скорости. Совершенно новый собственный голос Tabi включается выше, в поле «Какой голос».";
}
if (voiceSupported && window.speechSynthesis.addEventListener) {
  // Голоса на многих устройствах появляются не сразу, а чуть позже загрузки.
  window.speechSynthesis.addEventListener("voiceschanged", renderVoiceSettings);
}
function textForSpeech(text) {
  // Блоки кода вслух не читаем: заменяем короткой фразой.
  return String(text)
    .replace(/```[\w+-]*\n?[\s\S]*?```/g, " Код показан на экране. ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/https?:\/\/\S+/g, " ссылка ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/[*_~>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function speechChunks(text) {
  // Длинные ответы режем на короткие фразы: так надёжнее на iPhone и в Chrome.
  const sentences = text.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [text];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (part.length > 180) {
      if (current) { chunks.push(current); current = ""; }
      let piece = "";
      for (const word of part.split(" ")) {
        if ((piece + " " + word).trim().length > 180 && piece) { chunks.push(piece); piece = word; }
        else piece = (piece + " " + word).trim();
      }
      if (piece) chunks.push(piece);
    } else if ((current + " " + part).trim().length > 180 && current) {
      chunks.push(current);
      current = part;
    } else {
      current = (current + " " + part).trim();
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
// ===== Собственный синтезатор речи Tabi на Web Audio =====
// Совершенно новый голос, а не голос устройства: текст превращается в русские
// фонемы, а звук собирается из источника голоса (пила на высоте f0) и формантных
// фильтров, как в настоящем голосовом тракте. Плавные переходы между звуками,
// редукция безударных гласных, дыхание, лёгкое вибрато и естественная интонация.
// Честно: это синтезатор,
// это не клонирование и не нейросеть, качество ниже голоса устройства.
let ownCtx = null;
let ownMaster = null;
let ownSpeaking = false;
let ownNoiseBuffer = null;

const OWN_VOWELS = {
  // Форманты русских гласных F1/F2/F3 в герцах.
  "а": [730, 1090, 2440], "о": [570, 840, 2410], "у": [300, 940, 2240],
  "э": [530, 1840, 2480], "и": [270, 2290, 3010], "ы": [350, 1400, 2500],
};
const OWN_FRICATIVES = { // центр шума и сила
  "с": [6000, 0.34], "з": [5000, 0.24], "ш": [3200, 0.38], "ж": [2800, 0.28],
  "щ": [4200, 0.36], "ф": [5000, 0.28], "в": [4200, 0.17], "х": [1700, 0.28],
};
const OWN_STOPS = { "п": 0, "б": 1, "т": 0, "д": 1, "к": 0, "г": 1 }; // 1 — звонкий

function ownNumberWords(text) {
  const ones = ["ноль","один","два","три","четыре","пять","шесть","семь","восемь","девять"];
  const teens = ["десять","одиннадцать","двенадцать","тринадцать","четырнадцать","пятнадцать","шестнадцать","семнадцать","восемнадцать","девятнадцать"];
  const tens = ["","","двадцать","тридцать","сорок","пятьдесят","шестьдесят","семьдесят","восемьдесят","девяносто"];
  const hundreds = ["","сто","двести","триста","четыреста","пятьсот","шестьсот","семьсот","восемьсот","девятьсот"];
  return text.replace(/\d+/g, (raw) => {
    let n = Number(raw);
    if (!Number.isFinite(n) || n > 999999) return " число ";
    if (n === 0) return " ноль ";
    const parts = [];
    if (n >= 1000) { parts.push("тысяча"); n %= 1000; }
    if (n >= 100) { parts.push(hundreds[Math.floor(n / 100)]); n %= 100; }
    if (n >= 20) { parts.push(tens[Math.floor(n / 10)]); n %= 10; }
    if (n >= 10) parts.push(teens[n - 10]);
    else if (n > 0) parts.push(ones[n]);
    return " " + parts.join(" ") + " ";
  });
}
function ownNormalize(text) {
  let t = " " + String(text).toLowerCase().replace(/ё/g, "е") + " ";
  const names = [
    [/tabigat/g, "табигат"], [/tabi/g, "таби"], [/studio/g, "студио"],
    [/mystery/g, "мистери"], [/world/g, "ворлд"], [/chatgpt/g, "чат джи пи ти"],
    [/github/g, "гитхаб"], [/cloudflare/g, "клаудфлэр"], [/worker/g, "воркер"],
    [/youtube/g, "ютуб"], [/google/g, "гугл"], [/iphone/g, "айфон"],
  ];
  for (const [re, word] of names) t = t.replace(re, word);
  const latin = {a:"а",b:"б",c:"к",d:"д",e:"е",f:"ф",g:"г",h:"х",i:"и",j:"дж",k:"к",l:"л",m:"м",n:"н",o:"о",p:"п",q:"к",r:"р",s:"с",t:"т",u:"у",v:"в",w:"в",x:"кс",y:"й",z:"з"};
  t = t.replace(/[a-z]/g, (ch) => latin[ch] || " ");
  t = ownNumberWords(t);
  t = t.replace(/%/g, " процентов ").replace(/\+/g, " плюс ").replace(/=/g, " равно ");
  return t.replace(/[^а-я0-9\s.,!?…:;—-]/g, " ");
}
// Текст -> фонемы: {type:"vowel"|"fric"|"stop"|"nasal"|"liquid"|"glide"|"pause", ch, dur, soft}
function ownPhonemes(text) {
  const out = [];
  const words = ownNormalize(text).split(/(\s+|[.,!?…:;—-]+)/);
  for (const token of words) {
    if (!token) continue;
    if (/^\s+$/.test(token)) { out.push({ type: "pause", dur: 0.055 }); continue; }
    if (/^[.,!?…:;—-]+$/.test(token)) {
      const strong = /[.!?…]/.test(token);
      out.push({ type: "pause", dur: strong ? 0.34 : 0.19, sentence: strong, question: token.includes("?"), exclaim: token.includes("!") });
      continue;
    }
    const word = token;
    const vowelCount = (word.match(/[аеиоуыэюя]/g) || []).length;
    let vowelIndex = 0;
    // Ударения частых слов знаем точно, остальные — предпоследний слог.
    const OWN_STRESS = { "привет":1,"даниэль":2,"таби":0,"табигат":2,"студио":0,"спасибо":1,"пожалуйста":1,"хорошо":2,"сегодня":1,"завтра":0,"вчера":1,"работа":1,"проект":1,"игра":1,"голос":0,"музыка":0,"видео":0,"картинка":1,"сайт":0,"помощник":1,"дружелюбный":2,"молодой":2,"руководитель":3,"собственный":0,"настоящий":1,"естественнее":1,"компьютер":1,"программирование":3,"здравствуйте":0,"конечно":1,"понятно":1,"готово":1,"давай":1,"сделаем":0,"проверить":1,"обновить":2,"страница":0,"настройки":1,"послушать":1 };
    const stressAt = OWN_STRESS[word] ?? Math.max(0, vowelCount - 2);
    for (let i = 0; i < word.length; i += 1) {
      const ch = word[i];
      const prev = word[i - 1] || "";
      if (ch === "ь" || ch === "ъ") {
        if (out.length && ch === "ь") out[out.length - 1].soft = true;
        if (ch === "ъ") out.push({ type: "pause", dur: 0.04 });
        continue;
      }
      if ("еюя".includes(ch)) {
        const base = { "е": "э", "ю": "у", "я": "а" }[ch];
        const afterConsonant = prev && !"аеиоуыэюяьъ ".includes(prev);
        if (afterConsonant) { if (out.length) out[out.length - 1].soft = true; }
        else out.push({ type: "glide", ch: "й", dur: 0.05 });
        out.push({ type: "vowel", ch: base, dur: 0.1, soft: afterConsonant, stress: vowelIndex === stressAt });
        vowelIndex += 1;
        continue;
      }
      if (OWN_VOWELS[ch]) {
        out.push({ type: "vowel", ch, dur: 0.1, stress: vowelIndex === stressAt });
        vowelIndex += 1;
        continue;
      }
      if (ch === "й") { out.push({ type: "glide", ch, dur: 0.06 }); continue; }
      if (ch === "м" || ch === "н") { out.push({ type: "nasal", ch, dur: 0.075 }); continue; }
      if (ch === "л" || ch === "р") { out.push({ type: "liquid", ch, dur: ch === "р" ? 0.09 : 0.075 }); continue; }
      if (ch === "ц") { out.push({ type: "stop", ch: "т", dur: 0.07 }); out.push({ type: "fric", ch: "с", dur: 0.09 }); continue; }
      if (ch === "ч") { out.push({ type: "stop", ch: "т", dur: 0.06, soft: true }); out.push({ type: "fric", ch: "ш", dur: 0.1, soft: true }); continue; }
      if (OWN_FRICATIVES[ch]) { out.push({ type: "fric", ch, dur: ch === "щ" ? 0.125 : 0.092 }); continue; }
      if (ch in OWN_STOPS) { out.push({ type: "stop", ch, dur: 0.075 }); continue; }
    }
    out.push({ type: "pause", dur: 0.035 });
  }
  return out;
}
function ownEnsureContext() {
  if (!ownVoiceSupported) return null;
  if (!ownCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ownCtx = new AC();
    const len = ownCtx.sampleRate;
    ownNoiseBuffer = ownCtx.createBuffer(1, len, ownCtx.sampleRate);
    const data = ownNoiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  }
  if (ownCtx.state === "suspended") ownCtx.resume().catch(() => {});
  return ownCtx;
}
function ownStopNodes() {
  if (ownMaster) {
    try { ownMaster.gain.cancelScheduledValues(ownCtx.currentTime); ownMaster.disconnect(); } catch { /* уже отключён */ }
    ownMaster = null;
  }
  ownSpeaking = false;
}
// Одна фраза нашим синтезатором. Возвращает длительность в секундах.
function ownSpeakChunk(text, preset, rate) {
  const ctx = ownEnsureContext();
  if (!ctx) return 0;
  const phonemes = ownPhonemes(text);
  if (!phonemes.length) return 0;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const warmth = ctx.createBiquadFilter(); warmth.type = "lowpass";
  warmth.frequency.value = preset.warmth || 5000; warmth.Q.value = 0.4;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 3;
  comp.attack.value = 0.008; comp.release.value = 0.18;
  master.connect(warmth); warmth.connect(comp); comp.connect(ctx.destination);
  ownMaster = master;
  const speed = Math.max(0.6, Math.min(1.6, rate || 1));
  const question = /\?\s*$/.test(text.trim());
  const exclaim = /!\s*$/.test(text.trim());
  const totalVowels = phonemes.filter((p) => p.type === "vowel").length || 1;
  let vowelsSeen = 0;
  let t = ctx.currentTime + 0.06;
  const startAt = t;
  let prevFormants = null;
  const noiseAt = (when, dur, freq, gainValue, q = 1.1) => {
    const src = ctx.createBufferSource(); src.buffer = ownNoiseBuffer; src.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq; filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gainValue, when + Math.min(0.045, dur / 2));
    g.gain.setValueAtTime(gainValue, Math.max(when, when + dur - 0.03));
    g.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(when); src.stop(when + dur + 0.02);
  };
  // Тихий вдох перед длинной фразой, как у живого человека.
  if (text.trim().length > 45) { noiseAt(t, 0.16, 1400, 0.035, 0.45); t += 0.14; }
  const voicedAt = (when, dur, f0, formants, gainValue, trill = false) => {
    const osc = ctx.createOscillator(); osc.type = "sawtooth";
    // Плавный вход высоты без скачков между звуками.
    osc.frequency.setValueAtTime(f0 * 0.985, when);
    osc.frequency.exponentialRampToValueAtTime(f0, when + Math.min(0.07, dur * 0.6));
    osc.frequency.exponentialRampToValueAtTime(Math.max(50, f0 * 0.97), when + dur);
    // Лёгкое вибрато, как у живого голоса: нарастает к концу звука.
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(0, when);
    vibGain.gain.linearRampToValueAtTime(f0 * (preset.vibrato || 0.012), when + dur);
    vib.connect(vibGain); vibGain.connect(osc.frequency);
    vib.start(when); vib.stop(when + dur + 0.03);
    const srcGain = ctx.createGain(); srcGain.gain.value = 1;
    // Тёплый нижний тон и лёгкое дыхание поверх голоса.
    const sub = ctx.createOscillator(); sub.type = "sine"; sub.frequency.value = f0;
    const subGain = ctx.createGain(); subGain.gain.value = 0.18;
    sub.connect(subGain); subGain.connect(master);
    sub.start(when); sub.stop(when + dur + 0.03);
    if ((preset.breath || 0) > 0) noiseAt(when, dur, 2600, gainValue * preset.breath, 0.5);
    if (trill) { // «р»: прерывание голоса языком, около 24 раз в секунду
      const lfo = ctx.createOscillator(); lfo.frequency.value = 24;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.45;
      const offset = ctx.createConstantSource(); offset.offset.value = 0.55;
      lfo.connect(lfoGain); lfoGain.connect(srcGain.gain); offset.connect(srcGain.gain);
      lfo.start(when); lfo.stop(when + dur + 0.02);
      offset.start(when); offset.stop(when + dur + 0.02);
    }
    osc.connect(srcGain);
    const gains = [1, 0.55, 0.28];
    formants.forEach((freq, idx) => {
      const filter = ctx.createBiquadFilter(); filter.type = "bandpass";
      filter.Q.value = idx === 0 ? 4.5 : 7;
      const target = freq * preset.formant;
      if (prevFormants && idx < prevFormants.length) {
        filter.frequency.setValueAtTime(prevFormants[idx] * preset.formant, when);
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, target), when + Math.min(0.075, dur * 0.75));
      } else filter.frequency.value = target;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(gainValue * gains[idx] * preset.bright, when + Math.min(0.05, dur / 2));
      g.gain.setValueAtTime(gainValue * gains[idx] * preset.bright, Math.max(when, when + dur - 0.05));
      g.gain.linearRampToValueAtTime(0, when + dur);
      srcGain.connect(filter); filter.connect(g); g.connect(master);
    });
    osc.start(when); osc.stop(when + dur + 0.02);
    prevFormants = formants;
  };
  for (let pi = 0; pi < phonemes.length; pi += 1) { const p = phonemes[pi];
    let dur = p.dur / speed;
    // Интонация: фраза слегка понижается, вопрос в конце поднимается.
    const progress = vowelsSeen / totalVowels;
    // Естественная мелодика: мягкий подъём в начале, спуск к концу фразы,
    // вопрос поднимается, восклицание живее, ударный слог чуть выше и длиннее.
    let pitchMul = 1.03 + 0.035 * Math.sin(Math.min(1, progress) * Math.PI) - 0.11 * progress;
    if (question && progress > 0.68) pitchMul += (progress - 0.68) * 0.85 * preset.energy;
    if (exclaim) pitchMul *= 1.06;
    if (p.stress) { pitchMul *= 1.07; dur *= 1.28; }
    else if (p.type === "vowel") dur *= 0.88; // безударные короче, как в живой речи
    if (p.type === "vowel" && progress > 0.85) dur *= 1.18; // конец фразы тянется
    const f0 = preset.f0 * pitchMul;
    if (p.type === "pause") {
      // Пауза между предложениями не зависит от скорости так сильно.
      t += p.sentence ? Math.max(dur, 0.22) : dur;
      continue;
    }
    if (p.type === "vowel") {
      vowelsSeen += 1;
      let formants = OWN_VOWELS[p.ch];
      // Редукция: безударное «о» звучит ближе к «а», безударные тише и короче.
      if (!p.stress && p.ch === "о") formants = [620, 980, 2420];
      if (!p.stress && p.ch === "а") formants = [660, 1080, 2440];
      if (!p.stress && p.ch === "э") formants = [450, 1700, 2480];
      // После мягкого согласного вторая форманта выше: слышится «мягкость».
      voicedAt(t, dur + 0.045, f0, p.soft ? [formants[0], formants[1] * 1.3, formants[2]] : formants, p.stress ? 0.52 : 0.42);
    } else if (p.type === "glide") {
      voicedAt(t, dur + 0.04, f0 * 1.03, [300, 2050, 2850], 0.3);
    } else if (p.type === "nasal") {
      voicedAt(t, dur + 0.04, f0, p.ch === "м" ? [280, 950, 2200] : [280, 1350, 2450], 0.36);
    } else if (p.type === "liquid") {
      voicedAt(t, dur + 0.04, f0, p.ch === "л" ? [360, 1200, 2550] : [420, 1250, 2450], 0.38, p.ch === "р");
    } else if (p.type === "fric") {
      const [freq, strength] = OWN_FRICATIVES[p.ch];
      noiseAt(t, dur + 0.015, freq * (p.soft ? 1.15 : 1), strength * 0.5);
      if ("зжв".includes(p.ch)) voicedAt(t, dur, f0, [420, 1300, 2500], 0.2);
    } else if (p.type === "stop") {
      const voiced = OWN_STOPS[p.ch] === 1;
      const closure = dur * (voiced ? 0.55 : 0.78);
      if (voiced) voicedAt(t, closure, f0 * 0.85, [240, 800, 2000], 0.22);
      const burstFreq = "к г".includes(p.ch) ? 1800 : ("т д".includes(p.ch) ? 4200 : 2600);
      noiseAt(t + closure, Math.max(0.03, dur - closure), burstFreq, voiced ? 0.16 : 0.27, 0.7);
    }
    t += dur;
  }
  return Math.max(0, t - startAt);
}
async function ownSpeakText(clean, token) {
  const preset = VOICE_PRESETS[voicePreset] || VOICE_PRESETS.tabi;
  ownSpeaking = true;
  try {
    for (const chunk of speechChunks(clean)) {
      if (token !== speakingToken) return;
      const seconds = ownSpeakChunk(chunk, preset, voiceRate);
      if (seconds > 0) await new Promise((resolve) => setTimeout(resolve, seconds * 1000 + 90));
    }
  } finally {
    if (token === speakingToken) { ownSpeaking = false; resetSpeakButton(); }
  }
}
function isSpeakingNow() {
  return ownSpeaking || (voiceSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending));
}
function anyVoiceSupported() {
  return voiceEngine === "own" ? ownVoiceSupported : voiceSupported;
}

function resetSpeakButton() {
  if (activeSpeakButton) {
    activeSpeakButton.textContent = activeSpeakButton.dataset.idleLabel || "Озвучить";
    activeSpeakButton.setAttribute("aria-pressed", "false");
  }
  activeSpeakButton = null;
}
function stopSpeech() {
  speakingToken += 1;
  ownStopNodes();
  if (voiceSupported) window.speechSynthesis.cancel();
  resetSpeakButton();
}
function speakText(text, button = null) {
  if (!anyVoiceSupported() || !pluginEnabled("voice")) return;
  const clean = textForSpeech(text);
  if (!clean) return;
  const token = ++speakingToken;
  const wasSpeaking = isSpeakingNow();
  ownStopNodes();
  if (voiceSupported) window.speechSynthesis.cancel();
  resetSpeakButton();
  activeSpeakButton = button;
  if (button) {
    button.textContent = "Остановить";
    button.setAttribute("aria-pressed", "true");
  }
  const start = () => {
    if (token !== speakingToken) return;
    if (voiceEngine === "own") { ownSpeakText(clean, token); return; }
    const voice = selectedVoice();
    const chunks = speechChunks(clean);
    chunks.forEach((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = voice?.lang || "ru-RU";
      if (voice) utterance.voice = voice;
      utterance.rate = voiceRate;
      utterance.pitch = VOICE_PRESETS[voicePreset]?.pitch || 1;
      if (index === chunks.length - 1) {
        const done = () => { if (token === speakingToken) resetSpeakButton(); };
        utterance.onend = done;
        utterance.onerror = done;
      }
      window.speechSynthesis.speak(utterance);
    });
  };
  // Сразу после cancel() iPhone иногда теряет новую фразу, поэтому короткая пауза.
  if (wasSpeaking) setTimeout(start, 80);
  else start();
}
function primeSpeech() {
  // iPhone разрешает голос после нажатия человека. Тихая фраза при отправке
  // сообщения открывает голос, чтобы ответ потом прочитался сам.
  if (!autoVoice || !pluginEnabled("voice")) return;
  if (voiceEngine === "own") { ownEnsureContext(); return; }
  if (!voiceSupported) return;
  try {
    const utterance = new SpeechSynthesisUtterance(" ");
    const voice = selectedVoice();
    utterance.lang = voice?.lang || "ru-RU";
    if (voice) utterance.voice = voice;
    utterance.volume = 0;
    window.speechSynthesis.speak(utterance);
  } catch { /* голос просто не откроется, кнопка «Озвучить» всё равно работает */ }
}
function renderVoiceToggle() {
  const btn = $("voice-toggle");
  if (!btn) return;
  if (!anyVoiceSupported()) {
    btn.disabled = true;
    btn.textContent = "Автоозвучка недоступна";
    btn.setAttribute("aria-pressed", "false");
    return;
  }
  btn.textContent = autoVoice ? "Автоозвучка: включена" : "Автоозвучка: выключена";
  btn.setAttribute("aria-pressed", String(autoVoice));
  btn.classList.toggle("on", autoVoice);
}
function makeSpeakButton(text) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "speak-btn";
  btn.dataset.idleLabel = "Озвучить";
  btn.textContent = "Озвучить";
  btn.setAttribute("aria-pressed", "false");
  btn.onclick = () => {
    if (activeSpeakButton === btn && isSpeakingNow()) {
      stopSpeech();
    } else {
      speakText(text, btn);
    }
  };
  return btn;
}


// ===== Плагины Tabi 1.5: свои инструменты и временный внешний генератор фото =====
const PLUGIN_DEFS = [
  ["code", "Код", "Шаблоны, отладка, архитектура и безопасность"],
  ["images", "Картинки", "Внешний генератор фото FLUX (временный плагин), запасной — наш процедурный"],
  ["video", "Видео", "Кинематографичный монтаж до 4K: параллакс, плавная камера, туман, зерно и музыка"],
  ["music", "Музыка", "Богатая композиция: куплет, припев, контрмелодия, реверб и ритм"],
  ["voice", "Голос", "Совершенно новый собственный синтезатор Tabi или голос устройства, автоозвучка"],
  ["memory", "Память", "Личные записи аккаунта и обучение через «Запомни»"],
  ["sites", "Сайты и приложения", "Конструктор HTML/CSS/JS с предпросмотром"],
  ["math", "Математика", "Расчёты, проценты, уравнения и логика"],
  ["texts", "Тексты", "Исправить, сократить, письмо, пост и сценарий"],
];
let tabiPlugins = Object.fromEntries(PLUGIN_DEFS.map(([key]) => [key, true]));
try {
  const saved = JSON.parse(localStorage.getItem("tabi-plugins") || "{}");
  for (const [key] of PLUGIN_DEFS) if (typeof saved[key] === "boolean") tabiPlugins[key] = saved[key];
} catch { /* плагины останутся включёнными */ }
function pluginEnabled(key) { return tabiPlugins[key] !== false; }
function pluginLabel(key) { return PLUGIN_DEFS.find(([k]) => k === key)?.[1] || key; }
function requirePlugin(key) {
  if (pluginEnabled(key)) return true;
  const message = `Плагин «${pluginLabel(key)}» сейчас выключен в настройках Tabi, поэтому честно не работаю с ним. Включи его в «Настройки» → «Плагины Tabi».`;
  $("chat-error").textContent = message;
  addMessage("assistant", message, { noActions: true });
  return false;
}
function renderPlugins() {
  const box = $("plugins-list");
  if (!box) return;
  box.innerHTML = "";
  for (const [key, label, desc] of PLUGIN_DEFS) {
    const card = document.createElement("label");
    card.className = "plugin-card" + (pluginEnabled(key) ? "" : " off");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = pluginEnabled(key);
    input.setAttribute("aria-label", `Плагин ${label}`);
    input.onchange = () => {
      tabiPlugins[key] = input.checked;
      try { localStorage.setItem("tabi-plugins", JSON.stringify(tabiPlugins)); } catch { /* выбор не сохранится */ }
      if (key === "voice" && !input.checked) { autoVoice = false; stopSpeech(); renderVoiceToggle(); }
      renderPlugins();
    };
    const text = document.createElement("span");
    const strong = document.createElement("strong"); strong.textContent = label;
    const small = document.createElement("small"); small.textContent = desc;
    text.append(strong, small);
    card.append(input, text);
    box.appendChild(card);
  }
}

// ===== Конструктор сайтов и приложений Tabi 1.5 =====
// Собирает готовый HTML/CSS/JS прямо в браузере: предпросмотр в чате,
// скачивание файла и открытие предпросмотра. Внешних моделей нет.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
}
function siteTemplate(prompt) {
  const t = String(prompt).toLowerCase();
  if (/калькулятор/.test(t)) return "calculator";
  if (/список задач|задачи|todo|туду|дела/.test(t)) return "todo";
  if (/игра|игровой|кликер|угадай/.test(t)) return "game";
  if (/студи|tabigat|mystery|портфолио/.test(t)) return "studio";
  if (/приложение|прилож|дашборд|панель|трекер|учёт|учет/.test(t)) return "app";
  return "landing";
}
function buildSiteHtml(prompt) {
  const kind = siteTemplate(prompt);
  const cleanPrompt = String(prompt).replace(/^(сайт|приложение|лендинг)\s*[:\-]?\s*/i, "").trim() || "Мой проект";
  const title = escapeHtml(cleanPrompt.slice(0, 70));
  const t = cleanPrompt.toLowerCase();
  const theme = /зел|лес|природ|эколог/.test(t) ? ["#041f18", "#10b981", "#a3e635"]
    : /закат|тёпл|тепл|оранж|огон/.test(t) ? ["#240f05", "#f97316", "#facc15"]
    : /роз|фиолет|неон|музык/.test(t) ? ["#1b0733", "#a855f7", "#ec4899"]
    : ["#050b1c", "#2563eb", "#22d3ee"];
  const baseCss = `
    *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:${theme[0]};color:#f4f7ff}
    header{position:sticky;top:0;backdrop-filter:blur(14px);background:rgba(5,11,28,.72);padding:16px 22px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ffffff22}
    .logo{font-weight:900;letter-spacing:.02em}.logo span{color:${theme[2]}}
    main{max-width:1080px;margin:auto;padding:28px 20px 56px}.hero{padding:64px 0 36px;text-align:center}
    h1{font-size:clamp(38px,7vw,76px);line-height:.98;margin:12px 0}h2{font-size:clamp(26px,4vw,40px)}
    .lead{font-size:clamp(17px,2.4vw,22px);color:#c7d5f5;max-width:760px;margin:18px auto}
    .btn{display:inline-block;border:0;border-radius:999px;padding:14px 22px;background:linear-gradient(135deg,${theme[1]},${theme[2]});color:white;font-weight:800;cursor:pointer;text-decoration:none}
    .ghost{background:#ffffff14;border:1px solid #ffffff33;color:#fff}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px;margin:28px 0}
    .card{background:#ffffff10;border:1px solid #ffffff22;border-radius:22px;padding:22px;box-shadow:0 18px 50px #0005}
    .card b{font-size:20px}.muted{color:#b9c8e8;line-height:1.55}
    input,textarea,select{width:100%;padding:14px;border-radius:14px;border:1px solid #ffffff33;background:#ffffff12;color:#fff;font:inherit}
    footer{padding:28px;text-align:center;color:#93a7cf}.badge{display:inline-block;padding:7px 12px;border-radius:999px;background:#ffffff14;color:${theme[2]};font-weight:800}
    .calc{max-width:380px;margin:auto}.display{font-size:42px;text-align:right;padding:22px;background:#0008;border-radius:18px;min-height:88px;overflow-wrap:anywhere}
    .keys{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px}.keys button{padding:18px;font-size:22px;border-radius:16px;border:1px solid #ffffff22;background:#ffffff14;color:#fff;cursor:pointer}
    .todo-row{display:flex;gap:10px}.todo-row input{flex:1}li{margin:12px 0;font-size:18px}li.done{text-decoration:line-through;opacity:.55}
    .target{width:150px;height:150px;border-radius:50%;border:0;background:radial-gradient(circle at 35% 30%,#fff,${theme[2]} 35%,${theme[1]});cursor:pointer;box-shadow:0 20px 60px #0008;transition:transform .12s}.target:active{transform:scale(.94)}
    .bar{height:14px;border-radius:999px;background:#ffffff18;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,${theme[1]},${theme[2]})}
    @media(max-width:640px){.hero{padding-top:36px}header{padding:14px 16px}}
  `;
  const shell = (body, script = "") => `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${baseCss}</style></head><body>
<header><div class="logo">Tabi<span>•</span>Studio</div><a class="btn ghost" href="#main">Открыть</a></header>
<main id="main">${body}</main><footer>Собрано собственным конструктором Tabi · Tabigat Studio</footer>
<script>${script}<\/script></body></html>`;
  if (kind === "calculator") {
    return shell(`<section class="hero"><span class="badge">Веб-приложение</span><h1>${title}</h1><p class="lead">Калькулятор работает прямо в браузере, без сервера.</p></section>
    <section class="card calc"><div id="display" class="display">0</div><div class="keys" id="keys"></div></section>`,
    `let a='',op='',fresh=true;const d=document.getElementById('display');const keys=['7','8','9','÷','4','5','6','×','1','2','3','−','0','.','=','+','C'];
    const calc=()=>{const x=parseFloat(a),y=parseFloat(d.textContent);if(!op||isNaN(x)||isNaN(y))return y;return op==='+'?x+y:op==='−'?x-y:op==='×'?x*y:y===0?'Ошибка':x/y};
    for(const k of keys){const b=document.createElement('button');b.textContent=k;b.onclick=()=>{if(k==='C'){a='';op='';d.textContent='0';fresh=true}else if('+-×÷−'.includes(k)){a=d.textContent;op=k;fresh=true}else if(k==='='){d.textContent=String(Math.round(calc()*1000000)/1000000);a='';op='';fresh=true}else{d.textContent=fresh||d.textContent==='0'?k:d.textContent+k;fresh=false}};document.getElementById('keys').appendChild(b)}`);
  }
  if (kind === "todo") {
    return shell(`<section class="hero"><span class="badge">Веб-приложение</span><h1>${title}</h1><p class="lead">Добавляй дела, отмечай готовые и удаляй лишние.</p></section>
    <section class="card"><div class="todo-row"><input id="task" placeholder="Новая задача"><button class="btn" id="add">Добавить</button></div><ul id="list"></ul><p class="muted" id="count"></p></section>`,
    `const list=document.getElementById('list'),input=document.getElementById('task'),count=document.getElementById('count');
    function update(){count.textContent='Всего задач: '+list.children.length+' · готово: '+list.querySelectorAll('.done').length}
    function add(text){if(!text.trim())return;const li=document.createElement('li');const span=document.createElement('span');span.textContent=text;const done=document.createElement('button');done.textContent='Готово';done.className='btn ghost';done.onclick=()=>{li.classList.toggle('done');update()};const del=document.createElement('button');del.textContent='Удалить';del.className='btn ghost';del.onclick=()=>{li.remove();update()};li.append(span,' ',done,' ',del);list.appendChild(li);update()}
    document.getElementById('add').onclick=()=>{add(input.value);input.value='';input.focus()};input.onkeydown=e=>{if(e.key==='Enter')document.getElementById('add').click()};
    ['Открыть Tabi','Сделать первый шаг','Проверить результат'].forEach(add);`);
  }
  if (kind === "game") {
    return shell(`<section class="hero"><span class="badge">Мини-игра</span><h1>${title}</h1><p class="lead">Нажимай на планету как можно быстрее. У тебя 20 секунд.</p>
    <p><b>Счёт: <span id="score">0</span></b> · Время: <span id="time">20</span></p><button class="target" id="target" aria-label="Цель"></button><p><button class="btn" id="start">Старт</button></p></section>`,
    `let score=0,time=20,timer=null;const s=document.getElementById('score'),tm=document.getElementById('time'),target=document.getElementById('target');
    target.onclick=()=>{if(timer){score++;s.textContent=score;target.style.transform='translate('+(Math.random()*160-80)+'px,'+(Math.random()*60-30)+'px)'}};
    document.getElementById('start').onclick=()=>{score=0;time=20;s.textContent=0;tm.textContent=20;clearInterval(timer);timer=setInterval(()=>{time--;tm.textContent=time;if(time<=0){clearInterval(timer);timer=null;alert('Игра окончена. Счёт: '+score)}},1000)};`);
  }
  if (kind === "studio") {
    return shell(`<section class="hero"><span class="badge">Tabigat Studio</span><h1>${title}</h1><p class="lead">Игры, собственный ИИ и цифровые проекты одной независимой студии.</p>
    <p><a class="btn" href="#projects">Смотреть проекты</a> <a class="btn ghost" href="#contact">Контакт</a></p></section>
    <section id="projects" class="grid">
      <article class="card"><b>Mystery World</b><p class="muted">Географическая игра: страны, флаги, карты, маршруты и языки мира.</p></article>
      <article class="card"><b>Tabi</b><p class="muted">Собственный ИИ студии: чат, память, голос, картинки, музыка, видео и сайты.</p></article>
      <article class="card"><b>PULSO</b><p class="muted">Закрытая социальная сеть с ролями, модерацией и безопасностью.</p></article>
    </section>
    <section class="card" id="contact"><h2>Связаться со студией</h2><p class="muted">Напиши идею или вопрос. Сначала надёжность, потом масштабирование.</p>
    <form id="form"><input required placeholder="Твоё имя"><p></p><textarea required rows="4" placeholder="Сообщение"></textarea><p></p><button class="btn">Подготовить сообщение</button></form><p id="ok" class="muted"></p></section>`,
    `document.getElementById('form').onsubmit=e=>{e.preventDefault();document.getElementById('ok').textContent='Сообщение готово. Подключи почту или форму сервиса, чтобы отправлять его по-настоящему.'};`);
  }
  if (kind === "app") {
    return shell(`<section class="hero"><span class="badge">Веб-приложение</span><h1>${title}</h1><p class="lead">Панель с задачами, прогрессом и заметками в одном файле.</p></section>
    <section class="grid"><article class="card"><b>Сегодня</b><p class="muted">Главный шаг и фокус дня.</p><div class="bar"><i id="progress" style="width:35%"></i></div><p><button class="btn" id="plus">+ Прогресс</button></p></article>
    <article class="card"><b>Заметка</b><p></p><textarea id="note" rows="5" placeholder="Запиши мысль..."></textarea><p class="muted" id="saved"></p></article>
    <article class="card"><b>Быстрые действия</b><p class="muted">Кнопки можно заменить под твою задачу.</p><p><button class="btn ghost">Новая запись</button> <button class="btn ghost">Отчёт</button></p></article></section>`,
    `let p=35;document.getElementById('plus').onclick=()=>{p=Math.min(100,p+15);document.getElementById('progress').style.width=p+'%'};
    document.getElementById('note').oninput=e=>{document.getElementById('saved').textContent='Символов: '+e.target.value.length};`);
  }
  return shell(`<section class="hero"><span class="badge">Лендинг Tabi</span><h1>${title}</h1>
  <p class="lead">Понятная польза, сильный первый экран и один следующий шаг для посетителя. Сайт собран Tabi по твоему описанию.</p>
  <p><a class="btn" href="#features">Смотреть возможности</a> <a class="btn ghost" href="#form">Оставить заявку</a></p></section>
  <section id="features" class="grid">
    <article class="card"><b>Быстро</b><p class="muted">Один файл, открывается на телефоне и компьютере без установки.</p></article>
    <article class="card"><b>Понятно</b><p class="muted">Заголовок, польза, доказательства и кнопка действия без лишнего шума.</p></article>
    <article class="card"><b>Своё</b><p class="muted">Код можно скачать, изменить и опубликовать на GitHub Pages или Cloudflare.</p></article>
  </section>
  <section class="card"><h2>Как это работает</h2><p class="muted">1. Посетитель понимает пользу за несколько секунд. 2. Видит возможности и доказательства. 3. Нажимает одну главную кнопку.</p></section>
  <section class="card" id="form"><h2>Заявка</h2><form id="lead"><input required placeholder="Имя"><p></p><input required type="email" placeholder="Почта"><p></p><button class="btn">Отправить</button></form><p id="ok" class="muted"></p></section>`,
  `document.getElementById('lead').onsubmit=e=>{e.preventDefault();document.getElementById('ok').textContent='Заявка подготовлена. Для настоящей отправки подключи форму или сервер.'};`);
}
function addAppMessage(html, prompt) {
  const div = document.createElement("div");
  div.className = "msg assistant";
  const title = document.createElement("p");
  title.textContent = "Готово: сайт/приложение собрано собственным конструктором Tabi. Предпросмотр ниже, файл можно скачать или открыть отдельно.";
  const frame = document.createElement("iframe");
  frame.className = "app-preview";
  frame.title = "Предпросмотр сайта Tabi";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.srcdoc = html;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const actions = document.createElement("div");
  actions.className = "app-actions";
  const download = document.createElement("a");
  download.className = "btn primary";
  download.href = url;
  download.download = "tabi-site.html";
  download.textContent = "Скачать файл";
  const open = document.createElement("a");
  open.className = "btn ghost-btn";
  open.href = url;
  open.target = "_blank";
  open.rel = "noopener";
  open.textContent = "Открыть предпросмотр";
  actions.append(download, open);
  div.append(title, frame, actions);
  $("messages").appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  if (autoVoice && pluginEnabled("voice")) speakText("Готово. Сайт собран, предпросмотр показан в чате, файл можно скачать.");
}
async function makeSite(prompt) {
  if (!requirePlugin("sites")) return;
  const clean = String(prompt || "").trim() || "лендинг моего проекта";
  addMessage("user", "Сайт/приложение: " + clean);
  addMessage("assistant", "Собираю готовый HTML/CSS/JS сам, без внешних моделей…", { noActions: true });
  const html = buildSiteHtml(clean);
  addAppMessage(html, clean);
}


// Привычный адрес Tabi — https://tabigat-studio.github.io/tabi/ (GitHub Pages:
// только статика, без сервера и базы). API и база честно остаются на Worker.
const API_BASE = location.hostname === "tabigat-studio.github.io"
  ? "https://tabi.mrmalyuskinyt.workers.dev"
  : "";
// Only for a frontend on another domain, where Safari drops the session cookie.
const TOKEN_KEY = "tabi-session";
function authHeaders() {
  let token = null;
  try { token = API_BASE && localStorage.getItem(TOKEN_KEY); } catch {}
  return { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) };
}
function keepSession(token) {
  try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch {}
}
async function api(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    credentials: "include",
    headers: authHeaders(),
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (data.session_token) keepSession(data.session_token);
  if (res.status === 401 || path === "/api/auth/logout") keepSession(null);
  if (!res.ok) throw new Error(data.error || "Ошибка запроса");
  return data;
}
function addCodeBlock(parent, code, language) {
  const wrap = document.createElement("div");
  wrap.className = "codeblock";
  const head = document.createElement("div");
  head.className = "codehead";
  const label = document.createElement("span");
  label.textContent = language || "код";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "copy-code";
  copy.textContent = "Копировать";
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      copy.textContent = "Скопировано";
    } catch {
      copy.textContent = "Не удалось";
    }
    setTimeout(() => { copy.textContent = "Копировать"; }, 1600);
  };
  head.append(label, copy);
  const pre = document.createElement("pre");
  const codeEl = document.createElement("code");
  highlightCode(codeEl, code);
  pre.appendChild(codeEl);
  wrap.append(head, pre);
  parent.appendChild(wrap);
}
// Красивый безопасный Markdown: всё вставляется только через textContent,
// HTML из ответа никогда не выполняется.
function addInline(parent, text) {
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    const tok = m[0];
    if (tok.startsWith("**")) { const el = document.createElement("strong"); el.textContent = tok.slice(2, -2); parent.appendChild(el); }
    else if (tok.startsWith("`")) { const el = document.createElement("code"); el.className = "inline-code"; el.textContent = tok.slice(1, -1); parent.appendChild(el); }
    else if (tok.startsWith("[")) {
      const link = tok.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
      const a = document.createElement("a"); a.href = link[2]; a.textContent = link[1];
      a.target = "_blank"; a.rel = "noopener noreferrer"; parent.appendChild(a);
    } else { const el = document.createElement("em"); el.textContent = tok.slice(1, -1); parent.appendChild(el); }
    last = m.index + tok.length;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}
function highlightCode(codeEl, code) {
  const re = /(\/\/[^\n]*|#[^\n]*|'[^'\n]*'|"[^"\n]*"|`[^`\n]*`|\b(?:const|let|var|function|return|await|async|if|else|for|while|new|class|import|from|export|try|catch|throw)\b|\b\d+(?:\.\d+)?\b)/g;
  let last = 0, m;
  while ((m = re.exec(code))) {
    if (m.index > last) codeEl.appendChild(document.createTextNode(code.slice(last, m.index)));
    const span = document.createElement("span");
    const tok = m[0];
    span.className = tok.startsWith("//") || tok.startsWith("#") ? "tok-comment"
      : /^['"`]/.test(tok) ? "tok-string" : /^\d/.test(tok) ? "tok-number" : "tok-keyword";
    span.textContent = tok;
    codeEl.appendChild(span);
    last = m.index + tok.length;
  }
  if (last < code.length) codeEl.appendChild(document.createTextNode(code.slice(last)));
}
function renderMarkdown(parent, text) {
  parent.innerHTML = "";
  const parts = String(text).split(/```([\w+-]*)\n?([\s\S]*?)(?:```|$)/g);
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) renderMarkdownText(parent, parts[i]);
    if (i + 2 < parts.length && parts[i + 2] !== undefined && parts[i + 1] !== undefined) {
      addCodeBlock(parent, parts[i + 2].replace(/\n$/, ""), parts[i + 1]);
    }
  }
}
function renderMarkdownText(parent, text) {
  const lines = text.split("\n");
  let list = null, listType = null, table = null;
  const closeList = () => { list = null; listType = null; };
  const closeTable = () => { table = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { closeList(); closeTable(); continue; }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList(); closeTable();
      const h = document.createElement("h" + Math.min(4, heading[1].length + 2));
      h.className = "md-h"; addInline(h, heading[2]); parent.appendChild(h); continue;
    }
    if (/^---+$/.test(trimmed)) { closeList(); closeTable(); parent.appendChild(document.createElement("hr")); continue; }
    if (trimmed.startsWith(">")) {
      closeList(); closeTable();
      const q = document.createElement("blockquote"); q.className = "md-quote";
      addInline(q, trimmed.replace(/^>\s?/, "")); parent.appendChild(q); continue;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      closeList();
      if (!table) {
        table = document.createElement("table"); table.className = "md-table";
        parent.appendChild(table);
      }
      const tr = document.createElement("tr");
      const isHead = table.children.length === 0;
      for (const cell of cells) {
        const td = document.createElement(isHead ? "th" : "td");
        addInline(td, cell); tr.appendChild(td);
      }
      table.appendChild(tr); continue;
    }
    closeTable();
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (!list || listType !== type) {
        list = document.createElement(type); list.className = "md-list"; listType = type;
        parent.appendChild(list);
      }
      const li = document.createElement("li");
      addInline(li, (bullet || numbered)[1]); list.appendChild(li); continue;
    }
    closeList();
    const p = document.createElement("p"); p.className = "md-p";
    addInline(p, trimmed); parent.appendChild(p);
  }
}
function makeActionButton(label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "speak-btn"; btn.textContent = label;
  btn.onclick = onClick;
  return btn;
}

function addMessage(role, text, options = {}) {
  const div = document.createElement("div");
  div.className = "msg " + role;
  const body = document.createElement("div");
  body.className = "msg-body";
  if (role === "assistant") renderMarkdown(body, text);
  else body.textContent = text;
  div.appendChild(body);
  let speakButton = null;
  if (role === "assistant" && !options.noActions) {
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    const copyBtn = makeActionButton("Копировать", async () => {
      try { await navigator.clipboard.writeText(text); copyBtn.textContent = "Скопировано"; }
      catch { copyBtn.textContent = "Не удалось"; }
      setTimeout(() => { copyBtn.textContent = "Копировать"; }, 1600);
    });
    actions.appendChild(copyBtn);
    if (ownVoiceSupported || voiceSupported) { speakButton = makeSpeakButton(text); actions.appendChild(speakButton); }
    if (options.canRegenerate) {
      actions.appendChild(makeActionButton("Повторить", () => regenerateReply(div)));
    }
    div.appendChild(actions);
  }
  $("messages").appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  if (role === "assistant" && options.autoSpeak && autoVoice && pluginEnabled("voice")) speakText(text, speakButton);
  return div;
}
function showSuggestions() {
  const box = $("suggestions");
  if (!box) return;
  box.innerHTML = "";
  const examples = [
    "Разбери сложную задачу по шагам и проверь ответ",
    "Проанализируй длинный текст и задай вопросы по нему",
    "Проведи экзамен по фотосинтезу из трёх вопросов",
    "Сделай ревью архитектуры приложения как старший разработчик",
    "Посчитай юнит-экономику Tabi и предложи цену",
    "Проверь свой предыдущий ответ и найди слабые места",
  ];
  for (const example of examples) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "suggestion"; btn.textContent = example;
    btn.onclick = () => { $("message").value = example; $("chat-form").requestSubmit(); };
    box.appendChild(btn);
  }
  box.classList.remove("hidden");
}
function hideSuggestions() { $("suggestions")?.classList.add("hidden"); }
async function streamChat(payload, replaceDiv = null) {
  hideSuggestions();
  let div = replaceDiv;
  if (!div) {
    div = document.createElement("div");
    div.className = "msg assistant";
    $("messages").appendChild(div);
  }
  div.innerHTML = "";
  const thinking = document.createElement("div");
  thinking.className = "thinking";
  thinking.textContent = "Tabi думает";
  div.appendChild(thinking);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  const res = await fetch(API_BASE + "/api/chat", {
    method: "POST",
    credentials: "include",
    headers: authHeaders(),
    body: JSON.stringify({ ...payload, plugins: tabiPlugins, stream: true }),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    div.remove();
    throw new Error(data.error || "Ошибка запроса");
  }
  const newConv = res.headers.get("x-conversation-id");
  if (newConv) conversationId = newConv;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", full = "", lastRender = 0;
  const body = document.createElement("div");
  body.className = "msg-body";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim().startsWith("data:")) continue;
      let event;
      try { event = JSON.parse(line.trim().slice(5)); } catch { continue; }
      if (event.type === "delta") {
        full += event.text;
        if (thinking.parentNode) { div.innerHTML = ""; div.appendChild(body); }
        const now = Date.now();
        if (now - lastRender > 60) { renderMarkdown(body, full); lastRender = now; div.scrollIntoView({ block: "end" }); }
      } else if (event.type === "error") {
        div.remove();
        throw new Error(event.error || "Ошибка запроса");
      } else if (event.type === "done") {
        full = event.reply || full;
      }
    }
  }
  div.remove();
  addMessage("assistant", full, { autoSpeak: true, canRegenerate: true });
  loadConversations();
}
async function regenerateReply(div) {
  if (!conversationId) return;
  stopSpeech();
  $("chat-error").textContent = "";
  try {
    await streamChat({ regenerate: true, conversation_id: conversationId }, div);
  } catch (error) {
    $("chat-error").textContent = error.message;
  }
}
async function loadConversations() {
  const data = await api("/api/conversations");
  const list = $("conversations");
  list.innerHTML = "";
  for (const conv of data.conversations) {
    const li = document.createElement("li");
    li.textContent = conv.title;
    li.onclick = async () => {
      stopSpeech();
      conversationId = conv.id;
      $("messages").innerHTML = "";
      const history = await api(`/api/conversations/${conv.id}/messages`);
      hideSuggestions();
      history.messages.forEach((m, i) => addMessage(m.role, m.body,
        { canRegenerate: m.role === "assistant" && i === history.messages.length - 1 }));
    };
    list.appendChild(li);
  }
}
async function loadMemories() {
  const data = await api("/api/memories");
  const list = $("memories");
  list.innerHTML = "";
  for (const memory of data.memories) {
    const li = document.createElement("li");
    li.textContent = memory.body;
    list.appendChild(li);
  }
}
async function loadAdmin() {
  if (me?.role !== "owner") return;
  $("admin").classList.remove("hidden");
  const data = await api("/api/admin/users");
  const list = $("admin-users");
  list.innerHTML = "";
  for (const user of data.users) {
    const li = document.createElement("li");
    li.textContent = `${user.display_name} · ${user.email} · ${user.role} · ${user.status}`;
    if (user.id !== me.id) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = user.status === "banned" ? "Разбанить" : "Забанить";
      btn.onclick = async () => {
        await api(`/api/admin/users/${user.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: user.status === "banned" ? "active" : "banned" }),
        });
        loadAdmin();
      };
      li.appendChild(btn);
    }
    list.appendChild(li);
  }
}
async function showChat(user) {
  me = user;
  $("auth").classList.add("hidden");
  $("chat").classList.remove("hidden");
  $("userbox").classList.remove("hidden");
  $("username").textContent = `${user.display_name} (${user.role === "owner" ? "владелец" : "пользователь"})`;
  await Promise.all([loadConversations(), loadMemories(), loadAdmin()]);
  if (!$("messages").children.length) {
    addMessage("assistant", `Привет, ${user.display_name}! Я Tabi, собственный ИИ Tabigat Studio со своим мозгом 1.4 без чужих моделей. Помогаю с кодом и текстами, рисую картинки, сочиняю музыку, монтирую видео и говорю выбранным голосом.`, { noActions: true });
    showSuggestions();
  }
}
function setMode(next) {
  mode = next;
  $("tab-login").classList.toggle("active", mode === "login");
  $("tab-register").classList.toggle("active", mode === "register");
  $("name-row").classList.toggle("hidden", mode !== "register");
  $("auth-submit").textContent = mode === "login" ? "Войти" : "Создать аккаунт";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
}
$("tab-login").onclick = () => setMode("login");
$("tab-register").onclick = () => setMode("register");
$("auth-form").onsubmit = async (event) => {
  event.preventDefault();
  $("auth-error").textContent = "";
  try {
    const payload = { email: $("email").value, password: $("password").value };
    if (mode === "register") payload.display_name = $("name").value;
    const data = await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(payload) });
    await showChat(data.user);
  } catch (error) {
    $("auth-error").textContent = error.message;
  }
};
$("logout").onclick = async () => {
  stopSpeech();
  await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {});
  location.reload();
};
$("new-chat").onclick = () => {
  stopSpeech();
  conversationId = null;
  $("messages").innerHTML = "";
  addMessage("assistant", "Новый чат. Напиши сообщение или выбери пример ниже.", { noActions: true });
  showSuggestions();
};

function addMediaMessage(kind, src, caption, ext) {
  const div = document.createElement("div");
  div.className = "msg assistant media";
  const media = document.createElement(kind);
  media.src = src;
  if (kind === "video" || kind === "audio") { media.controls = true; media.playsInline = true; }
  if (kind === "img") media.alt = caption || "Картинка Tabi";
  const text = document.createElement("div");
  text.textContent = caption || "";
  const download = document.createElement("a");
  download.href = src;
  download.download = kind === "video" ? `tabi-video.${ext || "webm"}` : kind === "audio" ? "tabi-music.wav" : "tabi-image.jpg";
  download.textContent = kind === "video" ? "Скачать видео" : kind === "audio" ? "Скачать музыку" : "Скачать картинку";
  div.append(media, text, download);
  let speakButton = null;
  if ((ownVoiceSupported || voiceSupported) && caption && pluginEnabled("voice")) {
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    speakButton = makeSpeakButton(caption);
    actions.appendChild(speakButton);
    div.appendChild(actions);
  }
  $("messages").appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  if (autoVoice && caption && pluginEnabled("voice")) speakText(caption, speakButton);
}
// Собственная процедурная картинка Tabi: рисует сам браузер по описанию,
// без внешних моделей. Палитра и композиция зависят от слов описания.
// Герой не должен теряться: кот и его варианты, а также похожее «кто»
// в запросе картинки (голосовое распознавание часто даёт «кто» вместо
// «кот»), понимаются как кот — главный герой сцены крупным планом.
function imageHero(prompt) {
  const t = String(prompt).toLowerCase();
  const words = t.replace(/[^a-zа-яё0-9]+/gi, " ").split(/\s+/).filter(Boolean);
  const cat = /(^|\s)(кот|кота|коту|котом|коте|коты|котов|котик|котика|котики|кошка|кошки|кошку|кошечка|котёнок|котенок|котёнка|котенка|котята|мурзик|милка|cat|cats|kitten|kitty)(\s|$)/.test(" " + words.join(" ") + " ")
    || /кошач|мурлыч|мяук/.test(t);
  // «Кто» отдельным словом в запросе картинки — почти наверняка кот,
  // услышанный распознаванием; если рядом нет другого героя, рисуем кота.
  const whoAsCat = words.includes("кто") && !/ракет|космонавт|собак|пёс|пес|человек|девушк|мужчин|дом|замок/.test(t);
  if (cat || whoAsCat) return { kind: "cat", understoodWho: whoAsCat && !cat };
  if (/ракет|космонавт/.test(t)) return { kind: "rocket" };
  if (/дом|домик|замок/.test(t)) return { kind: "house" };
  return { kind: null };
}
async function requestImage(prompt, options = {}) {
  // Собственный генератор сцен Tabi 1.5: композиция, слои, стили и детали
  // рисуются кодом в браузере по описанию. Это не нейросетевая картинка.
  const rand = seededRandom(hashSeed(prompt + (options.style || "") + (options.format || "")));
  const t = String(prompt).toLowerCase();
  const hero = imageHero(prompt);
  const isCat = hero.kind === "cat";
  const style = options.style || $("image-style")?.value || "cinematic";
  const format = options.format || $("image-format")?.value || "square";
  const sizes = { square: [1024, 1024], landscape: [1280, 720], portrait: [864, 1152] };
  // Для видео сцена рисуется сразу в размере выбранного качества, включая
  // настоящий холст 4K, а не растягивается из маленькой картинки.
  const [W, H] = Array.isArray(options.size) ? options.size : (sizes[format] || sizes.square);
  const detail = Math.max(1, Math.min(W, H) / 720);
  const palettes = {
    space: ["#03071c", "#123a8f", "#22d3ee", "#f2f6ff", "#facc15"],
    forest: ["#041f18", "#065f46", "#34d399", "#ecfdf5", "#a3e635"],
    sunset: ["#2b0f2e", "#9a3412", "#fb923c", "#fff7ed", "#facc15"],
    ocean: ["#02182e", "#075985", "#38bdf8", "#f0f9ff", "#2dd4bf"],
    city: ["#070b1d", "#1e3a8a", "#38bdf8", "#f8fafc", "#f472b6"],
    desert: ["#2b1608", "#92400e", "#f59e0b", "#fffbeb", "#fde68a"],
    snow: ["#0b1d33", "#2563eb", "#bae6fd", "#ffffff", "#93c5fd"],
    neon: ["#120024", "#6d28d9", "#ec4899", "#fdf4ff", "#22d3ee"],
    aurora: ["#020617", "#064e3b", "#34d399", "#ecfdf5", "#a78bfa"],
    autumn: ["#1c0a00", "#7c2d12", "#f97316", "#fff7ed", "#facc15"],
    rain: ["#0f172a", "#334155", "#38bdf8", "#f0f9ff", "#94a3b8"],
    underwater: ["#001a2e", "#065f73", "#22d3ee", "#ecfeff", "#f472b6"],
    lava: ["#180202", "#7f1d1d", "#f97316", "#fff7ed", "#ef4444"],
    meadow: ["#052e16", "#166534", "#4ade80", "#fefce8", "#fde68a"],
  };
  // Кот без названного места — уютный луг, а не планета в космосе:
  // фон не должен спорить с главным героем.
  let scene = isCat ? "meadow" : "space";
  if (/лес|природ|дерев|гор|луг|поле/.test(t)) scene = "forest";
  if (/закат|рассвет|солнц|тепло|огон/.test(t)) scene = "sunset";
  if (/море|океан|пляж|вода|остров|корабл/.test(t)) scene = "ocean";
  if (/город|улиц|дом|здан|ночной город|мегаполис/.test(t)) scene = "city";
  if (/пустын|песок|дюна/.test(t)) scene = "desert";
  if (/снег|зима|лёд|лед|арктик/.test(t)) scene = "snow";
  if (/северное сияние|аврора|aurora/.test(t)) scene = "aurora";
  if (/осень|осенн|листопад/.test(t)) scene = "autumn";
  if (/дождь|гроза|ливень/.test(t)) scene = "rain";
  if (/под водой|подводн|коралл|рыбы|океан глубина/.test(t)) scene = "underwater";
  if (/вулкан|лава|извержение/.test(t)) scene = "lava";
  if (/луг|цветы|поле цветов|весна/.test(t)) scene = "meadow";
  if (style === "neon") scene = "neon";
  const palette = palettes[scene];
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const horizon = H * (format === "portrait" ? 0.68 : 0.72);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, palette[0]); sky.addColorStop(0.55, palette[1]); sky.addColorStop(1, palette[2]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

  // Небо: звёзды, облака, солнце или луна.
  const starCount = Math.round((scene === "space" || scene === "city" || style === "neon" ? 260 : 90) * detail);
  for (let i = 0; i < starCount; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.18 + rand() * 0.75})`;
    ctx.beginPath(); ctx.arc(rand() * W, rand() * horizon * 0.92, (rand() * 2.3 + 0.4) * detail, 0, Math.PI * 2); ctx.fill();
  }
  const orbX = W * (0.22 + rand() * 0.56), orbY = H * (0.18 + rand() * 0.18), orbR = Math.min(W, H) * (0.09 + rand() * 0.07);
  const orb = ctx.createRadialGradient(orbX - orbR / 3, orbY - orbR / 3, orbR / 8, orbX, orbY, orbR * 1.8);
  orb.addColorStop(0, palette[3]); orb.addColorStop(0.35, palette[4]); orb.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(orbX, orbY, orbR * 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = palette[3]; ctx.beginPath(); ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2); ctx.fill();
  if ((scene === "space" && !isCat) || /планет|космос/.test(t)) {
    ctx.strokeStyle = palette[2]; ctx.lineWidth = Math.max(5, W * 0.008); ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.ellipse(orbX, orbY + orbR * 0.18, orbR * 1.75, orbR * 0.42, -0.28, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.08 + rand() * 0.18})`;
      ctx.beginPath(); ctx.arc(orbX + (rand() - 0.5) * orbR * 1.5, orbY + (rand() - 0.5) * orbR * 1.3, rand() * orbR * 0.16 + 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 9; i++) {
    const cx = rand() * W, cy = rand() * horizon * 0.55 + 30 * detail, cw = (90 + rand() * 220) * detail;
    ctx.fillStyle = `rgba(255,255,255,${style === "watercolor" ? 0.16 : 0.1 + rand() * 0.12})`;
    for (let j = 0; j < 5; j++) {
      ctx.beginPath(); ctx.ellipse(cx + (j - 2) * cw * 0.18, cy + rand() * 18 * detail, cw * (0.22 + rand() * 0.16), cw * 0.11, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Дальний план: горы или силуэт города.
  const ridge = (base, amp, color, alpha) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += W / 18) ctx.lineTo(x, base - Math.abs(Math.sin(x / 170 + rand() * 3)) * amp - rand() * amp * 0.35);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill(); ctx.restore();
  };
  if (scene === "city") {
    for (let layer = 0; layer < 3; layer++) {
      const base = horizon + layer * H * 0.055;
      ctx.fillStyle = layer === 2 ? "rgba(2,6,20,0.96)" : `rgba(8,18,48,${0.55 + layer * 0.18})`;
      let x = -20 * detail;
      while (x < W + 40) {
        const bw = (54 + rand() * 110) * detail, bh = H * (0.16 + rand() * 0.34) * (0.75 + layer * 0.18);
        ctx.fillRect(x, base - bh, bw, bh + H - base);
        if (layer === 2) {
          for (let wy = base - bh + 16 * detail; wy < base - 12 * detail; wy += 24 * detail) {
            for (let wx = x + 10 * detail; wx < x + bw - 10 * detail; wx += 20 * detail) {
              if (rand() < 0.48) { ctx.fillStyle = rand() < 0.25 ? palette[4] : "#fde68a"; ctx.globalAlpha = 0.55 + rand() * 0.45; ctx.fillRect(wx, wy, 7 * detail, 10 * detail); ctx.globalAlpha = 1; }
            }
          }
          ctx.fillStyle = "rgba(2,6,20,0.96)";
        }
        x += bw + (6 + rand() * 18) * detail;
      }
    }
  } else {
    ridge(horizon, H * 0.24, palette[1], 0.5);
    ridge(horizon + H * 0.07, H * 0.18, "rgba(3,10,28,0.72)", 0.82);
  }

  // Средний и передний планы по сцене.
  if (scene === "ocean") {
    const water = ctx.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, palette[2]); water.addColorStop(1, palette[0]);
    ctx.fillStyle = water; ctx.fillRect(0, horizon, W, H - horizon);
    for (let i = 0; i < 110; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + rand() * 0.35})`; ctx.lineWidth = (1 + rand() * 2) * detail;
      const y = horizon + rand() * (H - horizon), x = rand() * W, len = (24 + rand() * 110) * detail;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + len / 2, y - (5 + rand() * 8) * detail, x + len, y); ctx.stroke();
    }
    // Лодка с парусом.
    const bx = W * (0.34 + rand() * 0.3), by = horizon + (H - horizon) * 0.42, bs = Math.min(W, H) / 9;
    ctx.fillStyle = "#0f172a"; ctx.beginPath(); ctx.moveTo(bx - bs, by); ctx.lineTo(bx + bs, by); ctx.lineTo(bx + bs * 0.62, by + bs * 0.34); ctx.lineTo(bx - bs * 0.62, by + bs * 0.34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#f8fafc"; ctx.lineWidth = 4 * detail; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - bs * 1.55); ctx.stroke();
    ctx.fillStyle = palette[3]; ctx.beginPath(); ctx.moveTo(bx + 5, by - bs * 1.5); ctx.lineTo(bx + bs * 0.82, by - bs * 0.12); ctx.lineTo(bx + 5, by - bs * 0.12); ctx.closePath(); ctx.fill();
  } else if (scene === "forest" || scene === "snow") {
    ctx.fillStyle = scene === "snow" ? "rgba(226,242,255,0.92)" : "rgba(2,24,18,0.94)";
    ctx.fillRect(0, horizon, W, H - horizon);
    for (let i = 0; i < 42; i++) {
      const x = rand() * W, y = horizon + rand() * (H - horizon) * 0.72, s = (34 + rand() * 92) * detail;
      ctx.fillStyle = scene === "snow" ? "#164e63" : "#052e22";
      ctx.fillRect(x - 4 * detail, y, 8 * detail, s * 0.35);
      for (let j = 0; j < 3; j++) {
        ctx.beginPath(); ctx.moveTo(x, y - s - j * s * 0.28); ctx.lineTo(x - s * (0.42 - j * 0.08), y - j * s * 0.28); ctx.lineTo(x + s * (0.42 - j * 0.08), y - j * s * 0.28); ctx.closePath(); ctx.fill();
      }
      if (scene === "snow") { ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.beginPath(); ctx.arc(x, y - s * 1.55, s * 0.12, 0, Math.PI * 2); ctx.fill(); }
    }
  } else if (scene === "desert") {
    for (let layer = 0; layer < 4; layer++) {
      ctx.fillStyle = `rgba(${146 + layer * 24},${64 + layer * 18},14,${0.55 + layer * 0.13})`;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 32 * detail) ctx.lineTo(x, horizon + layer * H * 0.055 + Math.sin(x / 190 + layer) * H * 0.045);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    }
  } else {
    ridge(H * 0.94, H * 0.2, "rgba(2,8,24,0.96)", 1);
    // Дорога света к горизонту для композиции.
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath(); ctx.moveTo(W * 0.46, horizon); ctx.lineTo(W * 0.54, horizon); ctx.lineTo(W * 0.78, H); ctx.lineTo(W * 0.22, H); ctx.closePath(); ctx.fill();
  }

  // Герой сцены по словам: ракета, кот-силуэт или дом.
  if (/ракет|космонавт|полёт|полет/.test(t)) {
    const x = W * 0.68, y = H * 0.42, s = Math.min(W, H) / 7;
    ctx.save(); ctx.translate(x, y); ctx.rotate(0.5);
    ctx.fillStyle = "#f8fafc"; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.34, s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = palette[2]; ctx.beginPath(); ctx.arc(0, -s * 0.28, s * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = palette[4]; ctx.beginPath(); ctx.moveTo(-s * 0.3, s * 0.55); ctx.lineTo(-s * 0.75, s * 1.05); ctx.lineTo(-s * 0.12, s * 0.92); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(s * 0.3, s * 0.55); ctx.lineTo(s * 0.75, s * 1.05); ctx.lineTo(s * 0.12, s * 0.92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.moveTo(-s * 0.2, s * 0.95); ctx.lineTo(0, s * 1.65); ctx.lineTo(s * 0.2, s * 0.95); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (/дом|домик|замок/.test(t)) {
    const x = W * 0.5, y = horizon + (H - horizon) * 0.28, s = Math.min(W, H) / 7;
    ctx.fillStyle = "#0f172a"; ctx.fillRect(x - s, y, s * 2, s * 1.25);
    ctx.fillStyle = palette[1]; ctx.beginPath(); ctx.moveTo(x - s * 1.18, y); ctx.lineTo(x, y - s * 0.9); ctx.lineTo(x + s * 1.18, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fde68a"; ctx.fillRect(x - s * 0.62, y + s * 0.32, s * 0.38, s * 0.38); ctx.fillRect(x + s * 0.28, y + s * 0.32, s * 0.38, s * 0.38);
    ctx.fillStyle = "#020617"; ctx.fillRect(x - s * 0.18, y + s * 0.55, s * 0.36, s * 0.7);
  }

  // Кинематографичная глубина собственной сцены: воздушная перспектива,
  // лучи света, туман, отражение, птицы/частицы и тёмная рамка переднего
  // плана. Всё рисуется кодом в браузере, без внешней видеомодели.
  const haze = ctx.createLinearGradient(0, horizon * 0.42, 0, H);
  haze.addColorStop(0, "rgba(255,255,255,0)");
  haze.addColorStop(0.55, scene === "desert" ? "rgba(255,214,150,0.13)" : "rgba(190,225,255,0.14)");
  haze.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = haze; ctx.fillRect(0, horizon * 0.42, W, H - horizon * 0.42);
  for (let i = 0; i < 5; i++) {
    const fy = horizon - H * 0.08 + i * H * 0.075;
    const fog = ctx.createRadialGradient(W * (0.18 + rand() * 0.64), fy, 10 * detail, W * 0.5, fy, W * 0.62);
    fog.addColorStop(0, `rgba(235,245,255,${0.10 + rand() * 0.10})`);
    fog.addColorStop(1, "rgba(235,245,255,0)");
    ctx.fillStyle = fog;
    ctx.beginPath(); ctx.ellipse(W * 0.5, fy, W * 0.62, H * (0.035 + rand() * 0.025), 0, 0, Math.PI * 2); ctx.fill();
  }
  // Лучи от главного источника света и мягкое свечение вокруг него.
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 7; i++) {
    const angle = -0.9 + i * 0.3 + rand() * 0.08;
    const ray = ctx.createLinearGradient(orbX, orbY, orbX + Math.cos(angle) * W * 0.85, orbY + Math.sin(angle) * H * 0.85);
    ray.addColorStop(0, "rgba(255,244,200,0.16)");
    ray.addColorStop(1, "rgba(255,244,200,0)");
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(orbX, orbY);
    ctx.lineTo(orbX + Math.cos(angle - 0.035) * W, orbY + Math.sin(angle - 0.035) * H);
    ctx.lineTo(orbX + Math.cos(angle + 0.035) * W, orbY + Math.sin(angle + 0.035) * H);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Отражение света на воде, снегу или мокрой земле.
  if (scene === "ocean" || scene === "snow" || scene === "city") {
    for (let i = 0; i < 54; i++) {
      const y = horizon + Math.pow(rand(), 1.6) * (H - horizon);
      const spread = (y - horizon) * 0.55 + 24 * detail;
      const x = orbX + (rand() - 0.5) * spread * 2;
      ctx.strokeStyle = `rgba(255,240,190,${0.10 + rand() * 0.32})`;
      ctx.lineWidth = (1 + rand() * 2.4) * detail;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (18 + rand() * 74) * detail, y); ctx.stroke();
    }
  }
  // Птицы вдали или светящиеся частицы — мелкий живой слой композиции.
  ctx.strokeStyle = "rgba(240,249,255,0.72)"; ctx.lineWidth = 2.2 * detail; ctx.lineCap = "round";
  for (let i = 0; i < (scene === "space" ? 0 : 11); i++) {
    const bx2 = rand() * W, by2 = H * (0.12 + rand() * 0.3), bs2 = (7 + rand() * 11) * detail;
    ctx.beginPath();
    ctx.moveTo(bx2 - bs2, by2); ctx.quadraticCurveTo(bx2 - bs2 * 0.35, by2 - bs2 * 0.55, bx2, by2);
    ctx.quadraticCurveTo(bx2 + bs2 * 0.35, by2 - bs2 * 0.55, bx2 + bs2, by2);
    ctx.stroke();
  }
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.05 + rand() * 0.22})`;
    ctx.beginPath(); ctx.arc(rand() * W, rand() * H, (0.7 + rand() * 2.2) * detail, 0, Math.PI * 2); ctx.fill();
  }
  // Передний план по краям: ветки, скалы или силуэты крыш дают глубину.
  ctx.fillStyle = "rgba(1,5,16,0.88)";
  for (const side of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(side ? W : 0, H);
    ctx.lineTo(side ? W : 0, H * (0.58 + rand() * 0.12));
    for (let i = 1; i <= 5; i++) {
      const px = side ? W - i * W * 0.035 : i * W * 0.035;
      const py = H * (0.66 + rand() * 0.2);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(side ? W * 0.82 : W * 0.18, H);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = "rgba(1,5,16,0.82)"; ctx.lineCap = "round";
  for (let i = 0; i < 12; i++) {
    const side = i % 2;
    const sx = side ? W : 0, sy = H * (0.04 + rand() * 0.3);
    const ex = sx + (side ? -1 : 1) * W * (0.10 + rand() * 0.16), ey = sy + H * (0.05 + rand() * 0.12);
    ctx.lineWidth = (3 + rand() * 6) * detail;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + ex) / 2, sy - H * 0.03, ex, ey); ctx.stroke();
    for (let j = 0; j < 5; j++) {
      const lx = sx + (ex - sx) * (0.35 + j * 0.14), ly = sy + (ey - sy) * (0.35 + j * 0.14);
      ctx.fillStyle = "rgba(1,10,18,0.78)";
      ctx.beginPath(); ctx.ellipse(lx, ly, (12 + rand() * 20) * detail, (5 + rand() * 8) * detail, rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Кормёж генераторов 1.5: живые слои по сцене — сияние, дождь, листья,
  // пузыри, искры лавы, лепестки и падающие звёзды.
  if (scene === "aurora") {
    for (let band = 0; band < 4; band++) {
      ctx.save(); ctx.globalAlpha = 0.34 - band * 0.06;
      const grad = ctx.createLinearGradient(0, H * (0.08 + band * 0.07), W, H * (0.34 + band * 0.07));
      grad.addColorStop(0, "rgba(52,211,153,0)"); grad.addColorStop(0.5, band % 2 ? "#a78bfa" : "#34d399"); grad.addColorStop(1, "rgba(34,211,238,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(0, H * (0.22 + band * 0.06));
      for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, H * (0.16 + band * 0.06) + Math.sin(x / W * 6 + band * 1.7 + rand()) * H * 0.045);
      ctx.lineTo(W, H * (0.42 + band * 0.05)); ctx.lineTo(0, H * (0.42 + band * 0.05)); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
  if (scene === "rain") {
    ctx.strokeStyle = "rgba(186,230,253,0.55)"; ctx.lineCap = "round";
    for (let i = 0; i < 260 * detail; i++) {
      const x = rand() * W, y = rand() * H, len = (18 + rand() * 42) * detail;
      ctx.lineWidth = (0.8 + rand() * 1.6) * detail;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * 0.22, y + len); ctx.stroke();
    }
    for (let i = 0; i < 46; i++) {
      const x = rand() * W, y = horizon + rand() * (H - horizon);
      ctx.strokeStyle = "rgba(186,230,253,0.35)"; ctx.lineWidth = 1.4 * detail;
      ctx.beginPath(); ctx.ellipse(x, y, (10 + rand() * 34) * detail, (3 + rand() * 7) * detail, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
  if (scene === "autumn" || scene === "meadow") {
    const colors = scene === "autumn" ? ["#f97316","#facc15","#dc2626","#fde68a"] : ["#f9a8d4","#fde68a","#ffffff","#c4b5fd"];
    for (let i = 0; i < 150 * detail; i++) {
      ctx.save(); ctx.translate(rand() * W, rand() * H); ctx.rotate(rand() * Math.PI * 2);
      ctx.fillStyle = colors[i % colors.length]; ctx.globalAlpha = 0.35 + rand() * 0.55;
      ctx.beginPath(); ctx.ellipse(0, 0, (5 + rand() * 13) * detail, (2.5 + rand() * 6) * detail, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  if (scene === "underwater") {
    for (let i = 0; i < 180 * detail; i++) {
      const x = rand() * W, y = rand() * H, r = (2 + rand() * 14) * detail;
      ctx.strokeStyle = `rgba(207,250,254,${0.25 + rand() * 0.5})`; ctx.lineWidth = 1.6 * detail;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, Math.max(1, r * 0.18), 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 7; i++) {
      const x = rand() * W, y = H * (0.25 + rand() * 0.5), len = (46 + rand() * 90) * detail;
      ctx.fillStyle = i % 2 ? "rgba(244,114,182,0.75)" : "rgba(250,204,21,0.75)";
      ctx.beginPath(); ctx.ellipse(x, y, len / 2, len / 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x - len * 0.78, y - len / 4); ctx.lineTo(x - len * 0.78, y + len / 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#082f49"; ctx.beginPath(); ctx.arc(x + len * 0.28, y - len * 0.04, 3.5 * detail, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (scene === "lava") {
    for (let i = 0; i < 220 * detail; i++) {
      ctx.fillStyle = `rgba(255,${120 + Math.floor(rand() * 110)},40,${0.35 + rand() * 0.6})`;
      ctx.beginPath(); ctx.arc(rand() * W, horizon * 0.45 + rand() * H * 0.55, (1 + rand() * 4.5) * detail, 0, Math.PI * 2); ctx.fill();
    }
    const lavaGlow = ctx.createRadialGradient(W / 2, H, 20, W / 2, H, W * 0.75);
    lavaGlow.addColorStop(0, "rgba(249,115,22,0.5)"); lavaGlow.addColorStop(1, "rgba(249,115,22,0)");
    ctx.fillStyle = lavaGlow; ctx.fillRect(0, 0, W, H);
  }
  if (scene === "space" || scene === "aurora" || scene === "city") {
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      const x = rand() * W, y = rand() * horizon * 0.5, len = (70 + rand() * 150) * detail;
      const grad = ctx.createLinearGradient(x, y, x - len, y + len * 0.42);
      grad.addColorStop(0, "rgba(255,255,255,0.95)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = grad; ctx.lineWidth = (1.6 + rand() * 2) * detail;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len, y + len * 0.42); ctx.stroke();
    }
  }
  // Тёплый свет справа и холодная тень слева: простая цветокоррекция сцены.
  const grade = ctx.createLinearGradient(0, 0, W, H);
  grade.addColorStop(0, "rgba(14,80,140,0.16)");
  grade.addColorStop(0.52, "rgba(255,255,255,0)");
  grade.addColorStop(1, "rgba(255,138,42,0.15)");
  ctx.fillStyle = grade; ctx.fillRect(0, 0, W, H);

  // Главный герой — кот крупным планом поверх фона, как можно ближе
  // к реальности в процедурном масштабе: объём, шерсть штрихами,
  // детальная морда, глаза с бликами, усы, свет и тень. Это честно
  // рисунок кодом, а не фотореализм нейросети.
  if (isCat) {
    const cx = W / 2;
    const headR = Math.min(W, H) * 0.205;
    const headY = H * (format === "landscape" ? 0.40 : 0.42);
    const groundY = H * 0.945;
    const fur = /чёрн|черн|black/.test(t)
      ? { base: "#3f3f46", dark: "#18181b", light: "#71717a", belly: "#52525b", stripe: "rgba(0,0,0,0.45)" }
      : /бел|white/.test(t)
      ? { base: "#e7e5e4", dark: "#a8a29e", light: "#ffffff", belly: "#fafaf9", stripe: "rgba(120,113,108,0.35)" }
      : /сер|grey|gray/.test(t)
      ? { base: "#78716c", dark: "#44403c", light: "#a8a29e", belly: "#d6d3d1", stripe: "rgba(41,37,36,0.42)" }
      : { base: "#d97706", dark: "#92400e", light: "#fbbf24", belly: "#fde68a", stripe: "rgba(120,53,15,0.48)" };
    const furStroke = (x, y, angle, len, color, alpha, width) => {
      ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color;
      ctx.lineWidth = width; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(angle) * len * 0.55, y + Math.sin(angle) * len * 0.55 + len * 0.12,
        x + Math.cos(angle) * len, y + Math.sin(angle) * len + len * 0.22);
      ctx.stroke(); ctx.restore();
    };
    // Тень на земле и тёплый контровой свет за котом.
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath(); ctx.ellipse(cx, groundY, headR * 1.55, headR * 0.30, 0, 0, Math.PI * 2); ctx.fill();
    const glow = ctx.createRadialGradient(cx, headY + headR, headR * 0.4, cx, headY + headR, headR * 3.1);
    glow.addColorStop(0, "rgba(255,214,150,0.30)"); glow.addColorStop(1, "rgba(255,214,150,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    // Хвост, обвивающий лапы сбоку, с кольцами полос.
    ctx.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.08 + i / 26 * 0.92);
      const tx = cx + Math.cos(a) * headR * 1.42;
      const ty = groundY - headR * 0.16 - Math.sin(a) * headR * 0.34;
      ctx.strokeStyle = i % 5 < 2 ? fur.dark : fur.base;
      ctx.lineWidth = headR * 0.30;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      const a2 = Math.PI * (0.08 + (i + 1) / 26 * 0.92);
      ctx.lineTo(cx + Math.cos(a2) * headR * 1.42, groundY - headR * 0.16 - Math.sin(a2) * headR * 0.34);
      ctx.stroke();
    }
    // Тело сидящего кота с объёмом: градиент, грудь, передние лапы.
    const bodyGrad = ctx.createLinearGradient(cx - headR * 1.3, headY, cx + headR * 1.3, groundY);
    bodyGrad.addColorStop(0, fur.light); bodyGrad.addColorStop(0.45, fur.base); bodyGrad.addColorStop(1, fur.dark);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath(); ctx.ellipse(cx, groundY - headR * 1.02, headR * 1.18, headR * 1.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fur.belly;
    ctx.beginPath(); ctx.ellipse(cx, groundY - headR * 1.06, headR * 0.58, headR * 0.98, 0, 0, Math.PI * 2); ctx.fill();
    // Полосы и шерсть на теле, обрезанные по силуэту тела.
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, groundY - headR * 1.02, headR * 1.18, headR * 1.28, 0, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = fur.stripe; ctx.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      const y = groundY - headR * (2.05 - i * 0.22);
      ctx.lineWidth = headR * 0.075;
      ctx.beginPath(); ctx.moveTo(cx - headR * 1.2, y);
      ctx.quadraticCurveTo(cx - headR * 0.62, y + headR * 0.20, cx - headR * 0.50, y + headR * 0.34); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + headR * 1.2, y);
      ctx.quadraticCurveTo(cx + headR * 0.62, y + headR * 0.20, cx + headR * 0.50, y + headR * 0.34); ctx.stroke();
    }
    for (let i = 0; i < 420; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const x = cx + Math.cos(a) * r * headR * 1.14;
      const y = groundY - headR * 1.02 + Math.sin(a) * r * headR * 1.24;
      furStroke(x, y, Math.PI / 2 + (x - cx) / headR * 0.45, headR * (0.10 + rand() * 0.13),
        rand() < 0.5 ? fur.dark : fur.light, 0.16 + rand() * 0.22, Math.max(1.2, headR * 0.016));
    }
    ctx.restore();
    // Передние лапы и пальцы.
    for (const side of [-1, 1]) {
      const lx = cx + side * headR * 0.34;
      const legGrad = ctx.createLinearGradient(lx - headR * 0.2, 0, lx + headR * 0.2, 0);
      legGrad.addColorStop(0, fur.dark); legGrad.addColorStop(0.5, fur.base); legGrad.addColorStop(1, fur.light);
      ctx.fillStyle = legGrad;
      ctx.beginPath(); ctx.ellipse(lx, groundY - headR * 0.52, headR * 0.21, headR * 0.58, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(lx, groundY - headR * 0.10, headR * 0.30, headR * 0.17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = Math.max(1.5, headR * 0.02);
      for (const toe of [-0.11, 0.02]) {
        ctx.beginPath(); ctx.moveTo(lx + toe * headR, groundY - headR * 0.20);
        ctx.lineTo(lx + toe * headR, groundY - headR * 0.045); ctx.stroke();
      }
    }
    // Уши с розовой серединой и кисточками шерсти.
    for (const side of [-1, 1]) {
      const ex = cx + side * headR * 0.68, ey = headY - headR * 0.72;
      const earGrad = ctx.createLinearGradient(ex, ey - headR, ex, ey + headR * 0.4);
      earGrad.addColorStop(0, fur.light); earGrad.addColorStop(1, fur.dark);
      ctx.fillStyle = earGrad;
      ctx.beginPath();
      ctx.moveTo(ex - side * headR * 0.42, ey + headR * 0.34);
      ctx.quadraticCurveTo(ex + side * headR * 0.05, ey - headR * 0.72, ex + side * headR * 0.30, ey - headR * 0.92);
      ctx.quadraticCurveTo(ex + side * headR * 0.52, ey - headR * 0.10, ex + side * headR * 0.46, ey + headR * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#f9a8d4";
      ctx.beginPath();
      ctx.moveTo(ex - side * headR * 0.16, ey + headR * 0.20);
      ctx.quadraticCurveTo(ex + side * headR * 0.12, ey - headR * 0.42, ex + side * headR * 0.27, ey - headR * 0.62);
      ctx.quadraticCurveTo(ex + side * headR * 0.34, ey - headR * 0.05, ex + side * headR * 0.28, ey + headR * 0.26);
      ctx.closePath(); ctx.fill();
      for (let i = 0; i < 26; i++) {
        furStroke(ex + (rand() - 0.5) * headR * 0.5, ey - rand() * headR * 0.55,
          -Math.PI / 2 + side * 0.35, headR * (0.10 + rand() * 0.16), fur.light, 0.35, Math.max(1.2, headR * 0.015));
      }
    }
    // Голова: объёмный градиент, щёки, шерсть по краю.
    const headGrad = ctx.createRadialGradient(cx - headR * 0.38, headY - headR * 0.42, headR * 0.18, cx, headY, headR * 1.22);
    headGrad.addColorStop(0, fur.light); headGrad.addColorStop(0.55, fur.base); headGrad.addColorStop(1, fur.dark);
    ctx.fillStyle = headGrad;
    ctx.beginPath(); ctx.ellipse(cx, headY, headR * 1.04, headR * 0.94, 0, 0, Math.PI * 2); ctx.fill();
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(cx + side * headR * 0.72, headY + headR * 0.34, headR * 0.42, headR * 0.36, side * 0.35, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, headY, headR * 1.04, headR * 0.94, 0, 0, Math.PI * 2); ctx.clip();
    // Полосы на лбу, как у настоящего полосатого кота.
    ctx.strokeStyle = fur.stripe; ctx.lineCap = "round"; ctx.lineWidth = headR * 0.07;
    for (const dx of [-0.42, -0.15, 0.15, 0.42]) {
      ctx.beginPath(); ctx.moveTo(cx + dx * headR, headY - headR * 0.94);
      ctx.quadraticCurveTo(cx + dx * headR * 0.92, headY - headR * 0.62, cx + dx * headR * 0.82, headY - headR * 0.40); ctx.stroke();
    }
    for (let i = 0; i < 520; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const x = cx + Math.cos(a) * r * headR;
      const y = headY + Math.sin(a) * r * headR * 0.9;
      furStroke(x, y, Math.atan2(y - headY, x - cx) + 0.5, headR * (0.07 + rand() * 0.10),
        rand() < 0.5 ? fur.dark : fur.light, 0.13 + rand() * 0.20, Math.max(1.1, headR * 0.014));
    }
    ctx.restore();
    // Шерсть по контуру головы.
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      if (a > Math.PI * 0.32 && a < Math.PI * 0.68) continue;
      const x = cx + Math.cos(a) * headR * 1.02, y = headY + Math.sin(a) * headR * 0.92;
      furStroke(x, y, a, headR * (0.10 + rand() * 0.10), fur.base, 0.75, Math.max(1.4, headR * 0.02));
    }
    // Мордочка: светлый нос-рот, нос, рот, подбородок.
    ctx.fillStyle = fur.belly;
    ctx.beginPath(); ctx.ellipse(cx, headY + headR * 0.42, headR * 0.46, headR * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#be185d";
    ctx.beginPath();
    ctx.moveTo(cx - headR * 0.15, headY + headR * 0.24);
    ctx.quadraticCurveTo(cx, headY + headR * 0.17, cx + headR * 0.15, headY + headR * 0.24);
    ctx.quadraticCurveTo(cx + headR * 0.08, headY + headR * 0.40, cx, headY + headR * 0.42);
    ctx.quadraticCurveTo(cx - headR * 0.08, headY + headR * 0.40, cx - headR * 0.15, headY + headR * 0.24);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.beginPath(); ctx.ellipse(cx - headR * 0.05, headY + headR * 0.25, headR * 0.045, headR * 0.025, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(69,26,3,0.78)"; ctx.lineWidth = Math.max(2, headR * 0.026); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, headY + headR * 0.42); ctx.lineTo(cx, headY + headR * 0.52); ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(cx, headY + headR * 0.52);
      ctx.quadraticCurveTo(cx + side * headR * 0.14, headY + headR * 0.63, cx + side * headR * 0.27, headY + headR * 0.55); ctx.stroke();
    }
    // Глаза: миндалевидные, радужка, вертикальный зрачок, блики, веки.
    for (const side of [-1, 1]) {
      const ex = cx + side * headR * 0.42, ey = headY - headR * 0.08;
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath(); ctx.ellipse(ex, ey, headR * 0.235, headR * 0.20, side * -0.08, 0, Math.PI * 2); ctx.fill();
      const iris = ctx.createRadialGradient(ex - headR * 0.05, ey - headR * 0.06, headR * 0.02, ex, ey, headR * 0.19);
      iris.addColorStop(0, "#fde68a"); iris.addColorStop(0.45, "#65a30d"); iris.addColorStop(1, "#365314");
      ctx.fillStyle = iris;
      ctx.beginPath(); ctx.ellipse(ex, ey, headR * 0.185, headR * 0.19, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#09090b";
      ctx.beginPath(); ctx.ellipse(ex, ey, headR * 0.045, headR * 0.145, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.96)";
      ctx.beginPath(); ctx.arc(ex - headR * 0.065, ey - headR * 0.075, headR * 0.042, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath(); ctx.arc(ex + headR * 0.07, ey + headR * 0.07, headR * 0.025, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(41,37,36,0.88)"; ctx.lineWidth = Math.max(2.4, headR * 0.035);
      ctx.beginPath(); ctx.ellipse(ex, ey, headR * 0.235, headR * 0.20, side * -0.08, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.strokeStyle = "rgba(41,37,36,0.42)"; ctx.lineWidth = Math.max(1.4, headR * 0.018);
      ctx.beginPath(); ctx.ellipse(ex, ey, headR * 0.235, headR * 0.20, side * -0.08, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    }
    // Усы и бровные вибриссы.
    ctx.strokeStyle = "rgba(255,255,255,0.92)"; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const sy = headY + headR * (0.28 + i * 0.075);
        ctx.lineWidth = Math.max(1.4, headR * 0.016);
        ctx.beginPath(); ctx.moveTo(cx + side * headR * 0.22, sy);
        ctx.quadraticCurveTo(cx + side * headR * 0.82, sy - headR * (0.10 - i * 0.045),
          cx + side * headR * (1.28 + (i % 3) * 0.10), sy - headR * (0.16 - i * 0.075));
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        ctx.lineWidth = Math.max(1.2, headR * 0.013);
        ctx.beginPath(); ctx.moveTo(cx + side * headR * 0.42, headY - headR * 0.34);
        ctx.quadraticCurveTo(cx + side * headR * 0.82, headY - headR * (0.58 + i * 0.08),
          cx + side * headR * 1.18, headY - headR * (0.52 + i * 0.10));
        ctx.stroke();
      }
    }
    // Контровой свет по краю и мягкая тень снизу — объём.
    ctx.strokeStyle = "rgba(255,224,170,0.55)"; ctx.lineWidth = Math.max(2, headR * 0.028);
    ctx.beginPath(); ctx.ellipse(cx, headY, headR * 1.05, headR * 0.95, 0, Math.PI * 1.12, Math.PI * 1.72); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, groundY - headR * 1.02, headR * 1.19, headR * 1.29, 0, Math.PI * 1.08, Math.PI * 1.62); ctx.stroke();
  }

  // Стиль: постер, неон, акварель, пиксель, минимализм, кино.
  if (style === "poster") {
    ctx.strokeStyle = palette[3]; ctx.lineWidth = 18 * detail; ctx.strokeRect(24 * detail, 24 * detail, W - 48 * detail, H - 48 * detail);
    ctx.fillStyle = "rgba(0,0,0,0.32)"; ctx.fillRect(0, H - 170 * detail, W, 170 * detail);
  }
  if (style === "neon") {
    ctx.save(); ctx.shadowColor = palette[2]; ctx.shadowBlur = 34 * detail; ctx.strokeStyle = palette[2]; ctx.lineWidth = 5 * detail;
    ctx.strokeRect(38 * detail, 38 * detail, W - 76 * detail, H - 76 * detail); ctx.restore();
  }
  if (style === "watercolor") {
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.025 + rand() * 0.06})`;
      ctx.beginPath(); ctx.ellipse(rand() * W, rand() * H, (30 + rand() * 130) * detail, (12 + rand() * 46) * detail, rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (style === "minimal") {
    ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(0, H * 0.82, W, H * 0.18);
  }
  // Виньетка и подпись.
  const vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vignette.addColorStop(0, "rgba(0,0,0,0)"); vignette.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = palette[3];
  ctx.font = `800 ${Math.round(Math.min(W, H) * 0.045)}px system-ui, sans-serif`;
  ctx.fillText("Tabi", 44 * detail, H - 58 * detail);
  ctx.font = `${Math.round(Math.min(W, H) * 0.027)}px system-ui, sans-serif`;
  ctx.globalAlpha = 0.88;
  ctx.fillText(isCat ? "Кот" : String(prompt).replace(/\s+/g, " ").slice(0, 54), 44 * detail, H - 22 * detail);
  ctx.globalAlpha = 1;
  if (style === "pixel") {
    const small = document.createElement("canvas"); small.width = 160; small.height = Math.round(160 * H / W);
    const sctx = small.getContext("2d"); sctx.drawImage(canvas, 0, 0, small.width, small.height);
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, W, H); ctx.drawImage(small, 0, 0, W, H);
  }
  return options.returnCanvas ? canvas : canvas.toDataURL("image/png");
}
async function makeImage(prompt) {
  const hero = imageHero(prompt);
  const cityish = /реальн|настоящ|reale|фото города|изображение города|город|пассау|пасау|passau|мюнхен|регенсбург|нюрнберг|аугсбург|берлин|гамбург|париж|лондон/i.test(prompt)
    && !/кот|котик|кошка|кто/i.test(prompt);
  addMessage("user", "Картинка: " + prompt);
  addMessage("assistant", hero.understoodWho
    ? "Понял «Кто» как кота. Делаю фото внешним генератором FLUX, это временный плагин, потом будет наш собственный. Мозг Tabi при этом полностью свой…"
    : cityish
      ? "Ищу настоящее фото города в открытых источниках Wikimedia/Wikipedia и подпишу источник. Это будет реальное фото, а не генерация…"
      : "Делаю фото внешним генератором FLUX, это временный плагин, потом будет наш собственный. Мозг Tabi при этом полностью свой…", { noActions: true });
  try {
    const data = await api("/api/image", { method: "POST", body: JSON.stringify({ prompt }) });
    if (!data.image) throw new Error("empty");
    if (data.real) {
      addMediaMessage("img", data.image, `Настоящее фото: ${data.title || prompt}. Источник: ${data.source || "Wikimedia / Wikipedia"} — ${data.source_url || ""}. Это реальное фото из открытого источника, не генерация Tabi и не FLUX. Картинка не сохраняется в истории чата, скачай её, если нужна.`);
    } else {
      addMediaMessage("img", data.image, "Готово: фото внешнего генератора FLUX (временный плагин), это генерация, а не настоящее фото. Картинка не сохраняется в истории чата, скачай её, если нужна.");
    }
    return;
  } catch (error) {
    if (/Настоящее фото .* не нашлось/.test(error.message || "")) {
      // Честно: реального фото нет, генерацию за него не выдаём.
      addMessage("assistant", error.message, { noActions: true });
      return;
    }
    addMessage("assistant", "Внешний генератор фото сейчас не ответил, рисую нашим процедурным генератором: кот главным героем, детальная морда, шерсть, глаза с бликами и усы.", { noActions: true });
  }
  const src = await requestImage(prompt);
  addMediaMessage("img", src, hero.kind === "cat"
    ? "Готово: наш процедурный кот главным героем, как можно ближе к реальности в нашем масштабе. Картинка не сохраняется в истории чата, скачай её, если нужна."
    : "Готово: наша процедурная сцена Tabi. Картинка не сохраняется в истории чата, скачай её, если нужна.");
}
// ===== Студия Tabi: генератор музыки и генератор видео в браузере =====
// Композицию и монтаж честно делает сам браузер, без внешних моделей:
// музыка синтезируется по нотам, видео монтируется из сгенерированных кадров
// с движением камеры, переходами, подписями и этой музыкой.
function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seededRandom(seed) {
  let a = seed || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const MUSIC_MOODS = {
  happy: { label: "радостная", root: 60, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], wave: "triangle", drums: 0.8, bright: 5200 },
  calm: { label: "спокойная", root: 57, scale: [0, 2, 3, 7, 9], chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], wave: "sine", drums: 0.25, bright: 2600 },
  epic: { label: "эпичная", root: 50, scale: [0, 2, 3, 7, 8], chords: [[0, 3, 7], [8, 12, 15], [10, 14, 17], [7, 10, 14]], wave: "sawtooth", drums: 1, bright: 4200 },
  sad: { label: "грустная", root: 55, scale: [0, 2, 3, 7, 10], chords: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [10, 14, 17]], wave: "triangle", drums: 0.35, bright: 2400 },
  electronic: { label: "электронная", root: 53, scale: [0, 3, 5, 7, 10], chords: [[0, 3, 7], [0, 3, 7], [8, 12, 15], [10, 14, 17]], wave: "square", drums: 1, bright: 6500 },
  lofi: { label: "лоу-фай", root: 55, scale: [0, 2, 3, 7, 9], chords: [[0, 3, 7, 10], [5, 8, 12, 15], [8, 12, 15, 19], [3, 7, 10, 14]], wave: "sine", drums: 0.45, bright: 2200 },
  cinematic: { label: "кинематографичная", root: 48, scale: [0, 2, 3, 7, 8], chords: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [10, 14, 17]], wave: "triangle", drums: 0.65, bright: 3600 },
  game: { label: "игровая", root: 62, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], wave: "square", drums: 0.9, bright: 7000 },
};
function midiFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
async function composeMusic({ prompt = "", mood = "happy", tempo = 104, duration = 24 }) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) throw new Error("Этот браузер не умеет генерировать музыку. Попробуй Safari, Chrome или Edge.");
  const cfg = MUSIC_MOODS[mood] || MUSIC_MOODS.happy;
  const rand = seededRandom(hashSeed(prompt + mood + tempo + Date.now().toString().slice(0, -4)));
  const sampleRate = 44100;
  const ctx = new OfflineCtx(2, Math.ceil(sampleRate * duration), sampleRate);
  const master = ctx.createGain(); master.gain.value = 0.82;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  // Лёгкое эхо для объёма.
  const delay = ctx.createDelay(1); delay.delayTime.value = 60 / tempo * 0.75;
  const feedback = ctx.createGain(); feedback.gain.value = 0.24;
  const delayGain = ctx.createGain(); delayGain.gain.value = 0.16;
  master.connect(delay); delay.connect(feedback); feedback.connect(delay);
  delay.connect(delayGain); delayGain.connect(comp);
  // Собственный реверб Tabi: импульс из затухающего шума, без чужих сэмплов.
  try {
    const impulseLength = Math.floor(sampleRate * 1.9);
    const impulse = ctx.createBuffer(2, impulseLength, sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < impulseLength; i += 1) {
        data[i] = (rand() * 2 - 1) * Math.pow(1 - i / impulseLength, 2.7);
      }
    }
    const reverb = ctx.createConvolver(); reverb.buffer = impulse;
    const reverbGain = ctx.createGain(); reverbGain.gain.value = mood === "calm" || mood === "sad" ? 0.22 : 0.15;
    const reverbFilter = ctx.createBiquadFilter(); reverbFilter.type = "lowpass"; reverbFilter.frequency.value = 5200;
    master.connect(reverb); reverb.connect(reverbFilter); reverbFilter.connect(reverbGain); reverbGain.connect(comp);
  } catch { /* без реверба композиция всё равно соберётся */ }
  const tone = (midi, start, dur, type, gain, bright = cfg.bright, pan = 0, detune = 0) => {
    if (start >= duration) return;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = midiFreq(midi); osc.detune.value = detune;
    const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = bright;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + Math.min(0.03, dur / 3));
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(filter); filter.connect(env);
    if (ctx.createStereoPanner) { const panner = ctx.createStereoPanner(); panner.pan.value = Math.max(-0.8, Math.min(0.8, pan)); env.connect(panner); panner.connect(master); }
    else env.connect(master);
    osc.start(start); osc.stop(start + dur + 0.05);
  };
  const noiseBuffer = ctx.createBuffer(1, sampleRate, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i += 1) noiseData[i] = rand() * 2 - 1;
  const noise = (start, dur, gain, freq, type = "highpass") => {
    if (start >= duration) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer;
    src.playbackRate.value = 0.8 + rand() * 0.5;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter); filter.connect(env); env.connect(master);
    src.start(start); src.stop(start + dur + 0.02);
  };
  const kick = (start, gain) => {
    const osc = ctx.createOscillator(); const env = ctx.createGain();
    osc.frequency.setValueAtTime(130, start);
    osc.frequency.exponentialRampToValueAtTime(42, start + 0.16);
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    osc.connect(env); env.connect(master); osc.start(start); osc.stop(start + 0.25);
  };
  const beat = 60 / tempo;
  const bar = beat * 4;
  const bars = Math.ceil(duration / bar);
  let melodyStep = 4;
  const motif = Array.from({ length: 8 }, () => Math.floor(rand() * cfg.scale.length * 2));
  for (let b = 0; b < bars; b += 1) {
    const chord = cfg.chords[b % cfg.chords.length];
    const barStart = b * bar;
    const part = bars <= 2 ? "chorus" : b === 0 ? "intro" : b >= bars - 1 ? "outro" : (b % 4 === 2 || b % 4 === 3) ? "chorus" : "verse";
    const level = part === "intro" ? 0.58 : part === "outro" ? 0.62 : part === "chorus" ? 1.12 : 0.88;
    const density = part === "intro" ? 0.45 : part === "chorus" ? 1 : 0.78;
    // Аккорды-пэды и бас.
    for (const note of chord) {
      tone(cfg.root + note, barStart, bar * 1.02, "sine", 0.055 * level, 1800, -0.35);
      tone(cfg.root + note + 12, barStart, bar * 1.02, "triangle", 0.022 * level, 2400, 0.35);
      if (part === "chorus") tone(cfg.root + note + 19, barStart, bar * 0.98, "sine", 0.016 * level, 3200, 0);
    }
    for (let i = 0; i < 4; i += 1) {
      tone(cfg.root + chord[0] - 12, barStart + i * beat, beat * 0.92, "sine", 0.16 * level, 900);
      if (mood === "electronic" || mood === "epic") {
        tone(cfg.root + chord[0] - 12, barStart + i * beat + beat / 2, beat * 0.4, "triangle", 0.07 * level, 1200);
      }
    }
    // Мелодия: случайная прогулка по гамме от описания, с паузами.
    for (let i = 0; i < 8; i += 1) {
      const start = barStart + i * beat / 2;
      if (rand() > density || rand() < 0.14) continue;
      if (part === "chorus") melodyStep = motif[i];
      else if (part === "verse" && i % 2 === 0) melodyStep = motif[i];
      else melodyStep += Math.floor(rand() * 5) - 2;
      melodyStep = Math.max(0, Math.min(cfg.scale.length * 2 - 1, melodyStep));
      const octave = Math.floor(melodyStep / cfg.scale.length);
      const note = cfg.root + 12 + cfg.scale[melodyStep % cfg.scale.length] + octave * 12;
      const long = rand() < 0.25;
      tone(note, start, beat * (long ? 1.7 : 0.48), cfg.wave, 0.11 * level, cfg.bright, -0.18);
      tone(note + 12, start, beat * 0.34, "sine", 0.032 * level, cfg.bright, 0.22);
      if (part === "chorus") tone(note + 7, start, beat * 0.42, "triangle", 0.026 * level, cfg.bright, 0.42);
    }
    // Арпеджио.
    for (let i = 0; i < 16; i += 1) {
      if (rand() > density || rand() < 0.22) continue;
      const note = cfg.root + 12 + chord[i % chord.length] + (i % 8 >= 4 ? 12 : 0);
      tone(note, barStart + i * beat / 4, beat * 0.24, "triangle", 0.028 * level, cfg.bright, i % 2 ? 0.55 : -0.55);
    }
    // Богаче гармония: септимы и ноны, струнный подъём и контрмелодия.
    const extension = part === "chorus" ? 14 : 11;
    tone(cfg.root + chord[0] + extension, barStart, bar * 1.02, "sine", 0.026 * level, 2800, 0.48, 4);
    tone(cfg.root + chord[1] + 12, barStart + beat * 2, beat * 1.9, "triangle", 0.02 * level, 2400, -0.5, -5);
    if (part === "chorus" || part === "verse") {
      for (let i = 0; i < 4; i += 1) {
        if (rand() < 0.18) continue;
        const answerStep = Math.max(0, Math.min(cfg.scale.length * 2 - 1, motif[(i * 2 + 3) % motif.length] - 2));
        const answerOctave = Math.floor(answerStep / cfg.scale.length);
        const answerNote = cfg.root + cfg.scale[answerStep % cfg.scale.length] + answerOctave * 12;
        const human = (rand() - 0.5) * 0.018;
        tone(answerNote, barStart + i * beat + beat * 0.5 + human, beat * 0.72, "triangle", 0.045 * level, 3400, 0.46, 3);
        tone(answerNote + 12, barStart + i * beat + beat * 0.5 + human, beat * 0.36, "sine", 0.014 * level, 4200, -0.42, -3);
      }
    }
    // Живой бас: синкопы и проход к следующему аккорду.
    const nextChord = cfg.chords[(b + 1) % cfg.chords.length];
    tone(cfg.root + chord[0] - 5, barStart + beat * 3.5, beat * 0.42, "triangle", 0.075 * level, 1100, -0.12);
    tone(cfg.root + nextChord[0] - 12, barStart + beat * 3.82, beat * 0.2, "sine", 0.09 * level, 900, 0.08);
    // Щипковые ноты поверх арпеджио и шейкер шестнадцатыми.
    for (let i = 0; i < 8; i += 1) {
      if (rand() > density || rand() < 0.3) continue;
      const pluckNote = cfg.root + 24 + chord[(i + 1) % chord.length];
      tone(pluckNote, barStart + i * beat / 2 + beat / 4, beat * 0.18, "square", 0.012 * level, 5200, i % 2 ? -0.62 : 0.62);
    }
    for (let i = 0; i < 16; i += 1) {
      if (part === "intro" && i % 2) continue;
      noise(barStart + i * beat / 4, 0.028, (i % 4 === 2 ? 0.026 : 0.013) * cfg.drums * level, 9800);
    }
    // Подъём перед припевом и мягкий удар в его начале.
    if (part === "verse" && (b + 1) % 4 === 2) {
      noise(barStart + bar - beat, beat, 0.035 * cfg.drums, 2400, "bandpass");
      tone(cfg.root + chord[0] + 24, barStart + bar - beat, beat, "sine", 0.025, 3600, 0);
    }
    if (part === "chorus" && b % 4 === 2) noise(barStart, 0.55, 0.055 * cfg.drums, 6200);

    // Кормёж музыки 1.5: струнные волны, колокольчики и живой свинг.
    if (part === "chorus" || part === "verse") {
      for (let i = 0; i < 4; i += 1) {
        const swing = i % 2 ? beat * 0.045 : 0;
        tone(cfg.root + chord[i % chord.length] + 12, barStart + i * beat + swing, beat * 1.05, "sawtooth", 0.012 * level, 1500, i % 2 ? 0.58 : -0.58, i % 2 ? 6 : -6);
        if (rand() > 0.35) tone(cfg.root + 36 + cfg.scale[Math.floor(rand() * cfg.scale.length)], barStart + i * beat + beat * 0.75 + swing, beat * 0.5, "sine", 0.016 * level, 9000, i % 2 ? -0.66 : 0.66);
      }
    }
    // Ритм: бочка, малый барабан, хэты.
    for (let i = 0; i < 4; i += 1) {
      kick(barStart + i * beat, 0.34 * cfg.drums * level);
      if (i === 1 || i === 3) noise(barStart + i * beat, 0.14, 0.13 * cfg.drums * level, 1600, "bandpass");
      noise(barStart + i * beat + beat / 2, 0.05, 0.045 * cfg.drums * level, 7500);
      noise(barStart + i * beat, 0.035, 0.025 * cfg.drums * level, 8500);
    }
    if (part === "chorus" && b % 4 === 3) {
      for (let i = 0; i < 8; i += 1) noise(barStart + bar - beat + i * beat / 8, 0.07, 0.05 * cfg.drums * level, 1900, "bandpass");
    }
    if (part === "outro") {
      tone(cfg.root + chord[0] + 12, barStart, bar * 1.15, "sine", 0.07, 2200, 0);
      for (const note of chord) tone(cfg.root + note + 12, barStart, bar * 1.18, "triangle", 0.032, 2600, note % 2 ? 0.4 : -0.4, note % 2 ? 4 : -4);
      tone(cfg.root + chord[0] + 26, barStart, bar * 1.1, "sine", 0.022, 3200, 0);
    }
  }
  return ctx.startRendering();
}
function audioBufferToWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length * channels * 2 + 44;
  const out = new ArrayBuffer(length);
  const view = new DataView(out);
  const writeText = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
  writeText(0, "RIFF"); view.setUint32(4, length - 8, true); writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  writeText(36, "data"); view.setUint32(40, length - 44, true);
  const data = [];
  for (let c = 0; c < channels; c += 1) data.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < buffer.length; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const sample = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, sample * 32767, true); offset += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}
function checkStudioLimit(kind, max) {
  if (me?.role === "owner") return;
  const key = `tabi-${kind}-${new Date().toISOString().slice(0, 10)}`;
  let count = 0;
  try { count = Number(localStorage.getItem(key)) || 0; } catch { /* без хранилища лимит не посчитать */ }
  if (count >= max) throw new Error(`Дневной лимит на сегодня исчерпан: ${max}. Завтра можно снова.`);
  try { localStorage.setItem(key, String(count + 1)); } catch { /* просто не сохранится */ }
}
// Собственное качество видео Tabi. Сцены и холст записи создаются в этом
// размере прямо в браузере; внешних видеомоделей здесь нет.
const VIDEO_QUALITIES = {
  "720p": {
    label: "720p",
    bitrate: 6000000,
    sizes: { landscape: [1280, 720], portrait: [720, 1280], square: [720, 720] },
  },
  "1080p": {
    label: "1080p",
    bitrate: 12000000,
    sizes: { landscape: [1920, 1080], portrait: [1080, 1920], square: [1080, 1080] },
  },
  "4k": {
    label: "4K Ultra HD",
    bitrate: 35000000,
    sizes: { landscape: [3840, 2160], portrait: [2160, 3840], square: [2160, 2160] },
  },
};
function videoQualityConfig(quality) {
  return VIDEO_QUALITIES[quality] || VIDEO_QUALITIES["720p"];
}
function videoSize(format, quality) {
  const config = videoQualityConfig(quality);
  return config.sizes[format] || config.sizes.landscape;
}
function updateVideoQualityHint() {
  const hint = $("video-quality-hint");
  if (!hint) return;
  const quality = $("video-quality")?.value || "720p";
  const format = $("video-format")?.value || "landscape";
  const scenes = Number($("video-scenes")?.value) || 5;
  const [width, height] = videoSize(format, quality);
  const seconds = scenes >= 7 ? 21 : scenes >= 5 ? 17 : 11.4;
  const approxMb = Math.max(1, Math.round(videoQualityConfig(quality).bitrate * seconds / 8 / 1000000));
  hint.classList.toggle("warning", quality === "4k");
  hint.textContent = quality === "4k"
    ? `4K: ${width}×${height}, примерно ${approxMb} МБ. Честно: файл большой, телефон может сильно нагреться, запись может тормозить или браузер может отказаться записывать 4K. Для надёжности закрой лишние вкладки и держи телефон на зарядке.`
    : `${videoQualityConfig(quality).label}: ${width}×${height}, примерно ${approxMb} МБ. Запись идёт прямо в браузере, предпросмотр и скачивание появятся под результатом.`;
}
function initVideoQualitySettings() {
  const qualitySelect = $("video-quality");
  if (!qualitySelect) return;
  try {
    const saved = localStorage.getItem("tabi-video-quality");
    if (VIDEO_QUALITIES[saved]) qualitySelect.value = saved;
  } catch { /* выбор просто не восстановится */ }
  const refresh = () => {
    try { localStorage.setItem("tabi-video-quality", qualitySelect.value); } catch { /* выбор просто не сохранится */ }
    updateVideoQualityHint();
  };
  qualitySelect.addEventListener("change", refresh);
  $("video-format")?.addEventListener("change", updateVideoQualityHint);
  $("video-scenes")?.addEventListener("change", updateVideoQualityHint);
  updateVideoQualityHint();
}
initVideoQualitySettings();
function studioSettings() {
  return {
    mood: $("music-mood")?.value || "happy",
    tempo: Number($("music-tempo")?.value) || 104,
    duration: Number($("music-duration")?.value) || 24,
    videoMusic: $("video-music")?.checked !== false,
    imageStyle: $("image-style")?.value || "cinematic",
    imageFormat: $("image-format")?.value || "square",
    videoFormat: $("video-format")?.value || "landscape",
    videoQuality: $("video-quality")?.value || "720p",
    videoScenes: Number($("video-scenes")?.value) || 5,
  };
}
async function makeMusic(prompt) {
  checkStudioLimit("music", 20);
  const { mood, tempo, duration } = studioSettings();
  const title = prompt || `Музыка Tabi: ${MUSIC_MOODS[mood].label}`;
  addMessage("user", "Музыка: " + title);
  addMessage("assistant", "Сочиняю богатую музыку: вступление, куплет, припев и финал; мелодия, контрмелодия, расширенные аккорды, живой бас, арпеджио, реверб и ритм…");
  const buffer = await composeMusic({ prompt: title, mood, tempo, duration });
  const src = URL.createObjectURL(audioBufferToWav(buffer));
  addMediaMessage("audio", src, `Готово: ${MUSIC_MOODS[mood].label} музыка с контрмелодией, ревербом и структурой куплет/припев, ${tempo} ударов в минуту, ${duration} секунд. Собственная композиция Tabi в браузере, не нейросеть. Нажми ▶ и скачай файл.`);
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}
// Кинематографичные слои собственного видео Tabi. Это честный монтаж и
// процедурная сцена в браузере, а не внешняя модель уровня Sora/Veo.
function makeVideoForeground(prompt, width, height, rand) {
  const scale = Math.min(1, 1920 / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(640, Math.round(width * scale));
  canvas.height = Math.max(360, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const t = String(prompt).toLowerCase();
  ctx.fillStyle = "rgba(1,5,16,0.92)";
  if (/город|улиц|дом|здан|мегаполис/.test(t)) {
    let x = -W * 0.04;
    while (x < W * 1.04) {
      const bw = W * (0.045 + rand() * 0.075);
      const bh = H * (0.16 + rand() * 0.3);
      ctx.fillRect(x, H - bh, bw, bh);
      ctx.fillRect(x + bw * 0.32, H - bh - H * 0.035, bw * 0.12, H * 0.04);
      x += bw + W * (0.006 + rand() * 0.018);
    }
  } else if (/лес|природ|дерев|гор|луг|поле|снег|зима/.test(t)) {
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H * 0.86);
    for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, H * (0.8 + Math.sin(x / 170 + rand() * 2) * 0.045 + rand() * 0.025));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 34; i++) {
      const x = rand() * W, base = H * (0.86 + rand() * 0.12), s = H * (0.1 + rand() * 0.2);
      ctx.fillRect(x - s * 0.025, base - s * 0.25, s * 0.05, s * 0.28);
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.moveTo(x, base - s - j * s * 0.22);
        ctx.lineTo(x - s * (0.34 - j * 0.06), base - s * 0.25 - j * s * 0.2);
        ctx.lineTo(x + s * (0.34 - j * 0.06), base - s * 0.25 - j * s * 0.2);
        ctx.closePath(); ctx.fill();
      }
    }
  } else {
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H * 0.88);
    for (let x = 0; x <= W; x += W / 28) ctx.lineTo(x, H * (0.84 + Math.sin(x / 210 + rand() * 3) * 0.04 + rand() * 0.035));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 18; i++) {
      const x = rand() * W, y = H * (0.84 + rand() * 0.12), s = H * (0.025 + rand() * 0.07);
      ctx.beginPath(); ctx.moveTo(x - s, H); ctx.lineTo(x, y); ctx.lineTo(x + s, H); ctx.closePath(); ctx.fill();
    }
  }
  // Ветки по верхним углам работают как кинематографичная рамка кадра.
  ctx.strokeStyle = "rgba(1,5,16,0.88)"; ctx.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const side = i % 2;
    const sx = side ? W : 0, sy = H * rand() * 0.24;
    const ex = sx + (side ? -1 : 1) * W * (0.08 + rand() * 0.15), ey = sy + H * (0.04 + rand() * 0.1);
    ctx.lineWidth = Math.max(2, H * (0.004 + rand() * 0.007));
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + ex) / 2, sy - H * 0.025, ex, ey); ctx.stroke();
    for (let j = 0; j < 5; j++) {
      const lx = sx + (ex - sx) * (0.3 + j * 0.15), ly = sy + (ey - sy) * (0.3 + j * 0.15);
      ctx.beginPath(); ctx.ellipse(lx, ly, W * (0.012 + rand() * 0.018), H * (0.008 + rand() * 0.012), rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  return canvas;
}
function makeVideoGrade(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = 960; canvas.height = Math.max(360, Math.round(960 * height / width));
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const grade = ctx.createLinearGradient(0, 0, W, H);
  grade.addColorStop(0, "rgba(10,70,130,0.20)");
  grade.addColorStop(0.48, "rgba(255,255,255,0)");
  grade.addColorStop(1, "rgba(255,126,34,0.18)");
  ctx.fillStyle = grade; ctx.fillRect(0, 0, W, H);
  const vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(0.72, "rgba(0,0,0,0.12)");
  vignette.addColorStop(1, "rgba(0,0,0,0.52)");
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  const topShadow = ctx.createLinearGradient(0, 0, 0, H * 0.28);
  topShadow.addColorStop(0, "rgba(0,0,0,0.34)"); topShadow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topShadow; ctx.fillRect(0, 0, W, H * 0.28);
  return canvas;
}
function makeFilmGrain(rand) {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = Math.floor(rand() * 255);
    image.data[i] = value; image.data[i + 1] = value; image.data[i + 2] = value;
    image.data[i + 3] = Math.floor(rand() * 42);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
async function assembleVideo(frames, prompt, mood, withMusic, videoFormat = "landscape", videoQuality = "720p") {
  // Настоящий монтаж в браузере: движение камеры, переходы, частицы,
  // подписи и сгенерированная музыка. Это не ИИ-видеомодель: движение
  // создаёт монтаж, а не нейросеть, и Tabi честно говорит об этом.
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error("Этот браузер не умеет записывать видео. Попробуй обновлённый Safari, Chrome или Edge.");
  }
  const mimeType = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]
    .find((type) => window.MediaRecorder.isTypeSupported?.(type));
  if (!mimeType) throw new Error("Этот браузер не умеет записывать видео в доступном формате.");
  const images = await Promise.all(frames.map((frame) => typeof frame === "string" ? loadImage(frame) : frame));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = videoSize(videoFormat, videoQuality);
  const quality = videoQualityConfig(videoQuality);
  const overlayScale = Math.min(canvas.width, canvas.height) / 720;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Браузер не смог создать холст для видео выбранного качества.");
  const perSceneMs = frames.length >= 7 ? 3000 : frames.length >= 5 ? 3400 : 3800;
  const fadeMs = 700;
  const totalMs = perSceneMs * images.length;
  const stream = canvas.captureStream(30);
  let audioCtx = null;
  if (withMusic) {
    try {
      const buffer = await composeMusic({ prompt, mood, tempo: studioSettings().tempo, duration: totalMs / 1000 + 0.4 });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const destination = audioCtx.createMediaStreamDestination();
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const gain = audioCtx.createGain(); gain.gain.value = 0.9;
      source.connect(gain); gain.connect(destination);
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
      var startMusic = () => { audioCtx.resume(); source.start(); };
    } catch { audioCtx = null; }
  }
  let recorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: quality.bitrate,
      audioBitsPerSecond: 192000,
    });
  } catch {
    // Некоторые браузеры не принимают заданный битрейт: тогда честно пробуем
    // тот же размер холста с битрейтом самого браузера.
    recorder = new MediaRecorder(stream, { mimeType });
  }
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const done = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = () => reject(new Error(
      videoQuality === "4k"
        ? "Браузер не смог записать 4K на этом устройстве. Попробуй 1080p или закрой лишние вкладки и повтори."
        : "Браузер остановил запись видео. Попробуй ещё раз или выбери качество ниже."
    ));
  });
  const rand = seededRandom(hashSeed(prompt + "cinematic"));
  const foreground = makeVideoForeground(prompt, canvas.width, canvas.height, rand);
  const gradeOverlay = makeVideoGrade(canvas.width, canvas.height);
  const grainTile = makeFilmGrain(rand);
  const grainPattern = ctx.createPattern(grainTile, "repeat");
  // Три глубины частиц: дальние мелкие и медленные, ближние крупнее и быстрее.
  const particles = Array.from({ length: 190 }, (_, i) => {
    const depth = i % 3;
    return {
      x: rand(), y: rand(), depth,
      r: (0.7 + depth * 1.15 + rand() * 1.8) * overlayScale,
      s: 0.006 + depth * 0.014 + rand() * 0.02,
      drift: (rand() - 0.5) * (0.008 + depth * 0.012),
      o: 0.16 + depth * 0.16 + rand() * 0.42,
    };
  });
  const fogBands = Array.from({ length: 8 }, (_, i) => ({
    y: 0.48 + i * 0.085, speed: (i % 2 ? -1 : 1) * (0.006 + i * 0.0025),
    alpha: 0.05 + i * 0.018, phase: rand() * Math.PI * 2,
  }));
  const cameraMoves = [
    { from: 1.06, to: 1.26, x: -42, y: -14 },
    { from: 1.28, to: 1.07, x: 44, y: 12 },
    { from: 1.12, to: 1.24, x: -58, y: 18 },
    { from: 1.18, to: 1.18, x: 72, y: -8 },
    { from: 1.08, to: 1.3, x: 0, y: -34 },
    { from: 1.24, to: 1.1, x: -30, y: 34 },
    { from: 1.05, to: 1.2, x: 36, y: -20 },
  ];
  const smooth = (t) => {
    const x = Math.max(0, Math.min(1, t));
    return x * x * x * (x * (x * 6 - 15) + 10);
  };
  const drawScene = (img, index, t, alpha, elapsed, focusBlur = 0) => {
    // Плавная камера: мягкий старт/стоп, лёгкое дыхание и микродвижение руки.
    const move = cameraMoves[index % cameraMoves.length];
    const eased = smooth(t);
    const breathe = 1 + Math.sin(elapsed / 2600 + index) * 0.006;
    const handheldX = Math.sin(elapsed / 910 + index * 2.1) * 3.2 * overlayScale;
    const handheldY = Math.cos(elapsed / 1170 + index) * 2.4 * overlayScale;
    const scale = Math.max(canvas.width / img.width, canvas.height / img.height)
      * (move.from + (move.to - move.from) * eased) * breathe;
    const w = img.width * scale, h = img.height * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    try {
      ctx.filter = `saturate(${1.08 + eased * 0.08}) contrast(1.06) brightness(${0.98 + eased * 0.04})${focusBlur ? ` blur(${focusBlur * overlayScale}px)` : ""}`;
    } catch { /* фильтр просто не применится в старом браузере */ }
    ctx.drawImage(
      img,
      (canvas.width - w) / 2 + move.x * overlayScale * eased + handheldX,
      (canvas.height - h) / 2 + move.y * overlayScale * eased + handheldY,
      w, h
    );
    ctx.restore();
  };
  const drawParallaxForeground = (index, t, elapsed, alpha = 1) => {
    // Передний план движется быстрее фона — отсюда ощущение глубины.
    const move = cameraMoves[index % cameraMoves.length];
    const eased = smooth(t);
    const zoom = 1.08 + eased * 0.07;
    const w = canvas.width * zoom, h = canvas.height * zoom;
    const x = (canvas.width - w) / 2 - move.x * overlayScale * eased * 1.9
      + Math.sin(elapsed / 1500 + index) * 5 * overlayScale;
    const y = (canvas.height - h) / 2 - move.y * overlayScale * eased * 1.35;
    ctx.save();
    ctx.globalAlpha = alpha;
    try { ctx.filter = `blur(${Math.max(0.6, overlayScale * 0.7)}px)`; } catch { /* без размытия */ }
    ctx.drawImage(foreground, x, y, w, h);
    ctx.restore();
  };
  const drawFogAndLight = (elapsed) => {
    // Движущийся туман между фоном и передним планом.
    for (const band of fogBands) {
      const cx = canvas.width * (0.5 + Math.sin(elapsed / 1000 * band.speed * 10 + band.phase) * 0.16);
      const cy = canvas.height * band.y + Math.sin(elapsed / 2300 + band.phase) * canvas.height * 0.012;
      const fog = ctx.createRadialGradient(cx, cy, 10 * overlayScale, cx, cy, canvas.width * 0.58);
      fog.addColorStop(0, `rgba(226,242,255,${band.alpha})`);
      fog.addColorStop(1, "rgba(226,242,255,0)");
      ctx.fillStyle = fog;
      ctx.beginPath();
      ctx.ellipse(cx, cy, canvas.width * 0.58, canvas.height * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Живой свет: пульсирующее свечение и медленные лучи.
    const pulse = 0.16 + Math.sin(elapsed / 1800) * 0.035;
    const glow = ctx.createRadialGradient(canvas.width * 0.84, 90 * overlayScale, 40 * overlayScale, canvas.width * 0.84, 90 * overlayScale, Math.max(canvas.width, canvas.height) * 0.58);
    glow.addColorStop(0, `rgba(125,211,252,${pulse})`);
    glow.addColorStop(0.45, "rgba(251,191,36,0.07)");
    glow.addColorStop(1, "rgba(34,211,238,0)");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = glow; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width * 0.84, 90 * overlayScale);
    ctx.rotate(Math.sin(elapsed / 5200) * 0.08);
    for (let i = 0; i < 5; i++) {
      const angle = 0.65 + i * 0.34;
      const ray = ctx.createLinearGradient(0, 0, Math.cos(angle) * canvas.width, Math.sin(angle) * canvas.height);
      ray.addColorStop(0, "rgba(255,240,190,0.10)");
      ray.addColorStop(1, "rgba(255,240,190,0)");
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle - 0.025) * canvas.width, Math.sin(angle - 0.025) * canvas.height);
      ctx.lineTo(Math.cos(angle + 0.025) * canvas.width, Math.sin(angle + 0.025) * canvas.height);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  };
  try {
    recorder.start(250);
  } catch {
    for (const track of stream.getTracks()) track.stop();
    if (audioCtx) audioCtx.close().catch(() => {});
    throw new Error(videoQuality === "4k"
      ? "Браузер не смог начать запись 4K на этом устройстве. Попробуй 1080p."
      : "Браузер не смог начать запись видео. Попробуй ещё раз или выбери качество ниже.");
  }
  if (typeof startMusic === "function") startMusic();
  const started = performance.now();
  await new Promise((resolve) => {
    const frame = () => {
      const elapsed = performance.now() - started;
      const index = Math.min(images.length - 1, Math.floor(elapsed / perSceneMs));
      const local = elapsed - index * perSceneMs;
      const t = Math.min(1, local / perSceneMs);
      ctx.fillStyle = "#050b1c";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawScene(images[index], index, t, 1, elapsed);
      let transitionMix = 0;
      if (local > perSceneMs - fadeMs && index < images.length - 1) {
        transitionMix = smooth((local - (perSceneMs - fadeMs)) / fadeMs);
        ctx.save();
        if (index % 3 === 1) ctx.translate(canvas.width * (1 - transitionMix) * 0.16, 0);
        if (index % 3 === 2) { ctx.translate(canvas.width / 2, canvas.height / 2); ctx.scale(0.96 + transitionMix * 0.04, 0.96 + transitionMix * 0.04); ctx.translate(-canvas.width / 2, -canvas.height / 2); }
        // Переход с перефокусировкой: новая сцена входит из мягкого размытия.
        drawScene(images[index + 1], index + 1, 0, transitionMix, elapsed, (1 - transitionMix) * 5);
        ctx.restore();
      }
      // Глубина кадра: туман и свет, затем быстрый передний план.
      drawFogAndLight(elapsed);
      drawParallaxForeground(index, t, elapsed, 0.92);
      if (transitionMix > 0) drawParallaxForeground(index + 1, 0, elapsed, transitionMix * 0.35);
      // Частицы трёх глубин поверх сцены.
      ctx.fillStyle = "#dff4ff";
      for (const p of particles) {
        const y = ((p.y - elapsed / 1000 * p.s) % 1 + 1) % 1;
        const x = ((p.x + elapsed / 1000 * p.drift) % 1 + 1) % 1;
        ctx.globalAlpha = p.o * (0.55 + 0.45 * Math.sin(elapsed / 700 + p.x * 9));
        ctx.beginPath(); ctx.arc(x * canvas.width, y * canvas.height, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Цветокоррекция, виньетка и киноплёночное зерно.
      ctx.save();
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.72;
      ctx.drawImage(gradeOverlay, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      ctx.drawImage(gradeOverlay, 0, 0, canvas.width, canvas.height);
      if (grainPattern) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.translate(-Math.floor(rand() * 256), -Math.floor(rand() * 256));
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, canvas.width + 256, canvas.height + 256);
        ctx.restore();
      }
      // Тонкие кинематографичные полосы только для широкого формата.
      if (videoFormat === "landscape") {
        const bar = Math.round(canvas.height * 0.045 * Math.min(1, elapsed / 700));
        ctx.fillStyle = "rgba(0,0,0,0.92)";
        ctx.fillRect(0, 0, canvas.width, bar);
        ctx.fillRect(0, canvas.height - bar, canvas.width, bar);
      }
      // Затемнение снизу и подпись.
      const shadeTop = canvas.height * 0.64;
      const shade = ctx.createLinearGradient(0, shadeTop, 0, canvas.height);
      shade.addColorStop(0, "rgba(3,8,24,0)");
      shade.addColorStop(1, "rgba(3,8,24,0.86)");
      ctx.fillStyle = shade; ctx.fillRect(0, shadeTop, canvas.width, canvas.height - shadeTop);
      ctx.fillStyle = "#22d3ee";
      ctx.font = `700 ${Math.round(25 * overlayScale)}px system-ui, sans-serif`;
      ctx.fillText(index === 0 ? "TABIGAT STUDIO" : `СЦЕНА ${index + 1} ИЗ ${images.length}`, 64 * overlayScale, canvas.height - 148 * overlayScale);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(44 * overlayScale)}px system-ui, sans-serif`;
      const captions = [prompt, "История развивается", "Новый взгляд на сцену", "Детали становятся ближе", "Кульминация", "Спокойный переход к финалу", "Финал"];
      const caption = captions[Math.min(index, captions.length - 1)] || prompt;
      wrapCanvasText(ctx, caption, canvas.width - 128 * overlayScale).forEach((line, i) => ctx.fillText(line, 64 * overlayScale, canvas.height - (94 - i * 50) * overlayScale));
      // Полоса прогресса и затухание в начале и конце.
      ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(64 * overlayScale, canvas.height - 38 * overlayScale, canvas.width - 128 * overlayScale, 5 * overlayScale);
      ctx.fillStyle = "#22d3ee"; ctx.fillRect(64 * overlayScale, canvas.height - 38 * overlayScale, (canvas.width - 128 * overlayScale) * Math.min(1, elapsed / totalMs), 5 * overlayScale);
      const fade = Math.min(1, elapsed / 450, Math.max(0, (totalMs - elapsed) / 650));
      if (fade < 1) { ctx.fillStyle = `rgba(3,8,24,${1 - fade})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      if (elapsed >= totalMs) resolve();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  if (recorder.state !== "inactive") recorder.stop();
  try {
    await done;
  } finally {
    for (const track of stream.getTracks()) track.stop();
    if (audioCtx) audioCtx.close().catch(() => {});
  }
  if (!chunks.length) {
    throw new Error(videoQuality === "4k"
      ? "Браузер не записал данные 4K-видео на этом устройстве. Попробуй 1080p."
      : "Браузер не записал данные видео. Попробуй ещё раз.");
  }
  const type = mimeType.split(";")[0];
  const blob = new Blob(chunks, { type });
  return {
    src: URL.createObjectURL(blob),
    ext: type === "video/mp4" ? "mp4" : "webm",
    width: canvas.width,
    height: canvas.height,
    quality: quality.label,
    sizeBytes: blob.size,
  };
}
async function makeVideo(prompt) {
  checkStudioLimit("video", 5);
  const { mood, videoMusic, videoFormat, videoQuality, videoScenes, imageStyle } = studioSettings();
  const [width, height] = videoSize(videoFormat, videoQuality);
  const qualityLabel = videoQualityConfig(videoQuality).label;
  const formatLabel = videoFormat === "portrait" ? "9:16" : videoFormat === "square" ? "1:1" : "16:9";
  addMessage("user", "Видео: " + prompt);
  addMessage("assistant", `Генерирую ${videoScenes} сцен сразу в ${width}×${height}, сочиняю музыку и монтирую кинематографичное ${qualityLabel}-видео ${formatLabel}: параллакс слоёв, плавная камера, туман, свет и тени, цветокоррекция, зерно и виньетка.${videoQuality === "4k" ? " Честно: 4K даст большой файл и сильную нагрузку, телефон может нагреться или тормозить." : ""} Это собственный монтаж Tabi, не внешняя модель уровня Sora/Veo.`);
  const sceneWords = [
    "opening scene, wide establishing shot",
    "story develops, new angle",
    "closer view, more details",
    "dramatic light, emotional moment",
    "climax, strongest composition",
    "calm transition, soft light",
    "final scene, beautiful ending shot",
  ];
  const scenes = sceneWords.slice(0, videoScenes).map((words) => `${prompt}, ${words}, same style and characters, no text`);
  const frames = [];
  for (const scene of scenes) {
    frames.push(await requestImage(scene, {
      style: imageStyle,
      format: videoFormat,
      size: [width, height],
      returnCanvas: true,
    }));
  }
  const { src, ext, sizeBytes } = await assembleVideo(frames, prompt, mood, videoMusic, videoFormat, videoQuality);
  const sizeMb = Math.max(0.1, sizeBytes / 1000000).toFixed(1).replace(".", ",");
  addMediaMessage(
    "video",
    src,
    `Готово: кинематографичное ${qualityLabel}-видео ${width}×${height}, ${sizeMb} МБ, из ${videoScenes} сцен с параллаксом, плавной камерой, туманом, светом, цветокоррекцией, зерном, виньеткой, подписями${videoMusic ? " и сгенерированной музыкой" : ""}. Предпросмотр выше, кнопка скачивания ниже. Собственный монтаж Tabi в браузере, честно не качество Sora/Veo. В истории чата видео не сохраняется.`,
    `${videoQuality}.${ext}`
  );
}
async function runMedia(kind, prompt) {
  const pluginKey = kind === "image" ? "images" : kind;
  if (!requirePlugin(pluginKey)) return;
  stopSpeech();
  primeSpeech();
  $("chat-error").textContent = "";
  try {
    if (kind === "image") await makeImage(prompt);
    else if (kind === "music") await makeMusic(prompt);
    else await makeVideo(prompt);
  } catch (error) {
    $("chat-error").textContent = error.message;
  }
}
$("make-image").onclick = () => {
  const prompt = $("message").value.trim();
  if (!prompt) { $("chat-error").textContent = "Сначала опиши картинку в поле сообщения."; return; }
  $("message").value = "";
  runMedia("image", prompt);
};
$("make-video").onclick = () => {
  const prompt = $("message").value.trim();
  if (!prompt) { $("chat-error").textContent = "Сначала опиши видео в поле сообщения."; return; }
  $("message").value = "";
  runMedia("video", prompt);
};
$("make-music").onclick = () => {
  const prompt = $("message").value.trim();
  $("message").value = "";
  runMedia("music", prompt);
};


$("make-site").onclick = () => {
  const prompt = $("message").value.trim();
  if (!prompt) { $("chat-error").textContent = "Сначала опиши сайт или приложение в поле сообщения."; return; }
  $("message").value = "";
  makeSite(prompt);
};

$("chat-form").onsubmit = async (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  stopSpeech();
  primeSpeech();
  const command = text.match(/^\/(image|video|music|site|app|картинка|видео|музыка|сайт|приложение)\s+([\s\S]+)$/i);
  if (command) {
    $("message").value = "";
    if (/site|app|сайт|приложение/i.test(command[1])) makeSite(command[2].trim());
    else runMedia(/image|картинка/i.test(command[1]) ? "image" : /music|музыка/i.test(command[1]) ? "music" : "video", command[2].trim());
    return;
  }
  if (/^(покажи|сделай|дай|найди).*(фото|фотографию|изображение|картинку).*(город|пассау|пасау|passau|мюнхен|регенсбург|нюрнберг|аугсбург|берлин|гамбург|париж|лондон)/i.test(text)
    || /^(реальное|настоящее|reale).*(изображение|фото).*(город|пассау|пасау|passau)/i.test(text)) {
    $("message").value = "";
    runMedia("image", text);
    return;
  }
  if (/^(создай|сделай|собери).*(сайт|лендинг|веб-приложение|приложение)/i.test(text)) {
    $("message").value = "";
    makeSite(text);
    return;
  }
  $("chat-error").textContent = "";
  addMessage("user", text);
  $("message").value = "";
  try {
    await streamChat({ message: text, conversation_id: conversationId });
  } catch (error) {
    $("chat-error").textContent = error.message;
  }
};
$("memory-form").onsubmit = async (event) => {
  event.preventDefault();
  const text = $("memory-input").value.trim();
  if (!text) return;
  await api("/api/memories", { method: "POST", body: JSON.stringify({ body: text }) });
  $("memory-input").value = "";
  loadMemories();
};
(async () => {
  try {
    const health = await api("/api/health");
    $("status").textContent = health.model_label || "Собственный мозг Tabi 1.5";
    const modelLabel = $("model-label");
    if (modelLabel) modelLabel.textContent = health.model_label || "Собственный мозг Tabi 1.5 · внешний только генератор фото";
    const data = await api("/api/me");
    await showChat(data.user);
  } catch {
    // Гость видит форму входа, это нормально.
  }
})();

renderVoiceToggle();
renderVoiceSettings();
renderPlugins();
// На iPhone список голосов иногда приходит с задержкой без события voiceschanged.
setTimeout(renderVoiceSettings, 600);
setTimeout(renderVoiceSettings, 1800);
$("voice-engine").onchange = (event) => {
  stopSpeech();
  voiceEngine = event.target.value === "device" ? "device" : "own";
  try { localStorage.setItem("tabi-voice-engine", voiceEngine); } catch { /* выбор просто не сохранится */ }
  renderVoiceSettings();
  renderVoiceToggle();
};
$("voice-preset").onchange = (event) => {
  voicePreset = VOICE_PRESETS[event.target.value] ? event.target.value : "tabi";
  const preset = VOICE_PRESETS[voicePreset];
  if (voicePreset !== "custom") {
    voiceRate = preset.rate;
    if (voiceEngine === "device") {
      const voice = selectedVoice();
      if (voice) selectedVoiceKey = voiceKey(voice);
    }
    try {
      localStorage.setItem("tabi-voice-preset", voicePreset);
      localStorage.setItem("tabi-voice-rate", String(voiceRate));
      if (selectedVoiceKey) localStorage.setItem("tabi-voice", selectedVoiceKey);
    } catch { /* выбор просто не сохранится */ }
  } else {
    try { localStorage.setItem("tabi-voice-preset", voicePreset); } catch { /* выбор просто не сохранится */ }
  }
  renderVoiceSettings();
};
$("voice-select").onchange = (event) => {
  voicePreset = "custom";
  try { localStorage.setItem("tabi-voice-preset", voicePreset); } catch { /* выбор просто не сохранится */ }
  selectedVoiceKey = event.target.value;
  try { localStorage.setItem("tabi-voice", selectedVoiceKey); } catch { /* выбор просто не сохранится */ }
  renderVoiceSettings();
};
$("voice-rate").onchange = (event) => {
  if (voiceEngine === "device") voicePreset = "custom";
  try { localStorage.setItem("tabi-voice-preset", voicePreset); } catch { /* выбор просто не сохранится */ }
  voiceRate = Number(event.target.value) || 1;
  try { localStorage.setItem("tabi-voice-rate", String(voiceRate)); } catch { /* выбор просто не сохранится */ }
};
$("voice-preview").dataset.idleLabel = "Послушать";
$("voice-preview").onclick = (event) => {
  const btn = event.currentTarget;
  if (activeSpeakButton === btn && isSpeakingNow()) {
    stopSpeech();
  } else {
    speakText(VOICE_PRESETS[voicePreset]?.phrase || VOICE_PRESETS.tabi.phrase, btn);
  }
};
$("voice-toggle").onclick = () => {
  if (!pluginEnabled("voice")) { requirePlugin("voice"); return; }
  if (!anyVoiceSupported()) return;
  autoVoice = !autoVoice;
  try { localStorage.setItem("tabi-auto-voice", autoVoice ? "1" : "0"); } catch { /* выбор просто не сохранится */ }
  renderVoiceToggle();
  if (autoVoice) {
    speakText("Автоозвучка включена. Теперь я буду читать ответы вслух.");
  } else {
    stopSpeech();
  }
};

for (const btn of document.querySelectorAll("[data-prompt]")) {
  btn.onclick = () => {
    $("message").value = btn.dataset.prompt;
    $("message").focus();
  };
}


// Интерфейс конкурента: боковая колонка, настройки и удобный ввод одной рукой.
function setSidebar(open) {
  document.body.classList.toggle("sidebar-open", open);
  $("sidebar-backdrop")?.classList.toggle("hidden", !open);
}
function setSettings(open) {
  $("settings-panel")?.classList.toggle("hidden", !open);
  $("settings-backdrop")?.classList.toggle("hidden", !open);
}
$("sidebar-open")?.addEventListener("click", () => setSidebar(true));
$("sidebar-close")?.addEventListener("click", () => setSidebar(false));
$("sidebar-backdrop")?.addEventListener("click", () => setSidebar(false));
$("settings-open")?.addEventListener("click", () => setSettings(true));
$("settings-close")?.addEventListener("click", () => setSettings(false));
$("settings-backdrop")?.addEventListener("click", () => setSettings(false));
$("composer-voice")?.addEventListener("click", () => setSettings(true));
$("conversations")?.addEventListener("click", () => { if (window.innerWidth <= 860) setSidebar(false); });
const messageBox = $("message");
function growMessage() {
  if (!messageBox) return;
  messageBox.style.height = "auto";
  messageBox.style.height = Math.min(messageBox.scrollHeight, 160) + "px";
}
messageBox?.addEventListener("input", growMessage);
messageBox?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && window.innerWidth > 860) {
    event.preventDefault();
    $("chat-form").requestSubmit();
  }
});
