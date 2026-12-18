// BonBon — Cào gara Google Maps: luật lọc, chống trùng, tỉnh. Bản JS của tool Python
// tools/BonBon_Garage_Crawler_v1 (core.py classify/province_match, dedupe.py merge). Hàm thuần, test bằng node.
(function (root) {
  'use strict';
  const clean = v => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const fold = v => clean(v).toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const SPAM_MIN = 5;

  // SĐT đúng như Maps công bố (không tự thêm số 0) — core.phone_text.
  function phoneText(value) {
    const raw = clean(value).replace(/^(?:Số điện thoại|Điện thoại|Phone)\s*:\s*/i, '');
    const out = [];
    for (const part of raw.split(/\s*(?:;|\/|\||,|\n)\s*/)) {
      let n = part.replace(/\D/g, '');
      if (n.startsWith('0084')) n = '0' + n.slice(4);
      else if (n.startsWith('84') && (n.length === 11 || n.length === 12)) n = '0' + n.slice(2);
      if (/^(?:0\d{9,10}|1[89]00\d{4,6})$/.test(n) && !out.includes(n)) out.push(n);
    }
    return out.join(' / ');
  }
  // dedupe.phones: thêm lại số 0 bị Excel làm rơi.
  function phones(value) {
    const out = [];
    for (const part of String(value ?? '').split(/\s*(?:;|\/|\||,|\n)\s*/)) {
      let d = part.replace(/\D/g, '');
      if (d.startsWith('0084')) d = '0' + d.slice(4);
      else if (d.startsWith('84') && (d.length === 11 || d.length === 12)) d = '0' + d.slice(2);
      else if ((d.length === 9 || d.length === 10) && !/^[01]/.test(d)) d = '0' + d;
      if (/^(?:0\d{9,10}|1[89]00\d{4,6})$/.test(d) && !out.includes(d)) out.push(d);
    }
    return out;
  }

  const AUTO = /\b(o to|oto|auto|automotive|car|cars|detailing)\b/;
  function classify(name, category) {
    const text = ' ' + fold(name + ' ' + category) + ' ';
    const auto = AUTO.test(text);
    const moto = /\b(xe may|motorcycle|motorbike|moto|scooter)\b/.test(text);
    const explicitNameAuto = AUTO.test(fold(name));
    const cat = fold(category);
    const autoRepairCat = /\b(auto repair|car repair|automotive|bao duong o to|sua chua o to)\b/.test(cat);
    if (moto && !(explicitNameAuto || autoRepairCat)) return ['excluded', 'Chỉ thấy dịch vụ xe máy'];
    // Không phải gara (chốt 17/12/2026). Giữ cứu hộ và ắc quy.
    const nameF = ' ' + fold(name) + ' ';
    const notGarage = /\b(bai giu xe|bai do xe|bai xe|giu xe|thue xe|cho thue|xe tu lai|mua ban xe|ban xe|xe cu|showroom|dai ly|dang kiem|dao tao|day nghe|hoc lai|ke toan|thue bctc|tu van mo|va vo luu dong|va lop luu dong)\b/.test(nameF);
    const dealer = /\b(vinfast|toyota|hyundai|kia|mazda|ford|honda|mitsubishi|suzuki|nissan|mercedes|bmw|audi|lexus|peugeot|isuzu|thaco|volvo|geely|lynk co)\b/.test(nameF) &&
      !/\b(gara|garage|sua|bao duong|rua|cham soc|detailing|lop|phu tung|do xe)\b/.test(nameF);
    const hasService = /\b(gara|garage|rua xe|sua chua|sua xe|sua o to|bao duong|bao hanh|cham soc xe|detailing|dong son)\b/.test(nameF);
    if ((notGarage && !hasService) || /\b(ke toan|thue bctc|tu van mo)\b/.test(nameF) || dealer ||
      /\b(car dealer|used car dealer|car rental|parking|driving school|accounting)\b/.test(cat)) {
      return ['excluded', 'Không phải gara (bãi xe/thuê xe/đại lý hãng/mua bán xe...)'];
    }
    if (cat === 'car wash' && !explicitNameAuto) return ['review', 'Điểm rửa xe chưa rõ ô tô hay xe máy'];
    const retail = /\b(store|shop|cua hang|dai ly|dealer|dealership)\b/.test(cat);
    const service = /\b(repair|maintenance|wash|detailing|service|sua chua|bao duong|rua xe|cham soc|lap dat|va lop|can chinh|dong son)\b/.test(text);
    if (auto && service) return ['eligible', 'Có dấu hiệu dịch vụ ô tô'];
    if (/\b(gara|garage)\b/.test(text) && !retail) return ['eligible', 'Gara/garage, không có dấu hiệu chỉ bán hàng'];
    return ['review', 'Chưa đủ bằng chứng dịch vụ ô tô; cần kiểm tra'];
  }

  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Chỉ xét 2 thành phần cuối của địa chỉ; không suy tỉnh từ tên đường.
  function provinceMatch(address, provinces) {
    const chunks = String(address || '').split(/[,;\n]/).filter(x => clean(x)).map(fold);
    while (chunks.length && ['viet nam', 'vietnam', 'vn'].includes(chunks.at(-1))) chunks.pop();
    const last2 = chunks.slice(-2), tail = last2.join(' ');
    const found = new Set();
    for (const [code, p] of Object.entries(provinces)) {
      for (const alias of p.aliases) {
        const n = fold(alias);
        if (last2.some(c => c === n || c === 'tinh ' + n || c === 'tp ' + n || c === 'thanh pho ' + n)) found.add(code);
        if (new RegExp('(?:^| )(?:tinh |tp |thanh pho )?' + esc(n) + '(?: \\d{4,6})?$').test(tail)) found.add(code);
      }
    }
    return found.size === 1 ? [...found][0] : '';
  }

  function addrKey(address) {
    let a = fold(address).replace(/\b(viet nam|vietnam)\b/g, ' ').replace(/\b\d{5,6}\b/g, ' ')
      .replace(/\b(p|phuong|q|quan|tp|thanh pho|tinh|xa|thi tran|huyen)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return /\d/.test(a) && a.length >= 12 ? a : '';
  }
  function streetKeys(address) {
    const parts = String(address || '').split(/[,;\n]/).filter(x => clean(x)).map(fold), keys = [];
    for (let i = 0; i < parts.length; i++) {
      if (/^\d/.test(parts[i])) {
        for (const w of parts.slice(i + 1, i + 3)) keys.push(parts[i] + '|' + w.replace(/^(p|phuong|xa|thi tran)\s+/, ''));
        break;
      }
    }
    return keys;
  }
  // known: {phone:{số:nguồn}, addr:{khoá:nguồn}, street:{khoá:nguồn}} do gara-setup.py sinh từ GARA ĐÃ CHỐT + leads cũ.
  function knownMatch(known, phoneList, address) {
    if (!known) return '';
    for (const p of phoneList) if (known.phone?.[p]) return known.phone[p] + ' (trùng SĐT ' + p + ')';
    const k = addrKey(address);
    if (k && known.addr?.[k]) return known.addr[k] + ' (trùng địa chỉ)';
    for (const s of streetKeys(address)) if (known.street?.[s]) return known.street[s] + ' (trùng địa chỉ)';
    return '';
  }

  function group(records) {
    const parent = records.map((_, i) => i);
    const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    for (const keyfn of [r => r.phone_list, r => [addrKey(r.address)]]) {
      const seen = new Map();
      records.forEach((r, i) => {
        for (const k of keyfn(r)) {
          if (!k) continue;
          if (seen.has(k)) parent[find(i)] = find(seen.get(k)); else seen.set(k, i);
        }
      });
    }
    const groups = new Map();
    records.forEach((r, i) => { const g = find(i); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
    return [...groups.values()];
  }

  // Trùng SĐT hoặc địa chỉ = 1 gara; 2–4 listing gộp CS1/CS2; >= 5 listing cùng SĐT = nghi spam; đã có trong GARA ĐÃ CHỐT = loại.
  function merge(records, known) {
    const count = new Map();
    for (const r of records) for (const p of r.phone_list) count.set(p, (count.get(p) || 0) + 1);
    const keep = [], dropped = [];
    for (const g of group(records)) {
      const spam = [...new Set(g.flatMap(r => r.phone_list.filter(p => count.get(p) >= SPAM_MIN)))].sort();
      if (spam.length) {
        const n = Math.max(...spam.map(p => count.get(p)));
        for (const r of g) dropped.push({ ...r, reason: 'Nghi spam: SĐT ' + spam.join(', ') + ' có ' + n + ' listing' });
        continue;
      }
      let hit = '';
      for (const r of g) { hit = knownMatch(known, r.phone_list, r.address); if (hit) break; }
      if (hit) { for (const r of g) dropped.push({ ...r, reason: hit }); continue; }
      const head = g[0], addresses = [], seen = new Set(), all = [];
      for (const r of g) {
        const k = addrKey(r.address) || fold(r.address);
        if (r.address && !seen.has(k)) { seen.add(k); addresses.push(r.address); }
        for (const p of r.phone_list) if (!all.includes(p)) all.push(p);
      }
      const address = addresses.length === 1 ? addresses[0] : addresses.map((a, i) => 'CS' + (i + 1) + ': ' + a).join('\n');
      keep.push({ ...head, phone: all.join(' / '), address, branches: addresses.length });
      for (const r of g.slice(1)) dropped.push({ ...r, reason: 'Trùng với "' + head.name + '" (đã gộp)' });
    }
    return { keep, dropped };
  }

  function wardOf(address) {
    const parts = String(address || '').split(/[,;]/).map(clean).filter(Boolean);
    while (parts.length && ['viet nam', 'vietnam', 'vn'].includes(fold(parts.at(-1)))) parts.pop();
    if (parts.length < 2) return '';
    const ward = parts.at(-2);
    if (/\d/.test(ward) && !/^(p|phuong|q|quan|xa)\.?\s*\d+$/.test(fold(ward))) return '';
    return ward.replace(/^(P\.|Phường|Xã|Thị trấn)\s*/i, '').trim();
  }
  function wardsOf(address) {
    const out = [];
    for (const line of String(address || '').split('\n')) {
      const w = wardOf(line.startsWith('CS') ? line.split(': ').slice(1).join(': ') : line);
      if (w && !out.includes(w)) out.push(w);
    }
    return out.join(', ');
  }
  const tabName = p => p.name.replace(/^(Thành phố|Tỉnh)\s+/, '').toUpperCase();

  // Khoá nhận diện listing Maps: cid từ "!1s0x..:0x.." hoặc place_id; không có thì dùng đường dẫn.
  function placeKey(url) {
    let text = String(url || '');
    try { text = decodeURIComponent(text); } catch { /* giữ nguyên */ }
    const m = text.match(/!1s(0x[0-9a-f]+):(0x[0-9a-f]+)/i);
    if (m) return 'cid:' + BigInt(m[2]).toString();
    const pid = text.match(/(?:!1s|place_id=|query_place_id=)(ChI[\w-]+)/);
    if (pid) return 'pid:' + pid[1];
    try { const u = new URL(url); return 'url:' + u.pathname; } catch { return 'url:' + text; }
  }

  // Khung giờ chạy: mặc định 10:00–17:00, thứ 2–thứ 6 (giờ máy). weekdays theo Python: 0 = thứ 2.
  function inWindow(settings, now = new Date()) {
    const [start, end] = settings.run_hours || [10, 17];
    const wd = (now.getDay() + 6) % 7;
    return (settings.run_weekdays || [0, 1, 2, 3, 4]).includes(wd) && now.getHours() >= start && now.getHours() < end;
  }
  function nextOpening(settings, now = new Date()) {
    const [start] = settings.run_hours || [10, 17];
    for (let d = 0; d < 8; d++) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, start, 0, 0, 0);
      if (t > now && (settings.run_weekdays || [0, 1, 2, 3, 4]).includes((t.getDay() + 6) % 7)) return t.getTime();
    }
    return now.getTime() + 3600e3;
  }

  // Kế hoạch tìm kiếm: từ khoá × (tên tỉnh + tên cũ + phường/xã nếu chọn) — core.Store.seed.
  function planQueries(code, p, keywords, withWards) {
    const areas = [p.name, ...p.aliases.filter(a => a !== p.name).map(a => a + ', Việt Nam')];
    if (withWards) areas.push(...p.wards.map(w => w + ', ' + p.name));
    const out = [], seen = new Set();
    for (const area of areas) for (const kw of keywords) {
      const q = clean(kw + ' ' + area + ', Việt Nam'), id = code + '|' + fold(q);
      if (!seen.has(id)) { seen.add(id); out.push({ id, prov: code, q }); }
    }
    return out;
  }
  const sig = r => fold([r.name, r.phone, r.address].join('|'));

  const api = { clean, fold, phoneText, phones, classify, provinceMatch, addrKey, streetKeys, knownMatch, group, merge,
    wardOf, wardsOf, tabName, placeKey, inWindow, nextOpening, planQueries, sig, SPAM_MIN };
  root.BBGaraCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
