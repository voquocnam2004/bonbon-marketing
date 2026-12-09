// Template góp ý theo loại việc. Mục lấy từ các lỗi đã gặp thật:
// Video: các vòng sửa "Kunkka biến hình"; KV: các vòng sửa KV VETC Rửa Xe; Content: dữ kiện đã xác nhận.
// Thêm mục mới khi gặp lỗi lặp lại.
export const FB = {
  Video: { time: true, items: [
    ["hook", "Hook / title 3 giây đầu", "Title có đọc kịp không, có giữ chân không"],
    ["mat", "Hiệu ứng trên mặt (đầu to, bám mặt)", "Bám đúng mặt, tỉ lệ, thời điểm bật/tắt"],
    ["che", "Hiệu ứng che mặt / che chủ thể", "Voucher, hộp quà, confetti không đọng trên mặt người nói"],
    ["nhan", "Khoảnh khắc nhấn (freeze, combo, reveal)", "Dừng hình đủ lâu, đúng nhịp"],
    ["sp", "Sản phẩm / quà tặng", "Kích thước, không bị che cụt, chữ nhãn đọc được, không chữ giả"],
    ["logo", "Logo", "Logo thật (không placeholder), đúng vị trí, đủ to"],
    ["mau", "Màu / LUT", "Tông da, độ ấm, đồng đều giữa các cảnh"],
    ["pd", "Phụ đề", "Tên riêng đúng bảng, không thiếu câu, khớp lời"],
    ["am", "Âm thanh", "Nhạc, SFX đúng chỗ, không lấn lời thoại"],
    ["nhip", "Nhịp cắt, thứ tự cảnh", "Cảnh thừa, chuyển cảnh"],
    ["outro", "Outro / CTA", "Chữ ưu đãi, nút CTA, thời gian giữ để đọc"],
  ]},
  KV: { items: [
    ["head", "Headline / thông tin", "Đúng dữ kiện đã xác nhận (2000+, hotline…)"],
    ["font", "Font", "Chỉ VETC Sans, dấu tiếng Việt đủ"],
    ["logo", "Cụm logo", "Bonbon và VETC Rửa Xe đủ to, ngang hàng, VETC nền trong"],
    ["xe", "Xe", "Chỉ Volvo / Geely / Lynk & Co, mẫu thật, màu sơn thật"],
    ["bocuc", "Bố cục / thứ tự đọc", "Điểm nhìn đầu, khoảng thở, không đánh số 01/04"],
    ["mau", "Màu / ảnh nền", "Tương phản, đúng thương hiệu"],
    ["cta", "CTA", "Rõ, nổi"],
    ["size", "Kích thước", "Đúng các tỉ lệ cần xuất"],
  ]},
  Content: { items: [
    ["tdiep", "Thông điệp chính", "Đúng ý chiến dịch, 1 ý chính"],
    ["dukien", "Số liệu / ưu đãi", "Chỉ dùng dữ kiện đã xác nhận, không bịa"],
    ["ten", "Tên riêng / chính tả", "Bonbon, VETC Rửa Xe, tên xe, hotline"],
    ["giong", "Giọng văn", "Hợp kênh và thương hiệu"],
    ["dai", "Độ dài", "Vừa kênh đăng"],
    ["cta", "CTA", "Rõ hành động tiếp theo"],
  ]},
};
export const fbFor = ty => FB[ty === "Ads" ? "KV" : ty] || null;

export function fbHtml(ty) {
  const tpl = fbFor(ty); if (!tpl) return "";
  return `<div class="fbt">${tpl.items.map(([id, lb, hint]) => `<div class="fbi" data-fb="${id}">
   <div class="fbh"><b>${lb}</b><span class="fbs"><button type="button" class="btn sm" data-fbv="ok">Đạt</button><button type="button" class="btn sm" data-fbv="fix">Cần sửa</button></span></div>
   <div class="fbd" hidden><small>${hint}</small>${tpl.time ? '<input data-fbt placeholder="Mốc thời gian, vd 0:05–0:08">' : ""}<textarea data-fbn placeholder="Cần sửa thế nào?"></textarea></div></div>`).join("")}</div>`;
}
export function fbWire(root) {
  root.querySelectorAll(".fbi").forEach(r => r.querySelectorAll("[data-fbv]").forEach(b => b.onclick = () => {
    r.dataset.v = b.dataset.fbv; r.querySelectorAll("[data-fbv]").forEach(x => x.classList.toggle("on", x === b));
    r.querySelector(".fbd").hidden = b.dataset.fbv !== "fix";
    if (b.dataset.fbv === "fix") r.querySelector("[data-fbn]").focus();
  }));
}
// Gom thành văn bản: chỉ mục "Cần sửa", có mốc thời gian.
export function fbText(root) {
  return [...root.querySelectorAll('.fbi[data-v="fix"]')].map(r => {
    const t = r.querySelector("[data-fbt]")?.value.trim(), n = r.querySelector("[data-fbn]").value.trim();
    return `• ${r.querySelector("b").textContent}${t ? ` [${t}]` : ""}: ${n || "cần sửa"}`;
  }).join("\n");
}
