// Tab Lịch sử — tỷ lệ Claude/Gemini + danh sách phiên (realtime từ Firestore).
import { collection, doc, onSnapshot, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const DAY_MS = 24 * 36e5;
const STALE_MS = 30 * 6e4;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function linkify(escapedPart) {
  return escapedPart.replace(/https?:\/\/[^\s<>]+/g, raw => {
    let url = raw;
    let trail = "";
    while (url.length > 0) {
      const m = url.match(/(?:&quot;|&#39;|&lt;|&gt;|[.,;:!?\]\)])$/);
      if (!m) break;
      const tok = m[0];
      if (tok === ")" && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) break;
      if (tok === "]" && (url.match(/\[/g) || []).length >= (url.match(/\]/g) || []).length) break;
      trail = tok + trail;
      url = url.slice(0, -tok.length);
    }
    if (!/^https?:\/\/.+/.test(url)) return raw;
    return `<a href="${url}" target="_blank" rel="noopener">${url}</a>${trail}`;
  });
}

function simpleMd(text) {
  const escaped = esc(text ?? "");
  return escaped.split(/(`[^`\n]+`)/g).map(part => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return `<code>${part.slice(1, -1)}</code>`;
    }
    const bolded = part.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
    return linkify(bolded);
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

function dayStart(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function dayGroupInfo(v, nowMs) {
  const ms = toMs(v);
  if (!Number.isFinite(ms)) return { key: "unknown", label: "Không rõ ngày" };
  const dStart = dayStart(ms);
  const tStart = dayStart(nowMs);
  if (dStart === tStart) return { key: String(dStart), label: "Hôm nay" };
  if (dStart === tStart - DAY_MS) return { key: String(dStart), label: "Hôm qua" };
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return { key: String(dStart), label: `${dd}/${mm}` };
}

function fmtClock(v, groupKey) {
  const ms = toMs(v);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const hhmm = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  if (groupKey && String(dayStart(ms)) === groupKey) return hhmm;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm} ${hhmm}`;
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

function errMessage(err) {
  if (err === "permission-denied") return "Mục này chỉ hiển thị cho chủ phiên (Quốc Nam).";
  return "Không tải được dữ liệu. Tải lại trang để thử lại.";
}

let ctx = null;
let root = null;
let unsubs = [];
let ticker = null;

let quota = null;
let quotaLoaded = false;
let quotaError = null;

let sessions = [];
let sessionsLoaded = false;
let sessionsError = null;

let searchQuery = "";
const openPref = new Map();

function renderQuota(nowMs) {
  if (quotaError) {
    return `<p class="review-muted hist-empty">${esc(errMessage(quotaError))}</p>`;
  }
  if (!quotaLoaded) {
    return `<p class="review-muted hist-empty">Đang tải…</p>`;
  }
  const hasC = typeof quota?.claude === "number" && Number.isFinite(quota.claude);
  const hasG = typeof quota?.gemini === "number" && Number.isFinite(quota.gemini);
  if (!quota || (!hasC && !hasG)) {
    return `<p class="review-muted hist-empty">Chưa có số liệu.</p>`;
  }
  const claude = hasC ? Math.max(0, quota.claude) : 0;
  const gemini = hasG ? Math.max(0, quota.gemini) : 0;
  const total = claude + gemini;
  if (total <= 0) {
    return `<p class="review-muted hist-empty">Chưa có số liệu.</p>`;
  }

  const cPct = Math.round((claude / total) * 100);
  const gPct = 100 - cPct;
  const balanced = Math.abs(cPct - gPct) <= 20;
  const noteTxt = balanced ? "Cân bằng tốt" : `Lệch về ${claude > gemini ? "Claude" : "Gemini"}`;
  const updatedTxt = relTime(quota.updatedAt, nowMs);
  const updatedFull = fmtFull(quota.updatedAt);

  const levels = quota.byLevel && typeof quota.byLevel === "object"
    ? [["nhe", "Nhẹ"], ["vua", "Vừa"], ["kho", "Khó"], ["max", "Max"]]
        .filter(([k]) => quota.byLevel[k] != null)
        .map(([k, label]) => {
          const val = quota.byLevel[k];
          const txt = typeof val === "object"
            ? `${Number(val.claude || 0)}/${Number(val.gemini || 0)}`
            : String(val);
          return `<span class="hist-level-chip">${esc(label)}: <strong>${esc(txt)}</strong></span>`;
        }).join("")
    : "";

  return `<div class="now-card hist-quota-card">
    <div class="hist-quota-top">
      <div class="hist-quota-legend">
        <span class="hist-quota-item"><i class="hist-dot is-claude" aria-hidden="true"></i>Claude: <strong>${claude}</strong> (${cPct}%)</span>
        <span class="hist-quota-item"><i class="hist-dot is-gemini" aria-hidden="true"></i>Gemini: <strong>${gemini}</strong> (${gPct}%)</span>
      </div>
      <span class="pill hist-quota-note ${balanced ? "is-ok" : "is-skew"}">${esc(noteTxt)}</span>
    </div>
    <div class="hist-quota-bar" role="img" aria-label="Claude ${cPct}%, Gemini ${gPct}%">
      <span class="hist-quota-claude" style="width:${cPct}%"></span>
      <span class="hist-quota-gemini" style="width:${gPct}%"></span>
    </div>
    ${(levels || updatedTxt) ? `<div class="hist-quota-foot">
      ${levels ? `<div class="hist-quota-levels">${levels}</div>` : "<span></span>"}
      ${updatedTxt ? `<span class="now-time" title="${esc(updatedFull)}">Cập nhật ${esc(updatedTxt)}</span>` : ""}
    </div>` : ""}
  </div>`;
}

function renderSessions(nowMs) {
  if (sessionsError) {
    return `<p class="review-muted hist-empty">${esc(errMessage(sessionsError))}</p>`;
  }
  if (!sessionsLoaded) {
    return `<p class="review-muted hist-empty">Đang tải…</p>`;
  }
  if (!sessions.length) {
    return `<p class="review-muted hist-empty">Chưa có phiên nào.</p>`;
  }

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? sessions.filter(s => {
        const title = String(s.title || s.id || "").toLowerCase();
        const summary = String(s.summary || "").toLowerCase();
        return title.includes(q) || summary.includes(q);
      })
    : sessions;

  if (!filtered.length) {
    return `<p class="review-muted hist-empty">Không tìm thấy phiên phù hợp.</p>`;
  }

  const groups = new Map();
  filtered.forEach(s => {
    const info = dayGroupInfo(s.updatedAt ?? s.startedAt ?? s.createdAt, nowMs);
    if (!groups.has(info.key)) groups.set(info.key, { ...info, items: [] });
    groups.get(info.key).items.push(s);
  });

  return Array.from(groups.values()).map(group => {
    const rows = group.items.map(s => {
      const st = sessionStatus(s, nowMs);
      const items = Array.isArray(s.items) ? s.items : [];
      const total = typeof s.total === "number" ? s.total : items.length;
      const done = typeof s.done === "number" ? s.done : items.filter(i => i.status === "completed").length;
      const startVal = s.startedAt ?? s.createdAt ?? s.startAt;
      const startTxt = fmtClock(startVal, group.key);
      const endTxt = fmtClock(s.updatedAt, group.key);
      const timeRange = startTxt && endTxt ? `${startTxt} → ${endTxt}` : (endTxt || startTxt);
      const timeTitle = [startVal ? `Bắt đầu: ${fmtFull(startVal)}` : "", s.updatedAt ? `Cập nhật: ${fmtFull(s.updatedAt)}` : ""]
        .filter(Boolean).join(" | ");
      const isOpen = openPref.get(s.id) === true;

      return `<details class="now-card hist-item" data-hist-id="${esc(s.id)}"${isOpen ? " open" : ""}>
        <summary class="hist-item-head">
          <div class="hist-item-main">
            <span class="hist-item-title">${esc(s.title || s.id)}</span>
            <span class="pill now-pill ${st.cls}">${esc(st.label)}</span>
          </div>
          <div class="hist-item-meta">
            <span class="hist-item-count">${done}/${total} bước</span>
            ${timeRange ? `<span class="now-time" title="${esc(timeTitle)}">${esc(timeRange)}</span>` : ""}
          </div>
        </summary>
        <div class="hist-item-body">
          ${s.summary ? `<div class="hist-summary">${simpleMd(s.summary)}</div>` : ""}
          ${items.length ? `<ul class="now-step-list hist-step-list">
            ${items.filter(Boolean).map(it => {
              const cls = stepCls(it.status);
              return `<li class="now-step ${cls}"><span class="now-step-ico ${cls}" aria-hidden="true">${stepIcon(it.status)}</span><span>${simpleMd(it.content)}</span></li>`;
            }).join("")}
          </ul>` : ""}
          ${!s.summary && !items.length ? `<p class="review-muted hist-empty">Không có tóm tắt hoặc chi tiết bước.</p>` : ""}
        </div>
      </details>`;
    }).join("");

    return `<div class="hist-group">
      <h3 class="hist-group-title">${esc(group.label)}</h3>
      <div class="hist-list">${rows}</div>
    </div>`;
  }).join("");
}

function ensureShell() {
  if (!root || root.querySelector(".hist-wrap")) return;
  root.innerHTML = `<div class="hist-wrap">
    <section class="hist-section" aria-labelledby="hist-quota-title">
      <div class="hist-sec-head">
        <h2 id="hist-quota-title">Tỷ lệ Claude / Gemini</h2>
      </div>
      <div id="hist-quota-body"></div>
    </section>
    <section class="hist-section" aria-labelledby="hist-ses-title">
      <div class="hist-sec-head hist-ses-head">
        <h2 id="hist-ses-title">Danh sách phiên</h2>
        <span class="now-sec-count" id="hist-ses-count"></span>
      </div>
      <div class="hist-toolbar">
        <input id="hist-search" class="hist-search" type="search" placeholder="Tìm theo tên phiên hoặc tóm tắt…" aria-label="Tìm phiên trong lịch sử">
      </div>
      <div id="hist-list-body"></div>
    </section>
  </div>`;

  const searchEl = root.querySelector("#hist-search");
  if (searchEl) {
    searchEl.value = searchQuery;
    searchEl.addEventListener("input", () => {
      searchQuery = searchEl.value;
      renderListOnly();
    });
  }
}

function renderListOnly(nowMs = Date.now()) {
  if (!root || root.hidden) return;
  const listEl = root.querySelector("#hist-list-body");
  const countEl = root.querySelector("#hist-ses-count");
  if (!listEl) return;

  if (countEl) {
    countEl.textContent = sessionsLoaded && !sessionsError && sessions.length ? `${sessions.length} phiên` : "";
  }
  listEl.innerHTML = renderSessions(nowMs);
  listEl.querySelectorAll("details[data-hist-id]").forEach(det => {
    det.addEventListener("toggle", () => openPref.set(det.dataset.histId, det.open));
  });
}

function render() {
  if (!root || root.hidden) return;
  ensureShell();
  const nowMs = Date.now();
  const quotaEl = root.querySelector("#hist-quota-body");
  if (quotaEl) quotaEl.innerHTML = renderQuota(nowMs);
  renderListOnly(nowMs);
}

export function stopHistory() {
  unsubs.forEach(fn => { try { fn(); } catch {} });
  unsubs = [];
  if (ticker) { clearInterval(ticker); ticker = null; }
  quota = null;
  quotaLoaded = false;
  quotaError = null;
  sessions = [];
  sessionsLoaded = false;
  sessionsError = null;
  searchQuery = "";
  openPref.clear();
  if (root) root.innerHTML = "";
}

export function startHistory(options, maybeRoot) {
  stopHistory();
  if (options && ("db" in options || "root" in options || "toast" in options)) {
    ctx = options;
    if (options.root) root = options.root;
  } else if (options) {
    ctx = { db: options };
    if (maybeRoot) root = maybeRoot;
  } else {
    ctx = null;
  }

  if (!ctx?.db) return;

  unsubs.push(onSnapshot(doc(ctx.db, "stats", "quota"), snap => {
    quota = snap.exists() ? snap.data() : null;
    quotaLoaded = true;
    quotaError = null;
    render();
  }, err => {
    quota = null;
    quotaLoaded = true;
    quotaError = err?.code || "error";
    render();
  }));

  const sesQ = query(collection(ctx.db, "sessions"), orderBy("updatedAt", "desc"), limit(100));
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
    if (root && !root.hidden && (quotaLoaded || sessionsLoaded)) render();
  }, 60000);

  render();
}

export function renderHistory(el) {
  if (el) root = el;
  render();
}
