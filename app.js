if (location.hostname.endsWith("github.io")) location.replace("https://bonbon-marketing-651e0.web.app/" + location.search + location.hash);
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, arrayUnion, arrayRemove, runTransaction, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, vapidKey, pushUrl } from "./firebase-config.js";
import { fbHtml, fbWire, fbText } from "./fb-templates.js";
import { startNow, stopNow, renderNow } from "./now.js";

const fb = initializeApp(firebaseConfig), auth = getAuth(fb), db = getFirestore(fb);
const P = {
  nam: { n: "Quốc Nam", e: "voquocnam2004@gmail.com", c: "#c0392b", admin: 1, ai: 1 },
  ta: { n: "Thảo Anh", e: "thaoanhtruong2001@gmail.com", c: "#2f5d8a", admin: 1 },
  pa: { n: "Phương Anh", e: "phuonganh121904@gmail.com", c: "#8e5ea2", admin: 1 }
};
const byEmail = e => Object.keys(P).find(k => P[k].e === e);
const COLS = [["todo", "Cần làm", "#9b8b6e"], ["doing", "Đang làm", "#d9a521"], ["review", "Chờ duyệt", "#c0392b"], ["done", "Done", "#1E7443"]];
const TYPES = ["KV", "Video", "Content", "Ads", "Báo cáo", "Khác"];
let me = null, brand = "bb", T = [], N = [], openId = null, firstN = true;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const now = () => new Date().toISOString();
const fmt = s => { if (!s) return ""; const x = new Date(s); return x.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) + " " + x.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }); };
const nm = u => u === "claude" ? "Claude" : u === "codex" ? "Codex" : (P[u]?.n || u);
const av = u => (u === "claude" || u === "codex") ? `<span class="av" style="background:#2b2420">AI</span>` : `<span class="av" style="background:${P[u]?.c || "#888"}">${esc(String(nm(u) ?? "").split(" ").map(w => w[0]).join(""))}</span>`;
function safeUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return "";
  try { return new URL(value).href; } catch { return ""; }
}
const brandName = b => b === "bb" ? "Bonbon Mobility" : "VETC Rửa Xe";
const garaStatus = t => t.kvForm?.status === "queued" ? "Đang xuất KV…" : t.kvForm?.status === "done" ? "Đã xuất" : "";
const reviewTasks = () => T.filter(t => t.st === "review");
let view = "now", reviewId = null, questions = [], questionsError = false;
let showAnswered = false, questionsLoaded = false, rooms = {}, village, villageLoading;
const answerDrafts = new Map();
const pendingAnswers = new Set();
const DAY = 864e5, VN_OFFSET = 7 * 36e5;
const vnDay = timestamp => Math.floor((timestamp + VN_OFFSET) / DAY);
const dateLabel = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const weekdays = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
let weekOffset = 0;
const fold = value => String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
const filters = Object.fromEntries(["search", "type", "priority", "assignee", "due"].map(key =>
  [key, $(key === "search" ? "#task-search" : "#filter-" + key)]));
for (const type of TYPES) filters.type.add(new Option(type, type));
for (const [id, person] of Object.entries(P)) filters.assignee.add(new Option(person.n, id));
const filterKey = "bonbon-task-filters";
try {
  const stored = JSON.parse(localStorage.getItem(filterKey)) || {};
  $("#mine").checked = stored.mine === true;
  for (const [key, control] of Object.entries(filters)) {
    if (typeof stored[key] === "string") control.value = stored[key];
    if (control instanceof HTMLSelectElement && control.selectedIndex < 0) control.selectedIndex = 0;
  }
} catch {}

function updateFilters() {
  try {
    const values = Object.fromEntries(
      Object.entries(filters).map(([key, control]) => [key, control.value])
    );
    localStorage.setItem(filterKey, JSON.stringify({ ...values, mine: $("#mine").checked }));
  } catch {}
  render();
}
for (const control of Object.values(filters)) control.addEventListener("input", updateFilters);
$("#filter-clear").onclick = () => {
  for (const control of Object.values(filters)) control.value = "";
  $("#mine").checked = false;
  filters.search.focus();
  updateFilters();
};
$("#filter-toggle").onclick = () => {
  const open = $("#filter-toggle").getAttribute("aria-expanded") === "true";
  $("#filter-toggle").setAttribute("aria-expanded", String(!open));
};
document.querySelectorAll("[data-week]").forEach(button => {
  button.onclick = () => {
    const step = Number(button.dataset.week);
    weekOffset = step ? weekOffset + step : 0;
    render();
  };
});

function filteredTasks(timestamp) {
  const search = fold(filters.search.value.trim());
  const mine = $("#mine").checked;
  const today = vnDay(timestamp);
  const month = new Date(today * DAY).toISOString().slice(0, 7);
  return T.filter(t => {
    if (t.b !== brand || (mine && t.a !== me)) return false;
    if (filters.type.value && t.ty !== filters.type.value) return false;
    if (filters.priority.value && t.pr !== filters.priority.value) return false;
    if (filters.assignee.value && t.a !== filters.assignee.value) return false;
    if (search && ![t.t, t.desc, ...(t.cm || []).map(c => c.x)].some(value => fold(value).includes(search))) return false;
    if (!filters.due.value) return true;
    const due = Date.parse(t.due);
    if (!Number.isFinite(due)) return false;
    const day = vnDay(due);
    switch (filters.due.value) {
      case "late": return t.st !== "done" && due < timestamp;
      case "today": return day === today;
      case "next": return day > today && day <= today + 7;
      case "month": return new Date(day * DAY).toISOString().startsWith(month);
    }
    return true;
  });
}

$("#bLogin").onclick = async () => {
  $("#lerr").textContent = "";
  try { const pv = new GoogleAuthProvider(); if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) await signInWithRedirect(auth, pv); else await signInWithPopup(auth, pv); } catch (e) { $("#lerr").textContent = "Không đăng nhập được: " + e.code; }
};
getRedirectResult(auth).catch(e => { $("#lerr").textContent = "Không đăng nhập được: " + e.code; });
$("#bOut").onclick = () => signOut(auth);

let unsub = [];

function sysNotify(x) {
  try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification("Bonbon Marketing", { body: x, icon: "icon-192.png" }); } catch (e) {}
}
const pushKey = "bb-push-token";
function pushLabel() { let on = false; try { on = !!localStorage.getItem(pushKey) && Notification.permission === "granted"; } catch {} $("#bPush").textContent = on ? "Tắt trên thiết bị này" : "Bật trên thiết bị này"; return on; }
async function pushOff() {
  try {
    const t = localStorage.getItem(pushKey);
    const { getMessaging, deleteToken } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js");
    await deleteToken(getMessaging(fb)).catch(() => {});
    if (t) await setDoc(doc(db, "tokens", auth.currentUser.uid), { list: arrayRemove(t) }, { merge: true });
    localStorage.removeItem(pushKey);
    toast("Đã tắt thông báo đẩy trên thiết bị này.");
  } catch (e) { toast("Chưa tắt được: " + (e.message || e.code)); }
  pushLabel();
}
$("#bPush").onclick = async () => {
  if (pushLabel()) return pushOff();
  if (!("Notification" in window) || !("serviceWorker" in navigator)) { toast("Thiết bị này chưa nhận được thông báo. Trên iPhone: mở app từ biểu tượng trên Màn hình chính (iOS 16.4 trở lên)."); return; }
  const r = await Notification.requestPermission();
  if (r !== "granted") { toast("Thông báo chưa được cho phép. Bật lại trong Cài đặt → Thông báo."); return; }
  try {
    if (!vapidKey) throw new Error("thiếu khóa VAPID");
    const { getMessaging, getToken, isSupported } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js");
    if (!(await isSupported())) throw new Error("trình duyệt không hỗ trợ");
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(fb), { vapidKey, serviceWorkerRegistration: reg });
    await setDoc(doc(db, "tokens", auth.currentUser.uid), { who: me, list: arrayUnion(token), at: now(), ua: navigator.userAgent.slice(0, 120) }, { merge: true });
    try { localStorage.setItem(pushKey, token); } catch {}
    pushLabel();
    toast("Đã bật thông báo trên thiết bị này, kể cả khi tắt app.");
  } catch (e) { toast("Bật thông báo đẩy chưa được: " + (e.message || e.code)); }
};

