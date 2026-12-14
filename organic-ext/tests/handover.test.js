'use strict';
// Test luật nghi trùng 8.7, tương thích fingerprint, gỡ kẹt bàn giao: node tests/handover.test.js
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '../../../apps-script-organic');
const PROPS = { BB87_RULE_ON: '1' };
const sandbox = { console, SpreadsheetApp: {}, PropertiesService: { getDocumentProperties: () => ({ getProperty: k => (k in PROPS ? PROPS[k] : null), setProperty: (k, v) => { PROPS[k] = v; }, deleteProperty: k => { delete PROPS[k]; } }) }, LockService: {}, Session: {}, Utilities: { getUuid: () => 'u' } };
const ctx = vm.createContext(sandbox);
for (const f of ['Bonbon Address + Gara Code.js', 'Bridge.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
const run = code => vm.runInContext(code, ctx);
ctx.__t = {}; let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const OWNER = run('BB8.owner');
// bản ghi Organic tối thiểu: v[2] tên, v[5] SĐT, v[6] gara, v[16] mã người, v[18] mã MKT
const raw = (o, key) => { const v = Array(24).fill(''); Object.assign(v, { 2: o.name || 'A', 5: o.phone || '', 6: o.gara || '', 10: 'Done', 16: o.id, 18: o.main || '', 3: 'Có', 17: 'P1', 22: o.state || '' }); return { row: o.row || 2, v, old: v.slice(), snap: Object.assign({ v: 1, commentImport: key ? { authorKey: key } : undefined }, o.snap || {}) }; };
const main = o => { const v = Array(15).fill(''); Object.assign(v, { 2: o.name || 'A', 4: 'Có', 6: o.phone || '', 7: o.gara || '', 3: 'Organic', 11: o.status || 'Done', 14: o.id || '' }); return { row: o.row, v, id: o.id || '', note: o.id ? '\n[BBORG:MAIN]' + o.id + '[/BBORG]' : '', fb: o.fb || '' }; };
const mkctx = (records, items) => ({ records, main: { items, keys: new Map(items.filter(i => i.id).map(i => [i.id, i])), partial: false, last: 99 }, now: new Date(), created: [] });
const J = v => JSON.stringify(v);

t('bb8Match: chung SĐT => trùng', () => assert.strictEqual(run(`bb8Match({name:'x',phones:['0901']},{name:'y',phones:['0901']},'','')`), true));
t('bb8Match: cùng tên gara nhưng khác SĐT => KHÔNG trùng', () => assert.strictEqual(run(`bb8Match({name:'gara abc',phones:['0901']},{name:'gara abc',phones:['0902']},'','')`), false));
t('bb8Match: cùng authorKey (hai dòng Organic) => trùng', () => assert.strictEqual(run(`bb8Match({name:'',phones:[]},{name:'',phones:[]},'fbid:1','fbid:1')`), true));
t('bb8Match: authorKey khác/rỗng => không trùng', () => { assert.strictEqual(run(`bb8Match({name:'',phones:[]},{name:'',phones:[]},'fbid:1','fbid:2')`), false); assert.strictEqual(run(`bb8Match({name:'',phones:[]},{name:'',phones:[]},'','')`), false); });
t('bb8MatchLegacy giữ luật cũ (cùng tên gara)', () => assert.strictEqual(run(`bb8MatchLegacy({name:'g',phones:[]},{name:'g',phones:[]})`), true));

t('bb8Candidates: cùng tên gara không còn là ứng viên; legacy vẫn thấy', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', gara: 'HP Car Care', main: '' }), m = main({ row: 5, phone: '0902000002', gara: 'HP Car Care', id: 'ORG-M-1' });
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  assert.strictEqual(run('bb8Candidates(__t.c,__t.a).length'), 0);
  assert.strictEqual(run('bb8Candidates(__t.c,__t.a,true).length'), 1);
});
t('bb8Candidates: chung SĐT với MKT + cùng authorKey giữa 2 Organic', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001' }, 'fbid:9'), b = raw({ id: 'L2', row: 3, phone: '0903000003' }, 'fbid:9'), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  Object.assign(ctx.__t, { c: mkctx([a, b], [m]), a });
  assert.strictEqual(run('bb8Candidates(__t.c,__t.a).map(x=>x.kind).sort().join()'), 'main,raw');
});

