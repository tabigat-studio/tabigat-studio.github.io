"use strict";
// Tabi Calories: фронт. На GitHub Pages API живёт на Worker, иначе тот же адрес.
const API = location.hostname === "tabigat-studio.github.io"
  ? "https://tabi-calories.mrmalyuskinyt.workers.dev" : "";
const $ = (id) => document.getElementById(id);
const MEAL_NAMES = { breakfast: "Завтрак", lunch: "Обед", dinner: "Ужин", snack: "Перекус" };
let mode = "login", estimate = null, estimateSource = "words", dayData = null;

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
  try { await api("/api/me"); showApp(); await loadDay(); }
  catch { showAuth(); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
function showAuth() { $("auth").classList.remove("hidden"); $("app").classList.add("hidden"); $("logout").classList.add("hidden"); }
function showApp() { $("auth").classList.add("hidden"); $("app").classList.remove("hidden"); $("logout").classList.remove("hidden"); }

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
    await api("/api/auth/" + mode, { method: "POST", body: JSON.stringify({
      email: $("email").value, password: $("password").value, display_name: $("name").value }) });
    showApp(); await loadDay();
  } catch (e) { $("authError").textContent = e.message; }
};
$("logout").onclick = async () => { await api("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => {}); showAuth(); };
$("date").onchange = loadDay;
$("goalBtn").onclick = async () => {
  const v = prompt("Дневная цель, ккал", dayData?.goal || 2000); if (!v) return;
  try { await api("/api/goal", { method: "POST", body: JSON.stringify({ daily_kcal: Number(v) }) }); await loadDay(); }
  catch (e) { alert(e.message); }
};

async function loadDay() {
  dayData = await api("/api/day?date=" + encodeURIComponent($("date").value || todayLocal()));
  const eaten = dayData.entries.reduce((s, e) => s + e.kcal, 0);
  const sum = (k) => Math.round(dayData.entries.reduce((s, e) => s + e[k], 0) * 10) / 10;
  $("kcalEaten").textContent = eaten;
  $("kcalLeft").textContent = Math.max(0, dayData.goal - eaten);
  $("goalBtn").textContent = dayData.goal;
  $("mProtein").textContent = sum("protein") + " г"; $("mFat").textContent = sum("fat") + " г"; $("mCarbs").textContent = sum("carbs") + " г";
  const frac = Math.min(1, dayData.goal ? eaten / dayData.goal : 0);
  $("ringFg").style.strokeDashoffset = String(326.7 * (1 - frac));
  $("ringFg").style.stroke = eaten > dayData.goal ? "#e05a1f" : "#1f7ae0";
  // Неделя: последние 7 дней до выбранного
  const byDate = Object.fromEntries(dayData.week.map((w) => [w.entry_date, w.kcal]));
  const names = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  let weekHtml = "";
  for (let i = 6; i >= 0; i--) {
    const d = new Date(dayData.date + "T12:00:00"); d.setDate(d.getDate() - i);
    const key = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const kcal = byDate[key] || 0, h = Math.max(4, Math.min(84, kcal / Math.max(dayData.goal, 1) * 84));
    weekHtml += `<div class="day"><span>${kcal || ""}</span><div class="bar" style="height:88px"><i style="height:${h}px"></i></div><span>${names[d.getDay()]}</span></div>`;
  }
  $("week").innerHTML = weekHtml;
  // Частые блюда
  $("frequent").classList.toggle("hidden", !dayData.frequent.length);
  $("frequentList").innerHTML = "";
  for (const f of dayData.frequent) {
    const b = document.createElement("button");
    b.textContent = `${f.title} · ${f.kcal} ккал`;
    b.onclick = async () => { await saveEntry({ ...f, meal: guessMeal(), source: "frequent" }); };
    $("frequentList").appendChild(b);
  }
  // Приёмы пищи
  $("meals").innerHTML = "";
  for (const meal of Object.keys(MEAL_NAMES)) {
    const list = dayData.entries.filter((e) => e.meal === meal);
    const card = document.createElement("div"); card.className = "card meal";
    card.innerHTML = `<h3>${MEAL_NAMES[meal]} · ${list.reduce((s, e) => s + e.kcal, 0)} ккал</h3>`;
    if (!list.length) card.innerHTML += `<p class="muted">Пока пусто</p>`;
    for (const e of list) {
      const row = document.createElement("div"); row.className = "entry";
      row.innerHTML = `<div class="grow"><strong></strong><small>${e.grams ? e.grams + " г · " : ""}Б ${e.protein} · Ж ${e.fat} · У ${e.carbs}</small></div><strong>${e.kcal} ккал</strong>`;
      row.querySelector("strong").textContent = e.title;
      const del = document.createElement("button"); del.className = "ghost"; del.textContent = "Удалить";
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
  $("tabiNote").classList.add("hidden"); $("portionBox").classList.add("hidden");
  $("resultBox").classList.toggle("hidden", kind !== "manual");
  $("sheetError").textContent = "";
  if (presetText) $("foodText").value = presetText;
  if (kind === "manual") { $("rTitle").value = ""; $("rMeal").value = guessMeal(); for (const id of ["rKcal", "rProtein", "rFat", "rCarbs"]) $(id).value = ""; $("grams").value = ""; }
}
$("sheetClose").onclick = () => $("sheet").classList.add("hidden");
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet")) $("sheet").classList.add("hidden"); });
$("addWords").onclick = () => openSheet("words");
$("addPhoto").onclick = () => openSheet("photo");
$("addManual").onclick = () => openSheet("manual");
document.querySelectorAll("[data-example]").forEach((b) => b.onclick = () => { openSheet("words", b.dataset.example); estimateWords(); });

function showEstimate(est) {
  estimate = est;
  $("tabiNote").textContent = "Таби: " + est.note;
  $("tabiNote").classList.remove("hidden");
  $("portionBox").classList.remove("hidden"); $("resultBox").classList.remove("hidden");
  $("grams").value = est.grams;
  $("portionOptions").innerHTML = "";
  for (const opt of est.portion_options || []) {
    const b = document.createElement("button"); b.textContent = opt.label;
    b.onclick = () => { $("grams").value = opt.grams; rescale(); };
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
  try {
    const data = await api("/api/estimate", { method: "POST", body: JSON.stringify({ text: $("foodText").value }) });
    if (!data.ok) { $("tabiNote").textContent = "Таби: " + data.error; $("tabiNote").classList.remove("hidden"); return; }
    showEstimate(data.estimate);
  } catch (e) { $("sheetError").textContent = e.message; }
}
$("estimateBtn").onclick = estimateWords;

$("photoInput").onchange = async () => {
  const file = $("photoInput").files[0]; if (!file) return;
  $("sheetError").textContent = ""; $("tabiNote").textContent = "Таби смотрит фото…"; $("tabiNote").classList.remove("hidden");
  try {
    const dataUrl = await shrinkPhoto(file);
    $("photoPreview").src = dataUrl; $("photoPreview").classList.remove("hidden");
    const data = await api("/api/estimate/photo", { method: "POST", body: JSON.stringify({ image_base64: dataUrl }) });
    if (!data.ok) { $("tabiNote").textContent = "Таби: " + data.error; return; }
    showEstimate(data.estimate);
  } catch (e) { $("tabiNote").textContent = "Таби: " + e.message; }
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
  try {
    await saveEntry({ title: $("rTitle").value, meal: $("rMeal").value, grams: Number($("grams").value) || null,
      kcal: Number($("rKcal").value), protein: Number($("rProtein").value), fat: Number($("rFat").value),
      carbs: Number($("rCarbs").value), source: estimateSource });
  } catch (e) { $("sheetError").textContent = e.message; }
};
init();
