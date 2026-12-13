'use strict';
// Test hàm thuần của tiện ích 0.7: node planner/organic/tests/schedule.test.js
const assert = require('assert');
const S = require('../extension/schedule.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const L = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0); // giờ máy
// 2026-12-11 là thứ 6; 12/12 thứ 7; 13/12 chủ nhật; 14/12 thứ 2
t('lịch: isWorkday', () => { assert(S.isWorkday(L(2026,12,14))); assert(S.isWorkday(L(2026,12,11))); assert(!S.isWorkday(L(2026,12,12))); assert(!S.isWorkday(L(2026,12,13))); });
const eq = (d, y, m, dd, h) => { assert(d instanceof Date); assert.strictEqual(d.getTime(), L(y, m, dd, h).getTime(), String(d)); };
t('lịch: thứ 6 15:01 -> thứ 2 9:00', () => eq(S.nextSlot(L(2026,12,11,15,1)), 2026,12,14,9));
t('lịch: thứ 2 08:00 -> 9:00', () => eq(S.nextSlot(L(2026,12,14,8,0)), 2026,12,14,9));
t('lịch: đúng 9:00 -> 12:00 (nghiêm ngặt >now)', () => eq(S.nextSlot(L(2026,12,14,9,0)), 2026,12,14,12));
t('lịch: đúng 12:00 -> 15:00', () => eq(S.nextSlot(L(2026,12,14,12,0)), 2026,12,14,15));
t('lịch: 15:00 thứ 2 -> thứ 3 9:00', () => eq(S.nextSlot(L(2026,12,14,15,0)), 2026,12,15,9));
t('lịch: chủ nhật -> thứ 2 9:00', () => eq(S.nextSlot(L(2026,12,13,10,0)), 2026,12,14,9));
t('lịch: thứ 7 -> thứ 2 9:00', () => eq(S.nextSlot(L(2026,12,12,9,30)), 2026,12,14,9));
t('lịch: thứ 6 11:00 -> 12:00', () => eq(S.nextSlot(L(2026,12,11,11,0)), 2026,12,11,12));
t('lịch: giờ tuỳ chỉnh', () => eq(S.nextSlot(L(2026,12,14,10,0), [8, 14]), 2026,12,14,14));
t('lịch: giây/ms = 0', () => { const d = S.nextSlot(new Date(2026, 11, 14, 8, 15, 33, 456)); assert.strictEqual(d.getSeconds(), 0); assert.strictEqual(d.getMilliseconds(), 0); });
t('isSlotFresh: không chạy bù', () => {
  const slot = L(2026,12,14,9).getTime();
  assert(S.isSlotFresh(slot + 5000, slot)); assert(S.isSlotFresh(slot + 600000, slot));
  assert(!S.isSlotFresh(slot + 600001, slot)); assert(!S.isSlotFresh(slot + 3 * 3600000, slot));
  assert(S.isSlotFresh(slot - 30000, slot)); assert(!S.isSlotFresh(slot - 120000, slot));
});
t('beforeCutoff 17:00', () => { assert(S.beforeCutoff(L(2026,12,14,16,59))); assert(!S.beforeCutoff(L(2026,12,14,17,0))); assert(!S.beforeCutoff(L(2026,12,14,18,0))); assert(S.beforeCutoff(L(2026,12,14,9,0))); });

const now = L(2026,12,14,10);
const P = (row, id, date, extra) => ({ row, id, url: 'https://www.facebook.com/x/posts/' + id, label: 'B' + row, date, ...extra });
t('pickPosts: lọc 30 ngày, giữ thứ tự', () => {
  const posts = [P(2,'a','2026-10-01'), P(3,'b','2026-11-14'), P(4,'c','2026-12-14'), P(5,'d','2026-12-01')];
  const r = S.pickPosts(posts, 30, now);
  assert(!r.posts.some(p => p.id === 'a')); assert(r.posts.some(p => p.id === 'c') && r.posts.some(p => p.id === 'd'));
  const ids = r.posts.map(p => p.id); assert.deepStrictEqual(ids, [...ids].sort((x, y) => posts.findIndex(p => p.id === x) - posts.findIndex(p => p.id === y)));
  assert.strictEqual(r.errors.length, 0);
});
t('pickPosts: ranh giới 30 ngày theo ngày', () => {
  const r = S.pickPosts([P(2,'in','2026-11-14'), P(3,'out','2026-11-13')], 30, now);
  assert.deepStrictEqual(r.posts.map(p => p.id), ['in']);
});
t('pickPosts: bài thiếu ngày -> errors có số dòng, KHÔNG fallback 20 bài', () => {
  const posts = []; for (let i = 0; i < 25; i++) posts.push(P(i + 2, 'p' + i, null));
  const r = S.pickPosts(posts, 30, now);
  assert.strictEqual(r.posts.length, 0); assert.strictEqual(r.errors.length, 25);
  assert(/Dòng 2\b/.test(r.errors[0].error)); assert.strictEqual(r.errors[0].row, 2);
});
t('pickPosts: ngày sai định dạng -> lỗi; ngày lẫn lộn', () => {
  const r = S.pickPosts([P(2,'ok','2026-12-10'), P(3,'bad','không phải ngày'), P(4,'nil',null), P(5,'empty','')], 30, now);
  assert.deepStrictEqual(r.posts.map(p => p.id), ['ok']); assert.deepStrictEqual(r.errors.map(e => e.row), [3,4,5]);
});
t('pickPosts: bài ở tương lai xa bị loại', () => {
  const r = S.pickPosts([P(2,'f','2027-03-01'), P(3,'t','2026-12-15')], 30, now);
  assert.deepStrictEqual(r.posts.map(p => p.id), ['t']);
});
t('pickAll: bỏ trùng id, giữ thứ tự', () => {
  const r = S.pickAll([P(2,'a','2026-01-01'), P(3,'b',null), P(4,'a','2026-01-01')]);
  assert.deepStrictEqual(r.map(p => p.id), ['a','b']);
});
t('splitBudget', () => {
  const r = S.splitBudget(30, 7); assert.strictEqual(r.length, 7); assert.strictEqual(r.reduce((a, b) => a + b, 0), 30);
  assert(Math.max(...r) - Math.min(...r) <= 1); assert.deepStrictEqual(r, [5,5,4,4,4,4,4]);
  assert.deepStrictEqual(S.splitBudget(2, 5), [1,1,0,0,0]); assert.deepStrictEqual(S.splitBudget(10, 1), [10]); assert.deepStrictEqual(S.splitBudget(5, 0), []);
  assert.deepStrictEqual(S.splitBudget(null, 3), [Infinity, Infinity, Infinity]); assert.deepStrictEqual(S.splitBudget(undefined, 2), [Infinity, Infinity]);
});
t('diffPost', () => {
  assert.deepStrictEqual(S.diffPost(null, ['a','b'], 2), { newKeys: ['a','b'], unchanged: false });
  assert.deepStrictEqual(S.diffPost({ count: 2, keys: ['a','b'] }, ['b','a'], 2), { newKeys: [], unchanged: true });
  assert.deepStrictEqual(S.diffPost({ count: 2, keys: ['a','b'] }, ['a','b','c'], 3), { newKeys: ['c'], unchanged: false });
  assert.strictEqual(S.diffPost({ count: 2, keys: ['a','b'] }, ['a','b'], 3).unchanged, false);
  assert.deepStrictEqual(S.diffPost({ count: 5, keys: ['a','b'] }, ['a','b'], 2), { newKeys: [], unchanged: false }); // đếm lệch -> không coi là không đổi
});
const person = (k, extra) => ({ name: k, author_key: k, ...extra });
t('filterPeople: seeding luôn bị loại, known bị loại trừ existing', () => {
  const ppl = [person('fbid:1'), person('fbid:2'), person('fbid:3', { existing: true }), person('fbid:4', { existing: true }), person('fbid:5')];
  const r = S.filterPeople(ppl, { excluded: new Set(['fbid:4']), known: ['fbid:2', 'fbid:3'] });
  assert.deepStrictEqual(r.people.map(p => p.author_key), ['fbid:1', 'fbid:3', 'fbid:5']);
  assert.strictEqual(r.skippedExcluded, 1); assert.strictEqual(r.skippedKnown, 1);
});
t('filterPeople: tham số rỗng/thiếu', () => {
  const ppl = [person('fbid:1')];
  assert.strictEqual(S.filterPeople(ppl, {}).people.length, 1); assert.strictEqual(S.filterPeople(ppl, { excluded: [], known: new Set() }).people.length, 1);
  assert.strictEqual(S.filterPeople([], { excluded: ['x'] }).people.length, 0);
});
t('fullPending', () => {
  assert.deepStrictEqual(S.fullPending(['a','b','c','d'], ['b','a']), ['c','d']); assert.deepStrictEqual(S.fullPending(['a'], ['a']), []); assert.deepStrictEqual(S.fullPending(['a','b'], []), ['a','b']);
  assert.deepStrictEqual(S.fullPending(['a','b'], ['zzz']), ['a','b']);
});
t('pushError: giới hạn nhưng đếm đủ', () => {
  const e = {}; for (let i = 0; i < 250; i++) S.pushError(e, 'profiles', { name: 'n' + i });
  S.pushError(e, 'posts', { row: 3 });
  assert.strictEqual(e.profiles.length, 200); assert.strictEqual(e.counts.profiles, 250); assert.strictEqual(e.posts.length, 1); assert.strictEqual(e.counts.posts, 1);
  const f = {}; for (let i = 0; i < 5; i++) S.pushError(f, 'missingPhones', { i }, 3); assert.strictEqual(f.missingPhones.length, 3); assert.strictEqual(f.counts.missingPhones, 5);
});

t('doneKeys (N4): chỉ người đã quét hoặc có SĐT, bỏ trùng', () => {
  const ppl = [person('a', { scanned: true }), person('b', { phones: ['0901234567'] }), person('c'), person('d', { phones: [] }), person('a', { scanned: true })];
  assert.deepStrictEqual(S.doneKeys(ppl).sort(), ['a', 'b']);
  assert.deepStrictEqual(S.doneKeys([]), []); assert.deepStrictEqual(S.doneKeys(null), []);
});
t('mergeSeen (N6): hợp tập cũ và mới, không trùng', () => {
  const r = S.mergeSeen({ count: 3, keys: ['a', 'b'] }, ['b', 'c'], 5, 123);
  assert.deepStrictEqual(r.keys.sort(), ['a', 'b', 'c']); assert.strictEqual(r.count, 5); assert.strictEqual(r.at, 123);
  assert.deepStrictEqual(S.mergeSeen(null, ['x', 'x'], 1, 1).keys, ['x']);
  assert.deepStrictEqual(S.mergeSeen({ count: 1, keys: ['a'] }, [], 1, 1).keys, ['a']);
});
t('fullFinished (N1)', () => {
  assert.strictEqual(S.fullFinished(['a', 'b'], ['a', 'b']), true); assert.strictEqual(S.fullFinished(['a', 'b'], ['a']), false); assert.strictEqual(S.fullFinished([], []), true);
});
t('dropFailedRecord (N1): bỏ dòng lỗi cũ, trừ failed và errors.posts', () => {
  const rows = [{ id: 'a', ok: true }, { id: 'b', ok: false, error: 'x' }, { id: 'c', ok: false }];
  const summary = { failed: 2, errors: { posts: [{ id: 'b' }, { id: 'c' }, { id: 'b' }], counts: { posts: 3 } } };
  const out = S.dropFailedRecord(rows, summary, 'b');
  assert.deepStrictEqual(out.map(r => r.id), ['a', 'c']); assert.strictEqual(summary.failed, 1);
  assert.deepStrictEqual(summary.errors.posts.map(e => e.id), ['c']); assert.strictEqual(summary.errors.counts.posts, 1);
  const s2 = { failed: 0, errors: { posts: [], counts: { posts: 0 } } };
  assert.deepStrictEqual(S.dropFailedRecord([{ id: 'a', ok: true }], s2, 'a').length, 1); assert.strictEqual(s2.failed, 0);
  const s3 = { failed: 0, errors: { posts: [{ id: 'z' }], counts: { posts: 0 } } };
  S.dropFailedRecord([{ id: 'z', ok: false }], s3, 'z'); assert.strictEqual(s3.failed, 0); assert.strictEqual(s3.errors.counts.posts, 0);
});

t('isAnon, bumpFails (M1)', () => {
  assert(S.isAnon('Ẩn danh (0901234567)')); assert(S.isAnon('ẩn danh')); assert(!S.isAnon('Nguyễn Ẩn danh')); assert(!S.isAnon(''));
  const f0 = { a: 1 }; const f1 = S.bumpFails(f0, 'a', 500); assert.strictEqual(f1.a.n, 2); assert.strictEqual(f1.a.at, 500); assert.strictEqual(f0.a, 1); const f2 = S.bumpFails(null, 'b', 9); assert.deepStrictEqual(f2.b, { n: 1, at: 9 }); assert.strictEqual(S.bumpFails(f2, 'b', 10).b.n, 2);
});
t('applyKnown (M1/M2): scannedAnywhere kiểm TRƯỚC pending; pending đã có trong seen thì bỏ', () => {
  const ppl = [person('k'), person('both'), person('pend'), person('pendSeen'), person('plain')];
  const orig = JSON.stringify(ppl);
  const r = S.applyKnown(ppl, { keys: ['k'], pending: ['both', 'pend', 'pendSeen'], scannedAnywhere: new Set(['both']), seenKeys: ['pendSeen'] });
  const m = Object.fromEntries(r.map(p => [p.author_key, p]));
  assert.strictEqual(m.k.noScan, undefined); assert.strictEqual(m.k.existing, undefined);
  assert.strictEqual(m.both.noScan, true); assert.strictEqual(m.both.skipped_scan, true); assert.notStrictEqual(m.both.scanned, true); assert.notStrictEqual(m.both.existing, true);
  assert.strictEqual(m.pend.existing, true); assert.notStrictEqual(m.pend.noScan, true);
  assert.notStrictEqual(m.pendSeen.existing, true);
  assert.strictEqual(m.plain.existing, undefined); assert.strictEqual(JSON.stringify(ppl), orig);
  assert.strictEqual(S.applyKnown(ppl, {}).length, 5);
});
t('finishedKeys (M1): ẩn danh, khóa trang, lỗi >=2, noScan, đã quét, có SĐT', () => {
  const ppl = [person('a', { scanned: true }), person('b', { phones: ['0901234567'] }), person('c', { name: 'Ẩn danh (0912345678)' }), person('d', { locked: true }), person('e'), person('f'), person('g', { noScan: true }), person('a', { scanned: true })];
  const r = S.finishedKeys(ppl, { fails: { e: { n: 2, at: 1 }, f: { n: 1, at: 1 } } });
  assert.deepStrictEqual(r.sort(), ['a', 'b', 'c', 'd', 'e', 'g']);
  assert.deepStrictEqual(S.finishedKeys([person('x')], {}), []); assert.deepStrictEqual(S.finishedKeys([person('x')], { fails: { x: { n: 1, at: 1 } } }), []);
  assert.deepStrictEqual(S.finishedKeys([person('x')], { fails: { x: { n: 3, at: 1 } }, failLimit: 3 }), ['x']);
});

t('L3: clearFail, pruneFails, failCount', () => {
  const f = { a: { n: 2, at: 1000 }, b: { n: 1, at: 9e12 }, c: 3, d: { n: 5 } };
  const c = S.clearFail(f, 'a'); assert(!('a' in c)); assert('a' in f);
  const now = 9e12 + 1000, p = S.pruneFails(f, now);
  assert.deepStrictEqual(Object.keys(p), ['b']);
  assert.deepStrictEqual(Object.keys(S.pruneFails({ x: { n: 1, at: now - 6 * 86400000 }, y: { n: 1, at: now - 8 * 86400000 } }, now)), ['x']);
  assert.strictEqual(S.failCount(3), 3); assert.strictEqual(S.failCount({ n: 4 }), 4); assert.strictEqual(S.failCount(undefined), 0); assert.strictEqual(S.failCount({}), 0);
  assert.deepStrictEqual(S.pruneFails(null, 1), {});
});
t('L3: lỗi 2 lần rồi quét thành công thì không còn finished', () => {
  let f = S.bumpFails(S.bumpFails({}, 'k', 1), 'k', 2);
  assert.deepStrictEqual(S.finishedKeys([person('k')], { fails: f }), ['k']);
  f = S.clearFail(f, 'k'); assert.deepStrictEqual(S.finishedKeys([person('k')], { fails: f }), []);
});
console.log('\n' + n + ' test pass');