t('fingerprint: xác minh theo luật cũ vẫn hợp lệ dưới luật mới', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', gara: 'HP Car Care' }), m = main({ row: 5, phone: '0902000002', gara: 'HP Car Care', id: 'ORG-M-1' });
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  const oldFp = run('bb8Fingerprint(__t.a,bb8Candidates(__t.c,__t.a,true))');
  a.snap.approval = { kind: 'Khách khác', fingerprint: oldFp, by: OWNER, at: 'x' };
  assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',bb8Candidates(__t.c,__t.a))"), true);
  a.snap.approval.fingerprint = 'sai'; assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',bb8Candidates(__t.c,__t.a))"), false);
  a.snap.approval = { kind: 'Cùng khách', fingerprint: oldFp, by: OWNER }; assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',[])"), false);
  a.snap.approval = { kind: 'Khách khác', fingerprint: oldFp, by: 'khac@x.com' }; assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',[])"), false);
});
t('fingerprint mới (theo luật mới) cũng hợp lệ', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001' }), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  a.snap.approval = { kind: 'Khách khác', fingerprint: run('bb8Fingerprint(__t.a,bb8Candidates(__t.c,__t.a))'), by: OWNER };
  assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',bb8Candidates(__t.c,__t.a))"), true);
});

// bb8Resume với stub bb8Create
run('var __created=0;bb8Create=function(c,r){__created++;return {row:77,id:r.v[18]};};bb86WriteApprovedNote=function(){__noted=true;};var __noted=false;');
const prepared = (extra) => { const a = raw(Object.assign({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9', state: 'ERROR' }, extra)); a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload').call(null, a).map(x => x) }; return a; };
t('bb8Resume: có khách nghi trùng, chưa xác minh => lỗi nêu cột O', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9' }), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload')(a, {}).map(x => x) };
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  assert.throws(() => run('bb8Resume(__t.c,__t.a,null)'), /nghi trùng.*cột O/);
});
t('bb8Resume: approval Khách khác hợp lệ => tạo', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9' }), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload')(a, {}) };
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  a.snap.approval = { kind: 'Khách khác', fingerprint: run('bb8Fingerprint(__t.a,bb8Candidates(__t.c,__t.a))'), by: OWNER };
  run('__created=0;__noted=false;bb8Resume(__t.c,__t.a,null)'); assert.strictEqual(run('__created'), 1); assert.strictEqual(run('__noted'), true);
});
t('bb8Resume: chọn Cùng khách mà chưa ghép => lỗi hướng dẫn, không tạo', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9' }), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload')(a, {}) };
  a.snap.approval = { kind: 'Cùng khách', fingerprint: 'x', by: OWNER };
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  run('__created=0'); assert.throws(() => run('bb8Resume(__t.c,__t.a,null)'), /Cùng khách/); assert.strictEqual(run('__created'), 0);
});
t('bb8Resume: không có peers => tạo; payload đổi mà chưa có MKT => làm mới', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9' });
  a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload')(a, {}) };
  a.v[6] = 'Gara Mới'; // nguồn đổi sau PREPARED
  Object.assign(ctx.__t, { c: mkctx([a], []), a });
  run('__created=0;bb8Resume(__t.c,__t.a,null)'); assert.strictEqual(run('__created'), 1);
  assert.strictEqual(a.snap.tx.payload[6], '0901000001'); assert.strictEqual(a.snap.tx.payload[7], 'Gara Mới');
});
t('bb8Resume: payload đổi mà MKT đã có dòng => vẫn báo (chạy Gỡ kẹt)', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-9' }), m = main({ row: 5, phone: '0901000001', id: 'ORG-M-9' });
  a.snap.tx = { state: 'PREPARED', id: 'ORG-M-9', kind: 'CREATE', payload: run('bb8Payload')(a, {}) }; a.v[6] = 'Gara Mới';
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a, m });
  assert.throws(() => run('bb8Resume(__t.c,__t.a,__t.m)'), /Gỡ kẹt/);
});

t('Gỡ kẹt: làm mới / điền ô trống / liệt kê tay / bỏ qua', () => {
  const mk = (id, row, phone, gara, mainId) => { const a = raw({ id, row, phone, gara, main: mainId, state: 'ERROR' }); a.noteId = id; a.v[15] = id; a.snap.tx = { state: 'PREPARED', id: mainId, kind: 'CREATE', payload: ['', '', a.v[2], 'Organic', 'Có', '', phone, '', '', '', '', 'Done'] }; return a; };
  const r1 = mk('R1', 2, '0901', 'Gara Mới', 'M1');                 // chưa có MKT, nguồn đổi => làm mới
  const r2 = mk('R2', 3, '0902', 'Gara B', 'M2');                    // có MKT, ô gara trống => điền
  const r3 = mk('R3', 4, '0903', 'Gara C', 'M3');                    // có MKT, gara khác => tay
  const r4 = mk('R4', 5, '0904', '', 'M4'); r4.v[12] = true;          // lưu trữ => bỏ qua
  const m2 = main({ row: 10, phone: '0902', gara: '', id: 'M2' }), m3 = main({ row: 11, phone: '0903', gara: 'Gara Khác', id: 'M3' });
  for (const m of [m2, m3]) m.v[14] = m.id;
  const c = mkctx([r1, r2, r3, r4], [m2, m3]);
  Object.assign(ctx.__t, { c }); const plan = run('bbGoKetPlan_(__t.c)');
  const eq = (a, b) => assert.strictEqual(J(a), J(b));
  eq(plan.lamMoi.map(x => x.row), [2]);
  eq(plan.dienO.map(x => [x.row, x.fill.map(f => f.col)]), [[3, [8]]]);
  eq(plan.xuLyTay.map(x => x.row), [4]);
  eq(plan.boQua.map(x => x.row), [5]);
});

