// BonBon Organic 0.8 — bộ lọc thuần cho tên gara / địa chỉ (không đụng DOM). Nguyên tắc: trống tốt hơn sai.
(function (root) {
  'use strict';
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  const norm = s => String(s || '').normalize('NFC').replace(/[​-‏‪-‮⁠-⁯﻿]/g, '').replace(/[ \t\r\f\v ]+/g, ' ').trim();
  const GARA_WORDS = /(gara|garage|rửa xe|car ?wash|detailing|spa xe|sửa xe|sửa chữa ô ?tô|chăm sóc xe|chăm sóc ô ?tô|chăm sóc ôto|đồng sơn|độ xe|phụ tùng ô ?tô|\bauto\b|\bcar care\b|ô ?tô|\boto\b|\bôto\b|motor|salon|bảo dưỡng|lốp|carcare)/i;
  const GENERIC = new Set('gara garage rua sua chua cham soc trung tam cua hang tiem xuong dich vu chuyen detailing spa car wash carwash care auto o to oto motor salon bao duong lop carcare xe va & the is'.split(' '));
  const BAD_START = /^(rửa xe mà|cần|ai|có ai|mọi người|cho em hỏi|cho hỏi|hỏi|tìm|nhờ|làm sao|muốn|xin)(\s|$)/i;
  const PHONE = /(?<!\d)(?:\+84|0084|0)[ ().\-]*[2-9](?:[ ().\-]*\d){8,9}(?!\d)/;
  const DATEISH = /\d{1,2}[:h]\d{2}|\d{1,2}[\/.]\d{1,2}/;
  function cleanGaraName(raw) {
    if (/[?!]/.test(String(raw || ''))) return '';
    let s = norm(raw).split(/[·•|\n]/)[0];
    s = s.replace(/24\/7/g, '24h7');
    s = s.replace(/\s+(?:with|cùng với|cung voi|cùng)\b.*$/i, '');
    s = s.replace(/\s+(?:ngày\s+)?\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?.*$/i, '');
    let prev;
    do { prev = s; s = s.replace(/[\s,&\-–]+$/, '').replace(/\s+(?:is|at|tại|của|và)$/i, '').trim(); } while (s !== prev);
    if (!s || s.length > 60 || /[?!]/.test(s)) return '';
    if (s.split(/\s+/).length > 10) return '';
    if (DATEISH.test(s) || PHONE.test(s) || BAD_START.test(s) || !GARA_WORDS.test(s)) return '';
    const own = fold(s).split(/[^a-z0-9&]+/).filter(w => w.length >= 2 && !GENERIC.has(w));
    return own.length ? s.replace(/24h7/g, '24/7') : '';
  }
  const WORKLINE = /^(?:làm việc tại|chủ sở hữu tại|quản lý tại|nhà sáng lập tại|works at|owner at|manager at|founder at)\s+(.+)$/i;
  const NOTBIO = /^(?:sống tại|đang sống tại|đến từ|lives in|from|theo học|từng|formerly|previously|độc thân|đã kết hôn|single|married|có \d|followed by|theo dõi)/i;
  const lines = intro => String(intro || '').split(/\r?\n/).map(norm).filter(Boolean);
  function garaFromIntro(intro) {
    const ls = lines(intro);
    for (const l of ls) { const m = l.match(WORKLINE); if (m) { const n = cleanGaraName(m[1]); if (n) return n; } }
    for (const l of ls) { if (l.length > 60 || NOTBIO.test(l) || WORKLINE.test(l) || !GARA_WORDS.test(l)) continue; const n = cleanGaraName(l); if (n) return n; }
    return '';
  }
  const garaFromPageName = name => cleanGaraName(name);
  // Địa chỉ: lọc ÂM TÍNH (chỉ chặn rác thật); bảng ĐỊA CHỈ HÀNH CHÍNH ở bridge quyết tỉnh/phường.
  function cleanAddress(raw) {
    let s = norm(raw).split(/[·•|\n]/)[0];
    const pm = s.match(PHONE); if (pm) s = s.slice(0, pm.index);
    s = s.replace(/[\s,;:\-–]+$/, '').trim();
    if (s.length < 2 || s.length > 120) return '';
    if (/followers|người theo dõi|follow|\b(?:AM|PM)\b|https?:|@|#|!|\?/i.test(s) || /\d{1,2}:\d{2}/.test(s) || PHONE.test(s)) return '';
    return s;
  }
  function addressFromLabel(text) {
    const re = /(?<![\p{L}\d])(?:địa chỉ|đ\/c|đ\.c|đc)\s*[:：]\s*([^\n]+)/giu; let m;
    while ((m = re.exec(String(text || '')))) { const a = cleanAddress(m[1]); if (a) return a; }
    return '';
  }
  function addressFromIntro(intro) {
    const lab = addressFromLabel(intro); if (lab) return lab;
    for (const l of lines(intro)) {
      const m = l.match(/^(?:sống tại|đang sống tại|đến từ|lives in|from)\s+(.+)$/i); if (!m) continue;
      const seg = norm(m[1].split(',').pop()); const bad = /[?!\d]|followers|http/i;
      if (seg && seg.length <= 30 && seg.split(/\s+/).length <= 5 && !bad.test(seg)) return seg;
    }
    return '';
  }
  const api = { cleanGaraName, garaFromIntro, garaFromPageName, cleanAddress, addressFromLabel, addressFromIntro, GARA_WORDS };
  root.BBOrganicFilters = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
