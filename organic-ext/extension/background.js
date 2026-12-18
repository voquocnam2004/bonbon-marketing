'use strict';
importScripts('core.js', 'schedule.js', 'gara-core.js', 'gara.js');

const C = globalThis.BBOrganicCore;
const S = globalThis.BBOrganicSchedule;
const actions = new Set(['listPosts', 'preview', 'import', 'jobStatus', 'missingPhones', 'knownAuthors', 'needClassify', 'classify']);
const READ_ONLY_BRIDGE_ACTIONS = new Set(['listPosts', 'preview', 'jobStatus', 'missingPhones', 'knownAuthors', 'needClassify']);
const BRIDGE_RETRY_DELAYS = [4000, 8000, 16000];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ready = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const APP_ORIGINS = ['https://hoaquason-su.web.app', 'https://hoaquason-su.firebaseapp.com', 'https://bonbon-marketing-651e0.web.app', 'https://bonbon-marketing-651e0.firebaseapp.com'];
const FB_HOSTS = ['www.facebook.com', 'facebook.com', 'm.facebook.com', 'web.facebook.com'];
const AUTO_ALARM = 'bb-auto';
const AUTO_GRACE_MS = 600000;
const MIN_BRIDGE_VERSION = '0.5';
const PROFILE_MAX_PER_RUN = 30;
const RECLASSIFY_RECENT_CAP = 15;
const RECLASSIFY_FULL_CAP = 20;
const RECLASSIFY_FULL_MAX_ROUNDS = 3;
const ports = new Set();

function cmpVer(a, b) {
  const pa = String(a || '').trim().split('.').map(n => parseInt(n, 10));
  const pb = String(b || '').trim().split('.').map(n => parseInt(n, 10));
  if (!pa.length || pa.some(n => Number.isNaN(n))) return -1;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function isOptions(sender) {
  return sender.url === chrome.runtime.getURL('options.html');
}

function broadcast(msg) {
  for (const p of ports) {
    try {
      p.postMessage(msg);
    } catch (_err) {
      // Port đã ngắt kết nối khi gửi tin; xóa khỏi danh sách đang mở.
      ports.delete(p);
    }
  }
}

// ---------- Kết nối Apps Script (dùng chung cho bảng thủ công và chạy tự động)
async function bridge(action, input = {}) {
  if (!actions.has(action)) throw Error('Hành động chưa hỗ trợ.');
  const { endpoint, token } = await chrome.storage.local.get(['endpoint', 'token']);
  if (!endpoint || !token) throw Error('Chưa nối Sheet. Mở trang Kết nối Sheet của tiện ích trước.');
  const payload = {};
  for (const key of ['postId', 'postUrl', 'ownerUrl', 'people', 'requestId', 'jobIds', 'skipAnywhere', 'limit']) {
    if (Object.hasOwn(input, key)) payload[key] = input[key];
  }
  const canRetry = READ_ONLY_BRIDGE_ACTIONS.has(action) ||
    (action === 'import' && typeof payload.requestId === 'string' && payload.requestId.length > 0);
  const body = JSON.stringify({ ...payload, action, authToken: token });
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body,
      signal: AbortSignal.timeout(90000),
    });
    let result;
    try {
      result = await response.json();
    } catch (_err) {
      throw Error('Sheet chưa trả JSON. Kiểm tra URL /exec và quyền triển khai.');
    }
    if (result.ok) return result;
    const errMsg = String(result.error || 'Sheet từ chối yêu cầu.').slice(0, 350);
    const isBusy = errMsg.includes('đang bận') || errMsg.includes('Kết nối đang bận');
    if (canRetry && isBusy && attempt < BRIDGE_RETRY_DELAYS.length) {
      await sleep(BRIDGE_RETRY_DELAYS[attempt]);
      continue;
    }
    throw Error(errMsg);
  }
}

// ---------- Trạng thái tiện ích & lịch tự động (chrome.alarms)
const run = { active: false, stop: false, stopReason: '', windowId: null, tabId: null };

async function scheduleNextAuto(from = new Date()) {
  const slot = S.nextSlot(from);
  const when = slot.getTime();
  await chrome.storage.local.set({ bbAutoSlot: when });
  await chrome.alarms.create(AUTO_ALARM, { when });
  return when;
}

async function ensureAutoAlarm() {
  const { bbAuto, bbAutoSlot } = await chrome.storage.local.get(['bbAuto', 'bbAutoSlot']);
  if (!bbAuto?.enabled) {
    await chrome.alarms.clear(AUTO_ALARM);
    await chrome.storage.local.remove('bbAutoSlot');
    return null;
  }
  const existing = await chrome.alarms.get(AUTO_ALARM);
  const now = Date.now();
  if (typeof bbAutoSlot === 'number' && bbAutoSlot > now - AUTO_GRACE_MS) {
    if (existing) return existing.scheduledTime;
    if (bbAutoSlot >= now) {
      await chrome.alarms.create(AUTO_ALARM, { when: bbAutoSlot });
      return bbAutoSlot;
    }
    // Giờ hẹn đã qua mà không còn alarm: luôn đặt lượt kế để không mất lịch.
    // onAlarm tự đặt lượt kế trước khi chạy nên bbAutoSlot của nó luôn ở tương lai, không đụng nhánh này.
    if (!run.active) {
      await chrome.storage.local.set({
        bbLastAuto: {
          at: now,
          slotAt: bbAutoSlot,
          ok: false,
          skipped: true,
          reason: 'Bỏ lượt ' + new Date(bbAutoSlot).toLocaleString('vi-VN') + ' (tiện ích tải lại sau giờ hẹn).',
        },
      });
    }
    return scheduleNextAuto(new Date(Math.max(now, bbAutoSlot + 1000)));
  }
  if (typeof bbAutoSlot === 'number' && bbAutoSlot <= now - AUTO_GRACE_MS) {
    await chrome.storage.local.set({
      bbLastAuto: {
        at: now,
        slotAt: bbAutoSlot,
        ok: false,
        skipped: true,
        reason: 'Bỏ lượt: Chrome không mở đúng giờ hẹn (không chạy bù).',
      },
    });
  }
  return scheduleNextAuto(new Date(now));
}