function dueTag(t) {
  if (t.st === "done" || !t.due) return "";
  const h = (new Date(t.due) - new Date()) / 36e5;
  return h < 0 ? `<span class="pill late">Trễ ${Math.ceil(-h / 24)} ngày</span>` : h < 24 ? `<span class="pill soon">Còn &lt;24 giờ</span>` : `<span class="pill">Hạn ${fmt(t.due).split(" ")[0]}</span>`;
}
function wk(s) { const x = new Date(s), d = (x.getDay() + 6) % 7; x.setDate(x.getDate() - d); return "Tuần từ " + x.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }); }

function render() {
  if (!me) return;
  document.querySelectorAll(".tab").forEach(e => e.classList.toggle("on", e.dataset.b === brand));
  const timestamp = Date.now(), tasks = filteredTasks(timestamp);
  const bc = brand === "bb" ? "#32C864" : "#2f5d8a";
  $("#filter-clear").hidden = !$("#mine").checked && !Object.values(filters).some(control => control.value);
  const count = view === "calendar" ? renderCalendar(tasks, timestamp) : tasks.length;
  $("#filter-count").textContent = count + " task khớp" + (view === "calendar" ? " trong tuần" : "");
  if (view === "board") {
    $("#board").innerHTML = COLS.map(([k, l, c]) => {
      const L = tasks.filter(t => t.st === k);
      let body = "";
      if (k === "done") { L.sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt)); let g = ""; L.forEach(t => { const w = wk(t.doneAt); if (w !== g) { g = w; body += `<div class="wk">${w}</div>`; } body += card(t, bc); }); }
      else { L.sort((a, b) => new Date(a.due || 0) - new Date(b.due || 0)); body = L.map(t => card(t, bc)).join(""); }
      return `<div class="col" data-c="${k}" style="--c:${c}"><h3>${l}<span>${L.length}</span></h3>${body}</div>`;
    }).join("");
  }
  const un = N.filter(n => n.to?.includes(me) && !n.r?.includes(me));
  $("#nCount").textContent = un.length; $("#nCount").style.display = un.length ? "" : "none";
  $("#nlist").innerHTML = N.filter(n => n.to?.includes(me)).map(n => `<div class="nt ${n.r?.includes(me) ? "" : "new"}" data-t="${esc(n.t)}" data-n="${esc(n.id)}">${esc(n.x)}<small>${fmt(n.at)}</small></div>`).join("") || `<div class="nt">Chưa có thông báo</div>`;
  bind();
}
function renderCalendar(tasks, timestamp) {
  const today = vnDay(timestamp);
  const weekday = (new Date(today * DAY).getUTCDay() + 6) % 7;
  const monday = today - weekday + weekOffset * 7;
  const days = weekdays.map(() => []);
  for (const task of tasks) {
    const index = vnDay(Date.parse(task.due)) - monday;
    if (index >= 0 && index < days.length) days[index].push(task);
  }
  const label = day => dateLabel.format(day * DAY);
  $("#week-title").textContent = `Tuần ${label(monday)} – ${label(monday + 6)}`;
  $("#week-days").innerHTML = days.map((items, index) => {
    items.sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    return `<section class="week-day${items.length > 4 ? " busy" : ""}">
      <h3${monday + index === today ? ' aria-current="date"' : ""}>${weekdays[index]} · ${label(monday + index)}</h3>
      <div class="day-count">${items.length} task${items.length > 4 ? " · Dồn việc" : ""}</div>
      ${items.map(t => `<button class="btn week-task${t.st === "done" ? " done" : ""}" data-week-task="${esc(t.id)}">
        <span class="week-task-title"><span class="brand-dot ${t.b === "bb" ? "bb" : "vetc"}" title="${brandName(t.b)}"></span>${esc(t.t)}</span>
        <span class="meta" title="${esc(nm(t.a))}">${av(t.a)}${t.st !== "done" && Date.parse(t.due) < timestamp ? dueTag(t) : ""}</span>
      </button>`).join("")}</section>`;
  }).join("");
  return days.reduce((total, items) => total + items.length, 0);
}
function card(t, bc) {
  const ai = t.ai && t.st !== "done";
  const kvStatus = garaStatus(t);
  const items = checklist(t), done = items.filter(item => item.done).length;
  const progress = items.length ? `<div class="check-progress"><span>☑ ${done}/${items.length}</span><progress aria-label="Tiến độ checklist" value="${done}" max="${items.length}"></progress></div>` : "";
  return `<div class="card" draggable="true" data-id="${esc(t.id)}" style="--bc:${bc}"><div class="t">${esc(t.t)}</div><div class="meta">${av(t.a)}<span class="pill">${esc(t.ty)}</span>${t.pr === "Cao" ? '<span class="pill hi">Ưu tiên cao</span>' : ""}${dueTag(t)}${kvStatus ? `<span class="pill">${kvStatus}</span>` : ""}${t.ai ? `<span class="pill ai">${t.ai.engine === "codex" ? "Codex" : "Claude"}</span>` : ""}${t.rep ? '<span class="pill">↻ lặp lại</span>' : ""}${t.st === "done" ? `<span>✓ ${fmt(t.doneAt)}</span>` : ""}</div>${progress}${ai ? `<div class="meta" style="margin-top:5px">${esc(t.ai.step)}</div><div class="prog"><i style="width:${+t.ai.p || 0}%"></i></div>` : ""}</div>`;
}
function bind() {
  $("#week-days").querySelectorAll("[data-week-task]").forEach(button => {
    button.onclick = () => openTask(button.dataset.weekTask);
  });
  document.querySelectorAll(".card").forEach(c => { c.onclick = () => openTask(c.dataset.id); c.ondragstart = e => e.dataTransfer.setData("id", c.dataset.id); });
  document.querySelectorAll(".col").forEach(c => {
    c.ondragover = e => { e.preventDefault(); c.classList.add("drag"); };
    c.ondragleave = () => c.classList.remove("drag");
    c.ondrop = e => { e.preventDefault(); c.classList.remove("drag"); move(e.dataTransfer.getData("id"), c.dataset.c); };
  });
  document.querySelectorAll(".nt[data-n]").forEach(e => e.onclick = () => { readN(e.dataset.n); $("#panel").classList.remove("on"); openTask(e.dataset.t); });
}
function readN(id) { const n = N.find(x => x.id === id); if (n && !n.r?.includes(me)) updateDoc(doc(db, "notifications", id), { r: arrayUnion(me) }).catch(() => {}); }
async function notify(x, t, to) {
  to = [...new Set(to)].filter(u => u !== me);
  if (!to.length) return;
  const ref = await addDoc(collection(db, "notifications"), { x, t: t.id, at: now(), from: me, to, r: [] });
  if (pushUrl) fetch(pushUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: ref.id }), keepalive: true }).catch(() => {});
}
function toast(x) { const e = document.createElement("div"); e.className = "toast"; e.innerHTML = `<div class="ic">B</div><div><b>Bonbon Marketing</b><br>${esc(x)}</div>`; $("#toasts").appendChild(e); setTimeout(() => e.remove(), 5000); }
const H = x => arrayUnion([me, x, now()].join("|"));
const hist = t => (t.h || []).map(s => typeof s === "string" ? s.split("|") : s);
const historyHtml = t => hist(t).slice().reverse().map(h =>
  `<div class="log">${fmt(h[2])} — ${esc(nm(h[0]))} ${esc(h[1])}</div>`).join("");
