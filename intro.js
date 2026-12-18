// Khối giới thiệu trên trang chủ. Sau này thành portfolio: chỉ cần sửa ABOUT (HTML) bên dưới.
// Phần "Cập nhật" đọc changelog.json, mới nhất trước.
const ABOUT = `<section class="sec"><h2>Chào bạn 👋</h2><p>Đây là Hoa Quả Sơn — góc làm việc riêng của Su. Khu BonBon là phòng marketing agent; khu RMIT để bạn bè gửi bài nhận feedback.</p></section>`;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function renderIntro(root) {
  if (!root) return;
  let log = [];
  try { log = await (await fetch("changelog.json", { cache: "no-store" })).json(); } catch {}
  if (!Array.isArray(log)) log = [];
  const num = v => String(v).split(".").map(Number);
  log.sort((a, b) => { const x = num(a.v), y = num(b.v); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; });
  const fmt = d => { const [y, m, dd] = String(d).split("-"); return dd && m ? esc(`${dd}/${m}/${y}`) : esc(d); };
  root.innerHTML = `<div class="intro">${ABOUT}<details class="sec"><summary><b>Cập nhật</b></summary>${log.map(e => `<div class="cm"><b>v${esc(e.v)}</b> <span class="log">${fmt(e.date)}${e.versions ? " · " + esc(e.versions) : ""}</span><ul>${(e.items || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("") || "<p>Chưa có.</p>"}</details></div>`;
}
