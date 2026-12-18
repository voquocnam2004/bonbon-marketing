// Tab Mini tools — khối "Cào gara Google Maps": điều khiển phần cào gara của tiện ích BonBon (0.9+) qua app-bridge.js.
const MIN_EXT = "0.9.0";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const send = m => window.postMessage({ source: "bb-page", ...m }, location.origin);
const PREF = "bb-gara-pref";
let el = null, st = null, present = false, err = "", pinger = null;
const pref = (() => { try { return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch { return {}; } })();
const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch {} };
const cmpVer = (a, b) => { const x = String(a || "").split(".").map(Number), y = String(b || "").split(".").map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const fmt = t => t ? new Date(t).toLocaleString("vi-VN") : "";
const STATE = { running: "Đang chạy", retry_wait: "Chờ thử lại", waiting_network: "Chờ mạng", off_hours: "Ngoài giờ", finished: "Xong", stopped: "Đã dừng", needs_verification: "Cần xác minh", error: "Lỗi", idle: "Sẵn sàng" };

window.addEventListener("message", e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== "bb-ext") return;
  const m = e.data;
  if (m.type === "present") { present = true; send({ type: "garaHello" }); }
  if (m.type === "garaState") { present = true; st = m; err = ""; if (m.busy) startPing(); else stopPing(); }
  else if (m.type === "garaError") err = m.error || "";
  else return;
  if (el && el.isConnected) redraw();
});
// Không vẽ lại khi người dùng đang mở dropdown/ô nhập (vẽ lại làm danh sách tỉnh đóng ngay). Vẽ sau khi rời ô.
let pendingDraw = false;
function redraw() {
  const a = document.activeElement;
  if (el && a && el.contains(a) && /^(SELECT|INPUT)$/.test(a.tagName)) { pendingDraw = true; return; }
  draw();
}
function startPing() { if (!pinger) pinger = setInterval(() => send({ type: "garaHello" }), 15000); }
function stopPing() { clearInterval(pinger); pinger = null; }

