"use strict";
// Калории с Таби (Tabi Calories): дизайн как в приложении «Калории с Таби» —
// дата, карточка Таби, кольцо калорий, неделя, приёмы пищи, плавающая кнопка.
// Аккаунт нужен для сохранения. На GitHub Pages API живёт на Worker.
const API = location.hostname === "tabigat-studio.github.io"
  ? "https://tabi-calories.mrmalyuskinyt.workers.dev" : "";
const $ = (id) => document.getElementById(id);
const MEAL_NAMES = { breakfast: "Завтрак", lunch: "Обед", dinner: "Ужин", snack: "Перекус" };
const svg = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const MEAL_ICONS = {
  breakfast: svg('<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/>'),
  lunch: svg('<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M7 12a5 5 0 0 1 5-5"/><path d="M21.542 12H2.459"/><path d="M12 3v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/>'),
  dinner: svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M20 3v4"/><path d="M22 5h-4"/>'),
  snack: svg('<path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z"/><path d="M10 2c1 .5 2 2 2 5"/>'),
};
const PLUS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const SANDWICH = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.2 15.9 9.7-9.7c.4-.4 1-.4 1.4 0l5.6 5.6c.4.4.4 1 0 1.4l-9.7 9.7c-.4.4-1 .4-1.4 0l-5.6-5.6c-.4-.4-.4-1 0-1.4Z"/><path d="m6.1 17.3 9.7-9.7"/><path d="m3.5 19.9 1.4-1.4"/></svg>';
let mode = "login", estimate = null, estimateSource = "words", dayData = null, user = null, presetMeal = null;

// Токен сессии храним на самом сайте (localStorage): сторонние cookie
// между github.io и Worker Safari на iPhone может резать, и аккаунт «слетал».
const TOKEN_KEY = "tabi-calories-token";
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
async function api(path, options = {}) {
  let res;
  try {
    const headers = { "content-type": "application/json" };
    const token = getToken(); if (token) headers.authorization = "Bearer " + token;
    res = await fetch(API + path, { credentials: "include", headers, ...options });
  } catch { throw new Error("Нет связи с сервером Tabi. Проверь интернет и нажми ещё раз."); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/api/auth/")) { setToken(""); setUser(null); }
  if (!res.ok) throw new Error(data.error || ("Ошибка " + res.status));
  return data;
}
const fmt = (n) => Math.round(n).toLocaleString("ru-RU");
const keyOf = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const todayLocal = () => keyOf(new Date());
function guessMeal() { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 22 ? "dinner" : "snack"; }

function renderDateHead() {
  const key = $("date").value || todayLocal();
  const d = new Date(key + "T12:00:00");
  const today = todayLocal();
  const yesterday = keyOf(new Date(Date.now() - 86400000));
  $("dateTitle").textContent = key === today ? "Сегодня" : key === yesterday ? "Вчера"
    : new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "long" }).format(d);
  $("dateSub").textContent = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(d);
  $("nextDay").disabled = key >= today;
}
function shiftDay(delta) {
  const d = new Date(($("date").value || todayLocal()) + "T12:00:00");
  d.setDate(d.getDate() + delta);
  if (keyOf(d) > todayLocal()) return;
  $("date").value = keyOf(d); renderDateHead();
  if (user) loadDay(); else renderDay({ date: keyOf(d), goal: 2000, entries: [], week: [], frequent: [] });
}
$("prevDay").onclick = () => shiftDay(-1);
$("nextDay").onclick = () => shiftDay(1);
$("dateCenter").onclick = () => { const el = $("date"); if (el.showPicker) el.showPicker(); else el.focus(); };
$("date").onchange = () => { renderDateHead(); if (user) loadDay(); };

