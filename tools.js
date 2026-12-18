// Tab Mini tools — điều khiển tiện ích Chrome BonBon Organic qua app-bridge.js.
import { renderGara } from "./gara-tool.js";
const MIN_EXT = "0.8.0";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "bb-organic-last";
let root, ext = { present: false, version: "", configured: false, auto: { enabled: false, next: null, lastAuto: null }, full: null }, running = false, rows = [], plan = null, jobIds = [], pinger = null, syncingOnError = false;

const send = m => window.postMessage({ source: "bb-page", ...m }, location.origin);
const mqNarrow = typeof matchMedia === "function" ? matchMedia("(max-width: 768px)") : null;
const mqCoarse = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : null;
const isMobile = () => !!(mqNarrow?.matches || mqCoarse?.matches);
const onMediaChange = () => { if (root && !root.hidden) render(); };
mqNarrow?.addEventListener?.("change", onMediaChange);
mqCoarse?.addEventListener?.("change", onMediaChange);
function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } }
function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} }
const fmt = t => t ? new Date(t).toLocaleString("vi-VN") : "";
function cmpVer(a, b) {
  const pa = String(a || "").split(".").map(n => parseInt(n, 10) || 0);
  const pb = String(b || "").split(".").map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function applyState(m) {
  syncingOnError = false;
  ext.present = true;
  if (m.version !== undefined) ext.version = m.version;
  if (m.configured !== undefined) ext.configured = !!m.configured;
  if ("auto" in m) ext.auto = m.auto || { enabled: false, next: null, lastAuto: null };
  if ("full" in m) ext.full = m.full || null;
  if (typeof m.busy === "boolean") {
    running = m.busy;
    if (running && !pinger) startPing();
    if (!running) stopPing();
  }
  if (m.last?.summary) {
    const extTime = m.last.summary.finishedAt || m.last.summary.startedAt || 0;
    const loc = load();
    const locTime = loc?.summary?.finishedAt || loc?.summary?.startedAt || 0;
    if (extTime > locTime) {
      save(m.last);
      if (!running) {
        rows = Array.isArray(m.last.rows) ? m.last.rows : [];
        plan = m.last.note || m.last.mode ? { note: m.last.note, mode: m.last.mode } : null;
        jobIds = m.last.summary.jobIds || [];
        if (!errorSticky) {
          statusText = "";
          progress = null;
        }
      }
    }
  }
}

window.addEventListener("message", e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== "bb-ext") return;
  const m = e.data;
  if (m.type === "present") { ext.present = true; send({ type: "hello" }); }
  if (m.type === "hello" || m.type === "state") applyState(m);
  if (m.type === "plan") { plan = m; rows = []; }
  if (m.type === "progress" && !errorSticky) setStatus(m.msg, m.total ? (m.i + (m.phase === "send" ? 0.8 : 0.2)) / m.total : null);
  if (m.type === "post") rows.push(m.row);
  if (m.type === "jobs") return showJobs(m.jobs);
  if (m.type === "done") {
    running = false; stopPing();
    const sum = m.summary || {};
    if (!rows.length && Array.isArray(m.rows)) rows = m.rows;
    jobIds = sum.jobIds || [];
    save({ summary: sum, rows, note: plan?.note, mode: plan?.mode || sum.mode });
    if (!errorSticky) setStatus(doneText(sum), 1);
  }
  if (m.type === "error") {
    errorSticky = true;
    if (!syncingOnError) { syncingOnError = true; send({ type: "status" }); }
    setStatus("Lỗi: " + (m.error || "Không rõ"));
  }
  if (m.type === "disconnected" && running) { running = false; stopPing(); setStatus("Mất kết nối với tiện ích (có thể do tải lại tiện ích). Kiểm tra kết quả trong Sheet."); }
  if (root && !root.hidden) render();
});