function draw() {
  const mobile = matchMedia("(max-width: 768px), (pointer: coarse)").matches;
  const ok = present && st && cmpVer(st.version, MIN_EXT) >= 0;
  const busy = !!st?.busy;
  const can = ok && st.configured && !busy;
  const sum = st?.summary, s = st?.status, push = st?.push;
  const provs = st?.provinces || [];
  const prov = pref.province || st?.cfg?.provinces?.[0] || "";
  const kws = st?.keywords || [];
  const chosen = new Set(pref.keywords?.length ? pref.keywords : kws);
  const wards = pref.wards ?? false;
  const pct = sum?.queries.total ? Math.round(100 * sum.queries.done / sum.queries.total) : 0;
  const pill = !present ? ["bad", "Chưa thấy tiện ích"] : !ok ? ["warn", `Cần tiện ích ${MIN_EXT}+ (đang ${st?.version || "cũ"})`] : !st.configured ? ["warn", "Tiện ích chưa nối Sheet gara"] : busy ? ["ok", "Đang cào"] : ["ok", `Tiện ích ${st.version} sẵn sàng`];
  el.innerHTML = `
  <article class="tool-card">
   <header class="tool-head">
    <div><h3>Cào gara Google Maps</h3>
     <p class="review-muted">Tiện ích mở Google Maps trong một cửa sổ Chrome riêng, tìm theo từ khoá × tỉnh (và phường/xã nếu chọn), đọc tên, SĐT, địa chỉ từng gara, bỏ bãi xe, thuê xe, mua bán xe cũ, đại lý hãng, đăng kiểm, trường lái, kế toán, vá lốp lưu động (giữ cứu hộ, ắc quy), chống trùng theo SĐT/địa chỉ, rồi thêm vào tab tỉnh trên Google Sheet gara. Sheet tự tách rửa xe và đưa vào hàng chờ Excel. Chỉ chạy 10:00–17:00, thứ 2–6.</p></div>
    <span class="pill ${pill[0]}">${esc(pill[1])}</span>
   </header>
   ${!mobile && present && ok && !st.configured ? `<p class="fixbox">Chưa có file kết nối Sheet gara trong tiện ích. Nhờ Claude chạy <code>planner/app/organic-ext/gara-setup.py</code>, rồi tải lại tiện ích.</p>` : ""}
   ${!mobile && present && !ok ? `<p class="fixbox">Cập nhật tiện ích lên <b>${MIN_EXT}</b>: chrome://extensions → BonBon → Tải lại, rồi tải lại trang này.</p>` : ""}
   ${mobile ? `<p class="review-muted" style="font-size:12.5px">Cào gara chạy trên máy tính đã cài tiện ích BonBon.</p>` : `
   <div class="tool-actions" style="flex-wrap:wrap;gap:8px;align-items:center">
    <label>Tỉnh/thành <select id="gara-prov" ${can ? "" : "disabled"}>
     <option value="">— chọn —</option>
     ${provs.map(p => `<option value="${esc(p.code)}" ${p.code === prov ? "selected" : ""} ${p.paused ? "disabled" : ""}>${esc(p.name)}${p.paused ? " (tạm dừng)" : ` · ${p.wards} phường/xã`}</option>`).join("")}
    </select></label>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="gara-wards" ${wards ? "checked" : ""} ${can ? "" : "disabled"}> Tìm thêm theo từng phường/xã (đủ hơn, lâu hơn nhiều)</label>
   </div>
   <details style="margin:6px 0"><summary class="review-muted">Từ khoá (${chosen.size}/${kws.length})</summary>
    <div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px">${kws.map(k => `<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" class="gara-kw" value="${esc(k)}" ${chosen.has(k) ? "checked" : ""} ${can ? "" : "disabled"}>${esc(k)}</label>`).join("")}</div>
   </details>
   <div class="tool-actions">
    <button class="btn pri" id="gara-start" ${can && prov ? "" : "disabled"}>${busy ? "Đang chạy…" : sum?.queries.pending && st?.cfg?.provinces?.[0] === prov ? "Chạy tiếp" : "Bắt đầu"}</button>
    <button class="btn" id="gara-stop" ${ok && (busy || st?.cfg?.desired) ? "" : "disabled"}>Dừng</button>
    <button class="btn" id="gara-sync" ${can ? "" : "disabled"}>Đồng bộ Sheet</button>
    <button class="btn" id="gara-reset" ${can && prov ? "" : "disabled"}>Làm lại tỉnh này</button>
   </div>`}
   <p class="review-muted">Cửa sổ Google Maps mở cạnh bên: đừng thu nhỏ hay đóng nó khi đang chạy. Nếu Google hỏi captcha, cửa sổ sẽ hiện lên — xử lý xong bấm Bắt đầu lại.</p>
   <div class="tool-bar"><i style="width:${pct}%"></i></div>
   <p role="status">${s ? `<b>${esc(STATE[s.state] || s.state)}</b> — ${esc(s.message || "")} <span class="review-muted">(${esc(fmt(s.at))})</span>` : "Chưa chạy lần nào."}${err ? `<br><b>Lỗi:</b> ${esc(err)}` : ""}</p>
   ${sum ? `<table class="tool-table"><tbody>
    <tr><th>Lượt tìm</th><td>${sum.queries.done}/${sum.queries.total} xong${sum.queries.review ? `, ${sum.queries.review} lỗi` : ""}</td></tr>
    <tr><th>Địa điểm đã đọc</th><td>${sum.details.done}/${sum.details.total}${sum.details.pending ? `, chờ đọc ${sum.details.pending}` : ""}${sum.details.incomplete ? `, thiếu thông tin ${sum.details.incomplete}` : ""}${sum.details.review ? `, lỗi ${sum.details.review}` : ""}</td></tr>
    <tr><th>Phân loại</th><td>${sum.places.eligible} gara đủ SĐT + địa chỉ · ${sum.places.excluded} không phải gara · ${sum.places.review} chưa rõ dịch vụ ô tô · ${sum.places.otherProvince} thuộc tỉnh khác</td></tr>
    <tr><th>Đã gửi Sheet</th><td>${push ? `${push.added} dòng mới vào tab tỉnh · ${push.wash} sang RỬA XE · ${push.skipped} đã có trên Sheet · ${push.dropped} vào BỊ LOẠI <span class="review-muted">(${esc(fmt(push.at))})</span>` : "Chưa gửi"}</td></tr>
   </tbody></table>` : ""}
   ${st?.known ? `<p class="review-muted">Đối chiếu sẵn ${st.known.gara_da_chot || 0} gara đã chốt và ${st.known.leads_cu || 0} dòng leads cũ trước khi gửi.</p>` : ""}
  </article>`;
  const q = s => el.querySelector(s);
  q("#gara-prov")?.addEventListener("change", e => { pref.province = e.target.value; savePref(); draw(); });
  q("#gara-wards")?.addEventListener("change", e => { pref.wards = e.target.checked; savePref(); });
  el.querySelectorAll(".gara-kw").forEach(c => c.addEventListener("change", () => { pref.keywords = [...el.querySelectorAll(".gara-kw:checked")].map(x => x.value); savePref(); draw(); }));
  q("#gara-start")?.addEventListener("click", () => {
    const name = provs.find(p => p.code === prov)?.name || prov;
    if (!confirm(`Cào gara ${name} với ${chosen.size} từ khoá${wards ? " theo từng phường/xã" : ""}? Dòng mới sẽ được thêm vào Google Sheet gara.`)) return;
    err = ""; send({ type: "garaStart", province: prov, keywords: [...chosen], wards }); startPing();
  });
  q("#gara-stop")?.addEventListener("click", () => send({ type: "garaStop" }));
  q("#gara-sync")?.addEventListener("click", () => send({ type: "garaSync" }));
  q("#gara-reset")?.addEventListener("click", () => { if (confirm("Xoá tiến độ tìm kiếm của tỉnh này để tìm lại từ đầu? (Không xoá gì trên Sheet.)")) send({ type: "garaReset", province: prov }); });
}

export function renderGara(target) {
  el = target;
  el.onfocusout = () => setTimeout(() => { if (pendingDraw) { pendingDraw = false; redraw(); } }, 0);
  send({ type: "garaHello" });
  draw();
}
