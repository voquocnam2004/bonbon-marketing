'use strict';
// Test hàm thuần và hợp đồng "phân loại lại" (schedule.js + background.js + tools.js): node tests/classify.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = require('../extension/schedule.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

const mkPerson = (i, extra = {}) => ({
  profile_url: 'https://www.facebook.com/profile.php?id=' + i,
  author_key: 'fbid:' + i,
  postId: 'P' + (i % 3 + 1),
  row: i + 1,
  name: 'Người ' + i,
  ...extra,
});

t('pickReclassify: cap mặc định 15 khi left = Infinity hoặc left > cap', () => {
  const list = Array.from({ length: 25 }, (_, i) => mkPerson(i + 1));
  const rInf = S.pickReclassify(list, { left: Infinity });
  assert.strictEqual(rInf.length, 15);
  assert.deepStrictEqual(rInf.map(p => p.author_key), list.slice(0, 15).map(p => p.author_key));

  const rBig = S.pickReclassify(list, { left: 30 });
  assert.strictEqual(rBig.length, 15);

  const rDef = S.pickReclassify(list);
  assert.strictEqual(rDef.length, 15);
});

t('pickReclassify: left nhỏ hơn cap -> chọn tối đa left người', () => {
  const list = Array.from({ length: 20 }, (_, i) => mkPerson(i + 1));
  const r = S.pickReclassify(list, { left: 5, cap: 15 });
  assert.strictEqual(r.length, 5);
  assert.deepStrictEqual(r.map(p => p.author_key), ['fbid:1', 'fbid:2', 'fbid:3', 'fbid:4', 'fbid:5']);
});

t('pickReclassify: left = 0 hoặc âm, hoặc cap = 0 -> mảng rỗng', () => {
  const list = [mkPerson(1), mkPerson(2)];
  assert.deepStrictEqual(S.pickReclassify(list, { left: 0, cap: 15 }), []);
  assert.deepStrictEqual(S.pickReclassify(list, { left: -4, cap: 15 }), []);
  assert.deepStrictEqual(S.pickReclassify(list, { left: 10, cap: 0 }), []);
  assert.deepStrictEqual(S.pickReclassify(null, { left: 10 }), []);
});

t('pickReclassify: bỏ người thiếu profile_url hoặc thiếu author_key', () => {
  const list = [
    null,
    mkPerson(1, { profile_url: '' }),
    mkPerson(2, { profile_url: '   ' }),
    mkPerson(3, { author_key: '' }),
    mkPerson(4, { author_key: null }),
    mkPerson(5),
    { name: 'Thiếu cả hai' },
    mkPerson(6),
  ];
  const r = S.pickReclassify(list, { left: 10 });
  assert.deepStrictEqual(r.map(p => p.author_key), ['fbid:5', 'fbid:6']);
});

t('pickReclassify: bỏ trùng author_key và bỏ người đã trong done (Set hoặc Array)', () => {
  const list = [
    mkPerson(1, { row: 10 }),
    mkPerson(2, { row: 11 }),
    mkPerson(1, { row: 12 }),
    mkPerson(3, { row: 13 }),
    mkPerson(4, { row: 14 }),
  ];
  const rSet = S.pickReclassify(list, { left: 10, done: new Set(['fbid:2']) });
  assert.deepStrictEqual(rSet.map(p => [p.author_key, p.row]), [
    ['fbid:1', 10],
    ['fbid:3', 13],
    ['fbid:4', 14],
  ]);

  const rArr = S.pickReclassify(list, { left: 10, done: ['fbid:1', 'fbid:4'] });
  assert.deepStrictEqual(rArr.map(p => p.author_key), ['fbid:2', 'fbid:3']);
});