const checklist = t => t.todo || [];
const newItem = x => ({ id: doc(collection(db, "tasks")).id, x, done: false, by: me, at: now() });
const canEditChecklist = t => t.st !== "done" || !!P[me]?.admin;

async function changeChecklist(taskId, action, item, done) {
  const actor = me, at = now(), admin = !!P[actor]?.admin;
  const ref = doc(db, "tasks", taskId);
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error("Task đã bị xoá.");
    const task = snapshot.data();
    if (task.st === "done" && !admin) throw new Error("Bạn không có quyền sửa checklist của task Done.");
    const todo = [...checklist(task)];
    const patch = { todo };
    if (action === "add") {
      todo.push(item);
    } else {
      const index = todo.findIndex(entry => entry.id === item);
      if (index < 0) return;
      const current = todo[index];
      if (action === "delete") {
        if (!admin && current.by !== actor) throw new Error("Chỉ người tạo mục hoặc admin được xoá.");
        todo.splice(index, 1);
      } else {
        if (current.done === done) return;
        const updated = { ...current, done };
        if (done) {
          updated.doneBy = actor;
          updated.doneAt = at;
          const summary = Array.from(current.x.replace(/[|\s]+/g, " ")).slice(0, 80).join("");
          patch.h = arrayUnion([actor, "hoàn thành checklist: " + summary, at].join("|"));
        } else {
          delete updated.doneBy;
          delete updated.doneAt;
        }
        todo[index] = updated;
      }
    }
    transaction.update(ref, patch);
  });
}

function renderChecklist(t) {
  const list = $("#check-items"), form = $("#check-add");
  const editable = canEditChecklist(t);
  form.hidden = !editable;
  list.innerHTML = checklist(t).map(item => `<li class="check-item">
    <label><input type="checkbox" data-check="${esc(item.id)}"${item.done ? " checked" : ""}${editable ? "" : " disabled"}>
      <span>${esc(item.x)}</span></label>
    ${editable && (P[me]?.admin || item.by === me) ? `<button class="btn sm" type="button" data-remove-check="${esc(item.id)}" aria-label="Xoá mục ${esc(item.x)}">Xoá</button>` : ""}
  </li>`).join("") || '<li class="log">Chưa có mục nào.</li>';
  list.querySelectorAll("[data-check]").forEach(input => {
    input.onchange = async () => {
      input.disabled = true;
      try { await changeChecklist(t.id, "toggle", input.dataset.check, input.checked); }
      catch (e) { input.checked = !input.checked; toast("Không cập nhật được checklist. " + e.message); }
      finally { input.disabled = false; }
    };
  });
  list.querySelectorAll("[data-remove-check]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      try { await changeChecklist(t.id, "delete", button.dataset.removeCheck); }
      catch (e) { toast("Không xoá được mục. " + e.message); }
      finally { button.disabled = false; }
    };
  });
}

