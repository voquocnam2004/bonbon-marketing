// Tab Đang làm — hộp Chờ bạn quyết + danh sách Phiên đang chạy (realtime từ Firestore).
import { collection, doc, addDoc, updateDoc, onSnapshot, query, where, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const DAY_MS = 24 * 36e5;
const STALE_MS = 30 * 6e4;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function simpleMd(text) {
  const escaped = esc(text ?? "");
  return escaped.split(/(`[^`\n]+`)/g).map(part => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return `<code>${part.slice(1, -1)}</code>`;
    }
    return part.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  }).join("");
}

function toMs(v) {
  if (v == null) return NaN;
  if (typeof v === "number") return v > 1e12 ? v : v * 1000;
  if (typeof v === "string") return Date.parse(v);
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return NaN;
}

function fmtFull(v) {
  const ms = toMs(v);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " +
    d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function relTime(v, nowMs = Date.now()) {
  const ms = toMs(v);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.floor((nowMs - ms) / 1000);
  if (diffSec < 60) return "Vừa xong";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)} ngày trước`;
  const d = new Date(ms);
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) + " " +
    d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function sessionStatus(s, nowMs) {
  const ms = toMs(s.updatedAt);
  if (s.state === "running") {
    if (Number.isFinite(ms) && nowMs - ms > STALE_MS) {
      return { cls: "stale", label: "Có thể đã dừng" };
    }
    return { cls: "running", label: "Đang chạy" };
  }
  if (s.state === "waiting") return { cls: "waiting", label: "Chờ bạn" };
  return { cls: "idle", label: "Xong lượt" };
}

function stepIcon(status) {
  if (status === "completed") return "✓";
  if (status === "in_progress") return "●";
  return "○";
}

function stepCls(status) {
  if (status === "completed") return "is-completed";
  if (status === "in_progress") return "is-in_progress";
  return "is-pending";
}

let ctx = null;
let root = null;
let badgeEl = null;
let unsubs = [];
let ticker = null;

let decisions = [];
let decisionsLoaded = false;
let decisionsError = null;

let sessions = [];
let sessionsLoaded = false;
let sessionsError = null;

let inbox = [], inboxTotal = 0;
let inboxLoaded = false;
let inboxError = null;
let inboxDraft = "";
let inboxSaving = false;

const pendingDone = new Set();
const pendingInboxDone = new Set();
const openPref = new Map();

function updateBadge() {
  if (!badgeEl) return;
  const n = decisions.length;
  badgeEl.textContent = String(n);
  badgeEl.hidden = n === 0;
}

function errMessage(err) {
  if (err === "permission-denied") return "Mục này chỉ hiển thị cho chủ phiên (Quốc Nam).";
  return "Không tải được dữ liệu. Tải lại trang để thử lại.";
}

function renderDecisions(nowMs) {
  if (decisionsError) {
    return `<p class="review-muted now-empty">${esc(errMessage(decisionsError))}</p>`;
  }
  if (!decisionsLoaded) {
    return `<p class="review-muted now-empty">Đang tải…</p>`;
  }
  if (!decisions.length) {
    return `<p class="review-muted now-empty">Không có việc chờ bạn.</p>`;
  }
  return `<div class="now-dec-list">${decisions.map(d => {
    const isQuestion = d.kind === "question";
    const kindLabel = isQuestion ? "Câu hỏi" : "Việc bạn làm";
    const kindCls = isQuestion ? "kind-question" : "kind-manual";
    const busy = pendingDone.has(d.id);
    const timeTxt = relTime(d.at, nowMs);
    const fullTime = fmtFull(d.at);
    return `<article class="now-card now-dec-card" data-dec-id="${esc(d.id)}">
      <div class="now-dec-body">
        <div class="now-dec-meta">
          <span class="pill ${kindCls}">${esc(kindLabel)}</span>
          ${d.title ? `<span class="now-dec-session">${esc(d.title)}</span>` : ""}
          ${timeTxt ? `<span class="now-time" title="${esc(fullTime)}">${esc(timeTxt)}</span>` : ""}
        </div>
        <div class="now-dec-text">${simpleMd(d.text)}</div>
      </div>
      <div class="now-dec-act">
        <button class="btn ok now-done-btn" type="button" data-done="${esc(d.id)}"${busy ? " disabled" : ""}>${busy ? "Đang lưu…" : "Đã xong"}</button>
      </div>
    </article>`;
  }).join("")}</div>`;
}

function renderSessions(nowMs) {
  if (sessionsError) {
    return `<p class="review-muted now-empty">${esc(errMessage(sessionsError))}</p>`;
  }
  if (!sessionsLoaded) {
    return `<p class="review-muted now-empty">Đang tải…</p>`;
  }
  const visible = sessions.filter(s => {
    if (s.state === "running" || s.state === "waiting") return true;
    if (s.state === "idle") {
      const ms = toMs(s.updatedAt);
      return Number.isFinite(ms) && (nowMs - ms) <= DAY_MS;
    }
    return false;
  });
  if (!visible.length) {
    return `<p class="review-muted now-empty">Chưa có phiên nào đang chạy.</p>`;
  }
  return `<div class="now-sessions-grid">${visible.map(s => {
    const st = sessionStatus(s, nowMs);
    const isIdle = s.state === "idle";
    const items = Array.isArray(s.items) ? s.items : [];
    const total = typeof s.total === "number" ? s.total : items.length;
    const done = typeof s.done === "number" ? s.done : items.filter(i => i.status === "completed").length;
    const pct = typeof s.pct === "number"
      ? Math.max(0, Math.min(100, Math.round(s.pct)))
      : (total > 0 ? Math.round((done / total) * 100) : 0);
    const curText = s.current || items.find(i => i.status === "in_progress")?.content || "";
    const defaultOpen = s.state === "running" || s.state === "waiting";
    const isOpen = openPref.has(s.id) ? openPref.get(s.id) : defaultOpen;
    const updatedTxt = relTime(s.updatedAt, nowMs);
    const updatedFull = fmtFull(s.updatedAt);

    return `<article class="now-card now-session${isIdle ? " is-idle" : ""}" data-session-id="${esc(s.id)}">
      <div class="now-session-head">
        <h3>${esc(s.title || s.id)}</h3>
        <span class="pill now-pill ${st.cls}">${esc(st.label)}</span>
      </div>
      <div class="now-prog-row">
        <div class="now-bar" aria-label="Tiến độ ${pct}%"><i style="width:${pct}%"></i></div>
        <span class="now-prog-txt">${done}/${total} (${pct}%)</span>
      </div>
      ${curText ? `<div class="now-current"><span class="now-step-ico is-in_progress" aria-hidden="true">●</span><span>${esc(curText)}</span></div>`
        : (s.summary ? `<div class="now-summary">${esc(s.summary)}</div>` : "")}
      ${items.length ? `<details class="now-steps" data-steps="${esc(s.id)}"${isOpen ? " open" : ""}>
        <summary>Các bước (${done}/${total})</summary>
        <ul class="now-step-list">
          ${items.filter(Boolean).map(it => {
            const cls = stepCls(it.status);
            return `<li class="now-step ${cls}"><span class="now-step-ico ${cls}" aria-hidden="true">${stepIcon(it.status)}</span><span>${esc(it.content)}</span></li>`;
          }).join("")}
        </ul>
      </details>` : ""}
      ${updatedTxt ? `<div class="now-session-foot"><span class="now-time" title="${esc(updatedFull)}">Cập nhật ${esc(updatedTxt)}</span></div>` : ""}
    </article>`;
  }).join("")}</div>`;
}

function renderInboxList(nowMs) {
  if (inboxError) {
    return `<p class="review-muted now-empty">${esc(errMessage(inboxError))}</p>`;
  }
  if (!inboxLoaded) {
    return `<p class="review-muted now-empty">Đang tải…</p>`;
  }
  if (!inbox.length) {
    return `<p class="review-muted now-empty">Chưa có ghi nhanh nào.</p>`;
  }
  return `<div class="now-inbox-list">${inbox.map(it => {
    const busy = pendingInboxDone.has(it.id);
    const timeTxt = relTime(it.at, nowMs);
    const fullTime = fmtFull(it.at);
    return `<article class="now-card now-inbox-item" data-inbox-id="${esc(it.id)}">
      <div class="now-inbox-item-body">
        <div class="now-inbox-text">${esc(it.x)}</div>
        ${timeTxt ? `<div class="now-time" title="${esc(fullTime)}">${esc(timeTxt)}</div>` : ""}
      </div>
      <div class="now-inbox-act">
        <button class="btn ok now-inbox-done" type="button" data-inbox-done="${esc(it.id)}"${busy ? " disabled" : ""}>${busy ? "Đang lưu…" : "Xong"}</button>
      </div>
    </article>`;
  }).join("")}</div>`;
}

function syncInboxForm() {
  const input = root?.querySelector("#now-inbox-input");
  const saveBtn = root?.querySelector("#now-inbox-save");
  if (input) input.disabled = inboxSaving;
  if (saveBtn) {
    saveBtn.disabled = inboxSaving;
    saveBtn.textContent = inboxSaving ? "Đang lưu…" : "Lưu";
  }
}

async function saveInbox() {
  if (!ctx?.db || inboxSaving) return;
  const input = root?.querySelector("#now-inbox-input");
  const raw = input ? input.value : inboxDraft;
  const text = raw.trim().slice(0, 1000);
  if (!text) return;
  inboxSaving = true;
  syncInboxForm();
  try {
    await addDoc(collection(ctx.db, "inbox"), {
      x: text,
      at: new Date().toISOString(),
      done: false
    });
    inboxDraft = "";
    if (input) input.value = "";
  } catch (e) {
    ctx.toast?.("Không lưu được: " + (e.code === "permission-denied" ? "bạn không có quyền làm việc này" : (e.message || e.code)));
  } finally {
    inboxSaving = false;
    syncInboxForm();
  }
}

async function markInboxDone(id) {
  if (!ctx?.db || !id || pendingInboxDone.has(id)) return;
  pendingInboxDone.add(id);
  render();
  try {
    await updateDoc(doc(ctx.db, "inbox", id), {
      done: true,
      doneAt: new Date().toISOString()
    });
  } catch (e) {
    ctx.toast?.("Không cập nhật được: " + (e.code === "permission-denied" ? "bạn không có quyền làm việc này" : (e.message || e.code)));
  } finally {
    pendingInboxDone.delete(id);
    if (root && !root.hidden) render();
  }
}

async function markDone(id) {
  if (!ctx?.db || !id || pendingDone.has(id)) return;
  pendingDone.add(id);
  render();
  try {
    await updateDoc(doc(ctx.db, "decisions", id), {
      done: true,
      doneAt: new Date().toISOString(),
      doneBy: "tay"
    });
  } catch (e) {
    ctx.toast?.("Không cập nhật được: " + (e.code === "permission-denied" ? "bạn không có quyền làm việc này" : (e.message || e.code)));
  } finally {
    pendingDone.delete(id);
    if (root && !root.hidden) render();
  }
}

function ensureShell() {
  if (!root || root.querySelector(".now-wrap")) return;
  root.innerHTML = `<div class="now-wrap">
    <section class="now-section" aria-labelledby="now-dec-title">
      <div class="now-sec-head">
        <h2 id="now-dec-title">Chờ bạn quyết</h2>
        <span class="now-sec-count" id="now-dec-count"></span>
      </div>
      <div id="now-dec-body"></div>
    </section>
    <section class="now-section" aria-labelledby="now-inbox-title">
      <div class="now-sec-head">
        <h2 id="now-inbox-title">Ghi nhanh</h2>
        <span class="now-sec-count" id="now-inbox-count"></span>
      </div>
      <div class="now-card now-inbox-card">
        <div class="now-inbox-form">
          <textarea id="now-inbox-input" class="now-inbox-input" rows="2" maxlength="1000" placeholder="Ghi nhanh ý tưởng, việc cần làm…"></textarea>
          <button id="now-inbox-save" class="btn pri now-inbox-save" type="button">Lưu</button>
        </div>
        <div class="now-inbox-foot">
          <span class="now-inbox-note">Claude đọc mục này khi bạn bảo "làm inbox".</span>
        </div>
      </div>
      <div id="now-inbox-body"></div>
    </section>
    <section class="now-section" aria-labelledby="now-ses-title">
      <div class="now-sec-head">
        <h2 id="now-ses-title">Phiên đang chạy</h2>
      </div>
      <div id="now-ses-body"></div>
    </section>
  </div>`;

  const input = root.querySelector("#now-inbox-input");
  const saveBtn = root.querySelector("#now-inbox-save");
  if (input) {
    input.value = inboxDraft;
    input.addEventListener("input", () => {
      inboxDraft = input.value;
    });
    input.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        saveInbox();
      }
    });
  }
  if (saveBtn) saveBtn.addEventListener("click", saveInbox);
}