function doneText(s) {
  if (!s) return "";
  const ec = s.errors?.counts || {};
  const profErr = ec.profiles ?? (s.errors?.profiles?.length || 0);
  const missErr = ec.missingPhones ?? (s.errors?.missingPhones?.length || 0);
  const postErr = ec.posts ?? (s.errors?.posts?.length || 0);
  const errParts = [];
  if (profErr) errParts.push(`${profErr} trang cá nhân`);
  if (missErr) errParts.push(`${missErr} missingPhones`);
  if (postErr) errParts.push(`${postErr} bài`);
  const reclassParts = [];
  if (s.reclassified > 0) reclassParts.push(`Đã phân loại lại ${s.reclassified} người`);
  if (s.reclassifyNoKey > 0) reclassParts.push(`${s.reclassifyNoKey} dòng cũ không có mã người, bỏ qua`);
  return `Xong ${s.ok || 0}/${s.posts || 0} bài${s.skipped ? `, ${s.skipped} bài bỏ qua` : ""}${s.failed ? `, ${s.failed} bài lỗi` : ""}${s.stopped ? ` (đã dừng${s.stoppedReason ? ": " + s.stoppedReason : " giữa chừng"})` : ""}. ` +
    `${s.people || 0} người bình luận; gửi ${s.requested || 0} người mới vào Organic, ${s.existing || 0} đã có, ${s.manual || 0} cần đối chiếu tay.` +
    (s.profiles ? ` Đã xem ${s.profiles} trang cá nhân: ${s.gara || 0} là gara, ${s.locked || 0} khóa trang.` : "") +
    (reclassParts.length ? ` ${reclassParts.join("; ")}.` : "") +
    (errParts.length ? ` Lỗi: ${errParts.join(", ")}.` : "");
}

let statusText = "", progress = null, errorSticky = false;
function setStatus(t, p = null) { statusText = t; progress = p; const el = root?.querySelector("#org-status"); if (el) { el.textContent = t; root.querySelector("#org-bar").style.width = p == null ? "0" : Math.round(p * 100) + "%"; } }
function startPing() { stopPing(); pinger = setInterval(() => send({ type: "ping" }), 20000); }
function stopPing() { clearInterval(pinger); pinger = null; }

function showJobs(jobs = []) {
  const added = jobs.reduce((n, j) => n + (j.result?.added || 0), 0);
  const phonesUpdated = jobs.reduce((n, j) => n + (j.result?.phonesUpdated || 0), 0);
  const rowsUpdated = jobs.reduce((n, j) => n + (j.result?.rowsUpdated || 0), 0);
  const pending = jobs.filter(j => ["PENDING", "PROCESSING"].includes(j.state)).length;
  const errors = jobs.filter(j => ["ERROR", "UNKNOWN"].includes(j.state)).length;
  setStatus(`Sheet đã nhập ${added} dòng mới, cập nhật ${rowsUpdated} dòng cũ (${phonesUpdated} SĐT); ${pending} phần đang chờ lượt đối soát (khoảng 5 phút/lượt); ${errors} phần lỗi.`);
}

function formatLastAuto(la) {
  if (!la) return "Chưa có lượt tự động nào.";
  if (typeof la === "string") return la;
  const t = fmt(la.at || la.finishedAt || la.startedAt || la.time);
  const head = t ? t + " — " : "";
  if (la.summary) return head + doneText(la.summary);
  if (la.error) return head + "Lỗi: " + la.error;
  if (la.reason) return head + la.reason;
  if (la.result) return head + la.result;
  if (la.msg || la.message) return head + (la.msg || la.message);
  if (la.skipped) return head + "Bỏ qua: " + la.skipped;
  if (la.ok === true) return head + "Hoàn tất";
  if (la.ok === false) return head + "Không chạy";
  return t || "Chưa rõ kết quả";
}

