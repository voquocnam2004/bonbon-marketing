// BonBon — Cào gara Google Maps trong tiện ích (thay tool Python BonBon_Garage_Crawler_v1, 18/12/2026).
// Nạp trong background.js. Mở Google Maps trong một cửa sổ Chrome riêng, đọc kết quả, lọc, chống trùng,
// rồi đẩy lên bridge Google Sheet gara (action append / dropped / status — API bridge giữ nguyên).
'use strict';
const GC = globalThis.BBGaraCore;
const GARA_ALARM = 'bb-gara-resume';
const GK = { cfg: 'garaCfg', jobs: 'garaJobs', targets: 'garaTargets', places: 'garaPlaces', sent: 'garaSent', status: 'garaStatus', push: 'garaPush' };
const garaRun = { active: false, stop: false, windowId: null, tabId: null };
let garaDataCache = null, garaLocalCache;

async function garaData() {
  if (!garaDataCache) garaDataCache = await (await fetch(chrome.runtime.getURL('gara-data.json'))).json();
  return garaDataCache;
}
// URL + mã bridge và danh sách gara đã có: file riêng trên máy (gara-setup.py sinh, không lên GitHub).
async function garaLocal() {
  if (garaLocalCache === undefined) {
    try { garaLocalCache = await (await fetch(chrome.runtime.getURL('gara-local.json'))).json(); }
    catch { garaLocalCache = null; }
  }
  return garaLocalCache;
}
const gget = async k => (await chrome.storage.local.get(k))[k];
const gset = o => chrome.storage.local.set(o);

async function garaSummary() {
  const [jobs = [], targets = {}, places = {}, cfg] = await Promise.all([gget(GK.jobs), gget(GK.targets), gget(GK.places), gget(GK.cfg)]);
  const count = (arr, s) => arr.filter(x => x.state === s).length;
  const tv = Object.values(targets), pv = Object.values(places);
  const provs = new Set(cfg?.provinces || []);
  const mine = pv.filter(p => provs.has(p.province));
  return {
    queries: { total: jobs.length, done: count(jobs, 'done'), pending: count(jobs, 'pending'), review: count(jobs, 'review') },
    details: { total: tv.length, done: count(tv, 'done'), pending: count(tv, 'pending'), incomplete: count(tv, 'incomplete'), review: count(tv, 'review') },
    places: { total: pv.length, eligible: mine.filter(p => p.eligibility === 'eligible' && !p.closed && p.phone && p.address).length,
      excluded: mine.filter(p => p.eligibility === 'excluded').length, review: mine.filter(p => p.eligibility === 'review').length,
      otherProvince: pv.filter(p => !provs.has(p.province)).length },
  };
}

async function garaState(type = 'garaState') {
  const [data, local, cfg, status, push] = await Promise.all([garaData(), garaLocal(), gget(GK.cfg), gget(GK.status), gget(GK.push)]);
  return {
    type, version: chrome.runtime.getManifest().version, busy: garaRun.active,
    configured: !!(local?.url && local?.token), known: local?.stats || null,
    provinces: Object.entries(data.provinces).map(([code, p]) => ({ code, name: p.name, wards: p.wards.length, paused: data.paused.includes(code) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    keywords: data.settings.keywords, hours: data.settings.run_hours,
    cfg: cfg || null, status: status || null, push: push || null, summary: await garaSummary(),
  };
}
async function garaPushState() { broadcast(await garaState()); }

async function garaSetStatus(state, message, extra = {}) {
  const status = { state, message, at: Date.now(), ...extra };
  await gset({ [GK.status]: status });
  await garaPushState();
}

async function garaBridge(action, body) {
  const local = await garaLocal();
  if (!local?.url || !local?.token) throw Error('Chưa có kết nối Sheet gara (chạy gara-setup.py rồi tải lại tiện ích).');
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(local.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...body, action, token: local.token }), signal: AbortSignal.timeout(120000) });
      let data;
      try { data = JSON.parse(await res.text()); } catch { throw Error('Bridge chưa sẵn sàng (URL sai hoặc chưa cấp quyền Apps Script).'); }
      if (!data.ok) throw Object.assign(Error('Bridge báo lỗi: ' + data.error), { fatal: !/bận/.test(String(data.error)) });
      return data;
    } catch (e) {
      lastErr = e;
      if (e.fatal) break;
      await sleep(4000 * (attempt + 1));
    }
  }
  throw lastErr;
}