async function setAutoEnabled(enabled) {
  const on = !!enabled;
  await chrome.storage.local.set({ bbAuto: { enabled: on } });
  if (on) {
    await scheduleNextAuto(new Date());
  } else {
    await chrome.alarms.clear(AUTO_ALARM);
    await chrome.storage.local.remove('bbAutoSlot');
  }
}

async function buildState(type = 'state') {
  let st = await chrome.storage.local.get(['endpoint', 'bbAuto', 'bbLastAuto', 'bbFull', 'bbLast']);
  const enabled = !!st.bbAuto?.enabled;
  let next = null;
  if (enabled) {
    const alarm = await chrome.alarms.get(AUTO_ALARM);
    if (alarm) {
      next = alarm.scheduledTime;
    } else {
      next = await ensureAutoAlarm();
      st = await chrome.storage.local.get(['endpoint', 'bbAuto', 'bbLastAuto', 'bbFull', 'bbLast']);
    }
  }
  const f = st.bbFull;
  const full = f && Array.isArray(f.order) && f.order.length
    ? { exists: true, total: f.order.length, done: (f.done || []).length, startedAt: f.startedAt || null }
    : null;
  return {
    type,
    version: chrome.runtime.getManifest().version,
    busy: run.active,
    configured: !!st.endpoint,
    auto: {
      enabled,
      next,
      lastAuto: st.bbLastAuto || null,
    },
    full,
    last: st.bbLast || null,
  };
}

async function pushState() {
  broadcast(await buildState('state'));
}

function isCollectorTabUrl(url) {
  if (!url) return false;
  if (url === 'about:blank') return true;
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === 'facebook.com' || h.endsWith('.facebook.com');
  } catch (_err) {
    // URL không phân tích được; coi như không phải tab thu thập.
    return false;
  }
}

let recoveryPromise = null;
function recoverInterruptedRun() {
  if (recoveryPromise) return recoveryPromise;
  recoveryPromise = (async () => {
    await ready;
    if (run.active) return;
    const { bbRunning } = await chrome.storage.local.get('bbRunning');
    if (!bbRunning || run.active) return;
    const { bbSessionAlive } = await chrome.storage.session.get('bbSessionAlive');
    if (bbSessionAlive && typeof bbRunning.windowId === 'number') {
      try {
        const win = await chrome.windows.get(bbRunning.windowId, { populate: true });
        const tabs = Array.isArray(win?.tabs) ? win.tabs : [];
        const tab = tabs.length === 1 ? tabs[0] : null;
        const okUrl = tab &&
          isCollectorTabUrl(tab.url || tab.pendingUrl) &&
          (!tab.pendingUrl || isCollectorTabUrl(tab.pendingUrl));
        if (okUrl) {
          await chrome.windows.remove(bbRunning.windowId);
        }
      } catch (e) {
        console.warn('[bb] recover close old collector window:', e);
      }
    }
    const { bbRunning: current } = await chrome.storage.local.get('bbRunning');
    if (!current || current.startedAt !== bbRunning.startedAt || run.active) return;
    await chrome.storage.local.remove('bbRunning');
    if (bbRunning.trigger === 'auto') {
      await chrome.storage.local.set({
        bbLastAuto: {
          at: Date.now(),
          startedAt: bbRunning.startedAt || null,
          trigger: bbRunning.trigger,
          mode: bbRunning.mode || null,
          ok: false,
          reason: 'Lượt trước bị ngắt (Chrome/tiện ích khởi động lại).',
        },
      });
    }
    await pushState();
  })().catch(e => {
    console.warn('[bb] recoverInterruptedRun:', e);
  }).finally(() => {
    recoveryPromise = null;
  });
  return recoveryPromise;
}

ready
  .then(() => recoverInterruptedRun())
  .catch(e => console.warn('[bb] startup recovery:', e));

// ---------- Mở bảng thủ công & tin nhắn nội bộ (options / content.js)
chrome.action.onClicked.addListener(async tab => {
  try {
    const u = new URL(tab.url || '');
    if (!FB_HOSTS.includes(u.hostname)) throw Error('Mở một bài Facebook trước khi bấm tiện ích.');
    await ready;
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['core.js', 'content.js'] });
    await chrome.action.setBadgeText({ text: '' });
  } catch (e) {
    await chrome.action.setBadgeText({ text: '!' });
    await chrome.action.setTitle({ title: String(e.message).slice(0, 160) });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    await ready;
    if (sender.id !== chrome.runtime.id) throw Error('Nguồn yêu cầu không hợp lệ.');
    if (message.type === 'OPTIONS') {
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    }
    if (message.type === 'GET_CONFIG') {
      if (!isOptions(sender)) throw Error('Không có quyền đọc mã kết nối.');
      return { ok: true, ...await chrome.storage.local.get(['endpoint', 'token']) };
    }
    if (message.type === 'SAVE_CONFIG') {
      if (!isOptions(sender)) throw Error('Không có quyền đổi kết nối.');
      const u = new URL(message.endpoint);
      if (u.protocol !== 'https:' || u.hostname !== 'script.google.com' || u.search || u.hash || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname) || u.username || u.password) {
        throw Error('URL kết nối chưa hợp lệ.');
      }
      if (typeof message.token !== 'string' || message.token.length < 32) {
        throw Error('Mã kết nối cần ít nhất 32 ký tự.');
      }
      await chrome.storage.local.set({ endpoint: message.endpoint, token: message.token });
      await pushState();
      return { ok: true };
    }
    if (message.type !== 'BRIDGE') throw Error('Hành động chưa hỗ trợ.');
    return bridge(message.action, message.data || {});
  })().then(sendResponse).catch(error => sendResponse({
    ok: false,
    error: error.name === 'TimeoutError'
      ? 'Hết thời gian chờ. Nếu vừa gửi, xem trước lại trước khi gửi lần nữa.'
      : String(error.message || 'Chưa hoàn tất').slice(0, 500),
  }));
  return true;
});

// ---------- Thu thập tự động & quét trang cá nhân

chrome.windows.onRemoved.addListener(wid => {
  if (run.active && run.windowId === wid) {
    run.windowId = null;
    run.stop = true;
    run.stopReason = 'Cửa sổ thu thập đã bị đóng';
  }
});

async function sha256(value) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(b)].map(n => n.toString(16).padStart(2, '0')).join('');
}