function rowNote(r) {
  const parts = [];
  if (r.skipped) {
    parts.push(typeof r.skipped === "string" ? r.skipped : "Không có bình luận mới");
  } else if (r.ok) {
    if (r.reason) parts.push(r.reason);
    if (r.manual) parts.push(`${r.manual} cần đối chiếu`);
    if (r.seedingSkipped) parts.push(`bỏ ${r.seedingSkipped} seeding`);
  }
  if (Array.isArray(r.notes) && r.notes.length) {
    parts.push(...r.notes.map(x => typeof x === "string" ? x : (x?.note || x?.message || JSON.stringify(x))).filter(Boolean));
  }
  return parts.join(" · ");
}

function rowErrors(r) {
  const parts = [];
  if (r.error) parts.push("Bài: " + r.error);
  if (r.missingPhonesError) parts.push("missingPhones: " + r.missingPhonesError);
  if (Array.isArray(r.profileErrors) && r.profileErrors.length) {
    const names = r.profileErrors.map(x => typeof x === "string" ? x : (x?.name ? `${x.name}${x.error ? ` (${x.error})` : ""}` : x?.error || "?"));
    parts.push("Trang cá nhân: " + names.join(", "));
  }
  if (Array.isArray(r.errors) && r.errors.length) {
    parts.push(...r.errors.map(x => typeof x === "string" ? x : (x?.error || JSON.stringify(x))));
  }
  return parts.join("; ");
}

function renderSummaryErrors(errors) {
  if (!errors) return "";
  const items = [];
  for (const p of errors.posts || []) items.push(`Bài${p.row ? ` dòng ${p.row}` : ""}${p.label ? ` (${p.label})` : ""}: ${p.error || "Lỗi ngày"}`);
  for (const m of errors.missingPhones || []) items.push(`missingPhones${m.post ? ` (${m.post})` : ""}: ${m.error || "Lỗi"}`);
  for (const p of errors.profiles || []) items.push(`Trang cá nhân ${p.name || "—"}${p.post ? ` (${p.post})` : ""}: ${p.error || "Lỗi"}`);
  if (!items.length) return "";
  return `<details class="fixbox" style="margin-top:10px"><summary><b>Chi tiết lỗi (${items.length})</b></summary><ul style="margin:6px 0 0;padding-left:18px;font-size:13px">${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>`;
}