function render() {
  if (!root || root.hidden) return;
  ensureShell();
  const nowMs = Date.now();
  const decCount = decisionsLoaded && !decisionsError ? decisions.length : 0;
  const inboxCount = inboxLoaded && !inboxError ? inboxTotal : 0;

  const decCountEl = root.querySelector("#now-dec-count");
  const decBody = root.querySelector("#now-dec-body");
  if (decCountEl) decCountEl.textContent = decCount ? `${decCount} mục` : "";
  if (decBody) {
    decBody.innerHTML = renderDecisions(nowMs);
    decBody.querySelectorAll("[data-done]").forEach(btn => {
      btn.addEventListener("click", () => markDone(btn.dataset.done));
    });
  }

  const inboxCountEl = root.querySelector("#now-inbox-count");
  const inboxBody = root.querySelector("#now-inbox-body");
  if (inboxCountEl) inboxCountEl.textContent = inboxCount ? `${inboxCount} mục` : "";
  if (inboxBody) {
    inboxBody.innerHTML = renderInboxList(nowMs);
    inboxBody.querySelectorAll("[data-inbox-done]").forEach(btn => {
      btn.addEventListener("click", () => markInboxDone(btn.dataset.inboxDone));
    });
  }
  syncInboxForm();

  const sesBody = root.querySelector("#now-ses-body");
  if (sesBody) {
    sesBody.innerHTML = renderSessions(nowMs);
    sesBody.querySelectorAll("details[data-steps]").forEach(det => {
      det.addEventListener("toggle", () => openPref.set(det.dataset.steps, det.open));
    });
  }
}

