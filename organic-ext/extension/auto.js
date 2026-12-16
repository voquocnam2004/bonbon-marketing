// BonBon Organic — bộ thu thập tự động (không mở bảng điều khiển).
// Được background.js nạp vào tab bài viết sau core.js. Chỉ đọc bình luận và bấm
// các nút "xem thêm bình luận/trả lời", "Tất cả bình luận". Không like, không bình luận.
(function (g) {
  'use strict';
  const C = g.BBOrganicCore;
  const HIDDEN_WARN_MS = 60000;
  const HIDDEN_STOP_MS = 60000;
  const HIDDEN_REASON_NOTE = 'cửa sổ từng bị ẩn, dữ liệu có thể thiếu';

  function accumulateHidden(state, hidden, now, stopMs = HIDDEN_STOP_MS) {
    let hiddenSince = typeof state?.hiddenSince === 'number' && Number.isFinite(state.hiddenSince) ? state.hiddenSince : null;
    let hiddenMs = Number.isFinite(Number(state?.hiddenMs)) ? Number(state.hiddenMs) : 0;
    let stopped = false;
    if (hidden) {
      if (hiddenSince === null) hiddenSince = now;
      if (now - hiddenSince > stopMs) stopped = true;
    } else if (hiddenSince !== null) {
      hiddenMs += Math.max(0, now - hiddenSince);
      hiddenSince = null;
    }
    return { hiddenSince, hiddenMs, stopped };
  }

  function finalizeHidden(state, now) {
    let hiddenSince = typeof state?.hiddenSince === 'number' && Number.isFinite(state.hiddenSince) ? state.hiddenSince : null;
    let hiddenMs = Number.isFinite(Number(state?.hiddenMs)) ? Number(state.hiddenMs) : 0;
    if (hiddenSince !== null) {
      hiddenMs += Math.max(0, now - hiddenSince);
      hiddenSince = null;
    }
    return { hiddenSince, hiddenMs };
  }

  function appendHiddenReason(reason, hiddenMs, warnMs = HIDDEN_WARN_MS) {
    const base = String(reason || '').trim();
    if (base.startsWith('Không còn bình luận mới')) return base;
    if (!(Number(hiddenMs) > warnMs)) return base;
    if (!base) return HIDDEN_REASON_NOTE;
    if (base.includes(HIDDEN_REASON_NOTE)) return base;
    return base + ' · ' + HIDDEN_REASON_NOTE;
  }
  const visible = n => !!n?.getClientRects().length;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const directLinks = card => [...card.querySelectorAll('a[href]')].filter(a => a.closest('[role="article"]') === card);
  function isComment(card) {
    const label = card.getAttribute('aria-label') || '';
    return /^(bình luận|phản hồi|comment|reply)\b/i.test(label) || directLinks(card).some(a => /[?&](comment_id|reply_comment_id)=/.test(a.href));
  }
  function scope() {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(d => visible(d) && [...d.querySelectorAll('[role="article"]')].some(isComment));
    if (dialogs.length) return dialogs.at(-1);
    const main = document.querySelector('[role="main"]'); if (!main) return null;
    const roots = [...main.querySelectorAll('[role="article"]')].filter(a => visible(a) && !isComment(a) && !a.parentElement.closest('[role="article"]'));
    return roots.find(a => [...a.querySelectorAll('a[href]')].some(l => C.comparePosts(l.href, location.href) === 'same')) || roots[0] || null;
  }
  function read(root) {
    const rows = [];
    for (const card of root.querySelectorAll('[role="article"]')) {
      if (!visible(card) || !isComment(card)) continue;
      // Mọi link hồ sơ trong thẻ: chọn link có tên thật (bỏ nhãn trợ năng như "Online status indicator").
      let author = null, name = '';
      for (const a of directLinks(card).filter(a => C.profileKey(a.href))) {
        const n = C.pickName([a.getAttribute('aria-label'), a.innerText, a.textContent]);
        if (n && (!author || visible(a) && !visible(author))) { author = a; name = n; if (visible(a)) break; }
      }
      if (author) rows.push({ name, profile_url: author.href, comment_text: C.commentText(card, author, document, isComment) });
    }
    return rows;
  }
  function ownerCandidates(root) {
    const out = new Map();
    for (const a of root.querySelectorAll('h2 a[href],h3 a[href],h4 a[href],strong a[href]')) {
      if (!visible(a) || !a.innerText?.trim()) continue;
      const art = a.closest('[role="article"]'); if (art && isComment(art)) continue;
      const key = C.profileKey(a.href); if (key) out.set(key, C.profileUrl(key));
    }
    return [...out.values()];
  }
  // Chuyển bộ lọc "Phù hợp nhất" sang "Tất cả bình luận" nếu tìm thấy (không bắt buộc).
  async function allComments(root) {
    const sorter = [...root.querySelectorAll('[role="button"],button')].find(b => visible(b) && /^(phù hợp nhất|most relevant|mới nhất|newest)$/i.test(b.innerText.trim()));
    if (!sorter) return false;
    sorter.click(); await sleep(900);
    const item = [...document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="option"]')].find(m => visible(m) && /^(tất cả bình luận|all comments)/i.test(m.innerText.trim()));
    if (item) { item.click(); await sleep(1500); return true; }
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  async function run({ ownerUrl = '', maxMs = 120000 } = {}) {
    const startUrl = location.href;
    if (!C.postIdentity(startUrl)) return { ok: false, error: 'Link không phải một bài Facebook riêng.' };
    let root = null;
    for (let i = 0; i < 15 && !root; i++) { root = scope(); if (!root) await sleep(1000); }
    if (!root) return { ok: false, error: 'Chưa xác định được vùng bình luận (bài bị ẩn, cần đăng nhập hoặc giao diện đổi).' };
    const switched = await allComments(root);
    const raw = new Map(), start = Date.now();
    let idle = 0, hiddenState = { hiddenSince: null, hiddenMs: 0 }, reason = 'Hết thời gian thu thập.';
    for (let i = 0; i < 120 && Date.now() - start < maxMs; i++) {
      hiddenState = accumulateHidden(hiddenState, document.visibilityState === 'hidden', Date.now());
      if (hiddenState.stopped) { reason = 'Cửa sổ thu thập bị thu nhỏ quá 60 giây; đừng thu nhỏ cửa sổ.'; break; }
      root = scope() || root;
      const before = raw.size; for (const row of read(root)) C.rememberComment(raw, row);
      const more = [...root.querySelectorAll('[role="button"],button')].find(b => visible(b) && /^(xem (thêm|trước|tất cả|\d+).*?(bình luận|phản hồi|trả lời)|(?:view|see) (more|previous|all|\d+).*?(comments?|replies)|\d+ (replies|phản hồi|câu trả lời))$/i.test(b.innerText.trim()));
      if (more) { more.click(); await sleep(800); }
      else { [...root.querySelectorAll('[role="article"]')].filter(isComment).at(-1)?.scrollIntoView({ block: 'end' }); await sleep(1100); }
      idle = raw.size === before && !more ? idle + 1 : 0;
      if (idle >= 7) { reason = 'Không còn bình luận mới để tải.'; break; }
    }
    const { hiddenMs } = finalizeHidden(hiddenState, Date.now());
    reason = appendHiddenReason(reason, hiddenMs);
    const last = scope(); if (last) for (const row of read(last)) C.rememberComment(raw, row);
    let owner = ownerUrl, ownerSource = 'sheet';
    if (!owner) { const c = ownerCandidates(scope() || root); if (c.length === 1) { owner = c[0]; ownerSource = 'auto'; } }
    if (!owner) return { ok: false, error: 'Không xác định chắc người đăng bài; điền hồ sơ người đăng (cột E) trong Sheet rồi chạy lại.', observed: raw.size, hiddenMs };
    const r = C.uniquePeople([...raw.values()], owner);
    return { ok: true, people: r.people, stats: r.stats, observed: raw.size, ownerUrl: owner, ownerSource, reason, hiddenMs, switchedToAll: switched };
  }
  const api = {
    run,
    HIDDEN_WARN_MS,
    HIDDEN_STOP_MS,
    HIDDEN_REASON_NOTE,
    accumulateHidden,
    finalizeHidden,
    appendHiddenReason,
  };
  g.BBOrganicAuto = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