function render() {
  const mobile = isMobile();
  const last = load();
  const data = running ? { rows, note: plan?.note, summary: null } : (rows.length ? { rows, note: plan?.note, summary: last?.summary } : last || { rows: [] });
  const extOk = ext.present && cmpVer(ext.version, MIN_EXT) >= 0;
  const can = extOk && ext.configured && !running;
  const full = ext.full;
  const auto = ext.auto || { enabled: false, next: null, lastAuto: null };
  const pillClass = !ext.present ? "bad" : (!extOk || !ext.configured ? "warn" : "ok");
  const pillText = !ext.present
    ? "Chưa thấy tiện ích"
    : !extOk
      ? `Tiện ích ${ext.version || "?"} cũ, cần ${MIN_EXT} trở lên`
      : !ext.configured
        ? "Tiện ích chưa nối Sheet"
        : `Tiện ích ${ext.version} sẵn sàng`;
  const nextLine = auto.enabled ? `Lượt kế tiếp: ${auto.next ? fmt(auto.next) : "Đang tính…"}` : "Đang tắt";
  const statusDisplay = statusText || (last?.summary ? "Lần chạy gần nhất " + fmt(last.summary.finishedAt) + ": " + doneText(last.summary) : "Chưa chạy lần nào.");

  // Khung cố định: phần Organic vẽ lại trong #org-part, khối Cào gara (#gara-card) không bị vẽ lại theo
  // (vẽ lại làm danh sách tỉnh đang mở bị đóng ngay).
  if (!root.querySelector("#org-part")) {
    root.innerHTML = `<div class="tools-wrap"><h2>Mini tools</h2><div id="org-part"></div><div id="gara-card"></div></div>`;
    renderGara(root.querySelector("#gara-card"));
  }
  root.querySelector("#org-part").innerHTML = `
   <article class="tool-card">
    <header class="tool-head">
     <div><h3>Thu thập bình luận Organic</h3>
      <p class="review-muted">Tự mở từng bài trong ORGANIC_POST, thu thập người bình luận và SĐT, xem trang cá nhân (Giới thiệu + 5 bài gần nhất) để lấy tên gara, địa chỉ, SĐT, rồi gửi người mới hoặc bổ sung thông tin vào sheet Organic. Chế độ 30 ngày chỉ xử lý bình luận mới và tối đa 30 trang cá nhân mỗi lượt; Quét toàn bộ chạy tất cả bài, không giới hạn trang cá nhân và lưu tiến độ theo bài. Sheet tự bỏ người đã có và danh sách loại trừ seeding.</p></div>
     <span class="pill ${pillClass}">${esc(pillText)}</span>
    </header>
    ${mobile ? `<p class="review-muted" style="font-size:12.5px;margin:8px 0 4px">Trên điện thoại chỉ xem tiến độ; chạy tool trên máy tính.</p>` : `${ext.present ? "" : `<p class="fixbox">Mở app bằng Chrome trên máy đã cài tiện ích <b>BonBon Organic 0.8</b> trở lên (chrome://extensions → Tải lại), rồi tải lại trang này.</p>`}
    ${ext.present && !extOk ? `<p class="fixbox">Tiện ích đang cài bản <b>${esc(ext.version || "cũ")}</b>, cần cập nhật lên <b>BonBon Organic ${esc(MIN_EXT)}</b> trở lên (chrome://extensions → Tải lại), rồi tải lại trang này.</p>` : ""}
    ${extOk && !ext.configured ? `<p class="fixbox">Tiện ích chưa có URL Apps Script và mã kết nối. <button class="btn sm" id="org-opt">Mở Kết nối Sheet</button></p>` : ""}`}
    <div class="tool-actions">
     ${mobile ? "" : `<button class="btn" id="org-full" ${can ? "" : "disabled"}>${full?.exists ? `Chạy tiếp (${Number(full.done) || 0}/${Number(full.total) || 0} bài)` : "Quét toàn bộ"}</button>
     ${full?.exists ? `<button class="btn" id="org-discard" ${can ? "" : "disabled"}>Bỏ tiến độ</button>` : ""}
     <button class="btn pri" id="org-run" ${can ? "" : "disabled"}>${running ? "Đang chạy…" : "Chạy thu thập (30 ngày, chỉ bình luận mới)"}</button>`}
     <button class="btn" id="org-stop" ${running ? "" : "disabled"}>Dừng</button>
     <button class="btn" id="org-jobs" ${extOk && !running && (jobIds.length || last?.summary?.jobIds?.length) ? "" : "disabled"}>Kiểm tra kết quả nhập</button>
    </div>
    ${mobile ? "" : `<div class="tool-auto" style="margin:10px 0;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--paper2,#f7faf7)">
     <label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:${extOk && ext.configured ? "pointer" : "not-allowed"}">
      <input type="checkbox" id="org-auto" ${auto.enabled ? "checked" : ""} ${extOk && ext.configured ? "" : "disabled"}>
      <span>Tự động chạy 9:00 / 12:00 / 15:00, thứ 2–6</span>
     </label>
     <div class="review-muted" style="margin-top:4px">${esc(nextLine)}</div>
     <div class="review-muted" style="margin-top:2px">Lượt tự động gần nhất: ${esc(formatLastAuto(auto.lastAuto))}</div>
    </div>`}
    <p class="review-muted">Khi chạy, một cửa sổ Chrome mới sẽ mở các bài lần lượt. Đừng thu nhỏ hay che cửa sổ đó; cứ để Facebook đăng nhập sẵn. Mỗi bài mất khoảng 1–2 phút.</p>
    <div class="tool-bar"><i id="org-bar" style="width:${progress == null ? 0 : Math.round(progress * 100)}%"></i></div>
    <p id="org-status" role="status">${esc(statusDisplay)}</p>
    ${data.note ? `<p class="review-muted">${esc(data.note)}</p>` : ""}
    ${renderSummaryErrors(data.summary?.errors)}
    ${data.rows?.length ? `<table class="tool-table"><thead><tr><th>Bài</th><th>Người bình luận</th><th>Có SĐT</th><th>Gửi mới</th><th>Gara</th><th>Ghi chú</th><th>Lỗi</th></tr></thead><tbody>
     ${data.rows.map(r => {
       const postLink = r.url && /^https?:\/\//i.test(r.url)
         ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.label || r.id || "—")}</a>`
         : esc(r.label || r.id || "—");
       const noteText = rowNote(r);
       const errText = r.skipped ? "" : rowErrors(r);
       const isErr = !r.skipped && (r.ok === false || !!errText);
       const noteCell = r.skipped ? `<td class="review-muted">${esc(noteText)}</td>` : `<td>${esc(noteText)}</td>`;
       return `<tr class="${isErr ? "err" : ""}"><td>${postLink}</td><td>${esc(r.people ?? "—")}</td><td>${esc(r.phones ?? "—")}</td><td>${esc(r.requested ?? (r.ok && !r.skipped ? 0 : "—"))}</td><td>${esc(r.gara ?? "—")}</td>${noteCell}<td>${esc(errText)}</td></tr>`;
     }).join("")}
    </tbody></table>` : ""}
   </article>
`;

  root.querySelector("#org-full")?.addEventListener("click", () => {
    if (full?.exists) {
      errorSticky = false;
      running = true; rows = []; plan = null; jobIds = [];
      setStatus("Đang chạy tiếp Quét toàn bộ…", 0); startPing();
      send({ type: "resume" }); render();
      return;
    }
    if (!confirm("Quét toàn bộ mọi bài trong ORGANIC_POST (không giới hạn trang cá nhân, lưu tiến độ sau mỗi bài)?")) return;
    errorSticky = false;
    running = true; rows = []; plan = null; jobIds = [];
    setStatus("Đang bắt đầu Quét toàn bộ…", 0); startPing();
    send({ type: "run", mode: "full" }); render();
  });
  root.querySelector("#org-discard")?.addEventListener("click", () => {
    if (!confirm("Bỏ tiến độ Quét toàn bộ đang lưu? Lần sau sẽ quét lại từ đầu.")) return;
    errorSticky = false;
    send({ type: "discardFull" });
  });
  root.querySelector("#org-run")?.addEventListener("click", () => {
    if (!confirm("Chạy thu thập cho các bài trong 30 ngày gần nhất (chỉ lấy bình luận mới) và gửi vào Organic?")) return;
    errorSticky = false;
    running = true; rows = []; plan = null; jobIds = [];
    setStatus("Đang bắt đầu…", 0); startPing();
    send({ type: "run", mode: "recent", days: 30 }); render();
  });
  root.querySelector("#org-stop")?.addEventListener("click", () => { errorSticky = false; send({ type: "stop" }); });
  root.querySelector("#org-jobs")?.addEventListener("click", () => { errorSticky = false; send({ type: "jobs", jobIds: jobIds.length ? jobIds : (load()?.summary?.jobIds || []) }); });
  root.querySelector("#org-opt")?.addEventListener("click", () => { errorSticky = false; send({ type: "options" }); });
  root.querySelector("#org-auto")?.addEventListener("change", e => { errorSticky = false; send({ type: "auto", enabled: !!e.target.checked }); });
}

export function renderTools(el) {
  root = el;
  send({ type: ext.present ? "status" : "hello" });
  render();
}
