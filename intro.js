// Tab Giới thiệu: hướng dẫn, tính năng, luật thương hiệu và nhật ký cập nhật (changelog.json)
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const GUIDE = [
  ["Mọi người", ["Tạo task, giao việc, cập nhật trạng thái, duyệt hoặc yêu cầu sửa", "Bình luận, gắn @tên, tải ảnh và file lên task", "Trả lời câu hỏi của agent ở tab Duyệt", "Điền form \"Gara mới → xuất KV\""]],
  ["Riêng Quốc Nam", ["Giao cho AI, sửa prompt và chạy lại, Dừng AI"]]
];
const FEATURES = [
  ["Việc", "Bảng 4 cột theo 2 thương hiệu, checklist, bình luận @tên, lịch tuần, tìm kiếm và lọc, sửa task, cảnh báo trễ hạn"],
  ["Duyệt", "Trang Duyệt gom task chờ duyệt, câu hỏi của agent, sửa câu trả lời"],
  ["Ảnh và file", "Tải ảnh, font, PDF, zip, video tới 10MB; xem ảnh và tải bản gốc"],
  ["AI", "Giao cho AI với 2 làn: Template nhanh (1–3 phút) và Sáng tạo (3 concept nháp); Dừng AI; form Gara mới xuất KV không cần AI"],
  ["Thông báo", "Chuông trong app; thông báo đẩy lên iPhone kể cả khi tắt app (bật trong chuông → Bật trên thiết bị này)"],
  ["Văn phòng 3D", "Bản đồ các phòng agent, hiện ai đang làm việc gì và tiến độ"]
];
const RULES = ["Font duy nhất: VETC Sans", "Logo Bonbon góc trái, VETC Rửa Xe góc phải, hai logo ngang hàng, nền trong suốt", "Xe: chỉ Volvo, Geely, Lynk & Co, đúng mẫu thật, màu sơn thật", "KV nhiều hình không đánh số 01/04", "Không bịa số liệu; số gara ghi \"2000+\""];

export async function renderIntro(root) {
  if (!root) return;
  let log = [];
  try { log = await (await fetch("changelog.json", { cache: "no-store" })).json(); } catch {}
  const fmt = d => { const [y, m, dd] = String(d).split("-"); return dd && m ? `${dd}/${m}/${y}` : esc(d); };
  root.innerHTML = `<div class="intro">
  <section class="sec"><h2>Bonbon Marketing</h2><p>Nơi team giao việc, theo dõi và duyệt nội dung marketing cho Bonbon Mobility và VETC Rửa Xe. AI trên Mac của Quốc Nam hỗ trợ làm KV và content khi được giao.</p></section>
  <section class="sec"><h3>Ai làm được gì</h3>${GUIDE.map(([who, list]) => `<p><b>${esc(who)}</b></p><ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`).join("")}</section>
  <section class="sec"><h3>Tính năng</h3><ul>${FEATURES.map(([k, v]) => `<li><b>${esc(k)}:</b> ${esc(v)}</li>`).join("")}</ul></section>
  <section class="sec"><h3>Luật thương hiệu đang áp dụng</h3><ul>${RULES.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>
  <section class="sec"><h3>Nhật ký cập nhật</h3>${log.map(e => `<div class="cm"><b>v${esc(e.v)}</b> <span class="log">${fmt(e.date)}</span><ul>${(e.items || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("") || "<p>Chưa có.</p>"}</section>
  </div>`;
}