async function init() {
  $("date").value = todayLocal();
  renderDateHead();
  renderDay({ date: todayLocal(), goal: 2000, entries: [], week: [], frequent: [] });
  try { const me = await api("/api/me"); setUser(me.user); await loadDay(); }
  catch { setUser(null); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
function setUser(u) {
  user = u;
  $("loginBtn").classList.toggle("hidden", Boolean(u));
  $("logout").classList.toggle("hidden", !u);
}
function openAuth() { $("authSheet").classList.remove("hidden"); $("authError").textContent = ""; }
function closeAuth() { $("authSheet").classList.add("hidden"); }
function requireAuth() {
  if (user) return true;
  $("sheet").classList.add("hidden"); // иначе вход прячется под шторкой расчёта и кнопка кажется мёртвой
  openAuth(); return false;
}

$("loginBtn").onclick = openAuth;
$("authClose").onclick = closeAuth;
$("authSheet").addEventListener("click", (e) => { if (e.target === $("authSheet")) closeAuth(); });
$("authSwitch").onclick = () => {
  mode = mode === "login" ? "register" : "login";
  $("authTitle").textContent = mode === "login" ? "Вход" : "Регистрация";
  $("authBtn").textContent = mode === "login" ? "Войти" : "Создать аккаунт";
  $("authSwitch").textContent = mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти";
  $("nameRow").classList.toggle("hidden", mode === "login");
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
};
$("authBtn").onclick = async () => {
  $("authError").textContent = "";
  try {
    const data = await api("/api/auth/" + mode, { method: "POST", body: JSON.stringify({
      email: $("email").value, password: $("password").value, display_name: $("name").value }) });
    if (data.token) setToken(data.token);
    setUser(data.user); closeAuth(); await loadDay();
  } catch (e) { $("authError").textContent = e.message; }
};
$("logout").onclick = async () => {
  await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {});
  setToken("");
  setUser(null);
  renderDay({ date: $("date").value || todayLocal(), goal: 2000, entries: [], week: [], frequent: [] });
};
$("goalBtn").onclick = async () => {
  if (!requireAuth()) return;
  const v = prompt("Цель на день, ккал", dayData?.goal || 2000); if (!v) return;
  try { await api("/api/goal", { method: "POST", body: JSON.stringify({ daily_kcal: Number(v) }) }); await loadDay(); }
  catch (e) { alert(e.message); }
};

async function loadDay() {
  renderDay(await api("/api/day?date=" + encodeURIComponent($("date").value || todayLocal())));
}
function bubbleText(data, eaten) {
  const left = data.goal - eaten;
  if (!data.entries.length) return data.date === todayLocal()
    ? "Привет! Я Таби, я тут всё считаю. Сфотографируй любую еду — узнаю блюдо, а если названия не знаю, посчитаю по ингредиентам. Потом спрошу, сколько примерно грамм ты съел."
    : "В этот день пока пусто. Если что-то ел — покажи фото или расскажи мне, я посчитаю и запишу.";
  if (left > data.goal * 0.5) return `Хороший темп! Осталось ещё ${fmt(left)} ккал. Съел что-нибудь ещё? Расскажи — посчитаю.`;
  if (left > 0) return `Почти у цели: осталось ${fmt(left)} ккал. Лёгкий перекус ещё поместится — я проверю.`;
  if (left === 0) return "Ровно в цель! Отличная работа, я всё посчитал честно.";
  return `Сегодня на ${fmt(-left)} ккал сверх цели — ничего страшного, завтра новый день.`;
}
function renderDay(data) {
  dayData = data;
  const eaten = data.entries.reduce((s, e) => s + e.kcal, 0);
  const sum = (k) => Math.round(data.entries.reduce((s, e) => s + e[k], 0) * 10) / 10;
  const left = data.goal - eaten;
  $("hello").textContent = bubbleText(data, eaten);
  $("leftLabel").textContent = left >= 0 ? "Осталось на день" : "Сверх цели";
  $("kcalLeft").textContent = fmt(Math.abs(left));
  $("kcalEaten").textContent = fmt(eaten);
  $("goalNum").textContent = fmt(data.goal);
  $("goalText").textContent = `Цель: ${fmt(data.goal)} ккал`;
  $("weekGoal").textContent = `цель ${fmt(data.goal)} ккал`;
  const p = sum("protein"), f = sum("fat"), c = sum("carbs");
  $("mProtein").textContent = p + " г"; $("mFat").textContent = f + " г"; $("mCarbs").textContent = c + " г";
  const macroKcal = p * 4 + f * 9 + c * 4;
  $("barProtein").style.width = (macroKcal ? p * 4 / macroKcal * 100 : 0) + "%";
  $("barFat").style.width = (macroKcal ? f * 9 / macroKcal * 100 : 0) + "%";
  $("barCarbs").style.width = (macroKcal ? c * 4 / macroKcal * 100 : 0) + "%";
  const frac = Math.min(1, data.goal ? eaten / data.goal : 0);
  $("ringFg").style.strokeDashoffset = String(326.7 * (1 - frac));
  const over = eaten > data.goal;
  $("ringFg").style.stroke = over ? "var(--fat)" : "var(--accent)";
  $("flame").style.color = over ? "var(--fat)" : "var(--accent)";
  $("ringPct").textContent = Math.round(data.goal ? eaten / data.goal * 100 : 0) + "%";

  const byDate = Object.fromEntries(data.week.map((w) => [w.entry_date, w.kcal]));
  const names = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(data.date + "T12:00:00"); d.setDate(d.getDate() - i);
    days.push({ d, key: keyOf(d), kcal: byDate[keyOf(d)] || 0 });
  }
  const scale = Math.max(data.goal, ...days.map((x) => x.kcal), 1) * 1.1;
  $("weekGoalLine").style.top = (23 + 96 * (1 - data.goal / scale)) + "px";
  $("week").innerHTML = "";
  for (const { d, key, kcal } of days) {
    const b = document.createElement("button");
    b.className = "day" + (key === data.date ? " sel" : "");
    const h = Math.max(3, kcal / scale * 100);
    b.innerHTML = `<span class="dayVal">${kcal ? fmt(kcal) : "—"}</span>
      <span class="barZone"><span class="bar${kcal > data.goal ? " over" : ""}" style="height:${h}%"></span></span>
      <span class="dayName">${names[d.getDay()]}</span>`;
    b.onclick = () => { $("date").value = key; renderDateHead(); if (user) loadDay(); };
    $("week").appendChild(b);
  }

  $("frequent").classList.toggle("hidden", !data.frequent.length);
  $("frequentList").innerHTML = "";
  for (const fr of data.frequent) {
    const b = document.createElement("button");
    b.innerHTML = `${PLUS}<span></span><span class="dim">${fmt(fr.kcal)} ккал</span>`;
    b.querySelector("span").textContent = fr.title;
    b.onclick = async () => { if (requireAuth()) await saveEntry({ ...fr, meal: guessMeal(), source: "frequent" }); };
    $("frequentList").appendChild(b);
  }

  $("meals").innerHTML = "";
  for (const meal of Object.keys(MEAL_NAMES)) {
    const list = data.entries.filter((e) => e.meal === meal);
    const total = list.reduce((s, e) => s + e.kcal, 0);
    const sec = document.createElement("section"); sec.className = "meal";
    sec.innerHTML = `<div class="mealHead">
        <h2 class="fontDisplay"><span class="mealIcon">${MEAL_ICONS[meal]}</span>${MEAL_NAMES[meal]}</h2>
        <div class="mealRight">${total > 0 ? `<span class="mealSum">${fmt(total)} ккал</span>` : ""}
        <button class="addBtn" aria-label="Добавить: ${MEAL_NAMES[meal].toLowerCase()}">${PLUS}</button></div>
      </div>`;
    sec.querySelector(".addBtn").onclick = () => { presetMeal = meal; openSheet("words"); };
    if (!list.length) {
      const pEl = document.createElement("p"); pEl.className = "mealEmpty"; pEl.textContent = "Пока пусто";
      sec.appendChild(pEl);
    } else {
      const ul = document.createElement("ul"); ul.className = "entryList";
      for (const e of list) {
        const li = document.createElement("li"); li.className = "entry";
        li.innerHTML = `<span class="entryThumb">${SANDWICH}</span>
          <div class="entryMain"><strong></strong><small>${e.grams ? e.grams + " г · " : ""}Б ${e.protein} г · Ж ${e.fat} г · У ${e.carbs} г</small></div>
          <div class="entryKcal"><strong>${fmt(e.kcal)}</strong><small>ккал</small></div>`;
        li.querySelector(".entryMain strong").textContent = e.title;
        const del = document.createElement("button"); del.className = "del"; del.textContent = "Удалить";
        del.onclick = async () => { await api("/api/entries/" + e.id, { method: "DELETE" }); await loadDay(); };
        li.appendChild(del); ul.appendChild(li);
      }
      sec.appendChild(ul);
    }
    $("meals").appendChild(sec);
  }
  $("emptyFooter").classList.toggle("hidden", data.entries.length > 0);
}