const mentionMembers = Object.entries(P);
const mentionIds = new Map(mentionMembers.flatMap(([id, person]) => [[id, id], [person.n.toLowerCase(), id]]));
const mentionPattern = new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_@])(@(?:${[...mentionIds.keys()].join("|")}))(?![\\p{L}\\p{M}\\p{N}_])`, "giu");
const commentHtml = x => esc(x).replace(mentionPattern, "$1<strong>$2</strong>");

function bindComment() {
  const form = $("#comment-form"), input = $("#cmx"), suggestions = $("#mention-list");
  let start = 0, end = 0, matches = [], selected = 0;
  function closeSuggestions() {
    matches = [];
    suggestions.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function choose(index) {
    input.setRangeText("@" + matches[index][1].n + " ", start, end, "end");
    input.focus();
    closeSuggestions();
  }
  function showSuggestions() {
    end = input.selectionStart;
    const token = input.value.slice(0, end).match(/(?:^|[^\p{L}\p{M}\p{N}_@])(@[\p{L}\p{M}]*(?: [\p{L}\p{M}]*)?)$/u)?.[1];
    if (!token || input.selectionEnd !== end) return closeSuggestions();
    start = end - token.length;
    const term = fold(token.slice(1));
    matches = mentionMembers.filter(([id, person]) => id.startsWith(term) || fold(person.n).startsWith(term));
    if (!matches.length) return closeSuggestions();
    selected = 0;
    suggestions.innerHTML = matches.map(([id, person], index) =>
      `<button id="mention-${id}" class="btn" type="button" role="option" aria-selected="${index === 0}" tabindex="-1">${person.n}</button>`).join("");
    [...suggestions.children].forEach((button, index) => {
      button.onpointerdown = event => event.preventDefault();
      button.onclick = () => choose(index);
    });
    suggestions.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-activedescendant", suggestions.children[0].id);
  }
  input.oninput = input.onclick = showSuggestions;
  input.onblur = closeSuggestions;
  input.onkeydown = event => {
    if (!matches.length || event.isComposing) return;
    if (event.key === "Enter") { event.preventDefault(); choose(selected); }
    if (event.key === "Escape") closeSuggestions();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      suggestions.children[selected].setAttribute("aria-selected", "false");
      selected = (selected + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      suggestions.children[selected].setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", suggestions.children[selected].id);
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const send = form.querySelector("button[type=submit]");
    const draft = input.value, x = draft.trim(), t = T.find(task => task.id === openId);
    if (!x || !t || send.disabled) return;
    closeSuggestions();
    send.disabled = true;
    const mentions = [...new Set([...x.matchAll(mentionPattern)].map(match => mentionIds.get(match[2].slice(1).toLowerCase())))];
    try {
      await save(t, { cm: arrayUnion({ u: me, x, at: now(), mentions }) });
      if (input.value === draft) input.value = "";
      const message = mentions.length
        ? `${P[me].n} nhắc bạn ở "${t.t}": ${Array.from(x).slice(0, 80).join("")}`
        : `${P[me].n} bình luận ở "${t.t}"`;
      try { await notify(message, t, mentions.length ? mentions : ["nam", "ta", "pa", t.a]); }
      catch { toast("Đã lưu bình luận. Không gửi được thông báo."); }
    } catch { /* save() hiển thị lỗi. */ }
    finally { send.disabled = false; }
  };
}
const commentList = t => (t.cm || []).map(c =>
  `<div class="cm">${av(c.u)} <b>${esc(nm(c.u))}</b>: ${commentHtml(c.x)} <span class="log">${fmt(c.at)}</span></div>`).join("");
async function save(t, patch, x) { try { await updateDoc(doc(db, "tasks", t.id), x ? { ...patch, h: H(x) } : patch); } catch (e) { toast("Không lưu được: " + (e.code === "permission-denied" ? "bạn không có quyền làm việc này" : e.code)); throw e; } }

async function move(id, st) {
  const t = T.find(x => x.id === id); if (!t || t.st === st) return;
  if ((st === "done" || t.st === "done") && !P[me].admin) { toast("Chỉ người có quyền duyệt được chuyển vào hoặc ra khỏi Done. Hãy gửi sang Chờ duyệt."); return; }
  const lb = COLS.find(c => c[0] === st)[1];
  const patch = { st }; if (st === "done") patch.doneAt = now();
  await save(t, patch, "chuyển sang " + lb);
  if (st === "review") notify(`${P[me].n} gửi "${t.t}" chờ duyệt`, t, ["nam", "ta", "pa"]);
  if (st === "done") notify(`${P[me].n} duyệt Done: "${t.t}"`, t, ["nam", "ta", "pa"]);
}

function garaForm(t) {
  const kv = t.kvForm;
  return `<section class="sec">
 <button class="btn" type="button" data-a="gara" aria-controls="gara-form" aria-expanded="false">Gara mới → xuất KV</button>
 <span class="meta" id="gara-status" role="status">${garaStatus(t)}</span>
 <form id="gara-form" hidden>
  <div class="row">
   <label for="gara-ten">Tên gara</label><input id="gara-ten" name="ten" required value="${esc(kv?.ten)}">
   <label for="gara-dia-chi">Địa chỉ</label><input id="gara-dia-chi" name="dia_chi" required value="${esc(kv?.dia_chi)}">
   <label for="gara-gio">Giờ mở cửa</label><input id="gara-gio" name="gio" required value="${esc(kv?.gio)}">
   <label for="gara-hotline">Hotline</label><input id="gara-hotline" name="hotline" type="tel" required value="${esc(kv?.hotline || "039 838 1900")}">
   <label for="gara-variant">Biến thể</label><select id="gara-variant" name="variant"><option value="1">1 · Chi tiết bên trái</option><option value="2" ${kv?.variant === 2 ? "selected" : ""}>2 · Chi tiết bên phải</option></select>
  </div>
  <fieldset><legend>Kích thước</legend>
   <label><input type="checkbox" checked disabled> 1:1</label>
   <label><input type="checkbox" name="sizes" value="1080x1350" ${kv?.sizes?.includes("1080x1350") ? "checked" : ""}> 4:5</label>
   <label><input type="checkbox" name="sizes" value="1080x1920" ${kv?.sizes?.includes("1080x1920") ? "checked" : ""}> 9:16</label>
  </fieldset>
  <p class="meta">KV sẽ dùng ảnh gara đã tải vào mục Ảnh và file của task này.</p>
  <button class="btn pri" type="submit">Xếp hàng xuất KV</button>
 </form></section>`;
}

function bindGaraForm(t) {
  const form = $("#gara-form"), toggle = $('[data-a="gara"]');
  const button = form.querySelector('button[type="submit"]');
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled) return;
    const fields = new FormData(form);
    const info = Object.fromEntries(["ten", "dia_chi", "gio", "hotline"].map(key => [key, fields.get(key).trim()]));
    if (Object.values(info).some(value => !value)) {
      toast("Nhập đủ tên gara, địa chỉ, giờ mở cửa và hotline.");
      return;
    }
    const kvForm = { status: "queued", by: me, at: now(), ...info,
      variant: Number(fields.get("variant")), sizes: ["1080x1080", ...fields.getAll("sizes")] };
    button.disabled = true;
    try {
      await save(t, { kvForm });
      form.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      const current = T.find(task => task.id === t.id);
      form.parentElement.querySelector("#gara-status").textContent = garaStatus(current?.kvForm?.at === kvForm.at ? current : { kvForm });
    } catch { /* save đã báo lỗi */ }
    finally { button.disabled = false; }
  };
}

function openTask(id, refresh) {
  const t = T.find(x => x.id === id);
  if (!t) { if (refresh) closeDlg(); return; }
  const commentDraft = refresh ? $("#cmx")?.value : "";
  const checkDraft = refresh ? $("#check-text")?.value : "";
  if (refresh && ($("#dlg").querySelector("textarea:focus,input:focus,#check-add button:disabled,#comment-form button[type=submit]:disabled") ||
    $('#dlg [data-fix-field="fixbox"]')?.style.display === "block" || $("#rbox")?.style.display === "block" || $("#gara-form")?.hidden === false)) {
    $("#gara-status").textContent = garaStatus(t);
    renderChecklist(t);
    $("#comment-list").innerHTML = commentList(t);
    $("#task-history").innerHTML = historyHtml(t);
    return;
  }
  openId = id; N.filter(n => n.t === id).forEach(n => readN(n.id));
  const adm = P[me].admin, lb = COLS.find(c => c[0] === t.st)?.[1] || "—", link = safeUrl(t.link), kv = "";
  const run = t.aiRun?.status;
  const xs = t.exportReq?.status;
  $("#dlg").innerHTML = `<h2>${esc(t.t)}</h2>
 <div class="meta" style="margin-bottom:10px">${av(t.a)} ${esc(nm(t.a))} · <span class="pill">${brandName(t.b)}</span><span class="pill">${esc(t.ty)}</span><span class="pill">${lb}</span>${dueTag(t)}${t.rep ? `<span class="pill">↻ ${esc(t.rep)}</span>` : ""}</div>
 <div class="row"><label>Người giao</label><div>${esc(nm(t.by))}</div><label>Hạn chót</label><div>${fmt(t.due)}</div><label>Ưu tiên</label><div>${esc(t.pr)}</div><label>Mô tả</label><div style="white-space:pre-wrap">${esc(t.desc) || "<i style='color:#998'>Chưa có</i>"}</div>${link ? `<label>Link</label><div><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></div>` : ""}</div>
 ${t.ai ? `<div class="sec"><h4>${t.ai.engine === "codex" ? "Codex làm, Claude QA" : "Claude đang làm"}</h4><div class="meta">${esc(t.ai.step)}</div><div class="prog"><i style="width:${+t.ai.p || 0}%"></i></div>${kv ? `<img src="${esc(kv)}" style="width:100%;margin-top:10px;border-radius:8px" alt="KV chờ duyệt">` : ""}</div>` : ""}
 ${run === "queued" ? `<div class="sec"><div class="meta">Đang chờ Claude trên Mac nhận việc</div></div>` : ""}
 <div class="acts">
  ${t.st !== "done" && t.st !== "review" ? `<button class="btn" data-a="review">${adm ? "Gửi chờ duyệt" : "Báo Done"}</button>` : ""}
  ${t.st === "review" && adm ? `<button class="btn ok" data-a="approve">Duyệt — Done</button><button class="btn" data-a="fix">Yêu cầu sửa</button>` : ""}
  ${t.st !== "done" && t.st === "todo" ? `<button class="btn" data-a="doing">Bắt đầu làm</button>` : ""}
  <button class="btn" data-a="ping">🔔 Báo cả team</button>
  ${P[me].ai && (run === "queued" || run === "running") ? `<button class="btn" data-a="stopai">Dừng AI</button>` : ""}
  ${P[me].ai && t.st !== "done" && run !== "queued" && run !== "running" && (!t.ai || t.ai.wait || run === "done" || run === "cancel") ? `<button class="btn ai" data-a="rerun">${t.ai ? "Sửa prompt và chạy lại" : "Giao cho AI"}</button>` : ""}
  ${t.st === "done" ? `<button class="btn ok" data-a="xpng">Xuất ảnh</button>` : ""}
  ${t.st === "done" && P[me].ai ? `<button class="btn ai" data-a="xcanva">Xuất lên Canva</button>` : ""}
  ${adm || t.by === me ? `<button class="btn sm" data-a="edit">Sửa task</button>` : ""}
  ${adm ? `<button class="btn sm" data-a="del">Xoá</button>` : ""}
  <span class="sp"></span><button class="btn" data-a="close">Đóng</button></div>
 ${garaForm(t)}
 ${P[me].ai ? `<div id="rbox" style="display:none;background:#efe4c8;border-radius:8px;padding:10px;margin-bottom:8px"><b style="font-size:13px">Prompt gửi AI (chỉ Quốc Nam thấy) — Tự động chọn Claude hoặc Codex</b><textarea id="rx" style="min-height:110px">${esc(t.t + "\n" + (t.desc || "") + (t.link ? "\nLink: " + t.link : "") + "\n" + (t.cm || []).filter(c => c.x.startsWith("Yêu cầu sửa")).map(c => "- " + nm(c.u) + ": " + c.x).join("\n"))}</textarea><div class="acts" style="margin:6px 0 0;align-items:center"><label for="rlane">Làn</label><select id="rlane" style="width:auto;max-width:100%"><option value="template" ${t.aiRun?.lane !== "sang-tao" ? "selected" : ""}>Template nhanh</option><option value="sang-tao" ${t.aiRun?.lane === "sang-tao" ? "selected" : ""}>Sáng tạo (3 concept nháp)</option></select><select id="rmode" aria-label="Chế độ" style="width:auto${t.aiRun?.lane !== "sang-tao" ? ";display:none" : ""}"><option value="nhap">Nháp nhanh (8–15 phút)</option><option value="chuan">Chuẩn (đủ quy trình)</option></select><button class="btn ai sm" data-a="rerunok">Chạy</button></div></div>` : ""}
 <div data-fix-field="fixbox" style="display:none;background:#fff3d6;border-radius:8px;padding:10px;margin-bottom:8px"><b style="font-size:13px">Cần sửa gì?</b>${fbHtml(t.ty)}<textarea data-fix-field="fixx" placeholder="Góp ý khác (không bắt buộc)"></textarea><div data-fix-field="fixe" style="color:#c0392b;font-size:12px"></div><div class="acts" style="margin:6px 0 0"><button class="btn pri sm" data-a="fixok">Gửi yêu cầu sửa</button></div></div>
 <section class="sec"><h4>Checklist</h4><ul id="check-items" class="check-items"></ul>
  <form id="check-add" class="task-inline-form"><input id="check-text" aria-label="Mục checklist mới" placeholder="Thêm mục checklist"><button class="btn sm" type="submit">Thêm</button></form>
 </section>
 <section class="sec"><h4>Bình luận</h4><div id="comment-list">${commentList(t)}</div>
  <form id="comment-form" class="task-inline-form">
   <div class="comment-entry"><input id="cmx" aria-label="Viết bình luận" placeholder="Viết bình luận" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="mention-list">
   <div id="mention-list" role="listbox" aria-label="Gắn thành viên" hidden></div></div>
   <button class="btn sm" type="submit">Gửi</button>
  </form>
 </section>
 <div class="sec"><h4>Lịch sử</h4><div id="task-history">${historyHtml(t)}</div></div>`;
  $("#ov").classList.add("on");
  $("#dlg").querySelectorAll("[data-a]").forEach(b => b.onclick = () => act(t, b.dataset.a).catch(() => {}));
  $("#cmx").value = commentDraft || "";
  bindComment();
  bindGaraForm(t);
  const form = $("#check-add"), input = $("#check-text"), button = form.querySelector("button");
  input.value = checkDraft || "";
  renderChecklist(t);
  form.onsubmit = async event => {
    event.preventDefault();
    const draft = input.value, x = draft.trim();
    if (!x || button.disabled) return;
    button.disabled = true;
    try {
      await changeChecklist(t.id, "add", newItem(x));
      if (input.value === draft) input.value = "";
    } catch (e) { toast("Không thêm được mục. " + e.message); }
    finally { button.disabled = false; }
  };
}
function closeDlg() { openId = null; $("#ov").classList.remove("on"); }

async function act(t, a, root = $("#dlg")) {
  const field = name => root.querySelector(`[data-fix-field="${name}"]`);
  if (["approve", "fix", "fixok"].includes(a)) {
    t = T.find(task => task.id === t.id);
    if (!t || t.st !== "review" || !P[me]?.admin) return;
  }
  if (a === "close") return closeDlg();
  if (a === "review") { await move(t.id, "review"); return; }
  if (a === "doing") { await move(t.id, "doing"); return; }
  if (a === "approve") { await move(t.id, "done"); return; }
  if (a === "fix") { const b = field("fixbox"); b.style.display = "block"; if (!b.dataset.w) { fbWire(b); b.dataset.w = 1; } if (!b.querySelector(".fbt")) field("fixx").focus(); return; }
  if (a === "fixok") {
    const fx = fbText(field("fixbox")), free = field("fixx").value.trim(), x = [fx, free && (fx ? "• Khác: " + free : free)].filter(Boolean).join("\n"); if (!x) { field("fixe").textContent = "Chọn ít nhất 1 mục Cần sửa hoặc ghi góp ý"; return; }
    const patch = { st: "doing", cm: arrayUnion({ u: me, x: "Yêu cầu sửa: " + x, at: now() }) };
    if (t.ai && me === "nam") patch.ai = { ...t.ai, step: "Chờ Quốc Nam xem lại góp ý và sửa prompt", wait: 1 };
    await save(t, patch, "yêu cầu sửa, chuyển về Đang làm");
    notify(`${P[me].n} yêu cầu sửa "${t.t}"`, t, t.ai ? ["nam"] : [t.a]);
    if (t.ai && me !== "nam") toast("Đã báo Quốc Nam xem lại và chạy lại AI");
    field("fixbox").style.display = "none"; openTask(t.id);
    return;
  }
  if (a === "ping") { await save(t, {}, "báo cả team"); notify(`${P[me].n}: cập nhật "${t.t}" — ${COLS.find(c => c[0] === t.st)[1]}`, t, ["nam", "ta", "pa"]); toast("Đã báo cả team"); return; }
  if (a === "gara") {
    const form = $("#gara-form"), toggle = $('[data-a="gara"]');
    form.hidden = !form.hidden;
    toggle.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) $("#gara-ten").focus();
    return;
  }
  if (a === "rerun") { $("#rbox").style.display = "block"; const ln = $("#rlane"), md = $("#rmode"); if (ln && md) { const f = () => md.style.display = ln.value === "sang-tao" ? "" : "none"; ln.onchange = f; f(); } return; }
  if (a === "rerunok") {
    const mode = $("#rmode").value, x = $("#rx").value.trim(); if (!x) return;
    const head = mode === "nhap" ? "CHẾ ĐỘ NHÁP NHANH: bỏ moodboard, làm 1 phương án, chạy song song các bước có thể, QA chấm 1 lần không vòng lại.\n\n" : "CHẾ ĐỘ CHUẨN: đủ quy trình và QA.\n\n";
    $("#rbox").style.display = "none";
    await save(t, { st: "doing", aiRun: { status: "queued", engine: "auto", mode, lane: $("#rlane").value, prompt: ($("#rlane").value === "template" ? "LÀN TEMPLATE NHANH.\n" : "LÀN SÁNG TẠO (3 CONCEPT NHÁP).\n") + head + x, at: now() }, ai: { ...(t.ai || {}), step: "Đang chờ Claude trên Mac nhận việc", p: 2, wait: 0, engine: "auto" } }, t.ai ? "sửa prompt và chạy lại AI" : "giao cho AI");
    toast("Đã giao. Claude trên Mac sẽ nhận việc trong vài giây (máy cần đang bật)."); openTask(t.id); return;
  }
  if (a === "stopai") {
    $("#rbox").style.display = "none";
    await save(t, { "aiRun.status": "cancel", "aiRun.cancelAt": now(), ai: { ...(t.ai || {}), step: "Đã dừng — sửa prompt để chạy lại", wait: 1 } }, "dừng AI");
    toast("Đã gửi lệnh dừng tới Mac."); openTask(t.id); return;
  }
  if (a === "edit") { newTask(t); return; }
  if (a === "xpng") {
    if ($("#xbox")) return;
    const box = document.createElement("div"); box.id = "xbox"; box.className = "fixbox";
    box.style.cssText = "background:#eaf6ee;border-radius:8px;padding:10px;margin-bottom:8px";
    box.innerHTML = `<b style="font-size:13px">Xuất PNG chất lượng cao</b>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin:8px 0">
      <label><input type="checkbox" checked disabled style="width:auto"> 1:1 (1080×1080)</label>
      <label><input type="checkbox" value="1080x1350" style="width:auto"> 4:5 (1080×1350)</label>
      <label><input type="checkbox" value="1080x1920" style="width:auto"> 9:16 (1080×1920)</label>
      <label><input type="checkbox" value="1920x1080" style="width:auto"> 16:9 (1920×1080)</label></div>
      <button class="btn pri sm" id="xgo">Xuất</button>`;
    $("#dlg").querySelector(".acts").after(box);
    box.querySelector("#xgo").onclick = async () => {
      const sizes = ["1080x1080", ...[...box.querySelectorAll("input[value]:checked")].map(i => i.value)];
      try { await save(t, { exportReq: { status: "queued", sizes, by: me, at: now() } }, "yêu cầu xuất ảnh " + sizes.join(", ")); box.remove(); toast("Đã gửi yêu cầu xuất ảnh. Ảnh sẽ có trong mục Ảnh và file sau khoảng 1 phút (Mac cần đang bật)."); }
      catch (e) { toast("Chưa gửi được: " + (e.code || e.message)); }
    };
    return;
  }
  if (a === "xcanva") {
    const x = "XUẤT LÊN CANVA: thêm KV final đã duyệt của task này thành TRANG MỚI trong thiết kế Canva chung DAHdNLLmm7g (không tạo thiết kế mới), tách riêng ảnh nền, logo và từng khối chữ thành element riêng. Gửi link Canva vào bình luận task.";
    try { await save(t, { aiRun: { status: "queued", engine: "auto", lane: "canva", prompt: x, at: now() }, ai: { ...(t.ai || {}), step: "Chờ Claude trên Mac đưa lên Canva", p: 2, wait: 0 } }, "yêu cầu xuất lên Canva"); toast("Đã giao Claude đưa KV lên Canva."); openTask(t.id); }
    catch (e) { toast("Chưa gửi được: " + (e.code || e.message)); }
    return;
  }
  if (a === "del") { if (!confirmBox(t)) return; return; }
}
function confirmBox(t) {
  const box = document.createElement("div");
  box.style.cssText = "background:#f8d4cf;border-radius:8px;padding:10px;margin-bottom:8px";
  box.innerHTML = `<b style="font-size:13px">Xoá vĩnh viễn task "${esc(t.t)}"? Không khôi phục được.</b><div class="acts" style="margin:6px 0 0"><button class="btn pri sm" id="delok">Xoá</button><button class="btn sm" id="delno">Huỷ</button></div>`;
  $("#dlg").querySelector(".acts").after(box);
  box.querySelector("#delno").onclick = () => box.remove();
  box.querySelector("#delok").onclick = async () => { try { await deleteDoc(doc(db, "tasks", t.id)); closeDlg(); toast("Đã xoá task"); } catch (e) { toast("Không xoá được: " + e.code); } };
  return false;
}

export function newTask(edit) {
  const E = edit && edit.id ? edit : null;
  const opt = o => Object.entries(P).map(([k, v]) => `<option value="${k}" ${k === o ? "selected" : ""}>${v.n}</option>`).join("");
  const d = E ? new Date(E.due) : new Date(Date.now() + 3 * 864e5); if (!E) d.setHours(17, 0, 0, 0);
  const local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  openId = null;
  const sel = (v, x) => v === x ? "selected" : "";
  $("#dlg").innerHTML = `<h2>${E ? "Sửa task" : "Task mới"}</h2>
 <div class="row"><label>Tên task</label><input id="f_t" placeholder="KV ưu đãi rửa xe cuối năm" value="${E ? esc(E.t) : ""}">
 <label>Thương hiệu</label><select id="f_b"><option value="bb" ${sel(E ? E.b : brand, "bb")}>Bonbon Mobility</option><option value="vetc" ${sel(E ? E.b : brand, "vetc")}>VETC Rửa Xe</option></select>
 <label>Người làm</label><select id="f_a">${opt(E ? E.a : (me === "ta" ? "pa" : me))}</select>
 <label>Hạn chót</label><input id="f_d" type="datetime-local" value="${local}">
 <label>Ưu tiên</label><select id="f_p">${["Cao","Trung bình","Thấp"].map(x => `<option ${sel(E ? E.pr : "Trung bình", x)}>${x}</option>`).join("")}</select>
 <label>Loại việc</label><select id="f_y">${TYPES.map(x => `<option ${sel(E?.ty, x)}>${x}</option>`).join("")}</select>
 <label>Lặp lại</label><select id="f_r"><option value="">Không</option>${["Hằng ngày","Hằng tuần (thứ Hai)","Hằng tháng"].map(x => `<option ${sel(E?.rep, x)}>${x}</option>`).join("")}</select>
 <label>Mô tả</label><textarea id="f_x" placeholder="Mục tiêu, đối tượng, kênh, yêu cầu">${E ? esc(E.desc) : ""}</textarea>
 ${E ? "" : '<label for="f_check">Checklist (mỗi dòng một mục)</label><textarea id="f_check"></textarea>'}
 <label>Link tham khảo</label><input id="f_l" placeholder="https://drive.google.com/..." value="${E ? esc(E.link || "") : ""}"></div>
 <div id="f_e" style="color:#c0392b;font-size:13px"></div>
 <div class="acts"><button class="btn pri" id="f_ok">${E ? "Lưu thay đổi" : "Tạo task"}</button><button class="btn" id="f_c">Huỷ</button></div>`;
  $("#ov").classList.add("on"); $("#f_c").onclick = closeDlg;
  $("#f_ok").onclick = async () => {
    const tt = $("#f_t").value.trim(); if (!tt) { $("#f_e").textContent = "Nhập tên task trước"; return; }
    const l = $("#f_l").value.trim(); if (l && !safeUrl(l)) { $("#f_e").textContent = "Link phải dùng http:// hoặc https://"; return; }
    const due = new Date($("#f_d").value);
    if (!Number.isFinite(due.getTime())) { $("#f_e").textContent = "Chọn hạn chót"; return; }
    if (E) {
      const patch = { b: $("#f_b").value, t: tt, ty: $("#f_y").value, a: $("#f_a").value, due: due.toISOString(), pr: $("#f_p").value, rep: $("#f_r").value, desc: $("#f_x").value, link: l };
      try { await save(E, patch, "sửa thông tin task"); if (patch.a !== E.a) notify(`${P[me].n} giao cho ${P[patch.a].n}: "${tt}"`, E, [patch.a]); brand = patch.b; openTask(E.id); }
      catch (e) { $("#f_e").textContent = "Không lưu được: " + (e.code || e.message); }
      return;
    }
    const todo = $("#f_check").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(newItem);
    const t = { b: $("#f_b").value, t: tt, ty: $("#f_y").value, a: $("#f_a").value, by: me, due: due.toISOString(), pr: $("#f_p").value, st: "todo", rep: $("#f_r").value, desc: $("#f_x").value, link: l, todo, cm: [], h: [[me, "tạo task", now()].join("|")], at: now() };
    try { const r = await addDoc(collection(db, "tasks"), t); brand = t.b; render(); closeDlg(); if (t.a !== me) notify(`${P[me].n} giao cho ${P[t.a].n}: "${t.t}"`, { id: r.id, ...t }, [t.a]); }
    catch (e) { $("#f_e").textContent = "Không tạo được: " + e.code; }
  };
}
document.querySelectorAll(".tab").forEach(e => e.onclick = () => { brand = e.dataset.b; render(); });
$("#mine").onchange = updateFilters; $("#bNew").onclick = newTask;
$("#bBell").onclick = () => { $("#panel").classList.toggle("on"); try { pushLabel(); } catch {} };
$("#ov").onclick = e => { if (e.target.id === "ov") closeDlg(); };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

const viewButtons = document.querySelectorAll("[data-view]");
function selectView(next) {
  view = next;
  for (const button of viewButtons) {
    const selected = button.dataset.view === next;
    document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (next === "now") renderNow($("#view-now"));
  if (next === "review") renderReview();
  if (next === "office") openOffice();
  if (next === "tools") import("./tools.js").then(m => m.renderTools($("#view-tools"))).catch(() => { $("#view-tools").textContent = "Không tải được Mini tools. Tải lại trang để thử lại."; });
  if (next === "intro") import("./intro.js").then(m => m.renderIntro($("#view-intro"))).catch(() => {});
  $("#task-tools").hidden = next !== "board" && next !== "calendar";
  if (next === "board" || next === "calendar") render();
}
viewButtons.forEach(button => { button.onclick = () => selectView(button.dataset.view); });

function syncVillage() {
  const count = reviewTasks().length;
  $("#ch-wait").textContent = count + " chờ duyệt";
  village?.sync(rooms, T, count);
}

function fitScene() {
  const s = $("#scene"); if (!s || s.classList.contains("full")) return;
  const top = s.getBoundingClientRect().top + window.scrollY;
  document.documentElement.style.setProperty("--scene-h", Math.max(380, window.innerHeight - top) + "px");
}
addEventListener("resize", fitScene); addEventListener("orientationchange", () => setTimeout(fitScene, 300));
function openOffice() {
  requestAnimationFrame(fitScene);
  if (villageLoading) return;
  const scene = $("#scene");
  scene.classList.add("loading");
  $("#office-status").textContent = "Đang tải bản đồ 3D…";
  villageLoading = import("./village.js")
    .then(module => module.initVillage({ onReview: () => selectView("review") }))
    .then(instance => {
      village = instance;
      $("#office-status").textContent = "";
      syncVillage();
    })
    .catch(() => {
      scene.classList.add("unavailable");
      $("#office-status").textContent = "Không mở được bản đồ 3D. Hãy tải lại trang để thử lại.";
    })
    .finally(() => scene.classList.remove("loading"));
}
async function leaveSceneFullscreen() {
  const s = $("#scene"); if (s.classList.contains("full")) $("#tb-fs").click();
}
$("#tb-new").onclick = async () => { await leaveSceneFullscreen(); newTask(); };
$("#ch-wait").onclick = async () => { await leaveSceneFullscreen(); selectView("review"); };

function updateTaskViews() {
  $("#review-count").textContent = reviewTasks().length;
  syncVillage();
  if (view === "review") renderReview();
  if (questionsLoaded) renderQuestions();
}

function renderReview() {
  const tasks = reviewTasks();
  const root = $("#review-detail");
  const task = tasks.find(t => t.id === reviewId);
  // Keep the open edit request while background task updates arrive.
  const previousBox = root.querySelector('[data-fix-field="fixbox"]');
  const editing = previousBox?.style.display === "block" && root.dataset.task === task?.id;
  const focusedField = editing && previousBox.contains(document.activeElement) ? document.activeElement : null;
  $("#review-list").innerHTML = tasks.map(t => `<button class="btn review-task" data-review-id="${esc(t.id)}"${t.id === task?.id ? ' aria-current="true"' : ""}>
    <strong>${esc(t.t)}</strong><br><span class="pill">${brandName(t.b)}</span></button>`).join("")
    || '<p class="review-muted">Chưa có task chờ duyệt.</p>';
  $("#review-list").querySelectorAll("[data-review-id]").forEach(button => {
    button.onclick = () => { reviewId = button.dataset.reviewId; renderReview(); };
  });
  if (!task) {
    reviewId = null;
    root.removeAttribute("data-task");
    root.innerHTML = '<p class="review-muted">Chọn một task để xem chi tiết.</p>';
    return;
  }
  const kv = "";
  root.dataset.task = task.id;
  root.innerHTML = `<h2>${esc(task.t)}</h2><span class="pill">${brandName(task.b)}</span>
    ${kv ? `<img class="preview" src="${esc(kv)}" alt="KV chờ duyệt">` : ""}
    ${task.ai?.output ? '<section class="sec"><h4>Nội dung AI</h4><p id="review-output" class="review-copy"></p></section>' : ""}
    ${garaStatus(task) ? `<span class="pill">${garaStatus(task)}</span>` : ""}
    <section class="sec"><h4>Mô tả</h4><p class="review-copy">${esc(task.desc) || "Chưa có mô tả."}</p></section>
    <section class="sec"><h4>Bình luận</h4>${(task.cm || []).map(c =>
      `<div class="cm"><b>${esc(nm(c.u))}</b> <span class="log">${fmt(c.at)}</span><p class="review-copy">${commentHtml(c.x)}</p></div>`).join("") || '<p class="review-muted">Chưa có bình luận.</p>'}</section>
    ${P[me]?.admin ? `<div class="acts"><button class="btn ok" data-a="approve">Duyệt</button><button class="btn" data-a="fix">Yêu cầu sửa</button></div>
    <div data-fix-field="fixbox" class="fixbox" style="display:none">
     <label for="review-fix">Cần sửa gì?</label>${fbHtml(task.ty)}
     <textarea id="review-fix" data-fix-field="fixx" placeholder="Góp ý khác (không bắt buộc)"></textarea>
     <div data-fix-field="fixe" class="fix-error" role="status"></div>
     <button class="btn pri sm" data-a="fixok">Gửi yêu cầu sửa</button>
    </div>` : ""}`;
  if (task.ai?.output) root.querySelector("#review-output").textContent = task.ai.output;
  if (editing && P[me]?.admin) {
    root.querySelector('[data-fix-field="fixbox"]').replaceWith(previousBox);
    focusedField?.focus({ preventScroll: true });
  }
  root.querySelectorAll("[data-a]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      try { await act(task, button.dataset.a, root); } catch { /* save() báo lỗi qua toast. */ }
      finally { button.disabled = false; }
    };
  });
}

const hasAnswer = q => typeof q.answer === "string" && q.answer.trim() !== "";
function renderQuestions() {
  const pending = $("#questions-list"), answered = $("#answered-list");
  const focused = pending.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = focused?.closest("form")?.dataset.question;
  const selection = focused?.matches("input") ? [focused.selectionStart, focused.selectionEnd] : null;
  const toggle = $("#toggle-answered");
  toggle.setAttribute("aria-expanded", String(showAnswered));
  toggle.textContent = showAnswered ? "Ẩn đã trả lời" : "Xem đã trả lời";
  answered.hidden = !showAnswered;
  const waiting = questions.filter(q => !hasAnswer(q));
  const complete = questions.filter(hasAnswer);
  $("#questions-status").textContent = questionsError ? "Không tải được câu hỏi."
    : !questionsLoaded ? "Đang tải câu hỏi…" : waiting.length ? "" : "Không có câu hỏi chờ trả lời.";
  const questionText = q => `<strong>${esc(q.x)}</strong>
    ${q.bat_buoc ? '<span class="pill">Bắt buộc</span>' : ""}
    ${q.task ? `<div class="log">${esc(T.find(t => t.id === q.task)?.t || q.task)}</div>` : ""}`;
  pending.innerHTML = waiting.map(q => `<article class="review-question">${questionText(q)}
    <form class="question-form" data-question="${esc(q.id)}">
     <input aria-label="Trả lời: ${esc(q.x)}" placeholder="Câu trả lời" required>
     <button class="btn sm" ${pendingAnswers.has(q.id) ? "disabled" : ""}>Lưu</button>
    </form></article>`).join("");
  answered.innerHTML = showAnswered ? complete.map(q => `<article class="review-question">${questionText(q)}
    <p class="review-copy">${esc(q.answer)}</p><div class="log">${esc(nm(q.answeredBy))} ${fmt(q.answeredAt)}${q.answeredBy === me || P[me]?.admin ? ` <button class="btn sm" data-edit-q="${esc(q.id)}">Sửa</button>` : ""}</div></article>`).join("")
    || '<p class="review-muted">Chưa có câu hỏi đã trả lời.</p>' : "";
  answered.querySelectorAll("[data-edit-q]").forEach(b => b.onclick = () => {
    const id = b.dataset.editQ, q = questions.find(x => x.id === id), art = b.closest("article");
    const f = document.createElement("form"); f.className = "question-form";
    const inp = document.createElement("input"); inp.value = q?.answer || ""; inp.required = true;
    const ok = document.createElement("button"); ok.className = "btn sm"; ok.textContent = "Lưu";
    f.append(inp, ok); art.querySelector(".review-copy").replaceWith(f); inp.focus();
    f.onsubmit = async e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return;
      try { await updateDoc(doc(db, "questions", id), { answer: v, answeredBy: me, answeredAt: now() }); toast("Đã sửa câu trả lời."); }
      catch { toast("Không sửa được câu trả lời."); } };
  });
  pending.querySelectorAll("form").forEach(form => {
    const id = form.dataset.question;
    const input = form.querySelector("input");
    input.value = answerDrafts.get(id) || "";
    input.oninput = () => answerDrafts.set(id, input.value);
    form.onsubmit = event => { event.preventDefault(); saveAnswer(id, input.value.trim()); };
    if (selection && id === focusKey) { input.focus({ preventScroll: true }); input.setSelectionRange(...selection); }
  });
}

async function saveAnswer(id, answer) {
  if (!me || !answer || pendingAnswers.has(id)) return;
  const user = auth.currentUser;
  const answeredBy = me;
  const ref = doc(db, "questions", id);
  pendingAnswers.add(id);
  renderQuestions();
  try {
    const saved = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists() || hasAnswer(snapshot.data())) return false;
      transaction.update(ref, { answer, answeredBy, answeredAt: now() });
      return true;
    });
    if (auth.currentUser === user) toast(saved ? "Đã lưu câu trả lời." : "Câu hỏi này đã được xử lý.");
  } catch {
    if (auth.currentUser === user) toast("Không lưu được câu trả lời. Hãy thử lại.");
  } finally {
    if (auth.currentUser === user) { pendingAnswers.delete(id); renderQuestions(); }
  }
}
$("#toggle-answered").onclick = () => { showAnswered = !showAnswered; renderQuestions(); };

onAuthStateChanged(auth, u => {
  unsub.forEach(f => f()); unsub = [];
  stopNow();
  me = u ? byEmail(u.email) : null;
  if (u && !me) { $("#lerr").textContent = `Tài khoản ${u.email} chưa được duyệt vào app.`; signOut(auth); }
  $("#boot")?.remove();
  $("#login").classList.toggle("hide", !!me); $("#app").classList.toggle("hide", !me);
  T = []; N = []; rooms = {}; questions = []; questionsError = false; questionsLoaded = false;
  firstN = true; reviewId = null; showAnswered = false;
  weekOffset = 0;
  answerDrafts.clear(); pendingAnswers.clear();
  $("#panel").classList.remove("on");
  closeDlg();
  selectView("now");
  updateTaskViews();
  renderQuestions();
  if (!me) return;
  render();
  $("#who").innerHTML = `${av(me)} ${P[me].n}${P[me].admin ? " · duyệt" : ""}`;
  startNow({ db, root: $("#view-now"), badge: $("#now-count"), toast });
  unsub.push(onSnapshot(collection(db, "tasks"), s => { T = s.docs.map(d => ({ cm: [], h: [], ...d.data(), id: d.id })); render(); updateTaskViews(); if (openId) openTask(openId, true); }));
  unsub.push(onSnapshot(query(collection(db, "notifications"), orderBy("at", "desc"), limit(60)), s => {
    const fresh = s.docChanges().filter(c => c.type === "added").map(c => c.doc.data());
    N = s.docs.map(d => ({ ...d.data(), id: d.id }));
    if (!firstN) fresh.filter(n => n.to?.includes(me) && n.from !== me).forEach(n => { toast(n.x); sysNotify(n.x); });
    firstN = false; render();
  }));
  unsub.push(onSnapshot(doc(db, "office", "agents"), s => {
    rooms = s.data()?.phong || {};
    syncVillage();
  }, () => toast("Không tải được trạng thái văn phòng.")));
  unsub.push(onSnapshot(collection(db, "questions"), s => {
    questions = s.docs.map(d => ({ ...d.data(), id: d.id }));
    questionsLoaded = true;
    for (const question of questions) {
      if (hasAnswer(question)) answerDrafts.delete(question.id);
    }
    renderQuestions();
  }, () => { questionsError = true; renderQuestions(); }));
});

import("./files.js").then(m => m.initFiles({ db, getMe: () => me, getOpenId: () => openId, getTasks: () => T, toast, notify, isAdmin: () => !!P[me]?.admin }));
