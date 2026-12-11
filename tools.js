// Tab Mini tools — điều khiển tiện ích Chrome BonBon Organic qua app-bridge.js.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "bb-organic-last";
let root, ext = { present: false, version: "", configured: false }, running = false, rows = [], plan = null, jobIds = [], pinger = null;

const send = m => window.postMessage({ source: "bb-page", ...m }, location.origin);
function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } }
function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} }
const fmt = t => t ? new Date(t).toLocaleString("vi-VN") : "";

window.addEventListener("message", e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== "bb-ext") return;
  const m = e.data;
  if (m.type === "present") { ext.present = true; send({ type: "hello" }); }
  if (m.type === "hello") { Object.assign(ext, { present: true, version: m.version, configured: m.configured }); running = running || m.busy; }
  if (m.type === "plan") { plan = m; rows = []; }
  if (m.type === "progress") setStatus(m.msg, m.total ? (m.i + (m.phase === "send" ? 0.8 : 0.2)) / m.total : null);
  if (m.type === "post") rows.push(m.row);
  if (m.type === "jobs") return showJobs(m.jobs);
  if (m.type === "done") { running = false; stopPing(); jobIds = m.summary.jobIds || []; save({ summary: m.summary, rows, note: plan?.note }); setStatus(doneText(m.summary), 1); }
  if (m.type === "error") { running = false; stopPing(); setStatus("Lỗi: " + m.error); }
  if (m.type === "disconnected" && running) { running = false; stopPing(); setStatus("Mất kết nối với tiện ích (có thể do tải lại tiện ích). Kiểm tra kết quả trong Sheet."); }
  if (root && !root.hidden) render();
});

function doneText(s) {
  return `Xong ${s.ok}/${s.posts} bài${s.failed ? `, ${s.failed} bài lỗi` : ""}${s.stopped ? " (đã dừng giữa chừng)" : ""}. ` +
    `${s.people} người bình luận; gửi ${s.requested} người mới vào Organic, ${s.existing} đã có, ${s.manual} cần đối chiếu tay.` + (s.profiles ? ` Đã xem ${s.profiles} trang cá nhân: ${s.gara || 0} là gara, ${s.locked || 0} khóa trang.` : '');
}
let statusText = "", progress = null;
function setStatus(t, p = null) { statusText = t; progress = p; const el = root?.querySelector("#org-status"); if (el) { el.textContent = t; root.querySelector("#org-bar").style.width = p == null ? "0" : Math.round(p * 100) + "%"; } }
function startPing() { stopPing(); pinger = setInterval(() => send({ type: "ping" }), 20000); }
function stopPing() { clearInterval(pinger); pinger = null; }

function showJobs(jobs) {
  const added = jobs.reduce((n, j) => n + (j.result?.added || 0), 0);
  const pending = jobs.filter(j => ["PENDING", "PROCESSING"].includes(j.state)).length;
  const errors = jobs.filter(j => ["ERROR", "UNKNOWN"].includes(j.state)).length;
  setStatus(`Sheet đã nhập ${added} dòng mới; ${pending} phần đang chờ lượt đối soát (khoảng 5 phút/lượt); ${errors} phần lỗi.`);
}

function render() {
  const last = load(), data = running || rows.length ? { rows, note: plan?.note } : last || { rows: [] };
  const can = ext.present && ext.configured && !running;
  root.innerHTML = `
  <div class="tools-wrap">
   <h2>Mini tools</h2>
   <article class="tool-card">
    <header class="tool-head">
     <div><h3>Thu thập bình luận Organic</h3>
      <p class="review-muted">Tự mở từng bài trong ORGANIC_POST (30 ngày gần nhất), thu thập người bình luận và SĐT, xem tối đa 30 trang cá nhân mỗi lượt (Giới thiệu + 5 bài gần nhất) để lấy tên gara, địa chỉ, SĐT, rồi gửi người mới vào sheet Organic. Sheet tự bỏ người đã có.</p></div>
     <span class="pill ${ext.present ? (ext.configured ? "ok" : "warn") : "bad"}">${ext.present ? (ext.configured ? "Tiện ích " + esc(ext.version) + " sẵn sàng" : "Tiện ích chưa nối Sheet") : "Chưa thấy tiện ích"}</span>
    </header>
    ${ext.present ? "" : `<p class="fixbox">Mở app bằng Chrome trên máy đã cài tiện ích <b>BonBon Organic 0.5</b> trở lên (chrome://extensions → Tải lại), rồi tải lại trang này.</p>`}
    ${ext.present && !ext.configured ? `<p class="fixbox">Tiện ích chưa có URL Apps Script và mã kết nối. <button class="btn sm" id="org-opt">Mở Kết nối Sheet</button></p>` : ""}
    <div class="tool-actions">
     <button class="btn pri" id="org-run" ${can ? "" : "disabled"}>${running ? "Đang chạy…" : "Chạy thu thập"}</button>
     <button class="btn" id="org-stop" ${running ? "" : "disabled"}>Dừng</button>
     <button class="btn" id="org-jobs" ${ext.present && !running && (jobIds.length || last?.summary?.jobIds?.length) ? "" : "disabled"}>Kiểm tra kết quả nhập</button>
    </div>
    <p class="review-muted">Khi chạy, một cửa sổ Chrome mới sẽ mở các bài lần lượt. Đừng thu nhỏ hay che cửa sổ đó; cứ để Facebook đăng nhập sẵn. Mỗi bài mất khoảng 1–2 phút.</p>
    <div class="tool-bar"><i id="org-bar" style="width:${progress == null ? 0 : Math.round(progress * 100)}%"></i></div>
    <p id="org-status" role="status">${esc(statusText || (last ? "Lần chạy gần nhất " + fmt(last.summary?.finishedAt) + ": " + doneText(last.summary) : "Chưa chạy lần nào."))}</p>
    ${data.note ? `<p class="review-muted">${esc(data.note)}</p>` : ""}
    ${data.rows?.length ? `<table class="tool-table"><thead><tr><th>Bài</th><th>Người bình luận</th><th>Có SĐT</th><th>Gửi mới</th><th>Gara</th><th>Ghi chú</th></tr></thead><tbody>
     ${data.rows.map(r => `<tr class="${r.ok ? "" : "err"}"><td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.label)}</a></td><td>${r.people ?? "—"}</td><td>${r.phones ?? "—"}</td><td>${r.requested ?? (r.ok ? 0 : "—")}</td><td>${r.gara ?? "—"}</td><td>${esc(r.ok ? (r.reason || "") + (r.manual ? ` · ${r.manual} cần đối chiếu` : "") : r.error)}</td></tr>`).join("")}
    </tbody></table>` : ""}
   </article>
  </div>`;
  root.querySelector("#org-run").onclick = () => { if (!confirm("Chạy thu thập cho các bài trong 30 ngày gần nhất và gửi người mới vào Organic?")) return; running = true; rows = []; plan = null; jobIds = []; setStatus("Đang bắt đầu…", 0); startPing(); send({ type: "run", days: 30 }); render(); };
  root.querySelector("#org-stop").onclick = () => send({ type: "stop" });
  root.querySelector("#org-jobs").onclick = () => send({ type: "jobs", jobIds: jobIds.length ? jobIds : (load()?.summary?.jobIds || []) });
  root.querySelector("#org-opt")?.addEventListener("click", () => send({ type: "options" }));
}

export function renderTools(el) {
  root = el;
  if (!ext.present) send({ type: "hello" });
  render();
}
