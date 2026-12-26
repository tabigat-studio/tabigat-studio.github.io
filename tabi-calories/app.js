"use strict";
// Калории с Таби (Tabi Calories): главный экран как в приложении «Калории с Таби» —
// карточка Таби, кольцо калорий, дневник. Аккаунт нужен для сохранения.
// На GitHub Pages API живёт на Worker, иначе тот же адрес.
const API = location.hostname === "tabigat-studio.github.io"
  ? "https://tabi-calories.mrmalyuskinyt.workers.dev" : "";
const $ = (id) => document.getElementById(id);
const MEAL_NAMES = { breakfast: "Завтрак", lunch: "Обед", dinner: "Ужин", snack: "Перекус" };
const MEAL_COLORS = { breakfast: "#ffb03d", lunch: "#22a06b", dinner: "#4da3ff", snack: "#ff8a3d" };
let mode = "login", estimate = null, estimateSource = "words", dayData = null, user = null;

async function api(path, options = {}) {
  const res = await fetch(API + path, { credentials: "include", headers: { "content-type": "application/json" }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("Ошибка " + res.status));
  return data;
}
const todayLocal = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function guessMeal() { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 22 ? "dinner" : "snack"; }

async function init() {
  $("date").value = todayLocal();
  renderDay({ date: todayLocal(), goal: 2000, entries: [], week: [], frequent: [] });
  try { const me = await api("/api/me"); setUser(me.user); await loadDay(); }
  catch { setUser(null); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
function setUser(u) {
  user = u;
  $("loginBtn").classList.toggle("hidden", Boolean(u));
  $("logout").classList.toggle("hidden", !u);
  $("guestNote").classList.toggle("hidden", Boolean(u));
  $("hello").textContent = u ? `Привет, ${u.display_name || "друг"}! Я Таби.` : "Привет! Я Таби.";
}
function openAuth() { $("authSheet").classList.remove("hidden"); $("authError").textContent = ""; }
function closeAuth() { $("authSheet").classList.add("hidden"); }
function requireAuth() { if (user) return true; openAuth(); return false; }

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
    setUser(data.user); closeAuth(); await loadDay();
  } catch (e) { $("authError").textContent = e.message; }
};
$("logout").onclick = async () => {
  await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {});
  setUser(null);
  renderDay({ date: $("date").value || todayLocal(), goal: 2000, entries: [], week: [], frequent: [] });
};
$("date").onchange = () => { if (user) loadDay(); };
$("goalBtn").onclick = async () => {
  if (!requireAuth()) return;
  const v = prompt("Дневная цель, ккал", dayData?.goal || 2000); if (!v) return;
  try { await api("/api/goal", { method: "POST", body: JSON.stringify({ daily_kcal: Number(v) }) }); await loadDay(); }
  catch (e) { alert(e.message); }
};