// ---------- Đọc Google Maps (chạy trong tab Maps qua chrome.scripting; hàm phải tự đủ)
async function mapsCollect(cap) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const blocked = () => location.pathname.includes('/sorry/') || location.hostname.startsWith('consent.') ||
    !!document.querySelector('iframe[src*="recaptcha"], form[action*="sorry"]');
  const noResults = () => /No results found|Google Maps can't find|Không tìm thấy kết quả|không tìm thấy .*trên Google Maps/i.test(document.body?.innerText || '');
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    if (blocked()) return { needsHuman: true, url: location.href };
    if (document.querySelector('[role="feed"], [role="main"] h1')) break;
    if (noResults()) return { outcome: 'no_results', links: [] };
    await sleep(500);
  }
  const feed = document.querySelector('[role="feed"]');
  if (!feed) {
    if (location.pathname.includes('/maps/place/')) return { outcome: 'single_place', links: [location.href] };
    if (noResults()) return { outcome: 'no_results', links: [] };
    return { error: 'Không nhận diện được trang kết quả (không coi là 0 gara).' };
  }
  const seen = new Map();
  let idle = 0;
  for (let i = 0; i < 400; i++) {
    if (blocked()) return { needsHuman: true, url: location.href };
    const before = seen.size;
    for (const a of feed.querySelectorAll('a[href*="/maps/place/"]')) { const k = a.href.split('?')[0]; if (!seen.has(k)) seen.set(k, a.href); }
    const links = [...seen.values()];
    if (/You've reached the end|Bạn đã (?:đến|xem) hết|Hết danh sách/i.test(feed.innerText)) return { outcome: 'end_of_list', links };
    if (seen.size >= cap) return { outcome: 'limit_reached', links };
    idle = seen.size > before ? 0 : idle + 1;
    if (idle >= 9) return { outcome: 'stalled_check_coverage', links };
    feed.scrollTo(0, feed.scrollHeight);
    await sleep(1400);
  }
  return { outcome: 'scroll_limit_check_coverage', links: [...seen.values()] };
}

async function mapsDetail() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const blocked = () => location.pathname.includes('/sorry/') || location.hostname.startsWith('consent.') ||
    !!document.querySelector('iframe[src*="recaptcha"], form[action*="sorry"]');
  let h1 = null;
  for (let i = 0; i < 40; i++) {
    if (blocked()) return { needsHuman: true, url: location.href };
    h1 = document.querySelector('[role="main"] h1');
    if (h1 && h1.innerText.trim()) break;
    await sleep(500);
  }
  if (!h1 || !h1.innerText.trim()) return { error: 'Trang địa điểm chưa có tên.' };
  const read = () => ['[data-item-id="address"]', '[data-item-id^="phone:tel:"]'].map(s => {
    const e = document.querySelector(s); return e ? (e.getAttribute('aria-label') || e.innerText || '') : '';
  });
  let prev = '', steady = 0, vals = read();
  for (let i = 0; i < 10; i++) {
    vals = read();
    const k = JSON.stringify(vals);
    steady = k === prev ? steady + 1 : 0;
    if ((vals[0] && vals[1] && steady >= 1) || steady >= 4) break;
    prev = k;
    await sleep(500);
  }
  const strip = (s, re) => String(s || '').replace(/\s+/g, ' ').trim().replace(re, '');
  const address = strip(vals[0], /^(?:Địa chỉ|Address)\s*:\s*/i);
  let phone = strip(vals[1], /^(?:Số điện thoại|Điện thoại|Phone)\s*:\s*/i);
  if (!phone) phone = (document.querySelector('a[href^="tel:"]')?.getAttribute('href') || '').slice(4);
  const category = document.querySelector('button[jsaction*="category"]')?.innerText?.trim() || '';
  const text = document.querySelector('[role="main"]')?.innerText || '';
  const closed = /Permanently closed|Temporarily closed|Đã đóng cửa vĩnh viễn|Đóng cửa vĩnh viễn|Tạm thời đóng cửa|Đóng cửa tạm thời/i.test(text);
  return { name: h1.innerText.trim(), phone, address, category, closed, url: location.href };
}