function openSheet(kind, presetText) {
  estimate = null; estimateSource = kind === "photo" ? "photo" : kind === "manual" ? "manual" : "words";
  $("sheet").classList.remove("hidden");
  $("wordsBox").classList.toggle("hidden", kind !== "words");
  $("photoBox").classList.toggle("hidden", kind !== "photo");
  $("tabWords").classList.toggle("sel", kind === "words");
  $("tabPhoto").classList.toggle("sel", kind === "photo");
  $("tabManual").classList.toggle("sel", kind === "manual");
  $("tabiBubble").classList.add("hidden"); $("portionBox").classList.add("hidden");
  $("resultBox").classList.toggle("hidden", kind !== "manual");
  $("sheetError").textContent = "";
  if (presetText) $("foodText").value = presetText;
  if (kind === "manual") { $("rTitle").value = ""; $("rMeal").value = presetMeal || guessMeal(); for (const id of ["rKcal", "rProtein", "rFat", "rCarbs"]) $(id).value = ""; $("grams").value = ""; }
}
$("sheetClose").onclick = () => $("sheet").classList.add("hidden");
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet")) $("sheet").classList.add("hidden"); });
$("tabiPhotoBtn").onclick = () => { presetMeal = null; openSheet("photo"); };
$("tabiWordsBtn").onclick = () => { presetMeal = null; openSheet("words"); };
$("fab").onclick = () => { presetMeal = null; openSheet("words"); };
$("tabWords").onclick = () => openSheet("words", $("foodText").value);
$("tabPhoto").onclick = () => openSheet("photo");
$("tabManual").onclick = () => openSheet("manual");