function createEmptySummary(mode, trigger, startedAt = Date.now()) {
  return {
    mode,
    trigger,
    posts: 0,
    ok: 0,
    failed: 0,
    skipped: 0,
    people: 0,
    requested: 0,
    existing: 0,
    manual: 0,
    seedingSkipped: 0,
    knownSkipped: 0,
    profiles: 0,
    locked: 0,
    gara: 0,
    reclassified: 0,
    reclassifyScanned: 0,
    reclassifyNoKey: 0,
    jobIds: [],
    stopped: false,
    stoppedReason: '',
    errors: {
      posts: [],
      profiles: [],
      missingPhones: [],
      counts: { posts: 0, profiles: 0, missingPhones: 0 },
    },
    startedAt,
    finishedAt: null,
  };
}

function normalizeSummary(saved, mode, trigger, startedAt) {
  const base = createEmptySummary(mode, trigger, startedAt || Date.now());
  if (!saved || typeof saved !== 'object') return base;
  const merged = { ...base, ...saved, mode, trigger };
  const err = saved.errors && typeof saved.errors === 'object' ? saved.errors : {};
  merged.errors = {
    posts: Array.isArray(err.posts) ? [...err.posts] : [],
    profiles: Array.isArray(err.profiles) ? [...err.profiles] : [],
    missingPhones: Array.isArray(err.missingPhones) ? [...err.missingPhones] : [],
    counts: {
      posts: Number(err.counts?.posts) || 0,
      profiles: Number(err.counts?.profiles) || 0,
      missingPhones: Number(err.counts?.missingPhones) || 0,
    },
  };
  merged.reclassified = Number(merged.reclassified) || 0;
  merged.reclassifyScanned = Number(merged.reclassifyScanned) || 0;
  merged.reclassifyNoKey = Number(merged.reclassifyNoKey) || 0;
  merged.jobIds = Array.isArray(saved.jobIds) ? [...saved.jobIds] : [];
  merged.stopped = false;
  merged.stoppedReason = '';
  merged.finishedAt = null;
  return merged;
}

function waitLoaded(tabId, timeout = 45000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(fn);
      reject(Error('Trang tải quá lâu.'));
    }, timeout);
    function fn(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(fn);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(fn);
  });
}

async function collectPost(tabId, post) {
  await chrome.tabs.update(tabId, { url: post.url, active: true });
  await waitLoaded(tabId);
  await sleep(3500);
  await chrome.scripting.executeScript({ target: { tabId }, files: ['core.js', 'auto.js'] });
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: o => globalThis.BBOrganicAuto.run(o),
    args: [{ ownerUrl: post.ownerUrl || '', maxMs: 120000 }],
  });
  return res?.result || { ok: false, error: 'Không nhận được kết quả từ tab.' };
}

async function recordProfileError(errors, row, post, person, errMsg, failsState) {
  const msg = String(errMsg || 'Không đọc được trang cá nhân.').slice(0, 300);
  const name = person?.name || '—';
  S.pushError(errors, 'profiles', {
    post: post?.label || '',
    postId: post?.id || person?.postId || '',
    name,
    profile_url: person?.profile_url || '',
    error: msg,
  });
  if (row) {
    if (!Array.isArray(row.profileErrors)) row.profileErrors = [];
    if (row.profileErrors.length < 10) row.profileErrors.push(name);
    row.profileErrorCount = (row.profileErrorCount || 0) + 1;
  }
  if (failsState && person?.author_key) {
    failsState.map = S.bumpFails(failsState.map, person.author_key);
    await chrome.storage.local.set({ bbFails: failsState.map }).catch(e => {
      console.warn('[bb] save bbFails:', e);
    });
  }
}

async function clearProfileFail(failsState, authorKey) {
  if (failsState && authorKey && Object.hasOwn(failsState.map, authorKey)) {
    failsState.map = S.clearFail(failsState.map, authorKey);
    await chrome.storage.local.set({ bbFails: failsState.map }).catch(e => {
      console.warn('[bb] clear bbFails:', e);
    });
  }
}

async function scanProfile(tabId, profileUrl) {
  await chrome.tabs.update(tabId, { url: profileUrl, active: true });
  await waitLoaded(tabId);
  await sleep(2500);
  await chrome.scripting.executeScript({ target: { tabId }, files: ['core.js', 'filters.js', 'profile.js'] });
  const [r] = await chrome.scripting.executeScript({
    target: { tabId },
    func: o => globalThis.BBOrganicProfile.run(o),
    args: [{ maxPosts: 5 }],
  });
  return r?.result;
}

// Quét trang cá nhân (Giới thiệu + 5 bài gần nhất); nghỉ 8–20 giây giữa hai trang.
async function enrichPeople(tabId, people, budget, totalDoneBefore, post, errors, row, failsState) {
  const rank = p => (p.existing ? 0 : (p.phones?.length ? 2 : 1));
  const queue = people
    .filter(p => !p.noScan && !S.isAnon(p.name) && (!p.phones?.length || !p.gara_name))
    .sort((a, b) => rank(a) - rank(b));
  for (const p of queue) {
    if (run.stop || budget.left <= 0) break;
    if (budget.left !== Infinity) budget.left--;
    const progressMsg = budget.left === Infinity
      ? 'Đang xem trang cá nhân: ' + p.name + ' (đã xem ' + (totalDoneBefore + budget.done + 1) + ')'
      : 'Đang xem trang cá nhân: ' + p.name + ' (còn ' + budget.left + ' lượt)';
    broadcast({ type: 'progress', phase: 'profile', msg: progressMsg });
    try {
      const x = await scanProfile(tabId, p.profile_url);
      if (!x?.ok) {
        await recordProfileError(errors, row, post, p, x?.error || 'Không nhận được kết quả từ trang cá nhân.', failsState);
      } else {
        budget.done++;
        p.scanned = true;
        await clearProfileFail(failsState, p?.author_key);
        if (x.locked) {
          p.locked = true;
          budget.locked++;
        } else {
          if (x.gara_name && !p.gara_name) p.gara_name = x.gara_name;
          if (x.address && !p.address) p.address = x.address;
          if (x.phones?.length) {
            p.profile_phones = x.phones;
            p.phones = [...new Set([...(p.phones || []), ...x.phones])];
          }
          p.gara_label = x.label;
          p.gara_reason = x.reason;
          if (x.label === 'Gara') budget.gara++;
        }
      }
    } catch (e) {
      await recordProfileError(errors, row, post, p, e?.message || e, failsState);
    }
    if (run.stop) break;
    await sleep(8000 + Math.floor(Math.random() * 12000));
  }
}