t('pickReclassify: bỏ người lỗi >= ngưỡng với fails dạng Object và Map, khớp S.bumpFails', () => {
  const list = [mkPerson(1), mkPerson(2), mkPerson(3), mkPerson(4)];
  let failsObj = S.bumpFails({}, 'fbid:1', 100);
  failsObj = S.bumpFails(failsObj, 'fbid:1', 200); // n = 2 -> bỏ
  failsObj = S.bumpFails(failsObj, 'fbid:2', 300); // n = 1 -> giữ
  failsObj['fbid:3'] = 3; // dạng số >= 2 -> bỏ

  const rObj = S.pickReclassify(list, { left: 10, fails: failsObj });
  assert.deepStrictEqual(rObj.map(p => p.author_key), ['fbid:2', 'fbid:4']);

  const failsMap = new Map([
    ['fbid:1', { n: 2, at: 200 }],
    ['fbid:2', { n: 1, at: 300 }],
    ['fbid:3', 2],
  ]);
  const rMap = S.pickReclassify(list, { left: 10, fails: failsMap });
  assert.deepStrictEqual(rMap.map(p => p.author_key), ['fbid:2', 'fbid:4']);

  // Nâng failLimit = 3 thì fbid:1 (n=2) vẫn được chọn, fbid:3 (n=3) bị bỏ
  const rCustom = S.pickReclassify(list, { left: 10, fails: failsObj, failLimit: 3 });
  assert.deepStrictEqual(rCustom.map(p => p.author_key), ['fbid:1', 'fbid:2', 'fbid:4']);

  // Xoá lỗi cho fbid:1 thì được chọn lại
  const cleared = S.clearFail(failsObj, 'fbid:1');
  const rCleared = S.pickReclassify(list, { left: 10, fails: cleared });
  assert.deepStrictEqual(rCleared.map(p => p.author_key), ['fbid:1', 'fbid:2', 'fbid:4']);
});

t('pickReclassify: mode full dùng cap 40 với left = Infinity', () => {
  const list = Array.from({ length: 50 }, (_, i) => mkPerson(i + 1));
  const r = S.pickReclassify(list, { left: Infinity, cap: 40 });
  assert.strictEqual(r.length, 40);
  assert.strictEqual(r[39].author_key, 'fbid:40');
});

t('reclassifyPayload: ánh xạ đúng các trường và KHÔNG chứa phones', () => {
  const p = mkPerson(7, { postId: 'POST-77' });
  const x = {
    ok: true,
    locked: false,
    label: 'Gara',
    reason: 'Tên: HP Car Care',
    gara_name: 'HP Car Care',
    address: 'Hà Nội',
    phones: ['0901234567', '0912345678'],
  };
  const out = S.reclassifyPayload(p, x);
  assert.strictEqual(out.profile_url, p.profile_url);
  assert.strictEqual(out.author_key, p.author_key);
  assert.strictEqual(out.postId, 'POST-77');
  assert.strictEqual(out.gara_label, 'Gara');
  assert.strictEqual(out.gara_reason, 'Tên: HP Car Care');
  assert.strictEqual(out.gara_name, 'HP Car Care');
  assert.strictEqual(out.address, 'Hà Nội');
  assert.strictEqual(out.locked, false);
  assert.strictEqual(out.scanned, true);
  assert.strictEqual(Object.hasOwn(out, 'phones'), false, 'không được gửi phones trong classify');
  assert.strictEqual(Object.hasOwn(out, 'profile_phones'), false);
});

t('reclassifyPayload: trang khóa đặt locked=true, xóa trường gara/địa chỉ, vẫn không có phones', () => {
  const p = mkPerson(8, { postId: 'POST-88' });
  const out = S.reclassifyPayload(p, { ok: true, locked: true, label: 'Gara', phones: ['0909000111'] });
  assert.strictEqual(out.locked, true);
  assert.strictEqual(out.scanned, true);
  assert.strictEqual(out.gara_label, '');
  assert.strictEqual(out.gara_reason, '');
  assert.strictEqual(out.gara_name, '');
  assert.strictEqual(out.address, '');
  assert.strictEqual(Object.hasOwn(out, 'phones'), false);
});

t('reclassifyPayload: không khóa nhưng label rỗng vẫn gửi (locked=false, gara_label rỗng)', () => {
  const p = mkPerson(9, { postId: 'POST-89' });
  const out = S.reclassifyPayload(p, { ok: true, locked: false, label: '', reason: 'Không thấy dấu hiệu gara', gara_name: '', address: '' });
  assert.strictEqual(out.locked, false);
  assert.strictEqual(out.scanned, true);
  assert.strictEqual(out.gara_label, '');
  assert.strictEqual(out.gara_reason, 'Không thấy dấu hiệu gara');
  assert.strictEqual(out.gara_name, '');
  assert.strictEqual(out.address, '');
});