async function loadDay() {
  renderDay(await api("/api/day?date=" + encodeURIComponent($("date").value || todayLocal())));
}
function renderDay(data) {
  dayData = data;
  const eaten = data.entries.reduce((s, e) => s + e.kcal, 0);
  const sum = (k) => Math.round(data.entries.reduce((s, e) => s + e[k], 0) * 10) / 10;
  $("kcalEaten").textContent = eaten;
  $("kcalLeft").textContent = Math.max(0, data.goal - eaten);
  $("goalBtn").textContent = data.goal;
  const p = sum("protein"), f = sum("fat"), c = sum("carbs");
  $("mProtein").textContent = p + " г"; $("mFat").textContent = f + " г"; $("mCarbs").textContent = c + " г";
  // Примерные ориентиры БЖУ от цели: 30% / 30% / 40% калорий.
  $("barProtein").style.width = Math.min(100, p * 4 / (data.goal * 0.3) * 100) + "%";
  $("barFat").style.width = Math.min(100, f * 9 / (data.goal * 0.3) * 100) + "%";
  $("barCarbs").style.width = Math.min(100, c * 4 / (data.goal * 0.4) * 100) + "%";
  const frac = Math.min(1, data.goal ? eaten / data.goal : 0);
  $("ringFg").style.strokeDashoffset = String(326.7 * (1 - frac));
  $("ringFg").style.stroke = eaten > data.goal ? "#ff8a3d" : "#22a06b";
  const byDate = Object.fromEntries(data.week.map((w) => [w.entry_date, w.kcal]));
  const names = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  let weekHtml = "";
  for (let i = 6; i >= 0; i--) {
    const d = new Date(data.date + "T12:00:00"); d.setDate(d.getDate() - i);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const kcal = byDate[key] || 0, h = Math.max(4, Math.min(84, kcal / Math.max(data.goal, 1) * 84));
    weekHtml += `<div class="day"><span>${kcal || ""}</span><div class="bar${kcal > data.goal ? " over" : ""}" style="height:88px"><i style="height:${h}px"></i></div><span>${names[d.getDay()]}</span></div>`;
  }
  $("week").innerHTML = weekHtml;
  $("frequent").classList.toggle("hidden", !data.frequent.length);
  $("frequentList").innerHTML = "";
  for (const fr of data.frequent) {
    const b = document.createElement("button");
    b.textContent = `${fr.title} · ${fr.kcal} ккал`;
    b.onclick = async () => { if (requireAuth()) await saveEntry({ ...fr, meal: guessMeal(), source: "frequent" }); };
    $("frequentList").appendChild(b);
  }
  $("meals").innerHTML = "";
  for (const meal of Object.keys(MEAL_NAMES)) {
    const list = data.entries.filter((e) => e.meal === meal);
    const card = document.createElement("div"); card.className = "card meal";
    card.innerHTML = `<h3><span class="dot" style="background:${MEAL_COLORS[meal]}"></span>${MEAL_NAMES[meal]}<span class="sum">${list.reduce((s, e) => s + e.kcal, 0)} ккал</span></h3>`;
    if (!list.length) card.innerHTML += `<p class="muted">Пока пусто</p>`;
    for (const e of list) {
      const row = document.createElement("div"); row.className = "entry";
      row.innerHTML = `<div class="grow"><strong></strong><small>${e.grams ? e.grams + " г · " : ""}Б ${e.protein} · Ж ${e.fat} · У ${e.carbs}</small></div><strong>${e.kcal} ккал</strong>`;
      row.querySelector("strong").textContent = e.title;
      const del = document.createElement("button"); del.className = "ghost del"; del.textContent = "Удалить";
      del.onclick = async () => { await api("/api/entries/" + e.id, { method: "DELETE" }); await loadDay(); };
      row.appendChild(del); card.appendChild(row);
    }
    $("meals").appendChild(card);
  }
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
  if (kind === "manual") { $("rTitle").value = ""; $("rMeal").value = guessMeal(); for (const id of ["rKcal", "rProtein", "rFat", "rCarbs"]) $(id).value = ""; $("grams").value = ""; }
}
$("sheetClose").onclick = () => $("sheet").classList.add("hidden");
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet")) $("sheet").classList.add("hidden"); });
$("tabiCount").onclick = () => openSheet("words");
$("fab").onclick = () => openSheet("words");
$("tabWords").onclick = () => openSheet("words", $("foodText").value);
$("tabPhoto").onclick = () => openSheet("photo");
$("tabManual").onclick = () => openSheet("manual");
document.querySelectorAll("[data-example]").forEach((b) => b.onclick = () => { openSheet("words", b.dataset.example); estimateWords(); });

function showTabi(text) {
  $("tabiNote").textContent = text;
  $("ingredientChips").innerHTML = ""; $("per100").textContent = "";
  $("tabiBubble").classList.remove("hidden");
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
  $("rTitle").value = est.title; $("rMeal").value = guessMeal();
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
  } catch (e) { $("sheetError").textContent = e.message; }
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