// Phân loại lại các dòng cũ chưa có nhãn gara (cột Y) từ bridge('needClassify') -> bridge('classify').
async function reclassifyPeople({ ensureTab, mode, trigger, leftBudget, summary, failsState, doneKeys, bridgeVersion }) {
  const isFull = mode === 'full';
  const cap = isFull ? RECLASSIFY_FULL_CAP : RECLASSIFY_RECENT_CAP;
  const maxRounds = isFull ? RECLASSIFY_FULL_MAX_ROUNDS : 1;
  let left = isFull ? Infinity : Math.max(0, Number(leftBudget) || 0);
  if (left <= 0) return;

  const now0 = Date.now();
  const { bbClassified } = await chrome.storage.local.get('bbClassified');
  const classifiedMap = S.pruneClassified(bbClassified, now0);
  if (bbClassified != null && (typeof bbClassified !== 'object' || Array.isArray(bbClassified) || Object.keys(bbClassified).length !== Object.keys(classifiedMap).length)) {
    await chrome.storage.local.set({ bbClassified: classifiedMap }).catch(e => {
      console.warn('[bb] save pruned bbClassified:', e);
    });
  }
  const done = new Set(doneKeys || []);
  for (const k of S.classifiedKeys(classifiedMap, now0)) done.add(k);

  for (let round = 0; round < maxRounds; round++) {
    if (run.stop) break;
    if (trigger === 'auto' && !S.beforeCutoff(new Date())) {
      summary.stopped = true;
      summary.stoppedReason = 'Qua 17:00';
      break;
    }

    let resp;
    try {
      broadcast({ type: 'progress', phase: 'reclassify', msg: 'Đang kiểm tra danh sách cần phân loại lại…' });
      resp = await bridge('needClassify', {});
    } catch (e) {
      if (cmpVer(bridgeVersion, '0.6') < 0) {
        console.warn('[bb] needClassify skipped (bridge < 0.6):', e);
        return;
      }
      S.pushError(summary.errors, 'profiles', {
        post: 'Phân loại lại',
        postId: '',
        name: '—',
        profile_url: '',
        error: String(e?.message || e).slice(0, 300),
      });
      return;
    }

    const noKey = Math.max(0, Number(resp?.noKey) || 0);
    if (round === 0 || noKey > summary.reclassifyNoKey) {
      summary.reclassifyNoKey = noKey;
    }

    const rawList = Array.isArray(resp?.people) ? resp.people : [];
    const picked = S.pickReclassify(rawList, { left, cap, done, fails: failsState.map });
    if (!picked.length) break;

    const tabId = await ensureTab();
    const batch = [];
    for (let i = 0; i < picked.length; i++) {
      if (run.stop || left <= 0) break;
      if (trigger === 'auto' && !S.beforeCutoff(new Date())) {
        summary.stopped = true;
        summary.stoppedReason = 'Qua 17:00';
        break;
      }
      const p = picked[i];
      if (left !== Infinity) left--;
      broadcast({
        type: 'progress',
        phase: 'reclassify',
        msg: 'Đang phân loại lại: ' + (p.name || p.author_key) + ' (' + (i + 1) + '/' + picked.length + ')',
      });
      const postRef = { id: p.postId || '', label: 'Phân loại lại' };
      try {
        const x = await scanProfile(tabId, p.profile_url);
        if (!x?.ok) {
          await recordProfileError(summary.errors, null, postRef, p, x?.error || 'Không nhận được kết quả từ trang cá nhân.', failsState);
        } else {
          done.add(p.author_key);
          summary.reclassifyScanned++;
          await clearProfileFail(failsState, p.author_key);
          batch.push(S.reclassifyPayload(p, x));
        }
      } catch (e) {
        await recordProfileError(summary.errors, null, postRef, p, e?.message || e, failsState);
      }
      if (run.stop) break;
      await sleep(8000 + Math.floor(Math.random() * 12000));
    }

    if (batch.length) {
      try {
        broadcast({ type: 'progress', phase: 'reclassify', msg: 'Đang lưu phân loại ' + batch.length + ' người vào Sheet…' });
        const saved = await bridge('classify', { people: batch });
        summary.reclassified += Math.max(0, Number(saved?.updated) || 0);
        const savedAt = Date.now();
        for (const item of batch) {
          if (item?.author_key) classifiedMap[item.author_key] = savedAt;
        }
        await chrome.storage.local.set({ bbClassified: classifiedMap }).catch(e => {
          console.warn('[bb] save bbClassified:', e);
        });
      } catch (e) {
        S.pushError(summary.errors, 'profiles', {
          post: 'Phân loại lại',
          postId: '',
          name: '—',
          profile_url: '',
          error: String(e?.message || e).slice(0, 300),
        });
        break;
      }
    } else {
      break;
    }

    if (run.stop || left <= 0) break;
    const total = Number(resp?.total);
    if (Number.isFinite(total) && total <= picked.length) break;
    if (rawList.length < cap) break;
    if (picked.length < cap && (!Number.isFinite(total) || total <= rawList.length)) break;
  }
}

async function sendPeople(post, people, ownerUrl) {
  const sendable = people.filter(p => !p.existing || p.scanned || p.noScan || (p.phones && p.phones.length > 0));
  const jobIds = [];
  let requested = 0, existing = 0, manual = 0, seedingSkipped = 0;
  for (let i = 0; i < sendable.length; i += 300) {
    const batch = sendable.slice(i, i + 300).map(({
      name, profile_url, author_key, phones, gara_name, address, locked, scanned, noScan, gara_label, gara_reason,
    }) => ({
      name,
      profile_url,
      author_key,
      phones: phones || [],
      gara_name: gara_name || '',
      address: address || '',
      locked: !!locked,
      scanned: !!scanned,
      skipped_scan: !!noScan,
      gara_label: gara_label || '',
      gara_reason: gara_reason || '',
    }));
    if (!batch.length) break;
    const data = { postId: post.id, postUrl: post.url, ownerUrl, people: batch };
    const r = await bridge('import', { ...data, requestId: await sha256(data) });
    if (r.queued) {
      jobIds.push(...r.jobIds);
      requested += r.requested || 0;
    }
    existing += r.existingCount || 0;
    manual += (r.manualReview || []).length;
    seedingSkipped += r.seedingSkipped || 0;
  }
  return { jobIds, requested, existing, manual, seedingSkipped };
}