class NeedsHuman extends Error {}

async function garaTab() {
  if (garaRun.tabId !== null) {
    try { await chrome.tabs.get(garaRun.tabId); return garaRun.tabId; } catch { garaRun.tabId = null; }
  }
  const win = await chrome.windows.create({ url: 'about:blank', focused: false, width: 1100, height: 850, type: 'normal' });
  garaRun.windowId = win.id;
  garaRun.tabId = win.tabs[0].id;
  return garaRun.tabId;
}
async function garaOpen(url, func, args = []) {
  const tabId = await garaTab();
  await chrome.tabs.update(tabId, { url });
  await waitLoaded(tabId, 45000);
  await sleep(1200);
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  const r = res?.result;
  if (!r) throw Error('Không nhận được kết quả từ tab Google Maps.');
  if (r.needsHuman) throw new NeedsHuman('Google yêu cầu xác minh (captcha/đồng ý). Xử lý trong cửa sổ Google Maps rồi bấm Bắt đầu lại.');
  if (r.error) throw Error(r.error);
  return r;
}
async function garaOnline() {
  try { return (await fetch('https://www.google.com/generate_204', { cache: 'no-store', signal: AbortSignal.timeout(12000) })).status === 204; }
  catch { return false; }
}

// ---------- Đồng bộ lên Sheet: chống trùng rồi chỉ gửi phần chưa gửi
async function garaSync(final = false) {
  const [places = {}, cfg, sentArr = [], push = {}, local, data] = await Promise.all([gget(GK.places), gget(GK.cfg), gget(GK.sent), gget(GK.push), garaLocal(), garaData()]);
  if (!cfg) return null;
  const sent = new Set(sentArr), provs = new Set(cfg.provinces);
  const tab = code => GC.tabName(data.provinces[code]);
  const records = [], excluded = [];
  for (const p of Object.values(places)) {
    if (!provs.has(p.province)) continue;
    if (p.eligibility === 'eligible' && !p.closed && p.name && p.phone && p.address) {
      records.push({ tab: tab(p.province), name: p.name, address: p.address, phone: p.phone, phone_list: GC.phones(p.phone) });
    } else if (p.eligibility === 'excluded') {
      excluded.push({ province: tab(p.province), name: p.name, phone: p.phone, address: p.address, reason: p.reason });
    }
  }
  const { keep, dropped } = GC.merge(records, local?.known);
  const rows = keep.map(r => ({ province: r.tab, name: r.name, phone: r.phone, address: r.address, ward: GC.wardsOf(r.address), source: 'Tiện ích Chrome' }))
    .filter(r => !sent.has(GC.sig(r)));
  const drops = dropped.map(r => ({ province: r.tab, name: r.name, phone: r.phone_list.join(' / '), address: r.address, reason: r.reason }))
    .concat(excluded).filter(r => !sent.has('d|' + GC.sig(r)));
  const tot = { added: push.added || 0, skipped: push.skipped || 0, wash: push.wash || 0, dropped: push.dropped || 0 };
  for (let i = 0; i < rows.length; i += 400) {
    const part = rows.slice(i, i + 400), out = await garaBridge('append', { rows: part });
    tot.added += out.added || 0; tot.skipped += out.skipped || 0; tot.wash += out.wash || 0;
    part.forEach(r => sent.add(GC.sig(r)));
    await gset({ [GK.sent]: [...sent], [GK.push]: { ...tot, at: Date.now() } });
  }
  for (let i = 0; i < drops.length; i += 800) {
    const part = drops.slice(i, i + 800), out = await garaBridge('dropped', { rows: part });
    tot.dropped += out.added || 0;
    part.forEach(r => sent.add('d|' + GC.sig(r)));
    await gset({ [GK.sent]: [...sent], [GK.push]: { ...tot, at: Date.now() } });
  }
  const s = await garaSummary(), st = (await gget(GK.status)) || {};
  const [h0, h1] = data.settings.run_hours;
  await garaBridge('status', { status: {
    'Trạng thái': final ? (st.state || 'stopped') : 'running', 'Thông báo': st.message || '',
    'Tỉnh đang chạy': cfg.provinces.map(c => data.provinces[c].name).join(', '),
    'Lượt tìm xong': s.queries.done, 'Lượt tìm tổng': s.queries.total,
    'Tỉ lệ tìm xong': s.queries.total ? (100 * s.queries.done / s.queries.total).toFixed(1) + '%' : '',
    'Gara đã đọc': s.details.done, 'Gara chờ đọc': s.details.pending,
    'Giờ chạy': String(h0).padStart(2, '0') + ':00–' + String(h1).padStart(2, '0') + ':00, T2–T6',
    'Nguồn chạy': 'Tiện ích Chrome', 'Cập nhật': new Date().toLocaleString('vi-VN'),
  } }).catch(e => console.warn('[gara] status:', e));
  return { sentRows: rows.length, sentDrops: drops.length, ...tot };
}