t('pruneClassified & classifiedKeys: giữ còn hạn, bỏ quá hạn và dữ liệu rác', () => {
  const DAY = 86400000;
  const now = 1_750_000_000_000;
  const raw = {
    'fbid:fresh': now - 5 * DAY,
    'fbid:edge': now - 30 * DAY,
    'fbid:expired': now - (30 * DAY + 1),
    'fbid:old': now - 60 * DAY,
    'fbid:str': String(now),
    'fbid:obj': { at: now },
    'fbid:null': null,
    'fbid:nan': NaN,
    'fbid:inf': Infinity,
    'fbid:neg': -10,
    '   ': now,
    '': now,
  };
  const snap = { ...raw };
  const pruned = S.pruneClassified(raw, now);
  assert.deepStrictEqual(raw, snap, 'không làm biến đổi object đầu vào');
  assert.deepStrictEqual(pruned, {
    'fbid:fresh': now - 5 * DAY,
    'fbid:edge': now - 30 * DAY,
  });

  const keys = S.classifiedKeys(raw, now);
  assert(keys instanceof Set);
  assert.deepStrictEqual([...keys].sort(), ['fbid:edge', 'fbid:fresh']);

  // Custom ttlMs
  const shortPruned = S.pruneClassified({ a: now - 500, b: now - 1500 }, now, 1000);
  assert.deepStrictEqual(shortPruned, { a: now - 500 });

  // Input rác hoàn toàn
  for (const bad of [null, undefined, [], 'abc', 123]) {
    assert.deepStrictEqual(S.pruneClassified(bad, now), {});
    assert.strictEqual(S.classifiedKeys(bad, now).size, 0);
  }
});

t('pickReclassify: bỏ người nằm trong done từ classifiedKeys', () => {
  const DAY = 86400000;
  const now = 1_750_000_000_000;
  const map = {
    'fbid:1': now - 2 * DAY,        // còn hạn -> bỏ
    'fbid:2': now - 31 * DAY,       // quá hạn -> vẫn chọn
    'fbid:3': 'bad-timestamp',      // dữ liệu rác -> vẫn chọn
    'fbid:4': now - 10 * DAY,       // còn hạn -> bỏ
  };
  const done = S.classifiedKeys(map, now);
  const list = [mkPerson(1), mkPerson(2), mkPerson(3), mkPerson(4), mkPerson(5)];
  const picked = S.pickReclassify(list, { left: Infinity, cap: 20, done });
  assert.deepStrictEqual(picked.map(p => p.author_key), ['fbid:2', 'fbid:3', 'fbid:5']);
});

t('hợp đồng mã nguồn background.js & tools.js', () => {
  const bgSrc = fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8');
  const actionsMatch = bgSrc.match(/const actions\s*=\s*new Set\(\[([^\]]+)\]\)/);
  assert(actionsMatch, 'tìm thấy Set actions trong background.js');
  assert(/'needClassify'/.test(actionsMatch[1]), 'actions phải chứa needClassify');
  assert(/'classify'/.test(actionsMatch[1]), 'actions phải chứa classify');
  assert(/bridge\('needClassify'/.test(bgSrc), 'background.js gọi bridge(needClassify)');
  assert(/bridge\('classify'/.test(bgSrc), 'background.js gọi bridge(classify)');
  assert(/S\.pickReclassify/.test(bgSrc), 'background.js dùng S.pickReclassify');
  assert(/S\.reclassifyPayload/.test(bgSrc), 'background.js dùng S.reclassifyPayload');
  assert(/S\.pruneClassified/.test(bgSrc), 'background.js dùng S.pruneClassified');
  assert(/S\.classifiedKeys/.test(bgSrc), 'background.js dùng S.classifiedKeys');
  assert(/'bbClassified'/.test(bgSrc), 'background.js dùng storage key bbClassified');
  const capMatch = bgSrc.match(/const RECLASSIFY_FULL_CAP\s*=\s*(\d+)/);
  const roundsMatch = bgSrc.match(/const RECLASSIFY_FULL_MAX_ROUNDS\s*=\s*(\d+)/);
  assert(capMatch && Number(capMatch[1]) === 20, 'RECLASSIFY_FULL_CAP phải bằng 20');
  assert(roundsMatch && Number(capMatch[1]) * Number(roundsMatch[1]) <= 60, 'cap * rounds <= 60');
  assert(/reclassified\s*:/.test(bgSrc) && /reclassifyScanned\s*:/.test(bgSrc) && /reclassifyNoKey\s*:/.test(bgSrc));

  const toolsSrc = fs.readFileSync(path.join(__dirname, '../../tools.js'), 'utf8');
  assert(/Đã phân loại lại \$\{s\.reclassified\} người/.test(toolsSrc));
  assert(/dòng cũ không có mã người, bỏ qua/.test(toolsSrc));
});

console.log(`\n${n} test đạt`);