async function executeRun({ mode = 'recent', days = 30, resume = false, trigger = 'manual' } = {}) {
  if (run.active) throw Error('Đang có một lượt thu thập chạy.');
  run.active = true;
  run.stop = false;
  run.stopReason = '';
  try {
    chrome.power.requestKeepAwake('display');
  } catch (e) {
    // Không chặn lượt chạy nếu quyền power bị hệ thống hạn chế.
    console.warn('[bb] requestKeepAwake:', e);
  }
  let summary = null;
  let rows = [];
  let planNote = '';
  let fullState = null;
  let keepAliveTimer = null;

  try {
    keepAliveTimer = setInterval(() => {
      chrome.runtime.getPlatformInfo().catch(e => console.warn('[bb] keepAlive:', e));
    }, 20000);
    await pushState();

    if (mode === 'full' && !resume) {
      const { bbFull } = await chrome.storage.local.get('bbFull');
      if (bbFull && Array.isArray(bbFull.order) && bbFull.order.length) {
        throw Error('Còn tiến độ Quét toàn bộ dở; bấm Chạy tiếp hoặc Bỏ tiến độ trước.');
      }
    }

    broadcast({ type: 'progress', phase: 'list', msg: 'Đang tải danh sách bài từ Sheet…' });
    const list = await bridge('listPosts');
    if (!list.version || cmpVer(list.version, MIN_BRIDGE_VERSION) < 0) {
      throw Error('Cần triển khai Bridge 0.5 (Apps Script) trước.');
    }
    const excluded = new Set(list.excluded || []);
    const stored = await chrome.storage.local.get(['bbSeen', 'bbFull', 'bbFails']);
    const seenMap = stored.bbSeen && typeof stored.bbSeen === 'object' ? { ...stored.bbSeen } : {};
    let seenDirty = false;
    const prunedFails = S.pruneFails(stored.bbFails);
    const failsState = { map: prunedFails };
    await chrome.storage.local.set({ bbFails: prunedFails }).catch(e => {
      console.warn('[bb] save pruned bbFails:', e);
    });

    let postsToRun = [];
    let quotas = [];

    if (mode === 'full') {
      const allPosts = S.pickAll(list.posts || []);
      const postById = new Map(allPosts.map(p => [p.id, p]));
      if (resume) {
        const saved = stored.bbFull;
        if (!saved || !Array.isArray(saved.order) || !saved.order.length) {
          throw Error('Không có tiến độ Quét toàn bộ để chạy tiếp.');
        }
        summary = normalizeSummary(saved.summary, 'full', 'manual', saved.startedAt);
        rows = Array.isArray(saved.rows) ? [...saved.rows] : [];
        const done = Array.isArray(saved.done) ? [...saved.done] : [];
        const pendingIds = S.fullPending(saved.order, done);
        for (const id of pendingIds) {
          if (postById.has(id)) {
            postsToRun.push(postById.get(id));
          } else {
            S.pushError(summary.errors, 'posts', {
              id,
              label: id,
              post: id,
              name: '—',
              error: 'Bài không còn trong ORGANIC_POST.',
            });
            done.push(id);
          }
        }
        fullState = {
          runId: saved.runId,
          startedAt: saved.startedAt || summary.startedAt,
          order: [...saved.order],
          done,
          rows,
          summary,
        };
        summary.posts = fullState.order.length;
        planNote = 'Chạy tiếp Quét toàn bộ: còn ' + postsToRun.length + '/' + fullState.order.length + ' bài.';
        broadcast({
          type: 'plan',
          mode: 'full',
          resumed: true,
          total: fullState.order.length,
          alreadyDone: done.length,
          note: planNote,
          posts: fullState.order.map(id => {
            const p = postById.get(id);
            return p ? { id: p.id, label: p.label, url: p.url } : { id, label: id, url: '' };
          }),
        });
        const pendingIdSet = new Set(postsToRun.map(p => p.id));
        for (const prevRow of rows) {
          if (prevRow.ok === false && pendingIdSet.has(prevRow.id)) continue;
          broadcast({ type: 'post', row: prevRow });
        }
      } else {
        summary = createEmptySummary('full', 'manual');
        postsToRun = allPosts;
        summary.posts = allPosts.length;
        const runId = typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : (Date.now() + '-' + Math.random().toString(36).slice(2));
        fullState = {
          runId,
          startedAt: summary.startedAt,
          order: allPosts.map(p => p.id),
          done: [],
          rows,
          summary,
        };
        planNote = 'Quét toàn bộ ' + allPosts.length + ' bài trong ORGANIC_POST (không trần trang cá nhân).';
        if (allPosts.length) {
          await chrome.storage.local.set({ bbFull: fullState });
          await pushState();
        }
        broadcast({
          type: 'plan',
          mode: 'full',
          total: allPosts.length,
          note: planNote,
          posts: allPosts.map(p => ({ id: p.id, label: p.label, url: p.url })),
        });
      }
      quotas = S.splitBudget(null, postsToRun.length);
    } else {
      summary = createEmptySummary('recent', trigger);
      const picked = S.pickPosts(list.posts || [], days, new Date());
      for (const err of picked.errors) {
        S.pushError(summary.errors, 'posts', {
          row: err.row,
          id: err.id,
          label: err.label,
          post: err.label,
          name: '—',
          error: err.error,
        });
      }
      postsToRun = picked.posts;
      summary.posts = postsToRun.length;
      planNote = picked.note;
      broadcast({
        type: 'plan',
        mode: 'recent',
        trigger,
        total: postsToRun.length,
        note: planNote,
        posts: postsToRun.map(p => ({ id: p.id, label: p.label, url: p.url })),
      });
      quotas = S.splitBudget(PROFILE_MAX_PER_RUN, postsToRun.length);
    }

    if (Array.isArray(list.excludedWarnings) && list.excludedWarnings.length) {
      summary.excludedWarnings = list.excludedWarnings;
    }

    let tabId = null;
    const ensureTab = async () => {
      if (tabId !== null) return tabId;
      const win = await chrome.windows.create({
        url: 'about:blank',
        focused: trigger !== 'auto',
        state: 'normal',
        width: 1200,
        height: 900,
      });
      run.windowId = win.id;
      await Promise.all([
        chrome.storage.local.set({
          bbRunning: {
            windowId: win.id,
            startedAt: summary.startedAt,
            trigger,
            mode,
          },
        }),
        chrome.storage.session.set({ bbSessionAlive: true }),
      ]);
      tabId = win.tabs[0].id;
      run.tabId = tabId;
      return tabId;
    };

    let carryover = postsToRun.length ? 0 : (mode === 'full' ? Infinity : PROFILE_MAX_PER_RUN);
    let runScanned = null;
    const scannedThisRun = new Set();

    for (let i = 0; i < postsToRun.length; i++) {
      if (run.stop) {
        summary.stopped = true;
        summary.stoppedReason = run.stopReason || 'Người dùng dừng';
        break;
      }
      if (trigger === 'auto' && !S.beforeCutoff(new Date())) {
        summary.stopped = true;
        summary.stoppedReason = 'Qua 17:00';
        break;
      }

      const post = postsToRun[i];
      if (mode === 'full' && resume && fullState) {
        rows = S.dropFailedRecord(rows, summary, post.id);
        fullState.rows = rows;
      }
      const idx = mode === 'full' && fullState ? fullState.done.length : i;
      const total = mode === 'full' && fullState ? fullState.order.length : postsToRun.length;
      broadcast({
        type: 'progress',
        phase: 'collect',
        i: idx,
        total,
        post: post.label,
        msg: 'Đang thu thập bài ' + (idx + 1) + '/' + total + ': ' + post.label,
      });

      const postQuota = quotas[i] === Infinity ? Infinity : quotas[i] + carryover;
      const postBudget = { left: postQuota, done: 0, locked: 0, gara: 0 };
      let row = { id: post.id, label: post.label, url: post.url };
      let stoppedMidPost = false;

      if (!C.postIdentity(post.url)) {
        row.ok = true;
        row.skipped = 'Link trong ORGANIC_POST là link nhóm/trang, không phải bài; sửa cột C dòng ' + (post.row ?? '?');
        row.requested = 0;
        summary.ok++;
        summary.skipped++;
        if (quotas[i] !== Infinity) carryover = postBudget.left;
        rows.push(row);
        broadcast({ type: 'post', row });
        if (mode === 'full' && fullState) {
          if (!fullState.done.includes(post.id)) fullState.done.push(post.id);
          fullState.rows = rows;
          fullState.summary = summary;
          await chrome.storage.local.set({ bbFull: fullState });
          await pushState();
        }
        continue;
      }

      try {
        await ensureTab();
        let res = await collectPost(tabId, post);
        if (!res.ok && String(res.error || '').includes('Chưa xác định được vùng bình luận') && !run.stop) {
          const reloaded = waitLoaded(tabId);
          await chrome.tabs.reload(tabId);
          await reloaded;
          res = await collectPost(tabId, post);
        }
        if (!res.ok) throw Error(res.error);
        const hiddenMs = Number(res.hiddenMs) || 0;
        const hiddenWarn = S.hiddenWarningText(hiddenMs);
        const finishedAll = String(res.reason || '').startsWith('Không còn bình luận mới');
        row = {
          ...row,
          observed: res.observed,
          people: res.people.length,
          phones: res.people.filter(p => p.phones?.length).length,
          reason: res.reason,
          hiddenMs,
          ownerSource: res.ownerSource,
        };
        if (hiddenWarn && !finishedAll) {
          if (!Array.isArray(row.notes)) row.notes = [];
          row.notes.push(hiddenWarn);
        }

        const commentKeys = res.people
          .filter(p => !excluded.has(p.author_key))
          .map(p => p.author_key);

        if (mode === 'recent' && S.shouldSaveSeen(res)) {
          const diff = S.diffPost(seenMap[post.id] || null, commentKeys, res.observed);
          if (diff.unchanged) {
            row.ok = true;
            row.skipped = 'Không có bình luận mới';
            row.requested = 0;
            summary.ok++;
            summary.skipped++;
            if (quotas[i] !== Infinity) carryover = postBudget.left;
            rows.push(row);
            broadcast({ type: 'post', row });
            continue;
          }
        }

        const knownResp = await bridge('knownAuthors', {
          postId: post.id,
          skipAnywhere: runScanned !== null,
        });
        if (runScanned === null) {
          runScanned = new Set(knownResp.scannedAnywhere || []);
        }
        const knownSet = new Set(knownResp.keys || []);
        const pendingSet = new Set(knownResp.pending || []);
        for (const k of knownSet) runScanned.add(k);
        const seenKeys = new Set(Array.isArray(seenMap[post.id]?.keys) ? seenMap[post.id].keys : []);

        const rawPeople = res.people.map(p => ({ ...p }));
        if (trigger !== 'auto') {
          try {
            const miss = await bridge('missingPhones', { postId: post.id });
            const byKey = new Map(rawPeople.map(p => [p.author_key, p]));
            for (const m of miss.people || []) {
              const k = m.author_key;
              if (!k || byKey.has(k) || knownSet.has(k)) continue;
              if (seenKeys.has(k) && !runScanned.has(k)) continue;
              const item = {
                name: m.name,
                profile_url: m.profile_url,
                author_key: k,
                phones: [],
              };
              rawPeople.push(item);
              byKey.set(k, item);
              pendingSet.add(k);
            }
          } catch (e) {
            const msg = String(e?.message || e).slice(0, 300);
            S.pushError(summary.errors, 'missingPhones', {
              post: post.label,
              postId: post.id,
              name: '—',
              profile_url: post.url,
              error: msg,
            });
            row.missingPhonesError = msg;
          }
        }

        const candidates = S.applyKnown(rawPeople, {
          keys: knownSet,
          pending: pendingSet,
          scannedAnywhere: runScanned,
          seenKeys,
        });

        const knownForFilter = new Set(knownSet);
        for (const k of pendingSet) {
          if (seenKeys.has(k) && !runScanned.has(k)) knownForFilter.add(k);
        }
        const filtered = S.filterPeople(candidates, { excluded, known: knownForFilter });
        const toProcess = filtered.people;
        row.seedingSkipped = filtered.skippedExcluded;
        row.knownSkipped = filtered.skippedKnown;
        summary.seedingSkipped += filtered.skippedExcluded;
        summary.knownSkipped += filtered.skippedKnown;

        if (toProcess.length) {
          await enrichPeople(tabId, toProcess, postBudget, summary.profiles, post, summary.errors, row, failsState);
          for (const p of toProcess) {
            if (p.scanned && p.author_key) scannedThisRun.add(p.author_key);
          }
          summary.profiles += postBudget.done;
          summary.locked += postBudget.locked;
          summary.gara += postBudget.gara;
          row.gara = toProcess.filter(p => p.gara_label === 'Gara').length;
          row.locked = toProcess.filter(p => p.locked).length;
          row.phones = new Set([
            ...res.people.filter(p => p.phones?.length).map(p => p.author_key),
            ...toProcess.filter(p => p.phones?.length).map(p => p.author_key),
          ]).size;
        }

        stoppedMidPost = run.stop;

        const sendable = toProcess.filter(p => !p.existing || p.scanned || p.noScan || (p.phones && p.phones.length > 0));
        if (sendable.length) {
          broadcast({
            type: 'progress',
            phase: 'send',
            i: idx,
            total,
            post: post.label,
            msg: 'Đang gửi ' + sendable.length + ' người vào Sheet…',
          });
          const s = await sendPeople(post, sendable, res.ownerUrl);
          for (const k of S.doneKeys(sendable)) runScanned.add(k);
          row = { ...row, ...s };
          summary.requested += s.requested;
          summary.existing += s.existing;
          summary.manual += s.manual;
          summary.seedingSkipped += s.seedingSkipped || 0;
          summary.jobIds.push(...s.jobIds);
        } else {
          row.requested = 0;
          row.existing = filtered.skippedKnown;
          row.manual = 0;
        }

        if (!stoppedMidPost) {
          if (S.shouldSaveSeen(res)) {
            const finished = [
              ...S.finishedKeys(toProcess, { fails: failsState.map }),
              ...commentKeys.filter(k => knownSet.has(k)),
            ];
            seenMap[post.id] = S.mergeSeen(seenMap[post.id] || null, finished, res.observed);
            seenDirty = true;
            await chrome.storage.local.set({ bbSeen: seenMap });
          }
          summary.ok++;
          summary.people += toProcess.filter(p => !p.existing).length;
          row.ok = true;
        } else {
          row.ok = true;
          row.stoppedMidPost = true;
          summary.stopped = true;
          summary.stoppedReason = run.stopReason || 'Người dùng dừng';
        }
      } catch (e) {
        const msg = String(e?.message || e).slice(0, 300);
        summary.failed++;
        row.ok = false;
        row.error = msg;
        S.pushError(summary.errors, 'posts', {
          row: post.row,
          id: post.id,
          label: post.label,
          post: post.label,
          name: '—',
          profile_url: post.url,
          error: msg,
        });
      }

      if (quotas[i] !== Infinity) carryover = postBudget.left;

      if (stoppedMidPost) {
        broadcast({ type: 'post', row });
        if (mode === 'full' && fullState) {
          fullState.rows = rows;
          fullState.summary = summary;
          await chrome.storage.local.set({ bbFull: fullState });
          await pushState();
        }
        break;
      }

      rows.push(row);
      broadcast({ type: 'post', row });

      if (mode === 'full' && fullState) {
        // Bài lỗi không đánh dấu xong: "Chạy tiếp" sẽ thử lại bài đó.
        if (row.ok !== false && !fullState.done.includes(post.id)) fullState.done.push(post.id);
        fullState.rows = rows;
        fullState.summary = summary;
        await chrome.storage.local.set({ bbFull: fullState });
        await pushState();
      }
    }

    if (!run.stop && !summary.stopped && (trigger !== 'auto' || S.beforeCutoff(new Date()))) {
      const leftBudget = mode === 'full'
        ? Infinity
        : Math.min(carryover, Math.max(0, PROFILE_MAX_PER_RUN - summary.profiles));
      await reclassifyPeople({
        ensureTab,
        mode,
        trigger,
        leftBudget,
        summary,
        failsState,
        doneKeys: scannedThisRun,
        bridgeVersion: list.version,
      });
    }

    if (run.stop && !summary.stopped) {
      summary.stopped = true;
      summary.stoppedReason = run.stopReason || 'Người dùng dừng';
    }

    if (mode === 'full' && fullState) {
      if (S.fullFinished(fullState.order, fullState.done)) {
        await chrome.storage.local.remove('bbFull');
        if (seenDirty) await chrome.storage.local.set({ bbSeen: seenMap });
      } else {
        const pendingCount = S.fullPending(fullState.order, fullState.done).length;
        if (!summary.stopped) {
          const msg = 'Còn ' + pendingCount + ' bài lỗi, bấm Chạy tiếp để thử lại';
          summary.stoppedReason = summary.stoppedReason ? (summary.stoppedReason + '; ' + msg) : msg;
          planNote = (planNote ? planNote + ' ' : '') + msg + '.';
        }
        fullState.rows = rows;
        fullState.summary = summary;
        await chrome.storage.local.set({ bbFull: fullState });
      }
    }

    summary.finishedAt = Date.now();
    return { summary, rows, note: planNote, mode };
  } finally {
    if (keepAliveTimer !== null) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    // Quét xong (hoặc dừng/lỗi): đóng tab thu thập, rồi đóng cửa sổ của nó.
    const tid = run.tabId ?? null, wid = run.windowId;
    run.tabId = null;
    run.windowId = null;
    if (tid !== null) await chrome.tabs.remove(tid).catch(e => console.warn('[bb] close collector tab:', e));
    if (wid !== null) await chrome.windows.remove(wid).catch(() => { /* cửa sổ đã tự đóng khi hết tab */ });
    await chrome.storage.local.remove('bbRunning').catch(e => {
      console.warn('[bb] remove bbRunning:', e);
    });
    run.active = false;
    try {
      chrome.power.releaseKeepAwake();
    } catch (e) {
      // Bỏ qua nếu hệ thống đã tự thả trạng thái giữ thức.
      console.warn('[bb] releaseKeepAwake:', e);
    }
    if (summary) {
      if (!summary.finishedAt) summary.finishedAt = Date.now();
      const last = { summary, rows, note: planNote, mode };
      await chrome.storage.local.set({ bbLast: last, lastRun: summary });
    }
  }
}