// ---------- Vòng chạy
async function garaStart(msg) {
  if (garaRun.active) throw Error('Cào gara đang chạy.');
  const data = await garaData();
  if (!(await garaLocal())?.url) throw Error('Chưa có kết nối Sheet gara (chạy gara-setup.py rồi tải lại tiện ích).');
  const code = String(msg.province || '');
  const p = data.provinces[code];
  if (!p) throw Error('Chọn một tỉnh/thành.');
  if (data.paused.includes(code)) throw Error(p.name + ' đang tạm dừng cào.');
  const keywords = (msg.keywords || []).filter(k => data.settings.keywords.includes(k));
  if (!keywords.length) throw Error('Chọn ít nhất một từ khoá.');
  if (!GC.inWindow(data.settings)) throw Error('Chỉ chạy 10:00–17:00, thứ 2–thứ 6.');
  const cfg = { provinces: [code], keywords, wards: !!msg.wards };
  // Giữ trạng thái các lượt tìm đã làm (chạy tiếp được); thêm lượt mới nếu đổi từ khoá/phường.
  const old = (await gget(GK.jobs)) || [];
  const byId = new Map(old.map(j => [j.id, j]));
  const jobs = GC.planQueries(code, p, keywords, cfg.wards).map(j => byId.get(j.id) || { ...j, state: 'pending', outcome: '', attempts: 0, nextAt: 0, error: '' });
  await gset({ [GK.cfg]: { ...cfg, desired: true, startedAt: Date.now() }, [GK.jobs]: jobs });
  garaLoop().catch(e => console.warn('[gara] loop:', e));
}

async function garaReset(msg) {
  if (garaRun.active) throw Error('Dừng trước khi làm lại.');
  const code = String(msg.province || '');
  const jobs = ((await gget(GK.jobs)) || []).filter(j => j.prov !== code);
  const targets = Object.fromEntries(Object.entries((await gget(GK.targets)) || {}).filter(([, t]) => t.prov !== code));
  await gset({ [GK.jobs]: jobs, [GK.targets]: targets });
  await garaSetStatus('idle', 'Đã xoá tiến độ tìm kiếm của tỉnh này (giữ dữ liệu gara đã đọc và danh sách đã gửi Sheet).');
}

async function garaStop() {
  garaRun.stop = true;
  const cfg = await gget(GK.cfg);
  if (cfg) await gset({ [GK.cfg]: { ...cfg, desired: false } });
  await chrome.alarms.clear(GARA_ALARM);
  // Ngắt lượt cuộn/đọc đang chạy trong tab Maps để dừng ngay.
  if (garaRun.tabId !== null) await chrome.tabs.update(garaRun.tabId, { url: 'about:blank' }).catch(() => {});
  if (!garaRun.active) await garaSetStatus('stopped', 'Đã dừng và giữ tiến độ. Bấm Bắt đầu để chạy tiếp.');
}

function garaRetry(item, message, maxAttempts) {
  item.attempts = (item.attempts || 0) + 1;
  item.state = item.attempts >= maxAttempts ? 'review' : 'pending';
  item.nextAt = Date.now() + Math.min(900, 15 * 2 ** Math.min(item.attempts - 1, 6)) * 1000;
  item.error = String(message).slice(0, 300);
}

