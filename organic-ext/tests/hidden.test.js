'use strict';
// Test hàm thuần cho theo dõi thời gian tab bị ẩn (auto.js + schedule.js + hợp đồng background.js): node tests/hidden.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const A = require('../extension/auto.js');
const S = require('../extension/schedule.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('accumulateHidden: luôn visible -> hiddenMs = 0, không dừng', () => {
  let st = { hiddenSince: null, hiddenMs: 0 };
  for (const ts of [1000, 2000, 5000, 10000]) {
    st = A.accumulateHidden(st, false, ts);
    assert.strictEqual(st.hiddenSince, null);
    assert.strictEqual(st.hiddenMs, 0);
    assert.strictEqual(st.stopped, false);
  }
  const fin = A.finalizeHidden(st, 12000);
  assert.strictEqual(fin.hiddenMs, 0);
  assert.strictEqual(fin.hiddenSince, null);
});

t('accumulateHidden: cộng dồn khi chuyển hidden -> visible (nhiều đoạn nhỏ cộng lại > 5s)', () => {
  let st = { hiddenSince: null, hiddenMs: 0 };
  st = A.accumulateHidden(st, true, 1000);
  assert.strictEqual(st.hiddenSince, 1000);
  assert.strictEqual(st.hiddenMs, 0);
  assert.strictEqual(st.stopped, false);

  st = A.accumulateHidden(st, true, 3000);
  assert.strictEqual(st.hiddenSince, 1000);
  assert.strictEqual(st.hiddenMs, 0);
  assert.strictEqual(st.stopped, false);

  // Chuyển sang visible tại 4000 -> cộng 3000ms
  st = A.accumulateHidden(st, false, 4000);
  assert.strictEqual(st.hiddenSince, null);
  assert.strictEqual(st.hiddenMs, 3000);

  // Đoạn ẩn thứ 2: 6000 -> 9500 -> cộng thêm 3500ms => tổng 6500ms
  st = A.accumulateHidden(st, true, 6000);
  st = A.accumulateHidden(st, false, 9500);
  assert.strictEqual(st.hiddenMs, 6500);
  assert.strictEqual(st.stopped, false);

  const fin = A.finalizeHidden(st, 11000);
  assert.strictEqual(fin.hiddenMs, 6500);
});

t('finalizeHidden: cộng dồn đoạn đang ẩn khi kết thúc vòng lặp', () => {
  let st = { hiddenSince: null, hiddenMs: 0 };
  st = A.accumulateHidden(st, true, 1000);
  st = A.accumulateHidden(st, false, 3000); // +2000
  st = A.accumulateHidden(st, true, 5000);  // bắt đầu đoạn 2
  const fin = A.finalizeHidden(st, 9200);   // kết thúc vòng lặp khi vẫn đang ẩn (+4200)
  assert.strictEqual(fin.hiddenMs, 6200);
  assert.strictEqual(fin.hiddenSince, null);
});

t('accumulateHidden: giữ nguyên logic dừng khi ẩn liên tục > 60s', () => {
  let st = { hiddenSince: null, hiddenMs: 0 };
  st = A.accumulateHidden(st, true, 1000);
  st = A.accumulateHidden(st, true, 61000); // đúng 60000ms -> chưa dừng
  assert.strictEqual(st.stopped, false);

  st = A.accumulateHidden(st, true, 61001); // > 60000ms -> dừng
  assert.strictEqual(st.stopped, true);
  const fin = A.finalizeHidden(st, 61001);
  assert.strictEqual(fin.hiddenMs, 60001);
});

t('accumulateHidden: hai đoạn ẩn 40s cách nhau bởi visible -> tổng 80s nhưng không dừng vì không liên tục >60s', () => {
  let st = { hiddenSince: null, hiddenMs: 0 };
  st = A.accumulateHidden(st, true, 0);
  st = A.accumulateHidden(st, true, 40000);
  assert.strictEqual(st.stopped, false);
  st = A.accumulateHidden(st, false, 40000);
  assert.strictEqual(st.hiddenMs, 40000);

  st = A.accumulateHidden(st, true, 50000);
  st = A.accumulateHidden(st, true, 90000);
  assert.strictEqual(st.stopped, false);
  const fin = A.finalizeHidden(st, 90000);
  assert.strictEqual(fin.hiddenMs, 80000);
});

t('accumulateHidden: timestamp = 0 và đồng hồ lùi không sinh số âm', () => {
  let st = A.accumulateHidden(null, true, 0);
  assert.strictEqual(st.hiddenSince, 0);
  st = A.accumulateHidden(st, false, 2500);
  assert.strictEqual(st.hiddenMs, 2500);

  st = A.accumulateHidden(st, true, 5000);
  st = A.accumulateHidden(st, false, 4000); // now < hiddenSince
  assert.strictEqual(st.hiddenMs, 2500);
});

t('appendHiddenReason: chỉ nối khi hiddenMs > 60000, không nối khi đã tải hết bình luận', () => {
  const done = 'Không còn bình luận mới để tải.';
  assert.strictEqual(A.appendHiddenReason(done, 0), done);
  assert.strictEqual(A.appendHiddenReason(done, 65000), done);

  const base = 'Hết thời gian thu thập.';
  assert.strictEqual(A.appendHiddenReason(base, 0), base);
  assert.strictEqual(A.appendHiddenReason(base, 60000), base);

  const warned = A.appendHiddenReason(base, 60001);
  assert(warned.includes(base), 'giữ nguyên reason hiện có');
  assert(warned.includes('cửa sổ từng bị ẩn, dữ liệu có thể thiếu'), 'nối thêm cảnh báo');
  assert.strictEqual(A.appendHiddenReason(warned, 90000), warned, 'không nối lặp');
  assert.strictEqual(A.appendHiddenReason('', 61000), 'cửa sổ từng bị ẩn, dữ liệu có thể thiếu');
});