// ---------- Vòng đời lịch tự động (chrome.alarms)
chrome.runtime.onInstalled.addListener(() => {
  ready
    .then(() => recoverInterruptedRun())
    .then(() => ensureAutoAlarm())
    .then(() => pushState())
    .catch(e => console.warn('[bb] onInstalled:', e));
});

chrome.runtime.onStartup.addListener(() => {
  ready
    .then(() => recoverInterruptedRun())
    .then(() => ensureAutoAlarm())
    .then(() => pushState())
    .catch(e => console.warn('[bb] onStartup:', e));
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== AUTO_ALARM) return;
  await ready;
  const firedAt = Date.now();
  const { bbAuto, endpoint, token } = await chrome.storage.local.get(['bbAuto', 'endpoint', 'token']);
  if (!bbAuto?.enabled) {
    await chrome.alarms.clear(AUTO_ALARM);
    await chrome.storage.local.remove('bbAutoSlot');
    return;
  }

  const slotTime = alarm.scheduledTime;
  // Luôn đặt lại lịch kế tiếp trước khi chạy (lấy mốc sau slotTime ít nhất 1 giây tránh lặp slot khi nổ sớm).
  await scheduleNextAuto(new Date(Math.max(firedAt, (slotTime || 0) + 1000)));

  if (!S.isSlotFresh(firedAt, slotTime)) {
    await chrome.storage.local.set({
      bbLastAuto: {
        at: firedAt,
        slotAt: slotTime,
        ok: false,
        skipped: true,
        reason: 'Bỏ lượt: alarm trễ quá 10 phút so với giờ hẹn (không chạy bù).',
      },
    });
    await pushState();
    return;
  }
  if (!S.isWorkday(new Date(firedAt))) {
    await chrome.storage.local.set({
      bbLastAuto: { at: firedAt, slotAt: slotTime, ok: false, skipped: true, reason: 'Bỏ lượt: cuối tuần.' },
    });
    await pushState();
    return;
  }
  if (!S.beforeCutoff(new Date(firedAt))) {
    await chrome.storage.local.set({
      bbLastAuto: { at: firedAt, slotAt: slotTime, ok: false, skipped: true, reason: 'Bỏ lượt: đã qua 17:00.' },
    });
    await pushState();
    return;
  }
  if (run.active) {
    await chrome.storage.local.set({
      bbLastAuto: {
        at: firedAt,
        slotAt: slotTime,
        ok: false,
        skipped: true,
        reason: 'Bỏ lượt: đang có lượt thu thập khác đang chạy.',
      },
    });
    await pushState();
    return;
  }
  if (!endpoint || !token) {
    await chrome.storage.local.set({
      bbLastAuto: { at: firedAt, slotAt: slotTime, ok: false, skipped: true, reason: 'Bỏ lượt: chưa kết nối Sheet.' },
    });
    await pushState();
    return;
  }

  try {
    const out = await executeRun({ mode: 'recent', days: 30, resume: false, trigger: 'auto' });
    await chrome.storage.local.set({
      bbLastAuto: {
        at: firedAt,
        finishedAt: out.summary.finishedAt,
        slotAt: slotTime,
        ok: true,
        skipped: false,
        reason: out.summary.stoppedReason || '',
        summary: out.summary,
      },
    });
    broadcast({ type: 'done', summary: out.summary, rows: out.rows, note: out.note, mode: out.mode });
    await pushState();
  } catch (e) {
    const errMsg = String(e?.message || e).slice(0, 300);
    await chrome.storage.local.set({
      bbLastAuto: {
        at: firedAt,
        finishedAt: Date.now(),
        slotAt: slotTime,
        ok: false,
        skipped: false,
        reason: errMsg,
        error: errMsg,
      },
    });
    await pushState();
  }
});