async function garaLoop() {
  if (garaRun.active) return;
  garaRun.active = true; garaRun.stop = false;
  const data = await garaData(), S = data.settings;
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
  try { chrome.power.requestKeepAwake('system'); } catch { /* không bắt buộc */ }
  let sinceSync = 0, endState = null;
  try {
    await garaSetStatus('running', 'Khởi động cửa sổ Google Maps');
    while (!garaRun.stop) {
      if (!GC.inWindow(S)) {
        const at = GC.nextOpening(S);
        await chrome.alarms.create(GARA_ALARM, { when: at });
        endState = ['off_hours', 'Ngoài giờ chạy (10:00–17:00, T2–T6); tự chạy tiếp lúc ' + new Date(at).toLocaleString('vi-VN') + ' nếu Chrome đang mở.'];
        break;
      }
      if (!(await garaOnline())) { await garaSetStatus('waiting_network', 'Đang chờ mạng; giữ nguyên tiến độ'); await sleep(30000); continue; }
      const now = Date.now();
      const targets = (await gget(GK.targets)) || {};
      const due = Object.entries(targets).find(([, t]) => t.state === 'pending' && (t.nextAt || 0) <= now);
      if (due) {
        const [key, t] = due;
        await garaSetStatus('running', 'Đọc thông tin gara', { current: t.url });
        try {
          const r = await garaOpen(t.url, mapsDetail);
          const places = (await gget(GK.places)) || {};
          const [eligibility, reason] = GC.classify(r.name, r.category);
          const phone = GC.phoneText(r.phone), address = GC.clean(r.address);
          places[key] = { name: GC.clean(r.name), phone, address, category: GC.clean(r.category), closed: !!r.closed,
            eligibility, reason, province: GC.provinceMatch(address, data.provinces), url: t.url, at: Date.now() };
          const terminal = (phone && address) || eligibility === 'excluded' || r.closed;
          if (terminal) t.state = 'done';
          else { t.attempts = (t.attempts || 0) + 1; t.state = t.attempts >= 2 ? 'incomplete' : 'pending'; t.nextAt = Date.now() + 60000; t.error = 'Thiếu SĐT/địa chỉ sau khi tải trang'; }
          await gset({ [GK.places]: places });
          sinceSync++;
        } catch (e) {
          if (e instanceof NeedsHuman) throw e;
          if (garaRun.stop) break;
          if (await garaOnline()) garaRetry(t, e.message, S.max_attempts); else t.nextAt = Date.now() + 30000;
        }
        targets[key] = t;
        await gset({ [GK.targets]: targets });
        if (sinceSync >= 25) { sinceSync = 0; await garaSync().catch(e => garaSetStatus('running', 'Chưa đẩy được lên Sheet: ' + e.message)); }
        await sleep(S.request_pause_seconds * 1000);
        continue;
      }
      const jobs = (await gget(GK.jobs)) || [];
      const cfg = await gget(GK.cfg);
      const job = jobs.find(j => cfg?.provinces.includes(j.prov) && j.state === 'pending' && (j.nextAt || 0) <= now);
      if (job) {
        const done = jobs.filter(j => j.state === 'done').length;
        await garaSetStatus('running', `Tìm kiếm (${done + 1}/${jobs.length}): ${job.q}`, { current: job.q });
        try {
          const r = await garaOpen('https://www.google.com/maps/search/' + encodeURIComponent(job.q) + '?hl=vi', mapsCollect, [S.max_per_query]);
          const tg = (await gget(GK.targets)) || {}, places = (await gget(GK.places)) || {};
          for (const url of r.links) {
            const key = GC.placeKey(url);
            if (!tg[key] && !places[key]) tg[key] = { url, prov: job.prov, state: 'pending', attempts: 0, nextAt: 0 };
          }
          job.state = ['end_of_list', 'single_place', 'no_results'].includes(r.outcome) ? 'done' : 'review';
          job.outcome = r.outcome; job.found = r.links.length; job.error = '';
          await gset({ [GK.targets]: tg });
        } catch (e) {
          if (e instanceof NeedsHuman) throw e;
          if (garaRun.stop) break;
          if (await garaOnline()) garaRetry(job, e.message, S.max_attempts); else job.nextAt = Date.now() + 30000;
        }
        // "limit_reached/stalled" vẫn tính là đã tìm (ghi chú cần kiểm tra phủ), không lặp lại vô hạn.
        if (job.state === 'review' && job.outcome) job.state = 'done';
        await gset({ [GK.jobs]: jobs });
        await garaSync().catch(e => garaSetStatus('running', 'Chưa đẩy được lên Sheet: ' + e.message));
        sinceSync = 0;
        await sleep(S.request_pause_seconds * 1000);
        continue;
      }
      const waiting = jobs.some(j => j.state === 'pending') || Object.values(targets).some(t => t.state === 'pending');
      if (waiting) { await garaSetStatus('retry_wait', 'Đang chờ đến lượt thử lại các mục lỗi'); await sleep(10000); continue; }
      endState = ['finished', 'Đã xử lý hết kế hoạch tìm kiếm của tỉnh. Không khẳng định đã phủ 100% gara.'];
      const cfgNow = await gget(GK.cfg);
      await gset({ [GK.cfg]: { ...cfgNow, desired: false } });
      break;
    }
    if (!endState) endState = ['stopped', 'Đã dừng và giữ tiến độ. Bấm Bắt đầu để chạy tiếp.'];
  } catch (e) {
    if (e instanceof NeedsHuman) {
      endState = ['needs_verification', e.message];
      const cfg = await gget(GK.cfg);
      await gset({ [GK.cfg]: { ...cfg, desired: false } });
      if (garaRun.windowId !== null) await chrome.windows.update(garaRun.windowId, { focused: true }).catch(() => {});
    } else endState = ['error', 'Lỗi: ' + String(e?.message || e).slice(0, 300) + '. Tiến độ đã lưu được giữ.'];
  } finally {
    clearInterval(keepAlive);
    if (!run.active) try { chrome.power.releaseKeepAwake(); } catch { /* bỏ qua */ }
    garaRun.active = false;
    await gset({ [GK.status]: { state: endState[0], message: endState[1], at: Date.now() } });
    try {
      const out = await garaSync(true);
      if (out) await gset({ [GK.status]: { state: endState[0], message: endState[1] + ` Đã gửi Sheet: ${out.added} dòng mới, ${out.wash} rửa xe, ${out.skipped} trùng trên Sheet, ${out.dropped} bị loại.`, at: Date.now() } });
    } catch (e) {
      await gset({ [GK.status]: { state: endState[0], message: endState[1] + ' Chưa đẩy được lên Sheet: ' + e.message, at: Date.now() } });
    }
    if (endState[0] !== 'needs_verification' && garaRun.windowId !== null) {
      await chrome.windows.remove(garaRun.windowId).catch(() => {});
      garaRun.windowId = null; garaRun.tabId = null;
    }
    await garaPushState();
  }
}

