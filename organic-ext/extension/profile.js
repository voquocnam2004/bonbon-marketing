// BonBon Organic — đọc trang cá nhân một người bình luận: phần Giới thiệu + 5 bài gần nhất.
// Chỉ đọc chữ, không xem ảnh, không bấm thích/bình luận/kết bạn. Được background.js nạp sau core.js.
(() => {
  'use strict';
  const C = globalThis.BBOrganicCore;
  const F = globalThis.BBOrganicFilters;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const visible = n => !!n?.getClientRects().length;
  const LOCKED = /(đã khóa (trang|hồ sơ)|khóa trang cá nhân|khoá trang cá nhân|đã khoá (trang|hồ sơ)|locked (his|her|their) profile|profile is locked|chỉ bạn bè mới xem)/i;
  const GARA_WORDS = /(gara|garage|rửa xe|car ?wash|detailing|spa xe|sửa xe|sửa chữa ô ?tô|chăm sóc xe|đồng sơn|độ xe|phụ tùng ô ?tô|auto\b)/i;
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
    // Giữ xuống dòng: mỗi dòng Giới thiệu là một thông tin riêng (Làm việc tại / Sống tại …).
    if (h) { let box = h; for (let i = 0; i < 6 && box && clean(box.innerText).length < 80; i++) box = box.parentElement; intro = String(box?.innerText || '').split(/\r?\n/).map(clean).filter(Boolean).join('\n').slice(0, 1500); }
    // Tài khoản là Trang (Page): có lượt thích/người theo dõi và không có tab Bạn bè.
    const isPage = /\d[\d.,]*\s*(lượt thích|người theo dõi|likes|followers)/i.test(head) && !/(^|\s)(bạn bè|friends)(\s|$)/i.test(clean([...main.querySelectorAll('[role="tab"],[role="tablist"] a')].map(e => e.innerText).join(' ')));
    const pageName = clean(main.querySelector('h1')?.innerText);
    const articles = () => [...main.querySelectorAll('[role="article"]')].filter(a => visible(a) && !a.parentElement.closest('[role="article"]'));
    for (let i = 0; i < 6 && articles().length < maxPosts; i++) { window.scrollBy(0, window.innerHeight * 1.5); await sleep(1300); }
    const posts = articles().slice(0, maxPosts);
    for (const a of posts) await seeMore(a);
    const postText = posts.map(a => clean(a.innerText).slice(0, 900));
    const corpus = [intro, ...postText].join('\n');
    const phones = C.phoneNumbers(corpus);
    // Tên gara: CHỈ từ Giới thiệu hoặc tên Trang. Địa chỉ: Giới thiệu, hoặc chuỗi có nhãn "Địa chỉ:/Đ/c:" trong Giới thiệu/bài. Không chắc → trống.
    const gara_name = F.garaFromIntro(intro) || (isPage ? F.garaFromPageName(pageName) : '');
    const address = F.addressFromLabel(intro) || F.addressFromIntro(intro) || postText.map(F.addressFromLabel).find(Boolean) || '';
    const countWords = t => (t.match(new RegExp(F.GARA_WORDS.source, 'gi')) || []).length;
    const introHits = countWords(intro), hits = introHits + postText.reduce((n, t) => n + countWords(t), 0);
    const label = gara_name || introHits >= 2 ? 'Gara' : hits >= 1 ? 'Có thể' : 'Không phải';
    const reason = gara_name ? 'Tên: ' + gara_name : introHits >= 2 ? introHits + ' từ khóa gara trong Giới thiệu' : hits ? hits + ' từ khóa gara trong bio/bài' : 'Không thấy dấu hiệu gara';
    return { ok: true, locked: false, gara_name, address, phones, label, reason, postsRead: posts.length, introFound: !!intro };
  }
  globalThis.BBOrganicProfile = { run };
})();