// ---------- Kết nối với app Bonbon Marketing (tab Mini tools)
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'bb-app') return;
  const origin = port.sender?.origin || (port.sender?.url ? new URL(port.sender.url).origin : '');
  if (port.sender?.id !== chrome.runtime.id || !APP_ORIGINS.includes(origin)) {
    port.disconnect();
    return;
  }
  ports.add(port);
  port.onDisconnect.addListener(() => { ports.delete(port); });

  port.onMessage.addListener(async msg => {
    const say = m => {
      try {
        port.postMessage(m);
      } catch (_err) {
        // Port đã đóng khi gửi phản hồi; xóa khỏi tập kết nối.
        ports.delete(port);
      }
    };
    try {
      await ready;
      if (typeof msg.type === 'string' && msg.type.startsWith('gara')) return await garaHandle(msg, say);
      if (msg.type === 'hello') return say(await buildState('hello'));
      if (msg.type === 'status') return say(await buildState('state'));
      if (msg.type === 'ping') return say({ type: 'pong' });
      if (msg.type === 'stop') {
        run.stop = true;
        run.stopReason = 'Người dùng dừng';
        broadcast({ type: 'progress', phase: 'stop', msg: 'Sẽ dừng sau bài hiện tại…' });
        return;
      }
      if (msg.type === 'options') {
        await chrome.runtime.openOptionsPage();
        return;
      }
      if (msg.type === 'jobs') {
        const ids = (msg.jobIds || []).slice(0, 50);
        const r = ids.length ? await bridge('jobStatus', { jobIds: ids }) : { jobs: [] };
        return say({ type: 'jobs', jobs: r.jobs });
      }
      if (msg.type === 'auto') {
        await setAutoEnabled(msg.enabled);
        await pushState();
        return;
      }
      if (msg.type === 'discardFull') {
        if (run.active) throw Error('Đang có lượt chạy; dừng trước khi bỏ tiến độ.');
        await chrome.storage.local.remove('bbFull');
        await pushState();
        return;
      }
      if (msg.type === 'run') {
        const mode = msg.mode === 'full' ? 'full' : 'recent';
        const days = Math.min(365, Math.max(1, Number(msg.days) || 30));
        const out = await executeRun({ mode, days, resume: false, trigger: 'manual' });
        broadcast({ type: 'done', summary: out.summary, rows: out.rows, note: out.note, mode: out.mode });
        await pushState();
        return;
      }
      if (msg.type === 'resume') {
        const out = await executeRun({ mode: 'full', resume: true, trigger: 'manual' });
        broadcast({ type: 'done', summary: out.summary, rows: out.rows, note: out.note, mode: out.mode });
        await pushState();
        return;
      }
    } catch (e) {
      say({ type: 'error', error: String(e?.message || e).slice(0, 400) });
      await pushState();
    }
  });
});
