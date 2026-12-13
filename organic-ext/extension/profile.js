// BonBon Organic — đọc trang cá nhân một người bình luận: phần Giới thiệu + 5 bài gần nhất.
// Chỉ đọc chữ, không xem ảnh, không bấm thích/bình luận/kết bạn. Được background.js nạp sau core.js.
(() => {
  'use strict';
  const C = globalThis.BBOrganicCore;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const visible = n => !!n?.getClientRects().length;
  const LOCKED = /(đã khóa (trang|hồ sơ)|khóa trang cá nhân|khoá trang cá nhân|đã khoá (trang|hồ sơ)|locked (his|her|their) profile|profile is locked|chỉ bạn bè mới xem)/i;
  const GARA_WORDS = /(gara|garage|rửa xe|car ?wash|detailing|spa xe|sửa xe|sửa chữa ô ?tô|chăm sóc xe|đồng sơn|độ xe|phụ tùng ô ?tô|auto\b)/i;
  const GARA_NAME = /((?:tiệm |xưởng |cửa hàng )?(?:gara|garage|rửa xe|car ?wash|detailing|spa xe|sửa xe|chăm sóc xe|auto)[^\n,.|•·!?:;()]{0,45})/i;
  const ADDR_LABEL = /(?:địa chỉ|đ\/c|đ\.c|\bđc\b|\bdc\b|add(?:ress)?)\s*[:：\-–]?\s*([^\n|•]{6,120})/i;
  const ADDR_FREE = /(\d{1,4}[a-z0-9\/]*\s+(?:đường|đ\.|ql|quốc lộ|tl|hẻm|kiệt|ngõ)?[^\n|•]{2,70}?(?:phường|p\.|xã|thị trấn|quận|q\.|huyện|tp\.?|thành phố|tỉnh)[^\n|•]{0,40})/i;
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  async function seeMore(root) {
    for (const b of [...root.querySelectorAll('[role="button"]')].filter(b => visible(b) && /^(xem thêm|see more)$/i.test(b.innerText.trim())).slice(0, 8)) { b.click(); await sleep(250); }
  }
  async function run({ maxPosts = 5 } = {}) {
    let main = null;
    for (let i = 0; i < 12 && !main; i++) { main = document.querySelector('[role="main"]'); if (!main) await sleep(800); }
    if (!main) return { ok: false, error: 'Không mở được trang cá nhân.' };
    await sleep(1500);
    const head = clean(main.innerText).slice(0, 4000);
    if (LOCKED.test(head) || /không xem được nội dung này|this content isn.t available/i.test(head)) return { ok: true, locked: true };
    let intro = '';
    const h = [...main.querySelectorAll('span,h2')].find(e => /^(giới thiệu|intro)$/i.test(e.textContent.trim()));
    if (h) { let box = h; for (let i = 0; i < 6 && box && clean(box.innerText).length < 80; i++) box = box.parentElement; intro = clean(box?.innerText).slice(0, 1500); }
    const articles = () => [...main.querySelectorAll('[role="article"]')].filter(a => visible(a) && !a.parentElement.closest('[role="article"]'));
    for (let i = 0; i < 6 && articles().length < maxPosts; i++) { window.scrollBy(0, window.innerHeight * 1.5); await sleep(1300); }
    const posts = articles().slice(0, maxPosts);
    for (const a of posts) await seeMore(a);
    const postText = posts.map(a => clean(a.innerText).slice(0, 900));
    const corpus = [intro, ...postText].join('\n');
    const phones = C.phoneNumbers(corpus);
    const pick = re => { for (const t of [intro, ...postText]) { const m = t.match(re); if (m) return clean(m[1]).slice(0, 80); } return ''; };
    const gara_name = pick(GARA_NAME);
    const address = pick(ADDR_LABEL) || pick(ADDR_FREE);
    const hits = (corpus.match(new RegExp(GARA_WORDS.source, 'gi')) || []).length;
    const label = gara_name || hits >= 2 ? 'Gara' : hits === 1 ? 'Có thể' : 'Không phải';
    const reason = gara_name ? 'Tên: ' + gara_name : hits ? hits + ' từ khóa gara trong bio/bài' : 'Không thấy dấu hiệu gara';
    return { ok: true, locked: false, gara_name, address, phones, label, reason, postsRead: posts.length, introFound: !!intro };
  }
  globalThis.BBOrganicProfile = { run };
})();