t('schedule: isHiddenIncomplete, shouldSaveSeen, hiddenWarningText', () => {
  assert.strictEqual(S.isHiddenIncomplete({ hiddenMs: 0 }), false);
  assert.strictEqual(S.isHiddenIncomplete({ hiddenMs: 60000 }), false);
  assert.strictEqual(S.isHiddenIncomplete({}), false);
  assert.strictEqual(S.isHiddenIncomplete({ hiddenMs: 60001 }), true);

  assert.strictEqual(S.shouldSaveSeen({ hiddenMs: 0 }), true);
  assert.strictEqual(S.shouldSaveSeen({ hiddenMs: 60000 }), true);
  assert.strictEqual(S.shouldSaveSeen({}), true);
  assert.strictEqual(S.shouldSaveSeen({ hiddenMs: 60001 }), false);
  assert.strictEqual(S.shouldSaveSeen({ hiddenMs: 72400 }), false);

  assert.strictEqual(S.hiddenWarningText(0), '');
  assert.strictEqual(S.hiddenWarningText(60000), '');
  assert.strictEqual(S.hiddenWarningText(undefined), '');
  assert.strictEqual(S.hiddenWarningText(60001), 'cửa sổ từng bị ẩn 60 giây; dữ liệu có thể thiếu');
  assert.strictEqual(S.hiddenWarningText(72400), 'cửa sổ từng bị ẩn 72 giây; dữ liệu có thể thiếu');
  assert.strictEqual(S.hiddenWarningText(60600), 'cửa sổ từng bị ẩn 61 giây; dữ liệu có thể thiếu');
});

t('mô phỏng luồng bbSeen + notes: bài ẩn >60s chưa tải hết ghi vào row.notes, không đẩy lỗi; đã tải hết không ghi', () => {
  const seenMap = {};
  const errors = { posts: [], profiles: [], missingPhones: [], counts: { posts: 0, profiles: 0, missingPhones: 0 } };
  const postA = { row: 2, id: 'pA', label: 'Bài A', url: 'https://www.facebook.com/x/posts/pA' };
  const postB = { row: 3, id: 'pB', label: 'Bài B', url: 'https://www.facebook.com/x/posts/pB' };
  const postC = { row: 4, id: 'pC', label: 'Bài C', url: 'https://www.facebook.com/x/posts/pC' };

  const applyPost = (post, res, finishedKeys) => {
    const row = { id: post.id, label: post.label, url: post.url, reason: res.reason, hiddenMs: res.hiddenMs };
    const warn = S.hiddenWarningText(res.hiddenMs);
    const finishedAll = String(res.reason || '').startsWith('Không còn bình luận mới');
    if (warn && !finishedAll) {
      row.notes = [warn];
    }
    if (S.shouldSaveSeen(res)) {
      seenMap[post.id] = S.mergeSeen(seenMap[post.id] || null, finishedKeys, res.observed, 100);
    }
    return row;
  };

  const rowA = applyPost(postA, { observed: 3, hiddenMs: 68200, reason: 'Hết thời gian thu thập. · cửa sổ từng bị ẩn, dữ liệu có thể thiếu' }, ['fbid:1']);
  const rowB = applyPost(postB, { observed: 2, hiddenMs: 12000, reason: 'Không còn bình luận mới để tải.' }, ['fbid:2']);
  const rowC = applyPost(postC, { observed: 4, hiddenMs: 65000, reason: 'Không còn bình luận mới để tải.' }, ['fbid:3']);

  assert.strictEqual(Object.hasOwn(seenMap, 'pA'), false, 'bài ẩn >60s không được ghi bbSeen');
  assert.strictEqual(Object.hasOwn(seenMap, 'pB'), true, 'bài thường được ghi bbSeen');
  assert.strictEqual(S.diffPost(seenMap.pA || null, ['fbid:1'], 3).unchanged, false, 'lượt sau bài A sẽ quét lại');
  assert.strictEqual(S.diffPost(seenMap.pB || null, ['fbid:2'], 2).unchanged, true, 'lượt sau bài B không đổi sẽ bỏ qua');
  assert.strictEqual(errors.posts.length, 0);
  assert.strictEqual(errors.counts.posts, 0);
  assert.deepStrictEqual(rowA.notes, ['cửa sổ từng bị ẩn 68 giây; dữ liệu có thể thiếu']);
  assert.strictEqual(rowA.errors, undefined);
  assert.strictEqual(rowB.notes, undefined);
  assert.strictEqual(rowC.notes, undefined);
  assert.strictEqual(rowC.errors, undefined);
});

t('hợp đồng mã nguồn auto.js & background.js', () => {
  const autoSrc = fs.readFileSync(path.join(__dirname, '../extension/auto.js'), 'utf8');
  const bgSrc = fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8');
  assert(/accumulateHidden/.test(autoSrc) && /finalizeHidden/.test(autoSrc) && /appendHiddenReason/.test(autoSrc));
  assert(/hiddenMs/.test(autoSrc));
  assert(/S\.hiddenWarningText/.test(bgSrc));
  assert(/S\.shouldSaveSeen/.test(bgSrc));
  assert(/seenDirty/.test(bgSrc));
});

console.log(`\n${n} test đạt`);