export function stopNow() {
  unsubs.forEach(fn => { try { fn(); } catch {} });
  unsubs = [];
  if (ticker) { clearInterval(ticker); ticker = null; }
  decisions = [];
  decisionsLoaded = false;
  decisionsError = null;
  inbox = [];
  inboxLoaded = false;
  inboxError = null;
  inboxDraft = "";
  inboxSaving = false;
  sessions = [];
  sessionsLoaded = false;
  sessionsError = null;
  pendingDone.clear();
  pendingInboxDone.clear();
  openPref.clear();
  updateBadge();
  if (root) root.innerHTML = "";
}

export function startNow(options) {
  stopNow();
  ctx = options;
  if (options.root) root = options.root;
  if (options.badge) badgeEl = options.badge;
  updateBadge();

  if (!ctx?.db) return;

  const decQ = query(collection(ctx.db, "decisions"), where("done", "==", false));
  unsubs.push(onSnapshot(decQ, snap => {
    decisions = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (toMs(b.at) || 0) - (toMs(a.at) || 0));
    decisionsLoaded = true;
    decisionsError = null;
    updateBadge();
    render();
  }, err => {
    decisions = [];
    decisionsLoaded = true;
    decisionsError = err?.code || "error";
    updateBadge();
    render();
  }));

  const inboxQ = query(collection(ctx.db, "inbox"), where("done", "==", false));
  unsubs.push(onSnapshot(inboxQ, snap => {
    inboxTotal = snap.size;
    inbox = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (toMs(b.at) || 0) - (toMs(a.at) || 0))
      .slice(0, 20);
    inboxLoaded = true;
    inboxError = null;
    render();
  }, err => {
    inbox = [];
    inboxLoaded = true;
    inboxError = err?.code || "error";
    render();
  }));

  const sesQ = query(collection(ctx.db, "sessions"), orderBy("updatedAt", "desc"), limit(30));
  unsubs.push(onSnapshot(sesQ, snap => {
    sessions = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    sessionsLoaded = true;
    sessionsError = null;
    render();
  }, err => {
    sessions = [];
    sessionsLoaded = true;
    sessionsError = err?.code || "error";
    render();
  }));

  ticker = setInterval(() => {
    if (root && !root.hidden && (decisionsLoaded || inboxLoaded || sessionsLoaded)) render();
  }, 60000);

  render();
}

export function renderNow(el) {
  if (el) root = el;
  render();
}
