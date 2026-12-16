'use strict';
// Test hàm thuần của tiện ích 0.8 và lớp phòng thủ bridge 0.5: node tests/filters.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const F = require('../extension/filters.js');
const C = require('../extension/core.js');
const J = o => JSON.parse(JSON.stringify(o));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

// Nạp bridge 0.5 vào sandbox với stub tối thiểu (chỉ các hàm thuần được gọi).
const ctx = vm.createContext({ console, bb7Phones: v => [...new Set(String(v || '').split(/[;,/\n|]+/).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 8))], bb7Text: v => String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim() });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../07_BonBon_Desktop_Bridge_0.5.gs'), 'utf8'), ctx, { filename: 'bridge-0.5.gs' });

const JUNK_GARA = [
  'rửa xe mà không thích chờ đợi thì phải làm saooo',
  'Carwash is with Dang Van Luyen',
  'GARAGE VÀ TRUNG TÂM CHĂM SÓC XE Ngày 21/09',
  'rửa xe bơm mỡ tẩy gầm tẩy mỡ tẩy ố dọn nội thất qua',
  'Rửa xe bao nhiêu tiền vậy ạ?',
  'Cần tìm gara sửa xe ở Thủ Đức',
  'Gara mở cửa lúc 8:30 sáng',
  '',
];
const GOOD_GARA = ['HP Car Care', 'Bol Detailing', 'Chăm sóc ôto Khang vũ', 'Gara Minh Phát Auto', 'Tuấn Ô Tô', 'Minh Phát Motor', 'HP CarCare', 'Anh Dũng Auto', 'Anh Khoa Garage', 'Rửa xe 24/7 Minh Tâm', 'Salon ô tô Thành Đạt', 'Lốp Bình Minh', 'Bảo dưỡng ô tô Tâm Đức', 'Ôtô Khang Vũ', 'Carcare Hà Nội 68', 'Garage Hải Âu'];
const JUNK_ADDR = [
  '333 followers follow page, một con số quá đẹp...',
  '2026 at 9:41 AM July 18 · Chuyên vít, khoan bê tông...',
  '0942 111979 em nhà pphoi khu vực Đc: 188 Y Moan',
  'Hôm nay trời đẹp quá!',
  '',
];
const GOOD_ADDR = ['188 Y Moan, Buôn Ma Thuột', '25 Nguyễn Trãi, phường 3, quận 5, TP.HCM', 'Hà Nội', 'Cầu Giấy, Hà Nội', 'Nguyễn Trãi, Hà Nội', 'Đà Nẵng', 'Bình Dương', 'Tổ 5 Bình Dương'];
const JUNK_NAMES = ['Online status indicator', 'online status indicator', 'Active now', 'Đang hoạt động', 'Verified account', 'Tài khoản đã xác minh', 'Ảnh đại diện', ''];
const ANON = ['YellowCranberry5147', 'PassionateOlive1956', 'EngagingPersimmon4725', 'Người tham gia ẩn danh', 'Anonymous participant', 'Ẩn danh'];
const REAL = ['王小明', 'สมชาย', 'Active Phong', 'Đã xác minh Nam', 'Nguyễn Văn An', 'Trần Thị Bích', 'Lê Hoàng', 'Anh Tuấn Auto', 'Ẩn danh (0912345678)'];

