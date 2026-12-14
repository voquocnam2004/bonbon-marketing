'use strict';
// Test việc 1 (chép kết quả quét giữa dòng cùng authorKey), việc 2 (bổ sung dữ liệu cũ), việc 3 (needClassify/classify): node tests/bosung.test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '../../../apps-script-organic');
const sandbox = { console, SpreadsheetApp: {}, PropertiesService: { getDocumentProperties: () => ({ getProperty: () => null, setProperty() {}, deleteProperty() {} }), getScriptProperties: () => ({ getProperty: () => null }) }, LockService: {}, Session: {}, Utilities: { getUuid: () => 'u' } };
const ctx = vm.createContext(sandbox);
for (const f of ['Bonbon Address + Gara Code.js', 'Bridge.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
const run = code => vm.runInContext(code, ctx);
ctx.__t = {}; let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const NODATA = run('BBD_REPLY_NODATA_');
// bản ghi Organic tối thiểu: v[2] tên, v[3] D, v[5] SĐT, v[6..9] G..J, v[10] K, v[12] M, v[15] P, v[18] S
const rec = o => { const v = Array(24).fill(''); Object.assign(v, { 2: o.name || 'A', 3: o.d || '', 5: o.phone || '', 6: o.gara || '', 7: o.st || '', 8: o.wd || '', 9: o.pv || '', 10: o.k || '', 12: o.m === true ? true : false, 15: o.id || 'L' + o.row, 18: o.s || '' });
  const ci = o.key ? { postId: o.post || 'P1', authorKey: o.key, profileUrl: 'https://www.facebook.com/' + o.key.replace('fbuser:', ''), profileScanned: o.scanned === true } : undefined;
  return { row: o.row, v, y: o.y || '', noteId: o.noNote ? '' : (o.id || 'L' + o.row), snap: Object.assign({ v: 1 }, ci ? { commentImport: ci } : {}, o.snap || {}) }; };
const build = (records, fm) => { ctx.__t.r = records; ctx.__t.fm = fm || (() => []); return run('bbBoSungBuild_(__t.r,__t.fm)'); };
const by = (plan, row) => plan.write.find(w => w.row === row);
const J = x => JSON.parse(JSON.stringify(x));

t('bbLabelJunk_: nhãn Gara–Tên rác bị nhận, tên tốt/nhãn khác thì không', () => {
  assert.strictEqual(run("bbLabelJunk_('Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn')"), true);
  assert.strictEqual(run("bbLabelJunk_('Gara – Tên: Carwash is with Dang Van Luyen')"), true);
  assert.strictEqual(run("bbLabelJunk_('Gara – Tên: Gara Minh Phát')"), false);
  assert.strictEqual(run("bbLabelJunk_('Không phải – Không thấy dấu hiệu gara')"), false);
  assert.strictEqual(run("bbCleanLabel_('Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn?')"), 'Gara');
});

// ---- việc 2
t('2a: có SĐT hợp lệ, D/K trống -> ghi D=Có, K=Done; đã có thì không đụng', () => {
  const p = build([rec({ row: 82, phone: '0901234567' }), rec({ row: 83, phone: '0901234568', d: 'Có', k: 'Done' }), rec({ row: 84, phone: '123' })]);
  assert.deepStrictEqual(J(by(p, 82).cells), { 4: 'Có', 11: 'Done' });
  assert.strictEqual(by(p, 83), undefined); assert.strictEqual(by(p, 84), undefined);
});
t('2a: chỉ điền ô trống (D có sẵn khác -> giữ)', () => {
  const p = build([rec({ row: 5, phone: '0901234567', d: 'Không' })]);
  assert.deepStrictEqual(J(by(p, 5).cells), { 11: 'Done' });
});
t('bỏ qua: M=TRUE, đã có S, tx PREPARED, ô có công thức, lệch neo', () => {
  const rs = [rec({ row: 2, phone: '0901234567', m: true }), rec({ row: 3, phone: '0901234567', s: 'ORG-1' }), rec({ row: 4, phone: '0901234567', snap: { tx: { state: 'PREPARED' } } }), rec({ row: 5, phone: '0901234567' }), rec({ row: 6, phone: '0901234567', noNote: true })];
  const p = build(rs, row => (row === 5 ? Object.assign(Array(25).fill(''), { 3: '=IF(1,1)' }) : []));
  assert.strictEqual(by(p, 2), undefined); assert.strictEqual(by(p, 3), undefined);
  assert.strictEqual(by(p, 4), undefined); assert.ok(p.skip.some(s => s.row === 4 && /PREPARED/.test(s.reason)));
  assert.deepStrictEqual(J(by(p, 5).cells), { 11: 'Done' }); // D có công thức -> bỏ, K vẫn ghi
  assert.strictEqual(by(p, 6), undefined); assert.ok(p.skip.some(s => s.row === 6 && /neo RAW/.test(s.reason)));
});
t('2b: không SĐT, D trống, cùng authorKey đã quét -> chép SĐT/gara/Y, D=Có, K=Done', () => {
  const src = rec({ row: 10, key: 'fbuser:an', scanned: true, phone: '0911222333', gara: 'Gara Minh Phát', st: '12 Lê Lợi', pv: 'Tp Hà Nội', y: 'Gara – Tên: Gara Minh Phát' });
  const dst = rec({ row: 130, key: 'fbuser:an', post: 'P2', scanned: true });
  const p = build([src, dst]);
  assert.deepStrictEqual(J(by(p, 130).cells), { 4: 'Có', 6: '0911222333', 7: 'Gara Minh Phát', 8: '12 Lê Lợi', 10: 'Tp Hà Nội', 11: 'Done', 25: 'Gara – Tên: Gara Minh Phát' });
});
t('2b: nguồn đã quét không có gì (D=NODATA, Y=Không phải) -> D=NODATA + Y; nguồn trống trơn (chỉ cờ) -> không chép', () => {
  const src = rec({ row: 10, key: 'fbuser:b', scanned: true, d: NODATA, y: 'Không phải – Không thấy dấu hiệu gara' });
  const dst = rec({ row: 11, key: 'fbuser:b', post: 'P2' });
  assert.deepStrictEqual(J(by(build([src, dst]), 11).cells), { 4: NODATA, 25: 'Không phải – Không thấy dấu hiệu gara' });
  const empty = rec({ row: 10, key: 'fbuser:c', scanned: true }), dst2 = rec({ row: 11, key: 'fbuser:c', post: 'P2' });
  assert.strictEqual(by(build([empty, dst2]), 11), undefined);
});
t('2b: nguồn chưa quét (profileScanned không true) hoặc khác authorKey -> không chép', () => {
  const src = rec({ row: 10, key: 'fbuser:d', scanned: false, phone: '0911222333' }), other = rec({ row: 12, key: 'fbuser:zz', scanned: true, phone: '0911222000' });
  assert.strictEqual(by(build([src, other, rec({ row: 11, key: 'fbuser:d', post: 'P2' })]), 11), undefined);
});
t('2b: dòng đích có G/địa chỉ riêng -> không đè, không NODATA sai', () => {
  const src = rec({ row: 10, key: 'fbuser:e', scanned: true, d: NODATA });
  const dst = rec({ row: 11, key: 'fbuser:e', post: 'P2', gara: 'Gara Tự Nhập' });
  assert.strictEqual(by(build([src, dst]), 11), undefined);
});
t('2b: D đã có -> chỉ chép Y (nếu trống) từ nguồn có nhãn tốt', () => {
  const src = rec({ row: 10, key: 'fbuser:f', scanned: true, phone: '0911222333', y: 'Có thể – 5 từ khóa gara trong bio/bài' });
  const dst = rec({ row: 11, key: 'fbuser:f', post: 'P2', d: 'Có', phone: '0911222333', k: 'Done' });
  assert.deepStrictEqual(J(by(build([src, dst]), 11).cells), { 25: 'Có thể – 5 từ khóa gara trong bio/bài' });
});
t('2c: Y rác -> xoá (giá trị rỗng); Y tốt giữ; Y có công thức giữ', () => {
  const p = build([rec({ row: 75, key: 'fbuser:g', y: 'Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn' }), rec({ row: 76, key: 'fbuser:h', y: 'Gara – Tên: Gara Hai Anh' }), rec({ row: 77, key: 'fbuser:i', y: 'Gara – Tên: abc xyz?' })], row => (row === 77 ? Object.assign(Array(25).fill(''), { 24: '=A1' }) : []));
  assert.deepStrictEqual(J(by(p, 75).cells), { 25: '' }); assert.strictEqual(by(p, 75).kinds.join(), 'c');
  assert.strictEqual(by(p, 76), undefined); assert.strictEqual(by(p, 77), undefined);
});
t('báo cáo xem trước chỉ có tên + số dòng + cột, chia lô 60 và conLai', () => {
  const rs = Array.from({ length: 70 }, (_, i) => rec({ row: i + 2, phone: '0901234567' }));
  ctx.__t.p = build(rs); const rep = J(run('bbBoSungReport_(__t.p)'));
  assert.strictEqual(rep.tongDongSeGhi, 70); assert.strictEqual(rep.loNay, 60); assert.strictEqual(rep.conLaiSauLoNay, 10);
  assert.ok(!JSON.stringify(rep).includes('0901234567')); assert.deepStrictEqual(Object.keys(rep.dongSeGhi[0]).sort(), ['cot', 'junkBefore', 'loai', 'row', 'ten']);
});

// ---- việc 1: bbDesktopPlan_ với cờ skipped_scan
const post = { id: 'P2', url: 'https://fb/p2', label: 'Bài 2', row: 3 };
function plan(records, people) {
  Object.assign(ctx.__t, { records, people, post });
  run(`bbDesktopPosts_=()=>[__t.post];bbDesktopSeeding_=()=>({keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]});bbAddrTable_=()=>[];bb81Enabled=()=>false;
    bb82ReadRaw=()=>({raw:{getLastRow:()=>200,getRange:(r,c)=>({getFormulas:()=>[Array(8).fill('')],getValue:()=>'',getValues:()=>__t.records.length?Array.from({length:199},(_,i)=>[(__t.records.find(x=>x.row===i+2)||{y:''}).y]):[]})},records:__t.records});`);
  return J(run("(()=>{const x=bbDesktopPlan_(null,{postId:__t.post.id,postUrl:__t.post.url,ownerUrl:'https://www.facebook.com/owner',people:__t.people});return {add:x.add.map(p=>({key:p.key,phones:p.phones,gara:p.gara,reply:p.reply,label:p.label,street:p.addr.street,from:p.copiedFrom})),updates:x.updates.map(u=>({row:u.row,cells:u.cells})),copied:x.copiedFromScanned,handover:x.handoverSkipped};})()"));
}
const person = (key, extra) => Object.assign({ name: 'Nguyễn An', profile_url: 'https://www.facebook.com/' + key.replace('fbuser:', ''), author_key: key, phones: [], skipped_scan: true }, extra);
t('1: skipped_scan + dòng cũ đã quét có SĐT/gara/Y -> dòng mới nhận kết quả', () => {
  const src = rec({ row: 10, key: 'fbuser:an', scanned: true, phone: '0911222333', gara: 'Gara Minh Phát', y: 'Gara – Tên: Gara Minh Phát' });
  const r = plan([src], [person('fbuser:an')]);
  assert.strictEqual(r.copied, 1); assert.deepStrictEqual(r.add[0].phones, ['0911222333']); assert.strictEqual(r.add[0].gara, 'Gara Minh Phát');
  assert.strictEqual(r.add[0].reply, 'Có'); assert.strictEqual(r.add[0].label, 'Gara – Tên: Gara Minh Phát'); assert.strictEqual(r.add[0].from, 10);
});
t('1: nguồn quét không có gì (D=NODATA) -> dòng mới Phản hồi NODATA', () => {
  const src = rec({ row: 10, key: 'fbuser:bo', scanned: true, d: NODATA, y: 'Không phải – Không thấy dấu hiệu gara' });
  const r = plan([src], [person('fbuser:bo')]);
  assert.strictEqual(r.add[0].reply, NODATA); assert.deepStrictEqual(r.add[0].phones, []);
});
t('1: không có cờ skipped_scan -> không chép; nguồn trống trơn -> không chép', () => {
  const src = rec({ row: 10, key: 'fbuser:an', scanned: true, phone: '0911222333' });
  assert.strictEqual(plan([src], [person('fbuser:an', { skipped_scan: false })]).copied, 0);
  assert.strictEqual(plan([rec({ row: 10, key: 'fbuser:an', scanned: true })], [person('fbuser:an')]).copied, 0);
});
t('1: dòng cùng bài đang có -> chỉ điền ô trống (D/K/F/Y), nguồn lấy từ dòng bài khác', () => {
  const src = rec({ row: 10, key: 'fbuser:an', post: 'P1', scanned: true, phone: '0911222333', y: 'Có thể – 3 từ khóa gara trong bio/bài' });
  const cur = rec({ row: 130, key: 'fbuser:an', post: 'P2', gara: 'Giữ nguyên' });
  const r = plan([src, cur], [person('fbuser:an')]);
  assert.deepStrictEqual(r.updates[0].cells[4], 'Có'); assert.strictEqual(r.updates[0].cells[11], 'Done'); assert.strictEqual(r.updates[0].cells[6], '0911222333');
  assert.strictEqual(r.updates[0].cells[7], undefined); assert.strictEqual(r.updates[0].cells[25], 'Có thể – 3 từ khóa gara trong bio/bài');
});
t('1: dòng đang bàn giao (PREPARED) -> không ghi ô liên hệ (D/F/K), Y vẫn điền', () => {
  const src = rec({ row: 10, key: 'fbuser:an', post: 'P1', scanned: true, phone: '0911222333', y: 'Có thể – 3 từ khóa gara trong bio/bài' });
  const cur = rec({ row: 130, key: 'fbuser:an', post: 'P2', snap: { tx: { state: 'PREPARED' } } });
  const r = plan([src, cur], [person('fbuser:an')]);
  assert.strictEqual(r.handover, 1); assert.deepStrictEqual(Object.keys(r.updates[0].cells).filter(c => c !== '24'), ['25']);
});
t('1: nhãn rác ở nguồn không được chép sang dòng mới', () => {
  const src = rec({ row: 10, key: 'fbuser:an', scanned: true, phone: '0911222333', y: 'Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn' });
  assert.strictEqual(plan([src], [person('fbuser:an')]).add[0].label, '');
});

// ---- việc 3
t('3 needClassify: chọn người có authorKey, Y trống, chưa lưu trữ; bỏ key đã có nhãn tốt; tối đa 40; đếm noKey', () => {
  const rs = [rec({ row: 2, name: 'Cũ nhập tay' }), rec({ row: 3, key: 'fbuser:a1', name: 'A1' }), rec({ row: 4, key: 'fbuser:a1', name: 'A1', post: 'P2' }), rec({ row: 5, key: 'fbuser:l1', name: 'L1' }), rec({ row: 6, key: 'fbuser:l1', name: 'L1', y: 'Không phải – x', post: 'P2' }), rec({ row: 7, key: 'fbuser:m1', name: 'M1', m: true }), rec({ row: 8, key: 'fbuser:j1', name: 'J1', y: 'Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn' })];
  for (let i = 0; i < 45; i++) rs.push(rec({ row: 20 + i, key: 'fbuser:x' + i, name: 'X' + i }));
  Object.assign(ctx.__t, { records: rs });
  run("bbDesktopSeeding_=()=>({keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]});bb82ReadRaw=()=>({raw:{getLastRow:()=>100,getRange:()=>({getValues:()=>Array.from({length:99},(_,i)=>[(__t.records.find(x=>x.row===i+2)||{y:''}).y])})},records:__t.records});");
  run('__t.records.forEach(r=>{});');
  const out = J(run('bbNeedClassify_(null)'));
  assert.strictEqual(out.people.length, 40); assert.strictEqual(out.total, 46); assert.strictEqual(out.noKey, 1);
  const keys = out.people.map(p => p.author_key);
  assert.ok(keys.includes('fbuser:a1') && keys.includes('fbuser:x0')); assert.ok(!keys.includes('fbuser:l1')); assert.ok(!keys.includes('fbuser:m1'));
  assert.strictEqual(keys.filter(k => k === 'fbuser:a1').length, 1); assert.deepStrictEqual(Object.keys(out.people[0]).sort(), ['author_key', 'name', 'postId', 'profile_url', 'row']);
});
t('3 classify: chỉ điền Y (+gara/địa chỉ trống); bỏ lưu trữ; dòng khoá chỉ điền Y; không đè', () => {
  const rs = [rec({ row: 2, key: 'fbuser:k1' }), rec({ row: 3, key: 'fbuser:k1', post: 'P2', gara: 'Đã có', y: '' }), rec({ row: 4, key: 'fbuser:k1', post: 'P3', m: true }), rec({ row: 5, key: 'fbuser:k1', post: 'P4', s: 'ORG-9' }), rec({ row: 6, key: 'fbuser:k2', y: 'Có thể – cũ' })];
  const items = new Map([['fbuser:k1', { label: 'Gara – Tên: Gara Hai Anh', gara: 'Gara Hai Anh', addr: { street: '1 A', ward: '', province: 'Tp Hà Nội' } }], ['fbuser:k2', { label: 'Gara', gara: '', addr: { street: '', ward: '', province: '' } }]]);
  Object.assign(ctx.__t, { rs, items });
  const out = J(run('bbClassifyBuild_(__t.rs,__t.items,new Set(),()=>[],false)'));
  const u = r => out.updates.find(x => x.row === r);
  assert.deepStrictEqual(u(2).cells, { 7: 'Gara Hai Anh', 8: '1 A', 10: 'Tp Hà Nội', 25: 'Gara – Tên: Gara Hai Anh' });
  assert.deepStrictEqual(u(3).cells, { 8: '1 A', 10: 'Tp Hà Nội', 25: 'Gara – Tên: Gara Hai Anh' });
  assert.strictEqual(u(4), undefined); assert.deepStrictEqual(u(5).cells, { 25: 'Gara – Tên: Gara Hai Anh' }); assert.strictEqual(u(6), undefined);
});
t('3 classify: ô Y công thức/seeding/neo lỗi -> bỏ qua', () => {
  const rs = [rec({ row: 2, key: 'fbuser:k1' }), rec({ row: 3, key: 'fbuser:k1', post: 'P2', noNote: true })];
  Object.assign(ctx.__t, { rs, items: new Map([['fbuser:k1', { label: 'Gara', gara: '', addr: { street: '', ward: '', province: '' } }]]) });
  const o = J(run("bbClassifyBuild_(__t.rs,__t.items,new Set(),row=>row===2?Object.assign(Array(25).fill(''),{24:'=A1'}):[],false)"));
  assert.strictEqual(o.updates.length, 0); assert.strictEqual(o.skipped.length, 1);
  assert.strictEqual(J(run("bbClassifyBuild_(__t.rs,__t.items,new Set(['fbuser:k1']),()=>[],false)")).updates.length, 0);
});
t('3 classify (kế hoạch đầy đủ): trang khóa / không đủ dấu hiệu -> nhãn trung hòa; nhãn rác được làm sạch', () => {
  const rs = [rec({ row: 2, key: 'fbuser:k1' }), rec({ row: 3, key: 'fbuser:k2' }), rec({ row: 4, key: 'fbuser:k3' })];
  Object.assign(ctx.__t, { records: rs });
  run("bbDesktopSeeding_=()=>({keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]});bbAddrTable_=()=>[];bb81Enabled=()=>false;bb82ReadRaw=()=>({raw:{getLastRow:()=>10,getRange:()=>({getValues:()=>Array.from({length:9},()=>['']),getFormulas:()=>Array.from({length:9},()=>Array(25).fill(''))})},records:__t.records});");
  const u = k => ({ profile_url: 'https://www.facebook.com/' + k, author_key: 'fbuser:' + k });
  ctx.__t.body = { people: [Object.assign(u('k1'), { locked: true, gara_label: '' }), Object.assign(u('k2'), { gara_label: 'Gara', gara_reason: 'Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn' }), Object.assign(u('k3'), { gara_label: '' })] };
  const p = J(run('bbClassifyPlan_(null,__t.body)'));
  assert.strictEqual(p.updates.find(x => x.row === 2).cells[25], 'Chưa rõ – trang cá nhân bị khóa');
  assert.strictEqual(p.updates.find(x => x.row === 3).cells[25], 'Gara');
  assert.strictEqual(p.updates.find(x => x.row === 4).cells[25], 'Chưa rõ – không đủ dấu hiệu');
});

// ---- vòng sửa 1 sau QA: C1, C2, M2, M3
t('M3: BBD_SENTENCE_ hẹp: bắt câu rõ ràng, KHÔNG bắt tên gara có từ ngắn (qua/ngay/bang/de/ma/se)', () => {
  for (const x of ['Rửa xe tại nhà rồi lau khô ngay bằng khăn', 'Gara A rồi B', 'Rửa xe bằng khăn mà không cần nước']) assert.strictEqual(run(`bbLabelJunk_('Gara – Tên: ${x}')`), true, x);
  for (const x of ['Gara Qua Ngay Auto', 'Gara Bang Auto Care', 'Rửa xe De Ma Se Auto', 'Gara Minh Phát']) assert.strictEqual(run(`bbLabelJunk_('Gara – Tên: ${x}')`), false, x);
});
t('C2: (a) bỏ seeding, ẩn danh, Y "Không phải" -> lyDoBoQua; dòng còn lại vẫn Có/Done', () => {
  const rs = [rec({ row: 2, key: 'fbuser:s1', phone: '0901234567' }), rec({ row: 3, key: 'fbuser:p1', phone: '0901234568', y: 'Không phải – Không thấy dấu hiệu gara' }), rec({ row: 4, key: 'fbuser:ok', phone: '0901234569' }), rec({ row: 5, name: 'Người tham gia ẩn danh', phone: '0901234560' })];
  Object.assign(ctx.__t, { r: rs, sk: new Set(['fbuser:s1']), fm: () => [] });
  const p = J(run('bbBoSungBuild_(__t.r,__t.fm,__t.sk)'));
  assert.deepStrictEqual(p.write.map(w => w.row), [4]); assert.deepStrictEqual(p.write[0].cells, { 4: 'Có', 11: 'Done' });
  assert.deepStrictEqual(p.lyDoBoQua.map(x => x.row), [2, 3, 5]);
  assert.ok(/seeding/.test(p.lyDoBoQua[0].reason) && /Không phải/.test(p.lyDoBoQua[1].reason) && /ẩn danh/.test(p.lyDoBoQua[2].reason));
  ctx.__t.pl = { write: p.write, skip: p.skip, lyDoBoQua: p.lyDoBoQua }; const rep = J(run('bbBoSungReport_(__t.pl)'));
  assert.strictEqual(rep.lyDoBoQua.length, 3); assert.ok(!JSON.stringify(rep).includes('0901234569'));
});
t('M3: báo cáo lưu junkBefore cho dòng xoá Y', () => {
  Object.assign(ctx.__t, { r: [rec({ row: 75, key: 'fbuser:g', y: 'Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn' })], fm: () => [] });
  const p = J(run('bbBoSungBuild_(__t.r,__t.fm,new Set())'));
  assert.strictEqual(p.write[0].junkBefore, 'Gara – Tên: Rửa xe tại nhà rồi lau khô ngay bằng khăn');
  ctx.__t.pl = p; assert.strictEqual(J(run('bbBoSungReport_(__t.pl)')).dongSeGhi[0].junkBefore, p.write[0].junkBefore);
});
t('C1: needClassify bỏ dòng đã có S hoặc tx PREPARED', () => {
  const rs = [rec({ row: 2, key: 'fbuser:a', name: 'A' }), rec({ row: 3, key: 'fbuser:b', name: 'B', s: 'ORG-1' }), rec({ row: 4, key: 'fbuser:c', name: 'C', snap: { tx: { state: 'PREPARED' } } })];
  Object.assign(ctx.__t, { records: rs });
  run("bbDesktopSeeding_=()=>({keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]});bb82ReadRaw=()=>({raw:{getLastRow:()=>10,getRange:()=>({getValues:()=>Array.from({length:9},()=>[''])})},records:__t.records});");
  assert.deepStrictEqual(J(run('bbNeedClassify_(null)')).people.map(p => p.author_key), ['fbuser:a']);
});
t('C1: classify qua hàng đợi mang cờ locked -> nhãn "bị khóa"; không locked/không nhãn -> "không đủ dấu hiệu"', () => {
  const store = {};
  run("PropertiesService.getScriptProperties=()=>({getProperties:()=>__t.store,setProperty:(k,v)=>{__t.store[k]=v;},getProperty:k=>__t.store[k]||null});");
  ctx.__t.store = store;
  const rs = [rec({ row: 2, key: 'fbuser:k1' }), rec({ row: 3, key: 'fbuser:k2' })];
  Object.assign(ctx.__t, { records: rs });
  run("bbDesktopSeeding_=()=>({keys:new Set(),names:new Set(),entries:[],warnings:[],rows:[]});bbAddrTable_=()=>[];bb81Enabled=()=>false;bb82ReadRaw=()=>({raw:{getLastRow:()=>10,getRange:()=>({getValues:()=>Array.from({length:9},()=>['']),getFormulas:()=>Array.from({length:9},()=>Array(25).fill(''))})},records:__t.records});");
  const pe = k => ({ profile_url: 'https://www.facebook.com/' + k, author_key: 'fbuser:' + k, gara_label: '', gara_reason: '', gara_name: '', address: '' });
  ctx.__t.body = { action: 'classify', people: [Object.assign(pe('k1'), { locked: true }), pe('k2')] };
  const r = J(run('bbDesktopWeb_(null,__t.body)'));
  assert.strictEqual(r.queued, true);
  const job = JSON.parse(Object.values(store)[0]); assert.strictEqual(job.payload.people[0].locked, true); assert.strictEqual(job.payload.people[1].locked, false);
  ctx.__t.body = job.payload; const p = J(run('bbClassifyPlan_(null,__t.body)'));
  assert.strictEqual(p.updates.find(x => x.row === 2).cells[25], 'Chưa rõ – trang cá nhân bị khóa'); assert.strictEqual(p.updates.find(x => x.row === 3).cells[25], 'Chưa rõ – không đủ dấu hiệu');
});
t('M2: bbClassifyApply_ giữ DocumentLock; bbWriteCells_ kiểm lại lúc ghi: dòng vừa PREPARED/có S chỉ còn cột Y', () => {
  const log = { lock: 0, rel: 0, reqs: null };
  const snapPrep = JSON.stringify({ v: 1, tx: { state: 'PREPARED' }, commentImport: { authorKey: 'fbuser:k1' } });
  const vals = Array(25).fill(''); vals[12] = false; vals[15] = 'L2'; vals[23] = snapPrep;
  const sheet = { getSheetId: () => 1, getRange: (r, c) => ({ getValues: () => [vals], getFormulas: () => [Array(25).fill('')], getNote: () => '\n[BBORG:RAW]L2[/BBORG]', getValue: () => (c === 25 ? 'Gara' : (c === 7 ? 'Gara X' : '')) }) };
  Object.assign(ctx.__t, { log, sheet, items: [{ row: 2, id: 'L2', kinds: ['d'], cells: { 7: 'Gara X', 25: 'Gara' } }] });
  run("var Sheets={Spreadsheets:{batchUpdate:(b)=>{__t.log.reqs=b.requests;}}};SpreadsheetApp.flush=()=>{};");
  const rep = { boQua: [] }; const done = run('bbWriteCells_({getId:()=>"x"},__t.sheet,__t.items,__t.rep)'.replace('__t.rep', '{boQua:[]}'));
  assert.deepStrictEqual(J(done[0].cells), { 25: 'Gara' }); assert.strictEqual(log.reqs.length, 1);
  run("LockService.getDocumentLock=()=>({tryLock:()=>{__t.log.lock++;return true;},releaseLock:()=>{__t.log.rel++;}});bbClassifyPlan_=()=>({raw:__t.sheet,updates:[],skipped:[]});");
  run('bbClassifyApply_({},{people:[]})'); assert.strictEqual(log.lock, 1); assert.strictEqual(log.rel, 1);
});
console.log('Tất cả ' + n + ' test bosung qua.');