t('Bridge: cú pháp & luật khóa ô liên hệ có trong mã', () => { const s = fs.readFileSync(path.join(dir, 'Bridge.js'), 'utf8'); assert(/lockContact/.test(s) && /handoverSkipped/.test(s)); });


// ===== Vòng 2 (QA 6,5/10) =====
t('Cờ BB87_RULE_ON: chưa bật => luật cũ (cùng tên gara là ứng viên)', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', gara: 'HP Car Care' }), m = main({ row: 5, phone: '0902000002', gara: 'HP Car Care', id: 'ORG-M-1' });
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  delete PROPS.BB87_RULE_ON; assert.strictEqual(run('bb8Candidates(__t.c,__t.a).length'), 1);
  PROPS.BB87_RULE_ON = '1'; assert.strictEqual(run('bb8Candidates(__t.c,__t.a).length'), 0);
  run('bonbonOrganicTatLuatMoi=bonbonOrganicTatLuatMoi'); // hàm tồn tại
});
t('N2: xác minh luật cũ bị chặn khi có peer mới theo mã Facebook', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', gara: 'HP' }, 'fbid:5'), m = main({ row: 5, phone: '0902000002', gara: 'HP', id: 'ORG-M-1' });
  const b = raw({ id: 'L2', row: 3, phone: '0903000003', gara: 'Khác' }, 'fbid:5');
  Object.assign(ctx.__t, { c: mkctx([a, b], [m]), a });
  a.snap.approval = { kind: 'Khách khác', fingerprint: run('bb8Fingerprint(__t.a,bb8Candidates(__t.c,__t.a,true))'), by: OWNER };
  // peer cũ (m) vẫn trong tập cũ nhưng b (cùng authorKey) là peer mới => không hợp lệ
  assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',bb8Candidates(__t.c,__t.a))"), false);
  b.snap.commentImport.authorKey = 'fbid:6'; // hết peer mới => hợp lệ lại
  assert.strictEqual(run("bb86Approved(__t.c,__t.a,'Khách khác',bb8Candidates(__t.c,__t.a))"), true);
});
t('Tag FB: Organic có authorKey trùng tag FB của dòng MKT => peer; luật cũ không', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001' }, 'fbid:77'), m = main({ row: 5, phone: '0905555555', id: 'ORG-M-1', fb: 'fbid:77' });
  Object.assign(ctx.__t, { c: mkctx([a], [m]), a });
  assert.strictEqual(run("bb8Candidates(__t.c,__t.a).map(x=>x.kind).join()"), 'main');
  assert.strictEqual(run("bb8Candidates(__t.c,__t.a,true).length"), 0);
  assert.strictEqual(run("bb87Fb('\\n[BBORG:MAIN]ORG-M-1[/BBORG]\\n[BBORG:FB]fbid:77[/BBORG]')"), 'fbid:77');
  assert.strictEqual(run("bb8KeyNote('\\n[BBORG:MAIN]ORG-M-1[/BBORG]\\n[BBORG:FB]fbid:77[/BBORG]','MAIN')"), 'ORG-M-1');
});
t('Kế hoạch ghi tag FB: 1 mã => ghi; nhiều mã/khác tag => xung đột', () => {
  const a = raw({ id: 'L1', row: 2, phone: '1', main: 'M1' }, 'fbid:1'), b = raw({ id: 'L2', row: 3, phone: '2', main: 'M2' }, 'fbid:2'), b2 = raw({ id: 'L3', row: 4, phone: '3', main: 'M2' }, 'fbid:3'), c = raw({ id: 'L4', row: 5, phone: '4', main: 'M3' }, 'fbid:4');
  const m1 = main({ row: 10, id: 'M1' }), m2 = main({ row: 11, id: 'M2' }), m3 = main({ row: 12, id: 'M3', fb: 'fbid:9' });
  Object.assign(ctx.__t, { c: mkctx([a, b, b2, c], [m1, m2, m3]) });
  const p = run('bb87FbPlan(__t.c)'); assert.strictEqual(J(p.toTag.map(x => [x.mktRow, x.key])), J([[10, 'fbid:1']])); assert.strictEqual(p.conflicts.length, 2);
});
t('T3: tx PREPARED mồ côi (id khác cột S, chưa có MKT) bị bỏ trong luồng; tx hợp lệ giữ', () => {
  const a = raw({ id: 'L1', row: 2, phone: '1', main: 'ORG-M-NEW' }); a.snap.tx = { state: 'PREPARED', id: 'ORG-M-OLD', kind: 'CREATE', payload: [] }; a.snap.createdMain = true;
  Object.assign(ctx.__t, { c: mkctx([a], [main({ row: 5, id: 'ORG-M-NEW' })]), a });
  assert.strictEqual(run('bb87DropStaleTx(__t.c,__t.a)'), true); assert.strictEqual(a.snap.tx, undefined);
  const b = raw({ id: 'L2', row: 3, phone: '2', main: 'ORG-M-X' }); b.snap.tx = { state: 'PREPARED', id: 'ORG-M-X', kind: 'CREATE', payload: [] };
  Object.assign(ctx.__t, { c: mkctx([b], []), b }); assert.strictEqual(run('bb87DropStaleTx(__t.c,__t.b)'), false); assert(b.snap.tx);
});
t('T4: bb8Approve Cùng khách lỗi kiểm tra (2 ứng viên) => KHÔNG xoá tx/cột S', () => {
  const a = raw({ id: 'L1', row: 2, phone: '0901000001', main: 'ORG-M-OLD' }); a.v[0] = run('new Date()'); a.snap.tx = { state: 'PREPARED', id: 'ORG-M-OLD', kind: 'CREATE', payload: [] };
  const m1 = main({ row: 5, phone: '0901000001', id: 'M1' }), m2 = main({ row: 6, phone: '0901000001', id: 'M2' });
  const c = mkctx([a], [m1, m2]); Object.assign(ctx.__t, { c, a });
  assert.throws(() => run("bb8Approve(__t.c,__t.a,bb8Candidates(__t.c,__t.a),'Cùng khách')"), /ứng viên/);
  assert(a.snap.tx); assert.strictEqual(a.v[18], 'ORG-M-OLD');
});
t('N1: Khách khác fingerprint lệch => canChonLai (không tự duyệt); chưa approval đủ điều kiện => apply; đã liên kết => bỏ qua', () => {
  const m = main({ row: 5, phone: '0901000001', id: 'ORG-M-1' });
  const mk = (id, row, extra) => { const r = raw(Object.assign({ id, row, phone: '0901000001' }, extra)); r.v[0] = run('new Date()'); r.v[2] = 'Tên'; r.v[3] = 'Có'; r.v[14] = (extra && extra.o) || ''; return r; };
  const a = mk('A', 2, { o: 'Khách khác' }); a.snap.approval = { kind: 'Khách khác', fingerprint: 'cũ-lệch', by: OWNER };
  const b = mk('B', 3, { o: 'Cùng khách', phone: '0909' + '000000' }); // thiếu peer nhưng đủ minimal => apply
  const c = mk('C', 4, { o: 'Cùng khách', main: 'ORG-M-1' }); // đã liên kết thật => bỏ qua
  const d = mk('D', 6, { o: 'Cùng khách' }); d.v[10] = ''; // chưa Done => bỏ qua
  Object.assign(ctx.__t, { c: mkctx([a, b, c, d], [m]) }); run('bb8Context=function(){return __t.c;}'); run('bb8Owner=function(){}');
  const r = run('bb87Classify({})');
  assert.strictEqual(J(r.canChonLai.map(x => x.row)), J([2])); assert(r.canChonLai[0].peers.length >= 1);
  assert.strictEqual(J(r.apply.map(x => x.row)), J([3])); assert.strictEqual(J(r.boQua.map(x => x.row).sort()), J([4, 6]));
});
t('T1: xem trước luật mới liệt kê dòng sẽ tự tạo (cùng tên gara, khác SĐT) và dòng mới bị chặn bởi mã FB', () => {
  const m = main({ row: 5, phone: '0905555555', gara: 'HP Car Care', id: 'ORG-M-1', fb: 'fbid:7' });
  const a = raw({ id: 'A', row: 2, phone: '0901000001', gara: 'HP Car Care' }, 'fbid:1'); a.v[0] = run('new Date()'); a.v[2] = 'Tên'; a.v[3] = 'Có';
  const b = raw({ id: 'B', row: 3, phone: '0902000002', gara: 'Gara Khác' }, 'fbid:7'); b.v[0] = run('new Date()'); b.v[2] = 'Tên'; b.v[3] = 'Có';
  Object.assign(ctx.__t, { c: mkctx([a, b], [m]) }); run('bb8Context=function(){return __t.c;}');
  const p = run('bb87RulePreview({})'); assert.strictEqual(J(p.seTuTao.map(x => x.row)), J([2])); assert.strictEqual(J(p.moiBiChanVeMaFB.map(x => x.row)), J([3]));
});
console.log(`\n${n} test đạt`);