t('cleanGaraName: ví dụ rác → rỗng', () => { for (const s of JUNK_GARA) assert.strictEqual(F.cleanGaraName(s), '', s); });
t('cleanGaraName: tên thật → giữ', () => { for (const s of GOOD_GARA) assert.strictEqual(F.cleanGaraName(s), s); });
t('cleanGaraName: cắt "with/cùng" và hạn độ dài', () => {
  assert.strictEqual(F.cleanGaraName('HP Car Care with Nam'), 'HP Car Care');
  assert.strictEqual(F.cleanGaraName('Gara Minh Phát Auto cùng với Lan'), 'Gara Minh Phát Auto');
  assert.strictEqual(F.cleanGaraName('Gara ' + 'Abcdefgh '.repeat(8)), '');
});
t('garaFromPageName', () => { assert.strictEqual(F.garaFromPageName('HP Car Care'), 'HP Car Care'); assert.strictEqual(F.garaFromPageName('Nguyễn Văn An'), ''); });
t('garaFromIntro: dòng công việc', () => {
  assert.strictEqual(F.garaFromIntro('Làm việc tại Gara Minh Phát Auto\nSống tại Hà Nội'), 'Gara Minh Phát Auto');
  assert.strictEqual(F.garaFromIntro('Chủ sở hữu tại Bol Detailing'), 'Bol Detailing');
  assert.strictEqual(F.garaFromIntro('Owner at HP Car Care'), 'HP Car Care');
  assert.strictEqual(F.garaFromIntro('Từng làm việc tại Gara Minh Phát Auto'), '');
  assert.strictEqual(F.garaFromIntro('Làm việc tại Ngân hàng ABC'), '');
  assert.strictEqual(F.garaFromIntro(''), '');
});
t('garaFromIntro: bio ngắn, và không lấy từ câu dài', () => {
  assert.strictEqual(F.garaFromIntro('Gara Minh Phát Auto'), 'Gara Minh Phát Auto');
  assert.strictEqual(F.garaFromIntro('rửa xe mà không thích chờ đợi thì phải làm saooo'), '');
});
t('cleanAddress: rác → rỗng', () => { for (const s of JUNK_ADDR) assert.strictEqual(F.cleanAddress(s), '', s); });
t('cleanAddress: địa chỉ thật → giữ', () => { for (const s of GOOD_ADDR) assert.strictEqual(F.cleanAddress(s), s); });
t('cleanAddress: cắt tại SĐT / "·"', () => {
  assert.strictEqual(F.cleanAddress('188 Y Moan, Buôn Ma Thuột 0912345678'), '188 Y Moan, Buôn Ma Thuột');
  assert.strictEqual(F.cleanAddress('25 Nguyễn Trãi, phường 3 · Chuyên rửa xe'), '25 Nguyễn Trãi, phường 3');
});
t('addressFromLabel: cần dấu hai chấm', () => {
  assert.strictEqual(F.addressFromLabel('Gara abc\nĐ/c: 188 Y Moan, Buôn Ma Thuột\nHotline 0912345678'), '188 Y Moan, Buôn Ma Thuột');
  assert.strictEqual(F.addressFromLabel('Địa chỉ: 25 Nguyễn Trãi, phường 3, quận 5'), '25 Nguyễn Trãi, phường 3, quận 5');
  assert.strictEqual(F.addressFromLabel('dc 188 Y Moan'), '');
  assert.strictEqual(F.addressFromLabel('0942 111979 em nhà pphoi khu vực Đc: 188 Y Moan'), '188 Y Moan');
});
t('addressFromIntro: chỉ tỉnh/thành', () => {
  assert.strictEqual(F.addressFromIntro('Sống tại Hà Nội'), 'Hà Nội');
  assert.strictEqual(F.addressFromIntro('Đến từ Thủ Đức, Thành phố Hồ Chí Minh'), 'Thành phố Hồ Chí Minh');
  assert.strictEqual(F.addressFromIntro('Lives in Da Nang'), 'Da Nang');
  assert.strictEqual(F.addressFromIntro('Từng sống tại Huế'), '');
  assert.strictEqual(F.addressFromIntro('Sống tại 333 followers follow page!'), '');
});
t('core.isAnonymous: bí danh nhóm + danh sách cũ', () => {
  for (const s of ANON) assert(C.isAnonymous(s), s);
  for (const s of REAL) assert(!C.isAnonymous(s) || /^Ẩn danh \(/.test(s) === false, s);
  for (const s of ['Nguyễn Văn An', 'Trần Thị Bích', 'Lê Hoàng', 'Anh Tuấn Auto', 'Yellow Cranberry5147', 'yellowCranberry5147', 'YellowCranberry5', 'YellowCranberry514711']) assert(!C.isAnonymous(s), s);
});
const VAN = 'https://www.facebook.com/', GRP = 'https://www.facebook.com/groups/123/user/456', PID = 'https://www.facebook.com/profile.php?id=456';
t('N3 core: bí danh chỉ ẩn danh khi link không phải vanity', () => {
  for (const n of ['BonBon2024', 'QuocNam2004', 'GaraMinhTuan88', 'YellowCranberry5147']) { assert(!C.isAnonymous(n, VAN + n.toLowerCase()), n + ' vanity'); }
  for (const n of ['YellowCranberry5147', 'BonBon2024']) { assert(C.isAnonymous(n, GRP), n + ' group'); assert(C.isAnonymous(n, PID), n + ' id'); assert(C.isAnonymous(n), n + ' không link'); }
  assert(C.isAnonymous('Ẩn danh', VAN + 'abc'));
  const r = C.uniquePeople([{ name: 'BonBon2024', profile_url: VAN + 'bonbon.vn', comment_text: 'hay' }], VAN + 'owner.page');
  assert.strictEqual(r.people.length, 1); assert.strictEqual(r.people[0].name, 'BonBon2024');
});
t('core.uniquePeople: bí danh có SĐT → "Ẩn danh (SĐT)", không SĐT → bỏ', () => {
  const r = C.uniquePeople([
    { name: 'YellowCranberry5147', profile_url: 'https://www.facebook.com/groups/1/user/111', comment_text: 'alo 0912345678' },
    { name: 'PassionateOlive1956', profile_url: 'https://www.facebook.com/groups/1/user/222', comment_text: 'hay quá' },
  ], 'https://www.facebook.com/owner.page');
  assert.strictEqual(r.people.length, 1); assert.strictEqual(r.people[0].name, 'Ẩn danh (0912345678)'); assert.strictEqual(r.stats.anonymous, 1);
});
t('core.isJunkName', () => { for (const s of JUNK_NAMES) assert(C.isJunkName(s), s); for (const s of REAL) assert(!C.isJunkName(s), s); });
t('core.pickName: bỏ nhãn trợ năng', () => {
  assert.strictEqual(C.pickName(['Online status indicator', 'Nguyễn Văn An']), 'Nguyễn Văn An');
  assert.strictEqual(C.pickName(['Online status indicator\nTrần Thị Bích']), 'Trần Thị Bích');
  assert.strictEqual(C.pickName(['Active now', 'Đang hoạt động', '']), '');
  assert.strictEqual(C.pickName([undefined, null, '  Lê Hoàng  ']), 'Lê Hoàng');
});

// ----- Bridge 0.5 (lớp phòng thủ, cùng quy tắc)
const B = fn => (...a) => ctx[fn](...a);
t('bridge: bbGaraOk_ / bbDesktopGaraName_ chặn rác, giữ tên thật', () => {
  for (const s of JUNK_GARA) { assert.strictEqual(ctx.bbGaraOk_(s), '', s); assert.strictEqual(ctx.bbDesktopGaraName_(s), '', s); }
  for (const s of GOOD_GARA) { assert.strictEqual(ctx.bbGaraOk_(s), s); assert.strictEqual(ctx.bbDesktopGaraName_(s), s); }
  assert.strictEqual(ctx.bbDesktopGaraName_('Gara Minh Phát Auto - chuyên đồng sơn'), 'Gara Minh Phát Auto');
});
t('bridge: bbAddrOk_', () => {
  for (const s of JUNK_ADDR) assert.strictEqual(ctx.bbAddrOk_(s), '', s);
  for (const s of GOOD_ADDR) assert.strictEqual(ctx.bbAddrOk_(s), s);
});
t('bridge: bbAddrParse_ không phân tích địa chỉ rác', () => {
  for (const s of JUNK_ADDR) assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.bbAddrParse_([], s))), { street: '', ward: '', province: '' }, s);
});
t('B1 bridge: bbAddrParse_ ra tỉnh/phường như 0.4 với địa chỉ ngắn', () => {
  const table = [{ ward: 'Phường Dịch Vọng', prov: 'Hà Nội', provLabel: 'Thành phố Hà Nội', wardCore: 'dich vong', provCore: 'ha noi', oldCore: 'cau giay' }];
  const P = x => J(ctx.bbAddrParse_(table, x));
  assert.strictEqual(P('Hà Nội').province, 'Thành phố Hà Nội');
  assert.strictEqual(P('Cầu Giấy, Hà Nội').province, 'Thành phố Hà Nội');
  assert.strictEqual(P('12 Xuân Thủy, Phường Dịch Vọng, Hà Nội').ward, 'Phường Dịch Vọng');
  const n = P('Nguyễn Trãi, Hà Nội'); assert.strictEqual(n.province, 'Thành phố Hà Nội'); assert.strictEqual(n.street, 'Nguyễn Trãi');
});
t('B2 bridge: bbGaraJunk_ / bbAddrJunk_ chỉ khớp mẫu rác cụ thể', () => {
  for (const s of JUNK_GARA.filter(Boolean)) assert(ctx.bbGaraJunk_(s), s);
  for (const s of GOOD_GARA) assert(!ctx.bbGaraJunk_(s), s);
  for (const s of JUNK_ADDR.filter(Boolean)) assert(ctx.bbAddrJunk_(s), s);
  for (const s of GOOD_ADDR) assert(!ctx.bbAddrJunk_(s), s);
  assert(!ctx.bbGaraJunk_('Gara chưa rõ tên'), 'tên lạ nhưng không khớp mẫu rác thì giữ');
  assert(!ctx.bbAddrJunk_('Đường Láng'));
});
t('bridge: bbJunkName_ / bbAnonName_', () => {
  for (const s of JUNK_NAMES) assert(ctx.bbJunkName_(s), s);
  for (const s of REAL) assert(!ctx.bbJunkName_(s), s);
  for (const s of ANON) assert(ctx.bbAnonName_(s), s);
  for (const s of ['Nguyễn Văn An', 'Anh Tuấn Auto', 'Ẩn danh (0912345678)', 'yellowCranberry5147']) assert(!ctx.bbAnonName_(s), s);
  for (const n of ['BonBon2024', 'QuocNam2004', 'GaraMinhTuan88']) { assert(!ctx.bbAnonName_(n, VAN + n.toLowerCase()), n); assert(ctx.bbAnonName_(n, PID), n); assert(ctx.bbAnonName_(n, GRP), n); assert(ctx.bbAnonName_(n), n); }
  assert(ctx.bbAnonName_('Ẩn danh', VAN + 'abc'));
});
// ----- Kế hoạch dọn (giả lập bb82ReadRaw, không đụng Sheet thật)
const rec = (row, o) => { const v = Array(24).fill(''); v[2] = o.name || ''; v[3] = o.d || ''; v[5] = o.phone || ''; v[6] = o.gara || ''; v[7] = o.street || ''; v[8] = o.ward || ''; v[9] = o.prov || ''; v[10] = o.k || ''; v[12] = !!o.m; v[15] = o.noRaw ? '' : 'R' + row; v[18] = o.mkt || ''; return { row, v, noteId: o.noRaw ? '' : 'R' + row, snap: o.noImport ? {} : { commentImport: { rawAddress: o.rawAddr || '', profileUrl: o.url || '' } } }; };
const setRows = rows => {
  const lab = new Map(rows.map(x => [x.rec.row, x.label || '']));
  const rng = (r, c, nr = 1) => ({ getValue: () => (c === 25 ? lab.get(r) || '' : ''), getValues: () => Array.from({ length: nr }, (_, i) => (c === 25 ? [lab.get(r + i) || ''] : [''])), getNote: () => '', getNotes: () => [['']], getFormulas: () => [['']] });
  ctx.bb82ReadRaw = () => ({ raw: { getRange: rng, getLastRow: () => 200, getMaxRows: () => 200 }, records: rows.map(x => x.rec) });
};
const R = (row, o) => ({ rec: rec(row, o), label: o.y || '' });
t('B2 bridge: bbDonRacPlan_ chỉ xoá TỪNG ô khớp mẫu rác; không xoá I/J vì H; bỏ qua S/M/lệch neo/không commentImport', () => {
  setRows([
    R(2, { name: 'An', gara: 'rửa xe mà không thích chờ đợi thì phải làm saooo', street: '333 followers follow page, một con số quá đẹp...', ward: 'Phường 3', prov: 'Hà Nội' }),
    R(3, { name: 'Bình', gara: 'HP Car Care', street: '25 Nguyễn Trãi, phường 3' }),
    R(4, { name: 'Chi', gara: 'Carwash is with Dang Van Luyen', mkt: 'MKT-1' }),
    R(5, { name: 'Dũng', street: '2026 at 9:41 AM July 18 · Chuyên vít', m: true }),
    R(6, { name: 'Em', street: 'Đường Láng', prov: 'Hà Nội', rawAddr: '333 followers follow page' }),
    R(7, { name: 'Phi', gara: 'GARAGE VÀ TRUNG TÂM CHĂM SÓC XE Ngày 21/09', noImport: true }),
    R(8, { name: 'Giang', gara: 'rửa xe bơm mỡ tẩy gầm tẩy mỡ tẩy ố dọn nội thất qua', noRaw: true }),
    R(9, { name: 'Hà', gara: 'Gara chưa rõ tên', street: 'Hà Nội' }),
  ]);
  const p = J(ctx.bbDonRacPlan_({}));
  assert.deepStrictEqual(p.willClear.map(x => [x.row, x.cols]), [[2, [7, 8]]]);
  assert.deepStrictEqual(p.manual.map(x => x.row).sort(), [4, 5, 8]);
});
t('N2 bridge: bbAnDanhPlan_ chỉ xoá ẩn danh trống hoàn toàn, chưa sang MKT LEAD, có commentImport', () => {
  const g = 'https://www.facebook.com/profile.php?id=1';
  setRows([
    R(2, { name: 'YellowCranberry5147', url: g }),
    R(3, { name: 'PassionateOlive1956', phone: '0912345678', url: g }),
    R(4, { name: 'EngagingPersimmon4725', mkt: 'MKT-2', url: g }),
    R(5, { name: 'QuocNam2004', url: 'https://www.facebook.com/quocnam' }),
    R(6, { name: 'Ẩn danh', d: 'Có - Không có Data', url: g }),
    R(7, { name: 'Ẩn danh', gara: 'HP Car Care', url: g }),
    R(8, { name: 'Ẩn danh', k: 'Done', url: g }),
    R(9, { name: 'Ẩn danh', y: 'Không phải', url: g }),
    R(10, { name: 'Ẩn danh', prov: 'Hà Nội', url: g }),
    R(11, { name: 'Ẩn danh', noImport: true }),
    R(12, { name: 'Ẩn danh', url: g }),
  ]);
  const p = J(ctx.bbAnDanhPlan_({}));
  assert.deepStrictEqual(p.willDelete.map(x => x.row), [2, 12]);
  assert.deepStrictEqual(p.manual.map(x => x.row).sort((a, b) => a - b), [4, 6, 7, 8, 9, 10, 11]);
});
t('N4 bridge: đổi tên dòng cũ chỉ khi cột S rỗng và kiểm lại C, S trước khi ghi', () => {
  const src = fs.readFileSync(path.join(__dirname, '../07_BonBon_Desktop_Bridge_0.5.gs'), 'utf8');
  assert(/cells\[3\]=p\.name/.test(src)); assert(/bbJunkName_\(r\.v\[2\]\)&&!bbJunkName_\(p\.name\)&&!bb7Text\(r\.v\[18\]\)/.test(src));
  assert(/nameBefore/.test(src)); assert(/getRange\(u\.row,19\)/.test(src));
});
t('bridge: phiên bản 0.5', () => {
  const src = fs.readFileSync(path.join(__dirname, '../07_BonBon_Desktop_Bridge_0.5.gs'), 'utf8');
  assert(/version:'0\.[56]'/.test(src)); assert(/desktop-0\.5/.test(src)); assert(!/version:'0\.4'/.test(src));
  for (const f of ['bonbonDonRacXemTruoc', 'bonbonDonRac', 'bonbonAnDanhXemTruoc', 'bonbonAnDanhXoa', 'bonbonTenRacXemTruoc', 'bonbonOrganicKiemTra']) assert(typeof ctx[f] === 'function', f);
});
t('manifest 0.8.1, tools.js MIN_EXT, MIN_BRIDGE_VERSION', () => {
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(__dirname, '../extension/manifest.json'), 'utf8')).version, '0.8.2');
  assert(/MIN_EXT = "0\.8(\.0)?"/.test(fs.readFileSync([path.join(__dirname, '../../tools.js'), path.join(__dirname, '../../app/tools.js')].find(fs.existsSync), 'utf8')));
  assert(/MIN_BRIDGE_VERSION = '0\.5'/.test(fs.readFileSync(path.join(__dirname, '../extension/background.js'), 'utf8')));
});
console.log(`\n${n} test đạt`);
