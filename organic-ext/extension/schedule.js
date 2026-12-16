// BonBon Organic 0.7 — hàm thuần lập lịch tự động, lọc bài 30 ngày, chia ngân sách và gom lỗi.
// UMD giống core.js: nạp qua importScripts trong background.js hoặc require trong Node test.
(function (root) {
  'use strict';

  function toDate(v) {
    return v instanceof Date ? new Date(v.getTime()) : new Date(v);
  }

  function isWorkday(date) {
    const d = toDate(date);
    if (Number.isNaN(d.getTime())) return false;
    const day = d.getDay();
    return day >= 1 && day <= 5;
  }

  function nextSlot(now, hours = [9, 12, 15]) {
    const base = toDate(now);
    const sorted = [...hours].map(Number).filter(h => Number.isFinite(h)).sort((a, b) => a - b);
    if (!sorted.length) throw Error('Danh sách giờ hẹn trống.');
    for (let offset = 0; offset < 14; offset++) {
      const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 0, 0, 0, 0);
      if (!isWorkday(day)) continue;
      for (const h of sorted) {
        const cand = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, 0, 0, 0);
        if (cand.getTime() > base.getTime()) return cand;
      }
    }
    throw Error('Không tìm được giờ hẹn kế tiếp.');
  }

  function isSlotFresh(firedAt, slotTime, graceMs = 600000) {
    const f = firedAt instanceof Date ? firedAt.getTime() : Number(firedAt);
    const s = slotTime instanceof Date ? slotTime.getTime() : Number(slotTime);
    if (!Number.isFinite(f) || !Number.isFinite(s)) return false;
    const diff = f - s;
    return diff >= -60000 && diff <= graceMs;
  }

  function beforeCutoff(now, cutoffHour = 17) {
    const d = toDate(now);
    if (Number.isNaN(d.getTime())) return false;
    return d.getHours() < cutoffHour;
  }

  function parseYmd(value) {
    if (typeof value !== 'string') return null;
    const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    const d = new Date(y, mo - 1, da, 0, 0, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function pickPosts(posts, days, now = new Date()) {
    const ref = toDate(now);
    const minDay = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - days, 0, 0, 0, 0).getTime();
    const maxDay = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + 1, 0, 0, 0, 0).getTime();
    const out = [], errors = [];
    for (const p of posts || []) {
      const d = parseYmd(p?.date);
      if (!d) {
        const rowLabel = p?.row != null ? 'Dòng ' + p.row : 'Dòng ?';
        const errText = p?.dateError
          ? (String(p.dateError).includes(rowLabel) ? String(p.dateError) : rowLabel + ': ' + p.dateError)
          : (rowLabel + ': thiếu hoặc sai ngày đăng.');
        errors.push({ row: p?.row, id: p?.id, label: p?.label || '', error: errText });
        continue;
      }
      const t = d.getTime();
      if (t >= minDay && t <= maxDay) out.push(p);
    }
    const note = 'Lọc theo ngày đăng trong ' + days + ' ngày gần nhất: ' + out.length + ' bài' +
      (errors.length ? ', ' + errors.length + ' bài lỗi ngày' : '') + '.';
    return { posts: out, errors, note };
  }

  function pickAll(posts) {
    const seen = new Set(), out = [];
    for (const p of posts || []) {
      if (!p || p.id == null || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }

  function splitBudget(total, n) {
    const count = Math.max(0, Math.floor(Number(n) || 0));
    if (count === 0) return [];
    if (total === null || total === undefined || total === Infinity) {
      return Array(count).fill(Infinity);
    }
    const t = Math.max(0, Math.floor(Number(total) || 0));
    const base = Math.floor(t / count);
    const rem = t % count;
    return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
  }

  function diffPost(prev, keys, count) {
    const uniq = [...new Set(Array.isArray(keys) ? keys : [])];
    if (!prev || typeof prev !== 'object') {
      return { newKeys: uniq, unchanged: false };
    }
    const oldSet = new Set(Array.isArray(prev.keys) ? prev.keys : []);
    const newKeys = uniq.filter(k => !oldSet.has(k));
    const unchanged = prev.count === count && newKeys.length === 0;
    return { newKeys, unchanged };
  }

  function filterPeople(people, opts = {}) {
    const ex = opts?.excluded instanceof Set ? opts.excluded : new Set(opts?.excluded || []);
    const kn = opts?.known instanceof Set ? opts.known : new Set(opts?.known || []);
    const out = [];
    let skippedExcluded = 0, skippedKnown = 0;
    for (const p of people || []) {
      const k = p?.author_key;
      if (k && ex.has(k)) { skippedExcluded++; continue; }
      if (k && kn.has(k) && p.existing !== true) { skippedKnown++; continue; }
      out.push(p);
    }
    return { people: out, skippedExcluded, skippedKnown };
  }

  function fullPending(order, done) {
    const d = done instanceof Set ? done : new Set(done || []);
    return (Array.isArray(order) ? order : []).filter(id => !d.has(id));
  }

  function pushError(errors, kind, item, max = 200) {
    if (!errors || typeof errors !== 'object') return errors;
    if (!errors.counts || typeof errors.counts !== 'object') errors.counts = {};
    if (!Array.isArray(errors[kind])) errors[kind] = [];
    errors.counts[kind] = (errors.counts[kind] || 0) + 1;
    if (errors[kind].length < max) errors[kind].push(item);
    return errors;
  }

  function doneKeys(people) {
    const seen = new Set();
    for (const p of Array.isArray(people) ? people : []) {
      const k = p?.author_key;
      if (!k) continue;
      if (p.scanned === true || (Array.isArray(p.phones) && p.phones.length > 0)) {
        seen.add(k);
      }
    }
    return [...seen];
  }

  function mergeSeen(prev, keys, count, at = Date.now()) {
    const set = new Set();
    if (prev && Array.isArray(prev.keys)) {
      for (const k of prev.keys) if (k) set.add(k);
    }
    for (const k of Array.isArray(keys) ? keys : []) {
      if (k) set.add(k);
    }
    return { count, keys: [...set], at };
  }

  function fullFinished(order, done) {
    return fullPending(order, done).length === 0;
  }

  function dropFailedRecord(rows, summary, postId) {
    const list = Array.isArray(rows) ? rows : [];
    const out = [];
    let droppedRows = 0;
    for (const r of list) {
      if (r && r.id === postId && r.ok === false) {
        droppedRows++;
      } else {
        out.push(r);
      }
    }
    if (droppedRows > 0 && summary && typeof summary === 'object') {
      summary.failed = Math.max(0, (Number(summary.failed) || 0) - droppedRows);
      if (summary.errors && Array.isArray(summary.errors.posts)) {
        const before = summary.errors.posts.length;
        summary.errors.posts = summary.errors.posts.filter(e => !e || e.id !== postId);
        const removedErrors = before - summary.errors.posts.length;
        if (summary.errors.counts && typeof summary.errors.counts === 'object') {
          summary.errors.counts.posts = Math.max(0, (Number(summary.errors.counts.posts) || 0) - removedErrors);
        }
      }
    }
    return out;
  }

  function isAnon(name) {
    return typeof name === 'string' && name.trim().toLowerCase().startsWith('ẩn danh');
  }

  function failCount(entry) {
    if (typeof entry === 'number') return Number.isFinite(entry) && entry > 0 ? entry : 0;
    if (entry && typeof entry === 'object') {
      const n = Number(entry.n);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    return 0;
  }

  function bumpFails(fails, key, now = Date.now()) {
    const out = fails && typeof fails === 'object' ? { ...fails } : {};
    if (key) {
      const ts = now instanceof Date ? now.getTime() : Number(now);
      out[key] = { n: failCount(out[key]) + 1, at: Number.isFinite(ts) ? ts : Date.now() };
    }
    return out;
  }

  function clearFail(fails, key) {
    const out = fails && typeof fails === 'object' ? { ...fails } : {};
    if (key) delete out[key];
    return out;
  }

  function pruneFails(fails, now = Date.now(), maxAgeMs = 7 * 86400000) {
    const out = {};
    if (!fails || typeof fails !== 'object') return out;
    const ts = now instanceof Date ? now.getTime() : Number(now);
    const ref = Number.isFinite(ts) ? ts : Date.now();
    const limit = Number.isFinite(Number(maxAgeMs)) ? Number(maxAgeMs) : 7 * 86400000;
    for (const [k, entry] of Object.entries(fails)) {
      if (!k || !entry || typeof entry !== 'object') continue;
      const at = entry.at;
      if (typeof at !== 'number' || !Number.isFinite(at)) continue;
      if (ref - at > limit) continue;
      const n = failCount(entry);
      if (n <= 0) continue;
      out[k] = { n, at };
    }
    return out;
  }

  function toKeySet(v) {
    return v instanceof Set ? v : new Set(Array.isArray(v) ? v : (v || []));
  }

  function applyKnown(people, opts = {}) {
    const keys = toKeySet(opts?.keys);
    const pending = toKeySet(opts?.pending);
    const scannedAnywhere = toKeySet(opts?.scannedAnywhere);
    const seenKeys = toKeySet(opts?.seenKeys);
    const out = [];
    for (const p of Array.isArray(people) ? people : []) {
      const copy = p && typeof p === 'object' ? { ...p } : p;
      const k = copy?.author_key;
      if (k) {
        if (keys.has(k)) {
          // Giữ nguyên để filterPeople loại.
        } else if (scannedAnywhere.has(k)) {
          copy.noScan = true;
          copy.skipped_scan = true;
        } else if (pending.has(k) && !seenKeys.has(k)) {
          copy.existing = true;
        }
      }
      out.push(copy);
    }
    return out;
  }

  function finishedKeys(people, opts = {}, failLimitArg) {
    const fails = opts && typeof opts.fails === 'object' && opts.fails ? opts.fails : {};
    const limit = Number.isFinite(opts?.failLimit)
      ? opts.failLimit
      : (Number.isFinite(failLimitArg) ? failLimitArg : 2);
    const seen = new Set();
    for (const p of Array.isArray(people) ? people : []) {
      const k = p?.author_key;
      if (!k) continue;
      if (
        p.scanned === true ||
        (Array.isArray(p.phones) && p.phones.length > 0) ||
        !!p.noScan ||
        p.locked === true ||
        isAnon(p.name) ||
        failCount(fails[k]) >= limit
      ) {
        seen.add(k);
      }
    }
    return [...seen];
  }

  const HIDDEN_WARN_MS = 60000;

  function isHiddenIncomplete(result, warnMs = HIDDEN_WARN_MS) {
    const ms = Number(result && typeof result === 'object' ? result.hiddenMs : result);
    return Number.isFinite(ms) && ms > warnMs;
  }

  function hiddenWarningText(hiddenMs, warnMs = HIDDEN_WARN_MS) {
    const ms = Number(hiddenMs && typeof hiddenMs === 'object' ? hiddenMs.hiddenMs : hiddenMs);
    if (!Number.isFinite(ms) || ms <= warnMs) return '';
    const sec = Math.round(ms / 1000);
    return 'cửa sổ từng bị ẩn ' + sec + ' giây; dữ liệu có thể thiếu';
  }

  function shouldSaveSeen(result, warnMs = HIDDEN_WARN_MS) {
    return !isHiddenIncomplete(result, warnMs);
  }

  const CLASSIFIED_TTL_MS = 30 * 86400000;

  function pruneClassified(map, now = Date.now(), ttlMs = CLASSIFIED_TTL_MS) {
    const out = {};
    if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
    const rawTs = now == null ? Date.now() : (now instanceof Date ? now.getTime() : Number(now));
    const ref = Number.isFinite(rawTs) ? rawTs : Date.now();
    const rawTtl = ttlMs == null ? CLASSIFIED_TTL_MS : Number(ttlMs);
    const limit = Number.isFinite(rawTtl) && rawTtl >= 0 ? rawTtl : CLASSIFIED_TTL_MS;
    for (const [k, at] of Object.entries(map)) {
      const key = typeof k === 'string' ? k.trim() : '';
      if (!key) continue;
      if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) continue;
      if (ref - at > limit) continue;
      out[key] = at;
    }
    return out;
  }

  function classifiedKeys(map, now = Date.now(), ttlMs = CLASSIFIED_TTL_MS) {
    return new Set(Object.keys(pruneClassified(map, now, ttlMs)));
  }

  function pickReclassify(list, opts = {}) {
    const rawCap = opts?.cap === undefined ? 15 : Number(opts.cap);
    const cap = rawCap === Infinity ? Infinity : (Number.isFinite(rawCap) ? Math.max(0, Math.floor(rawCap)) : 0);
    const rawLeft = opts?.left === undefined || opts?.left === null ? Infinity : Number(opts.left);
    const left = rawLeft === Infinity ? Infinity : (Number.isFinite(rawLeft) ? Math.max(0, Math.floor(rawLeft)) : 0);
    const limit = Math.min(cap, left);
    if (limit <= 0) return [];

    const doneSet = toKeySet(opts?.done);
    const fails = opts?.fails;
    const failLimit = Number.isFinite(opts?.failLimit) ? opts.failLimit : 2;
    const getFail = key => {
      if (!fails) return 0;
      const entry = fails instanceof Map ? fails.get(key) : fails[key];
      return failCount(entry);
    };

    const seen = new Set();
    const out = [];
    for (const p of Array.isArray(list) ? list : []) {
      if (!p || typeof p !== 'object') continue;
      const key = typeof p.author_key === 'string' ? p.author_key.trim() : '';
      const url = typeof p.profile_url === 'string' ? p.profile_url.trim() : '';
      if (!key || !url) continue;
      if (seen.has(key) || doneSet.has(key) || getFail(key) >= failLimit) continue;
      seen.add(key);
      out.push(p);
      if (out.length >= limit) break;
    }
    return out;
  }

  function reclassifyPayload(p, x) {
    const locked = !!x?.locked;
    return {
      profile_url: String(p?.profile_url || ''),
      author_key: String(p?.author_key || ''),
      postId: p?.postId || '',
      gara_label: locked ? '' : String(x?.label || ''),
      gara_reason: locked ? '' : String(x?.reason || ''),
      gara_name: locked ? '' : String(x?.gara_name || ''),
      address: locked ? '' : String(x?.address || ''),
      locked,
      scanned: true,
    };
  }

  const api = {
    HIDDEN_WARN_MS,
    isWorkday,
    nextSlot,
    isSlotFresh,
    beforeCutoff,
    pickPosts,
    pickAll,
    splitBudget,
    diffPost,
    filterPeople,
    fullPending,
    pushError,
    doneKeys,
    mergeSeen,
    fullFinished,
    dropFailedRecord,
    isAnon,
    failCount,
    bumpFails,
    clearFail,
    pruneFails,
    applyKnown,
    finishedKeys,
    isHiddenIncomplete,
    hiddenWarningText,
    shouldSaveSeen,
    pruneClassified,
    classifiedKeys,
    pickReclassify,
    reclassifyPayload,
  };
  root.BBOrganicSchedule = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