chrome.windows.onRemoved.addListener(wid => {
  if (wid === garaRun.windowId) { garaRun.windowId = null; garaRun.tabId = null; if (garaRun.active) garaRun.stop = true; }
});
chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== GARA_ALARM) return;
  const cfg = await gget(GK.cfg);
  if (cfg?.desired && !garaRun.active) garaLoop().catch(e => console.warn('[gara] resume:', e));
});

// Tin nhắn từ app web (qua app-bridge.js → port bb-app).
async function garaHandle(msg, say) {
  try { return await garaHandleInner(msg, say); }
  catch (e) { say({ type: 'garaError', error: String(e?.message || e).slice(0, 400) }); }
}
async function garaHandleInner(msg, say) {
  if (msg.type === 'garaHello') return say(await garaState());
  if (msg.type === 'garaStart') { await garaStart(msg); return say(await garaState()); }
  if (msg.type === 'garaStop') { await garaStop(); return say(await garaState()); }
  if (msg.type === 'garaReset') { await garaReset(msg); return say(await garaState()); }
  if (msg.type === 'garaSync') {
    const out = await garaSync(!garaRun.active);
    await garaSetStatus((await gget(GK.status))?.state || 'idle', out ? `Đã đồng bộ: ${out.sentRows} dòng gửi lần này, tổng ${out.added} dòng mới trên Sheet.` : 'Chưa có cấu hình chạy.');
    return;
  }
}