function showTabi(text) {
  $("tabiNote").textContent = text;
  $("ingredientChips").innerHTML = ""; $("per100").textContent = "";
  $("tabiBubble").classList.remove("hidden");
  $("tabiBubble").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function showEstimate(est) {
  estimate = est;
  $("tabiNote").textContent = "Готово, я посчитал! " + est.note;
  $("ingredientChips").innerHTML = "";
  for (const name of est.ingredients || []) {
    const chip = document.createElement("button"); chip.textContent = name; chip.type = "button";
    $("ingredientChips").appendChild(chip);
  }
  $("per100").textContent = `На 100 г: ≈ ${est.per100.kcal} ккал · Б ${est.per100.protein} · Ж ${est.per100.fat} · У ${est.per100.carbs}`;
  $("tabiBubble").classList.remove("hidden");
  $("portionBox").classList.remove("hidden"); $("resultBox").classList.remove("hidden");
  $("grams").value = est.grams;
  $("portionOptions").innerHTML = "";
  for (const opt of est.portion_options || []) {
    const b = document.createElement("button"); b.textContent = opt.label;
    if (opt.grams === est.grams) b.classList.add("sel");
    b.onclick = () => {
      $("grams").value = opt.grams;
      $("portionOptions").querySelectorAll("button").forEach((x) => x.classList.toggle("sel", x === b));
      rescale();
    };
    $("portionOptions").appendChild(b);
  }
  $("rTitle").value = est.title; $("rMeal").value = presetMeal || guessMeal();
  rescale();
}
function rescale() {
  if (!estimate) return;
  const grams = Math.max(1, Number($("grams").value) || estimate.grams);
  const k = grams / 100, p = estimate.per100;
  $("rKcal").value = Math.round(p.kcal * k);
  $("rProtein").value = Math.round(p.protein * k * 10) / 10;
  $("rFat").value = Math.round(p.fat * k * 10) / 10;
  $("rCarbs").value = Math.round(p.carbs * k * 10) / 10;
}
$("grams").oninput = rescale;

async function estimateWords() {
  $("sheetError").textContent = "";
  if (!requireAuth()) { showTabi("Войди в аккаунт — и я сразу посчитаю и сохраню это в твой дневник."); return; }
  try {
    const data = await api("/api/estimate", { method: "POST", body: JSON.stringify({ text: $("foodText").value }) });
    if (!data.ok) { showTabi(data.error); return; }
    showEstimate(data.estimate);
  } catch (e) { $("sheetError").textContent = e.message; showTabi(e.message); }
}
$("estimateBtn").onclick = estimateWords;

$("photoInput").onchange = async () => {
  const file = $("photoInput").files[0]; if (!file) return;
  $("sheetError").textContent = "";
  if (!requireAuth()) { showTabi("Войди в аккаунт — и я посмотрю фото и посчитаю еду."); return; }
  showTabi("Смотрю фото…");
  try {
    const dataUrl = await shrinkPhoto(file);
    $("photoPreview").src = dataUrl; $("photoPreview").classList.remove("hidden");
    const data = await api("/api/estimate/photo", { method: "POST", body: JSON.stringify({ image_base64: dataUrl }) });
    if (!data.ok) { showTabi(data.error); return; }
    showEstimate(data.estimate);
  } catch (e) { showTabi(e.message); }
};
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("Не смог открыть фото"));
    img.src = url;
  });
}

async function saveEntry(entry) {
  await api("/api/entries", { method: "POST", body: JSON.stringify({ entry_date: $("date").value || todayLocal(), ...entry }) });
  $("sheet").classList.add("hidden"); await loadDay();
}
$("saveBtn").onclick = async () => {
  $("sheetError").textContent = "";
  if (!requireAuth()) return;
  try {
    await saveEntry({ title: $("rTitle").value, meal: $("rMeal").value, grams: Number($("grams").value) || null,
      kcal: Number($("rKcal").value), protein: Number($("rProtein").value), fat: Number($("rFat").value),
      carbs: Number($("rCarbs").value), source: estimateSource });
  } catch (e) { $("sheetError").textContent = e.message; }
};
init();
