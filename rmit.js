// Tab RMIT: nộp bài, xem "Bài của tôi", xem feedback, trang quản lý (chủ app).
// Hợp đồng dữ liệu: ~/Desktop/Su/rmit-feedback/CONTRACT.md
import { collection, doc, setDoc, addDoc, getDoc, getDocs, deleteDoc, updateDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp, deleteField } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MAX = 10 * 1024 * 1024, PART = 600 * 1024, WEEK = 7 * 864e5, STALE = 5 * 60e3;
const EXT = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword", txt: "text/plain", md: "text/markdown", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const TYPES = { report: "Report", essay: "Essay", slides: "Slides", other: "Khác" };
const typeOf = j => TYPES[j.asmType || "essay"] || esc(j.asmType);
const DECK_MAX = 25 * 1024 * 1024;
// Ô Môn + Excel: chỉ bật (true) khi máy chấm 1.3.0 đã chạy và firestore.rules mới đã deploy.
const SUBJECT_ON = true;
const SUBJECTS = { auto: "Tự nhận", finance: "Finance", accounting: "Accounting", logistics: "Logistics & Supply Chain", general: "Khác" };
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// Góp ý đợt 1 (Cài đặt, folder Drive, link sample/research, phạm vi): chỉ bật khi máy chấm 1.4.0 đã chạy và rules mới đã deploy.
const V14 = true;
const LANGS = { mix: "Nửa Anh nửa Việt", en: "Tiếng Anh", vi: "Tiếng Việt" };
const SCOPES = { both: "Nội dung + trình bày", content: "Chỉ nội dung", visual: "Chỉ trình bày" };
const scopeFor = t => t === "slides" ? "both" : "content";
const LINK = /^https:\/\/(drive\.google\.com\/(file\/d\/|open\?id=)|docs\.google\.com\/document\/d\/)/;
const norm = u => u.trim().replace(/^(https:\/\/(?:drive|docs)\.google\.com\/(?:file|document))\/u\/\d+\//, "$1/"); // bỏ /u/0/ để máy chấm đọc được
const safe = u => /^https:\/\//.test(u || "") ? u : "";
const linkify = t => esc(t).replace(/https:\/\/[^\s<]+[^\s<.,;:)]/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const opts = (o, on) => Object.entries(o).map(([k, v]) => `<option value="${k}"${k === on ? " selected" : ""}>${v}</option>`).join("");
const ACCEPT = Object.keys(EXT).map(e => "." + e).join(",");
const STATUS = { queued: "🧺 Trong giỏ chuối", reading: "📖 Đang đọc bài", reviewing: "🔍 Đang soi", writing: "✍️ Đang viết feedback", qa: "🧐 Đang tự kiểm", done: "🍌 Xong", error: "⚠️ Lỗi", cancelled: "🚫 Đã huỷ" };
let stats = null, control = null, range = 7, adminInfo = {};
let ctx, unsub = [], jobs = [], allJobs = [], users = [], worker = null, limitN = 3, meDoc = null, prefLang = "mix";

const UNL = 999, lim = n => n >= UNL ? "∞" : n;
const lower = s => String(s || "").toLowerCase();
const ms = t => t?.toMillis ? t.toMillis() : t ? Date.parse(t) || 0 : 0;
const when = t => { const x = ms(t); return x ? new Date(x).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; };
const b64 = buf => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";
// Markdown tối giản: đề mục, **đậm**, *nghiêng*, gạch đầu dòng, xuống dòng.
function md(src) {
  const lines = esc(src).split(/\r?\n/); let out = "", ul = false;
  const inline = x => x.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\W)\*(?!\s)(.+?)\*(?=\W|$)/g, "$1<i>$2</i>").replace(/`(.+?)`/g, "<code>$1</code>");
  for (const l of lines) {
    const li = l.match(/^\s*[-*•]\s+(.*)/);
    if (li) { if (!ul) { out += "<ul>"; ul = true; } out += `<li>${inline(li[1])}</li>`; continue; }
    if (ul) { out += "</ul>"; ul = false; }
    const h = l.match(/^#{1,4}\s+(.*)/);
    out += h ? `<h5>${inline(h[1])}</h5>` : l.trim() ? `<p>${inline(l)}</p>` : "";
  }
  return out + (ul ? "</ul>" : "");
}

export function stopRmit() { unsub.forEach(f => f()); unsub = []; ctx = null; }

export function showRmit(c) {
  const same = ctx && ctx.user === c.user;
  const path = c.path || [];
  if (!same) {
    stopRmit(); ctx = c; jobs = []; allJobs = []; users = []; worker = null; meDoc = null; prefLang = "mix";
    const mail = lower(c.user.email);
    unsub.push(onSnapshot(query(collection(c.db, "rmit_jobs"), where("ownerEmail", "==", mail)), s => { jobs = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)); draw(); }, e => console.warn(e)));
    const tick = setInterval(() => draw(), 60e3); unsub.push(() => clearInterval(tick));
    unsub.push(onSnapshot(doc(c.db, "rmit_worker", "status"), s => { worker = s.data() || null; draw(); }, () => {}));
    unsub.push(onSnapshot(doc(c.db, "rmit_users", mail), s => { meDoc = s.data() || null; limitN = Number.isFinite(meDoc?.weeklyLimit) ? meDoc.weeklyLimit : c.owner ? UNL : 3; draw(); }, () => { limitN = c.owner ? UNL : 3; }));
    if (V14) unsub.push(onSnapshot(doc(c.db, "rmit_prefs", mail), s => { const l = s.data()?.lang; prefLang = LANGS[l] ? l : "mix"; draw(); }, () => {}));
    if (c.owner) {
      unsub.push(onSnapshot(query(collection(c.db, "rmit_jobs"), orderBy("createdAt", "desc"), limit(200)), s => { allJobs = s.docs.map(d => ({ id: d.id, ...d.data() })); draw(); }, () => {}));
      unsub.push(onSnapshot(doc(c.db, "rmit_worker", "stats"), s => { stats = s.data() || null; draw(); }, () => {}));
      unsub.push(onSnapshot(doc(c.db, "rmit_worker", "control"), s => { control = s.data() || null; draw(); }, () => {}));
      unsub.push(onSnapshot(collection(c.db, "rmit_users"), s => { users = s.docs.map(d => ({ id: d.id, ...d.data() })); draw(); }, () => {}));
    }
  } else ctx.path = path;
  ctx.path = path;
  ctx.root.innerHTML = "";
  draw(true);
}

const weekUsed = () => jobs.filter(j => Date.now() - (ms(j.createdAt) || Date.now()) < WEEK).length;
function sleeping() { const b = ms(worker?.lastBeat); return !b || Date.now() - b > STALE; }
function sleepMsg(pos) { return `🐒 Đại vương đang bế quan tu tiên trên Hoa Quả Sơn. Bài của bạn đã nằm trong giỏ chuối${pos ? `, xếp hàng số ${esc(pos)}` : ""}. Muốn gấp thì réo admin nhé!`; }

function view() {
  const p = ctx.path[0] || "";
  return p === "mine" || p === "job" || (p === "settings" && V14) || ((p === "admin" || p === "worker") && ctx.owner) ? p : "";
}
function nav() {
  const p = view();
  const tab = (h, t, on) => `<a class="btn ${on ? "pri" : ""}" href="#/rmit${h}">${t}</a>`;
  return `<nav class="rm-nav">${tab("", "📝 Nộp bài", !p)}${tab("/mine", "🧺 Bài của tôi", p === "mine" || p === "job")}${V14 ? tab("/settings", "🎛️ Cài đặt", p === "settings") : ""}${ctx.owner ? tab("/admin", "🔑 Quản lý", p === "admin") + tab("/worker", "⚙️ Máy chấm", p === "worker") : ""}</nav>`;
}

function draw(force) {
  if (!ctx) return;
  const p = view();
  // Không vẽ lại form khi người dùng đang gõ (snapshot đến liên tục)
  if (!force && !p && ctx.root.querySelector("#rm-form")) { const q = ctx.root.querySelector("#rm-quota"); if (q) q.innerHTML = quota(); const z = ctx.root.querySelector("#rm-sleep"); if (z) z.innerHTML = sleeping() ? `<p class="rm-sleep">${sleepMsg()}</p>` : ""; const d = ctx.root.querySelector("#rm-drive"); if (d) d.innerHTML = driveBox(); const l = ctx.root.querySelector("#rm-lang"); if (l && !l.dataset.touched) l.value = prefLang; return; }
  if (!force && (p === "admin" || p === "settings") && ctx.root.contains(document.activeElement) && document.activeElement.matches("input,select")) return;
  const body = p === "mine" ? mine() : p === "job" ? jobView(ctx.path[1]) : p === "settings" ? settings() : p === "admin" ? admin() : p === "worker" ? workerView() : form();
  ctx.root.innerHTML = `<div class="rm">${nav()}${body}</div>`;
  if (!p) wireForm();
  if (p === "settings") wireSettings();
  if (p === "admin") wireAdmin();
  if (p === "job") wireJob();
  if (p === "worker") wireWorker();
}

function quota() {
  const used = weekUsed();
  if (limitN >= UNL) return `Tuần này: ${used} bài · không giới hạn 🍌`;
  return used >= limitN ? `<b class="rm-bad">Bạn đã nộp ${used}/${limitN} bài trong 7 ngày qua. Đợi ít hôm rồi quay lại nhé 🍌</b>` : `Tuần này: ${used}/${limitN} bài.`;
}

// Ô tệp: nút chọn + danh sách tệp đã chọn (tên, dung lượng, ✕)
const fileBox = (key, accept, many) => `<div class="rm-file" data-file="${key}"><label class="btn sm">📎 Chọn tệp<input type="file" id="rm-${key}-f" accept="${accept}" ${many ? "multiple" : ""}></label><div class="rm-fl"></div><p class="rm-bad" role="status"></p></div>`;
const fieldBox = (title, html) => `<div class="rm-field"><b>${title}</b>${html}</div>`;

// Folder Drive riêng (máy chấm tạo, ghi ở rmit_users/{email}.drive)
function driveBox() {
  const d = meDoc?.drive, url = safe(d?.url);
  if (d?.status === "ready" && url) return `<p class="rm-tip"><a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">📁 Mở folder của bạn</a> Bỏ file vào folder này rồi dán link file, không cần chỉnh chia sẻ.</p>`;
  if (!meDoc) return "";
  return `<p class="log">${d?.status === "error" ? "Chưa tạo được folder Drive của bạn, nhắn Su nhé." : "Folder đang được tạo."} Bạn vẫn nộp được như cũ.</p>`;
}
function settings() {
  return `<div class="rm-card"><h2>Cài đặt</h2>
  <div class="rm-field"><label for="rm-pref"><b>Ngôn ngữ feedback</b></label><select id="rm-pref">${opts(LANGS, prefLang)}</select>
  <p class="log">Dùng cho mọi bài nộp sau này. Lúc nộp vẫn đổi được cho riêng từng bài.</p></div>
  <div class="rm-field"><b>Folder Drive của bạn</b>${driveBox() || `<p class="log">Bạn chưa có folder riêng.</p>`}
  <p class="log">File trong folder này là của bạn: máy chấm không tự xoá sau 30 ngày.</p></div></div>`;
}
function wireSettings() {
  ctx.root.querySelector("#rm-pref").onchange = e => setDoc(doc(ctx.db, "rmit_prefs", lower(ctx.user.email)), { lang: e.target.value }).then(() => ctx.toast("Đã lưu.")).catch(err => { ctx.toast("Không lưu được: " + err.code); e.target.value = prefLang; });
}

const pick = (key, label) => `<fieldset class="rm-pick"><legend>${label}</legend>
  <label class="chk"><input type="radio" name="${key}m" value="text" checked> Tự gõ</label>
  <label class="chk"><input type="radio" name="${key}m" value="file"> Tải file</label>
  <textarea id="rm-${key}-t" maxlength="20000" placeholder="Dán ${label.toLowerCase()} vào đây"></textarea>
  <div data-fw="${key}" hidden>${fileBox(key, ACCEPT)}</div></fieldset>`;

function form() {
  return `<form id="rm-form" class="rm-card">
  <h2>Nộp bài cho Đại vương soi 🐒</h2>
  <p class="log">${V14 ? "Feedback" : "Feedback nửa Anh nửa Việt"}: chỉ nhận xét và gợi ý sửa, không viết hộ, không chấm điểm.</p>
  <label>Tên assignment<input id="rm-name" required maxlength="200" placeholder="VD: COMM2xxx – Assessment 2 Report"></label>
  <label>Dạng bài<select id="rm-type" required><option value="">— Chọn dạng bài —</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
  ${SUBJECT_ON ? `<label>Môn<select id="rm-subject">${Object.entries(SUBJECTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>` : ""}
  <label><span id="rm-url-l">Link Google Docs</span><input id="rm-url" type="url" placeholder="https://docs.google.com/document/d/…"></label>
  <div id="rm-deck-box" hidden>${fieldBox("…hoặc tải file PDF slides (tối đa 25 MB)", fileBox("deck", ".pdf,application/pdf"))}
  <p class="log">Không nhận Google Slides. Xuất slides ra PDF rồi tải lên đây, hoặc để PDF trên Google Drive và dán link.</p>
  ${V14 ? `<label class="rm-l">Link bản research (Google Docs hoặc Drive)<input id="rm-research" type="url" placeholder="https://docs.google.com/document/d/…"></label>
  <p class="log">Để Đại vương đối chiếu: slide có cắt mất ý quan trọng hay lệch số liệu so với research không. Bản research không bị nhận xét.</p>
  <label class="chk"><input type="checkbox" id="rm-noresearch"> Mình không có bản research</label>` : ""}</div>
  ${V14 ? `<div id="rm-drive">${driveBox()}</div>` : ""}
  <p class="log">Nhớ bật chia sẻ "Bất kỳ ai có đường liên kết – Người xem" (hoặc chia sẻ cho Su) để Đại vương đọc được.</p>
  ${V14 ? `<label>Đại vương soi phần nào<select id="rm-scope">${opts(SCOPES, "content")}</select></label>
  <label>Ngôn ngữ feedback<select id="rm-lang">${opts(LANGS, prefLang)}</select></label>` : ""}
  ${pick("brief", "Brief")}${pick("rubric", "Rubric")}
  ${SUBJECT_ON ? fieldBox("File Excel tính toán (không bắt buộc, .xlsx, tối đa 10 MB)", fileBox("workbook", ".xlsx," + XLSX)) : ""}
  ${fieldBox(V14 ? "Bài mẫu (sample) — tối đa 3, tính cả file và link" : "Bài mẫu (sample) — 0 đến 3 file", fileBox("samples", ACCEPT, true))}
  ${V14 ? `<label>Link sample trên Drive/Docs (mỗi dòng một link, mỗi file tối đa 100 MB)<textarea id="rm-surls" rows="2" placeholder="https://drive.google.com/file/d/…"></textarea></label>` : ""}
  <label>Ghi chú cho Đại vương<textarea id="rm-note" maxlength="2000" placeholder="Muốn soi kỹ phần nào? Deadline khi nào?"></textarea></label>
  <p id="rm-quota" class="log">${quota()}</p>
  <div id="rm-sleep">${sleeping() ? `<p class="rm-sleep">${sleepMsg()}</p>` : ""}</div>
  <div class="acts"><button class="btn pri" id="rm-send">Bỏ vào giỏ chuối 🍌</button><span id="rm-msg" class="log" role="status"></span></div>
  </form>`;
}

function wireForm() {
  const f = ctx.root.querySelector("#rm-form");
  const picked = { brief: [], rubric: [], deck: [], workbook: [], samples: [] };
  const ext = x => (x.name.split(".").pop() || "").toLowerCase();
  const badFile = (key, x) => {
    if (key === "deck") return ext(x) !== "pdf" ? "Slides phải là file PDF." : x.size > DECK_MAX ? "PDF quá 25 MB." : "";
    if (key === "workbook") return ext(x) !== "xlsx" ? "File Excel phải là .xlsx (không nhận .xls, .xlsm)." : x.size > MAX ? "File Excel quá 10 MB." : "";
    if (!EXT[ext(x)]) return "Chưa nhận loại file: " + x.name + " (nhận pdf, docx, doc, txt, md, ảnh).";
    if (x.size > MAX) return "File quá 10 MB: " + x.name + (V14 && key === "samples" ? ". Bỏ file vào folder Drive của bạn rồi dán link ở ô Link sample bên dưới." : "");
    return "";
  };
  f.querySelectorAll("[data-file]").forEach(box => {
    const key = box.dataset.file, inp = box.querySelector("input"), out = box.querySelector(".rm-fl"), err = box.querySelector(".rm-bad"), max = key === "samples" ? 3 : 1;
    const paint = () => {
      out.innerHTML = picked[key].map((x, i) => `<div class="rm-fi"><span>${esc(x.name)} <small>${kb(x.size)}</small></span><button type="button" class="btn sm" data-x="${i}" aria-label="Xoá ${esc(x.name)}">✕</button></div>`).join("");
      out.querySelectorAll("[data-x]").forEach(b => b.onclick = () => { picked[key].splice(+b.dataset.x, 1); err.textContent = ""; paint(); inp.focus(); });
    };
    inp.onchange = () => {
      const msgs = [];
      for (const x of inp.files) {
        const bad = badFile(key, x);
        if (bad) { msgs.push(bad); continue; }
        if (max === 1) { picked[key] = [x]; continue; }
        if (picked[key].some(y => y.name === x.name && y.size === x.size && y.lastModified === x.lastModified)) continue;
        if (picked[key].length >= max) { msgs.push(`Tối đa ${max} file sample, bỏ qua: ${x.name}`); continue; }
        picked[key].push(x);
      }
      inp.value = ""; // để chọn lại đúng tệp vừa xoá vẫn được
      err.textContent = msgs.join(" "); paint();
    };
  });
  const scope = f.querySelector("#rm-scope"), lang = f.querySelector("#rm-lang"), nores = f.querySelector("#rm-noresearch");
  if (scope) scope.onchange = () => { scope.dataset.touched = "1"; };
  if (lang) lang.onchange = () => { lang.dataset.touched = "1"; };
  if (nores) nores.onchange = () => { f.querySelector("#rm-research").disabled = nores.checked; };
  f.querySelector("#rm-type").onchange = e => {
    if (scope && !scope.dataset.touched) scope.value = scopeFor(e.target.value);
    const sl = e.target.value === "slides";
    f.querySelector("#rm-deck-box").hidden = !sl;
    f.querySelector("#rm-url-l").textContent = sl ? "Link PDF trên Google Drive (Anyone with the link)" : "Link Google Docs";
    f.querySelector("#rm-url").placeholder = sl ? "https://drive.google.com/file/d/…" : "https://docs.google.com/document/d/…";
  };
  for (const key of ["brief", "rubric"]) {
    const t = f.querySelector(`#rm-${key}-t`), fi = f.querySelector(`[data-fw=${key}]`);
    f.querySelectorAll(`[name=${key}m]`).forEach(r => r.onchange = () => { const file = r.value === "file" && r.checked; t.hidden = file; fi.hidden = !file; });
  }
  f.onsubmit = async e => {
    e.preventDefault();
    const msg = f.querySelector("#rm-msg"), btn = f.querySelector("#rm-send");
    const say = x => { msg.textContent = x; };
    try {
      const name = f.querySelector("#rm-name").value.trim(), url = f.querySelector("#rm-url").value.trim();
      if (!name) return say("Thiếu tên assignment.");
      const type = f.querySelector("#rm-type").value;
      if (!type) return say("Chọn dạng bài nhé.");
      const deck = type === "slides" ? picked.deck[0] : null;
      if (type === "slides") {
        if (!deck && !/^https:\/\/drive\.google\.com\/(file\/d\/|open\?id=)/.test(url)) return say(/docs\.google\.com\/presentation/.test(url) ? "Không nhận Google Slides — xuất ra PDF rồi tải lên, hoặc để PDF trên Drive." : "Cần link PDF trên Google Drive (drive.google.com/file/d/…) hoặc tải PDF lên.");
      } else if (!/^https:\/\/docs\.google\.com\//.test(url)) return say("Link phải là Google Docs (https://docs.google.com/…).");
      if (weekUsed() >= limitN) return say(`Đã đủ ${limitN} bài/tuần rồi.`);
      const samples = picked.samples;
      const extra = {};
      if (V14) {
        const urls = [...new Set(f.querySelector("#rm-surls").value.split(/\s+/).filter(Boolean).map(norm))];
        const wrong = urls.find(u => !LINK.test(u) || u.length > 500);
        if (wrong) return say("Link sample phải là link một file trên Google Drive hoặc Google Docs: " + wrong.slice(0, 80));
        if (samples.length + urls.length > 3) return say("Tối đa 3 sample, tính cả file và link.");
        if (urls.length) extra.sampleUrls = urls;
        extra.lang = lang.value; extra.scope = scope.value;
        if (type === "slides") {
          const ru = norm(f.querySelector("#rm-research").value);
          if (nores.checked) extra.noResearch = true;
          else if (!ru) return say("Dán link bản research để Đại vương đối chiếu, hoặc tick “Mình không có bản research”.");
          else if (!LINK.test(ru) || ru.length > 500) return say("Link research phải là link một file trên Google Docs hoặc Google Drive.");
          else extra.researchUrl = ru;
        }
      }
      const parts = {};
      const files = [];
      for (const key of ["brief", "rubric"]) {
        const mode = f.querySelector(`[name=${key}m]:checked`).value;
        if (mode === "file") { const x = picked[key][0]; if (!x) return say(`Chưa chọn file ${key}.`); files.push([key, x]); }
        else { const x = f.querySelector(`#rm-${key}-t`).value.trim(); if (!x) return say(`Thiếu ${key} (gõ vào hoặc tải file).`); parts[key] = { text: x }; }
      }
      const wb = picked.workbook[0], subject = f.querySelector("#rm-subject")?.value;
      btn.disabled = true;
      for (const [key, x] of files) { say(`Đang tải ${x.name}…`); parts[key] = { file: await upload(x) }; }
      let deckRef = null;
      if (deck) { say(`Đang tải ${deck.name}…`); deckRef = await upload(deck); }
      let wbRef = null;
      if (wb) { say(`Đang tải ${wb.name}…`); wbRef = await upload(wb); }
      const sref = [];
      for (const [i, x] of samples.entries()) { say(`Đang tải sample ${i + 1}/${samples.length}…`); sref.push(await upload(x)); }
      const note = f.querySelector("#rm-note").value.trim();
      const job = { ownerEmail: lower(ctx.user.email), ownerName: String(ctx.user.displayName || "").slice(0, 100), asmName: name, asmType: type, docUrl: deck && !/^https:\/\/drive\.google\.com\//.test(url) ? "" : url, brief: parts.brief, rubric: parts.rubric, samples: sref, status: "queued", createdAt: serverTimestamp(), ...extra };
      if (note) job.note = note;
      if (deckRef) job.deck = deckRef;
      if (subject) job.subject = subject;
      if (wbRef) job.workbook = wbRef;
      say("Đang bỏ vào giỏ…");
      const r = await addDoc(collection(ctx.db, "rmit_jobs"), job);
      ctx.toast("Đã nộp! Bài nằm trong giỏ chuối rồi 🍌");
      location.hash = "#/rmit/job/" + r.id;
    } catch (err) {
      say("Không nộp được: " + (err.code === "permission-denied" ? "chưa có quyền (nhắn Su kiểm tra danh sách)" : err.message || err.code));
    } finally { btn.disabled = false; }
  };
}

async function upload(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase(), mime = ext === "xlsx" ? XLSX : EXT[ext];
  const buf = await file.arrayBuffer(), n = Math.max(1, Math.ceil(buf.byteLength / PART));
  const ref = doc(collection(ctx.db, "rmit_files"));
  await setDoc(ref, { by: lower(ctx.user.email), name: file.name.slice(0, 120), mime, size: file.size, parts: n, done: false, at: new Date().toISOString() });
  for (let i = 0; i < n; i++) await setDoc(doc(ctx.db, "rmit_files", ref.id, "parts", String(i)), { d: b64(buf.slice(i * PART, (i + 1) * PART)) });
  await updateDoc(ref, { done: true });
  return { name: file.name.slice(0, 120), mime, size: file.size, fileId: ref.id };
}

function row(j, showOwner) {
  const st = STATUS[j.status] || esc(j.status);
  const pos = j.status === "queued" && j.position ? ` · hàng số ${esc(j.position)}` : "";
  return `<a class="rm-row" href="#/rmit/job/${esc(j.id)}"><b>${esc(j.asmName)}</b>
   <span class="meta"><span class="pill">${typeOf(j)}</span> ${showOwner ? esc(j.ownerName || j.ownerEmail) + " · " : ""}${when(j.createdAt)} · <span class="pill">${st}</span>${pos}${j.step && j.status !== "done" ? " · " + esc(j.step) : ""}</span></a>`;
}

function mine() {
  const waiting = jobs.filter(j => j.status === "queued");
  return `<div class="rm-card"><h2>Bài của tôi</h2><p class="log">${quota()}</p>
  ${waiting.length && sleeping() ? `<p class="rm-sleep">${sleepMsg(waiting[0].position)}</p>` : ""}
  ${jobs.map(j => row(j)).join("") || "<p>Chưa nộp bài nào. <a href='#/rmit'>Nộp bài đầu tiên</a></p>"}</div>`;
}

function jobView(id) {
  const j = jobs.find(x => x.id === id) || allJobs.find(x => x.id === id);
  if (!j) return `<div class="rm-card"><p>Đang tìm bài… (hoặc bài không thuộc về bạn)</p></div>`;
  const f = j.feedback;
  const head = `<h2>${esc(j.asmName)}</h2><p class="meta">${ctx.owner ? esc(j.ownerName) + " · " + esc(j.ownerEmail) + " · " : ""}${when(j.createdAt)} · <span class="pill">${STATUS[j.status] || esc(j.status)}</span>${j.status === "queued" && j.position ? " · hàng số " + esc(j.position) : ""}</p>
   <p class="log"><span class="pill">${typeOf(j)}</span> ${j.subject && j.subject !== "auto" ? `<span class="pill">${esc(SUBJECTS[j.subject] || j.subject)}</span> ` : ""}${j.workbook ? "📊 " + esc(j.workbook.name) + " · " : ""}${j.deck ? "📎 " + esc(j.deck.name) + " · " : ""}${j.docUrl ? `<a href="${esc(j.docUrl)}" target="_blank" rel="noopener">${j.asmType === "slides" ? "Mở PDF trên Drive ↗" : "Mở bài trên Google Docs ↗"}</a>` : ""}${safe(j.researchUrl) ? ` · <a href="${esc(j.researchUrl)}" target="_blank" rel="noopener">Research ↗</a>` : ""}${(j.sampleUrls || []).filter(safe).map((u, i) => ` · <a href="${esc(u)}" target="_blank" rel="noopener">Sample ${i + 1} ↗</a>`).join("")}</p>
   ${j.scope || j.lang ? `<p class="log">${[SCOPES[j.scope], LANGS[j.lang]].filter(Boolean).join(" · ")}</p>` : ""}${ctx.owner ? ownerBox(j) : ""}`;
  if (j.status === "error") return `<div class="rm-card">${head}<p class="rm-bad">Có lỗi: ${esc(j.error || "không rõ")}. Nhắn Su nhé.</p></div>`;
  if (j.status !== "done" || !f) {
    return `<div class="rm-card">${head}<p>${esc(j.step || "Đang chờ tới lượt…")}</p>
    ${sleeping() ? `<p class="rm-sleep">${sleepMsg(j.position)}</p>` : `<p class="log">Đại vương đang thức, ${esc(worker?.running ?? 0)}/${esc(worker?.slots ?? "?")} ô đang chạy. Trang tự cập nhật.</p>`}</div>`;
  }
  const crit = (f.criteria || []).map(c => `<div class="rm-crit"><h4>${esc(c.name)}</h4>
    <p><b>👍 Strengths</b></p>${md(c.strengths || "")}<p><b>🔧 Improve</b></p>${md(c.improve || "")}
    ${(c.quotes || []).length ? `<div class="rm-quotes">${c.quotes.map(q => `<blockquote>${esc(q)}</blockquote>`).join("")}</div>` : ""}</div>`).join("");
  const critText = (f.criteria || []).map(c => `## ${c.name}\nStrengths:\n${c.strengths || ""}\nImprove:\n${c.improve || ""}${(c.quotes || []).map(q => `\n> ${q}`).join("")}`).join("\n\n");
  const sec = (k, t, html, text) => `<section class="rm-sec"><div class="rm-sh"><h3>${t}</h3><button class="btn sm" data-copy="${k}">Copy</button></div>${html}<textarea hidden data-src="${k}">${esc(text)}</textarea></section>`;
  const top3 = (f.top3 || []);
  const sl = f.slides || [];
  const slidesText = sl.map(x => `### Slide ${x.n}${x.title ? " – " + x.title : ""}${x.content ? "\nNội dung:\n" + x.content : ""}${x.visual ? "\nHình ảnh:\n" + x.visual : ""}`).join("\n\n");
  const slidesHtml = sl.map(x => `<div class="rm-crit"><h4>Slide ${esc(x.n)}${x.title ? " – " + esc(x.title) : ""}</h4>${x.content ? `<p><b>📝 Nội dung</b></p>${md(x.content)}` : ""}${x.visual ? `<p><b>🎨 Hình ảnh</b></p>${md(x.visual)}` : ""}</div>`).join("");
  const top3Text = top3.map((x, i) => `${i + 1}. ${x}`).join("\n");
  // Phần nào không có dữ liệu thì ẩn (tuỳ phạm vi feedback)
  const parts = [["top3", "🍌 3 việc nên sửa trước", `<ol>${top3.map(x => `<li>${md(x)}</li>`).join("")}</ol>`, top3Text], ["overall", "🐒 Tổng thể", md(f.overall || ""), f.overall], ["criteria", "📋 Theo tiêu chí rubric", crit, critText], ["slides", "🖼️ Theo từng slide", slidesHtml, slidesText], ["layout", "📐 Định dạng", md(f.layout || ""), f.layout], ["cite", "📚 Trích dẫn (RMIT Harvard)", md(f.citations || ""), f.citations]].filter(x => x[3]);
  const all = [`# ${j.asmName}`, ...["overall", "criteria", "slides", "layout", "cite", "top3"].map(k => parts.find(x => x[0] === k)).filter(Boolean).map(x => `## ${x[1].replace(/^\S+ /, "")}\n\n${x[3]}`)].join("\n\n");
  return `<div class="rm-card">${head}<div class="acts"><button class="btn ok" data-copy="all">Copy toàn bộ feedback</button><textarea hidden data-src="all">${esc(all)}</textarea></div>
  ${parts.map(x => sec(...x)).join("")}</div>`;
}
function wireJob() {
  wireOwnerBtns();
  ctx.root.querySelectorAll("[data-copy]").forEach(b => b.onclick = async () => {
    const src = ctx.root.querySelector(`[data-src="${b.dataset.copy}"]`).value;
    try { await navigator.clipboard.writeText(src); b.textContent = "Đã copy ✓"; setTimeout(() => (b.textContent = b.dataset.copy === "all" ? "Copy toàn bộ feedback" : "Copy"), 1500); }
    catch { ctx.toast("Trình duyệt chặn copy, bôi đen để copy tay nhé."); }
  });
}

function admin() {
  const b = ms(worker?.lastBeat);
  return `<div class="rm-card"><h2>Quản lý RMIT</h2>
  <p class="log">Máy chấm: ${b ? `nhịp tim ${when(worker.lastBeat)} ${sleeping() ? "· 😴 đang ngủ" : "· ✅ đang thức"} · ${esc(worker.running ?? 0)}/${esc(worker.slots ?? "?")} ô · v${esc(worker.version || "?")}` : "chưa thấy nhịp tim"}</p>
  ${V14 ? driveAdmin() : ""}
  <h3>Danh sách được phép</h3>
  <form id="rm-add" class="rm-add"><input id="rm-ae" type="email" required placeholder="email@gmail.com"><input id="rm-an" placeholder="Tên"><label class="chk" title="Số bài/7 ngày">Bài/tuần <input id="rm-al" type="number" min="0" max="999" value="999" style="width:70px"></label><button class="btn pri">Thêm</button></form>
  <table class="rm-tbl"><tr><th>Email</th><th>Tên</th><th>Bài/tuần (999 = ∞)</th><th>Cho phép</th><th></th></tr>
  ${users.map(u => `<tr data-u="${esc(u.id)}"><td>${esc(u.id)}</td><td>${esc(u.name)}<div class="log">${userUse(u.id)}</div>${V14 ? userDrive(u) : ""}</td><td><input type="number" min="0" max="999" value="${esc(u.weeklyLimit ?? 3)}" data-lim> ${lim(u.weeklyLimit ?? 3) === "∞" ? "∞" : ""}</td><td><input type="checkbox" data-ok ${u.allowed ? "checked" : ""}></td><td><button class="btn sm" data-del>Xoá</button></td></tr>`).join("") || `<tr><td colspan="5">Chưa có ai.</td></tr>`}</table>
  <h3>Mọi bài (${allJobs.length})</h3>${allJobs.map(j => row(j, true) + ownerBtns(j)).join("") || "<p>Chưa có bài.</p>"}</div>`;
}
function userDrive(u) {
  const d = u.drive, url = safe(d?.url);
  return `<div class="log">${d?.status === "ready" && url ? `<a href="${esc(url)}" target="_blank" rel="noopener">📁 Folder ↗</a>` : d?.status === "error" ? `<span class="rm-bad">Folder lỗi: ${linkify(d.error || "không rõ")}</span>${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">📁 Folder ↗</a>` : ""}` : u.allowed ? "Folder: đang tạo" : "Chưa có folder"}</div>`;
}
function driveAdmin() {
  const mail = worker?.driveEmail, root = control?.driveRoot, d = stats?.drive;
  return `<h3>Folder Drive</h3><div class="rm-crit">
   <p>1. Tạo một folder trong Drive, chia sẻ quyền <b>Editor</b> cho email này:</p>
   <p>${mail ? `<code id="rm-dmail">${esc(mail)}</code> <button type="button" class="btn sm" id="rm-dcopy">Copy</button>` : `<span class="log">Máy chấm chưa gửi email lên.</span>`}</p>
   <form id="rm-droot"><label for="rm-droot-i">2. Dán link folder đó vào đây:</label><div class="rm-inl"><input id="rm-droot-i" value="${esc(root ? "https://drive.google.com/drive/folders/" + root : "")}" placeholder="https://drive.google.com/drive/folders/…"><button class="btn pri sm">Lưu</button></div></form>
   <p class="log">${!root ? "Chưa đặt folder gốc." : !d ? "Đã lưu, chờ máy chấm kiểm tra." : `${d.ok ? "✅ Máy chấm vào được folder gốc" : `<span class="rm-bad">⚠️ Lỗi Drive: ${linkify(d.error || "không rõ")}</span>`}${d.checkedAt ? " · kiểm " + ago(d.checkedAt) + " trước" : ""}`}</p></div>`;
}
function wireDrive() {
  const r = ctx.root, c = r.querySelector("#rm-dcopy"), fm = r.querySelector("#rm-droot");
  if (c) c.onclick = () => navigator.clipboard.writeText(r.querySelector("#rm-dmail").textContent).then(() => ctx.toast("Đã copy email.")).catch(() => ctx.toast("Trình duyệt chặn copy, bôi đen để copy tay nhé."));
  if (fm) fm.onsubmit = e => {
    e.preventDefault();
    const v = r.querySelector("#rm-droot-i").value.trim();
    const id = (v.match(/^https:\/\/drive\.google\.com\/.*(?:\/folders\/|[?&]id=)([\w-]{10,})/) || v.match(/^([\w-]{10,})$/) || [])[1];
    if (!id) return ctx.toast("Cần link folder Google Drive (drive.google.com/drive/folders/…).");
    setDoc(doc(ctx.db, "rmit_worker", "control"), { driveRoot: id }, { merge: true }).then(() => ctx.toast("Đã lưu folder gốc.")).catch(err => ctx.toast("Không lưu được: " + err.code));
  };
}
function wireAdmin() {
  const r = ctx.root, db = ctx.db;
  wireDrive();
  wireOwnerBtns();
  r.querySelector("#rm-add").onsubmit = async e => {
    e.preventDefault();
    const id = lower(r.querySelector("#rm-ae").value.trim());
    try { await setDoc(doc(db, "rmit_users", id), { name: r.querySelector("#rm-an").value.trim(), allowed: true, weeklyLimit: Math.min(UNL, Number(r.querySelector("#rm-al").value) || 0), addedAt: serverTimestamp() }, { merge: true }); ctx.toast("Đã thêm " + id); }
    catch (err) { ctx.toast("Không thêm được: " + err.code); }
  };
  r.querySelectorAll("tr[data-u]").forEach(tr => {
    const ref = doc(db, "rmit_users", tr.dataset.u);
    tr.querySelector("[data-lim]").onchange = e => updateDoc(ref, { weeklyLimit: Math.min(UNL, Number(e.target.value) || 0) }).catch(err => ctx.toast(err.code));
    tr.querySelector("[data-ok]").onchange = e => updateDoc(ref, { allowed: e.target.checked }).catch(err => ctx.toast(err.code));
    const del = tr.querySelector("[data-del]");
    del.onclick = () => { if (del.dataset.c !== "1") { del.dataset.c = "1"; del.textContent = "Bấm lần nữa"; return; } deleteDoc(ref).catch(err => ctx.toast(err.code)); };
  });
}

// ===== Admin máy chấm (chỉ owner) — hợp đồng mục "## Admin" =====
function userUse(mail) {
  const js = allJobs.filter(j => j.ownerEmail === mail);
  const wk = js.filter(j => Date.now() - ms(j.createdAt) < WEEK).length, last = js[0];
  return `7 ngày: ${wk} bài${last ? " · gần nhất " + when(last.createdAt) : ""}`;
}
function ownerBtns(j) {
  const run = ["reading", "reviewing", "writing", "qa"].includes(j.status);
  return `<div class="rm-ob" data-j="${esc(j.id)}">
   ${j.status !== "queued" && !run ? `<button class="btn sm" data-a="requeue">🔁 Chấm lại</button>` : ""}
   ${j.status !== "cancelled" && j.status !== "done" ? `<button class="btn sm" data-a="cancel">🚫 Huỷ</button>` : ""}
   ${j.status === "queued" ? `<button class="btn sm" data-a="top">⬆️ Đẩy lên đầu</button>` : ""}
   ${j.priority ? `<span class="pill">ưu tiên ${esc(j.priority)}</span>` : ""}</div>`;
}
function ownerBox(j) {
  const info = adminInfo[j.id], m = info?.metrics;
  if (info === undefined) { adminInfo[j.id] = null; getDoc(doc(ctx.db, "rmit_jobs", j.id, "admin", "info")).then(s => { adminInfo[j.id] = s.data() || {}; draw(); }).catch(() => { adminInfo[j.id] = {}; }); }
  const d = m?.durSec || {};
  return `<div class="rm-crit"><b>Admin</b>${ownerBtns(j)}
   ${m ? `<p class="log">⏱ đọc ${d.reading ?? "-"}s · soi ${d.reviewing ?? "-"}s · viết ${d.writing ?? "-"}s · QA ${d.qa ?? "-"}s · tổng ${d.total ?? "-"}s · QA ${esc(m.qaRounds ?? "-")} vòng${(m.qaReasons || []).length ? " (" + m.qaReasons.map(esc).join(", ") + ")" : ""}</p>
   <p class="log">Claude ${m.claude?.calls ?? 0} lần, ${tok(m.claude)} token, ~$${(m.claude?.costUsd ?? 0).toFixed(3)} (quy đổi giá API, không phải tiền thật) · Gemini ${m.gemini?.calls ?? 0} lần, ${tok(m.gemini)} token</p>` : info ? `<p class="log">Chưa có số đo.</p>` : ""}
   ${info?.subject ? `<p class="log">Môn máy đã dùng: ${esc(SUBJECTS[info.subject] || info.subject)}</p>` : ""}
   ${info?.numberCheck ? numberLine(info.numberCheck) : ""}
   ${info?.errorDetail ? `<details><summary>Chi tiết lỗi</summary><pre class="rm-pre">${esc(info.errorDetail)}</pre></details>` : ""}</div>`;
}
const numberLine = n => `<p class="log">🧮 Phép tính: ${esc(n.ok ?? 0)} khớp · ${esc(n.mismatch ?? 0)} lệch · ${esc(n.unchecked ?? 0)} chưa kiểm được · nhất quán: ${esc(typeof n.consistency === "object" ? JSON.stringify(n.consistency) : n.consistency ?? "-")}${n.error ? " · lỗi: " + esc(n.error) : ""}</p>`;
const tok = x => { const n = (x?.inTok || 0) + (x?.outTok || 0); return n > 1e6 ? (n / 1e6).toFixed(1) + "M" : n > 1e3 ? Math.round(n / 1e3) + "k" : n; };
function wireOwnerBtns() {
  ctx.root.querySelectorAll(".rm-ob button").forEach(b => b.onclick = async e => {
    e.preventDefault(); e.stopPropagation();
    const id = b.closest("[data-j]").dataset.j, ref = doc(ctx.db, "rmit_jobs", id), a = b.dataset.a;
    if (a === "cancel" && b.dataset.c !== "1") { b.dataset.c = "1"; b.textContent = "Bấm lần nữa để huỷ"; return; }
    try {
      if (a === "requeue") await updateDoc(ref, { status: "queued", adminRequeue: true, error: deleteField(), step: "Admin cho chấm lại" });
      if (a === "cancel") await updateDoc(ref, { status: "cancelled", step: "Admin đã huỷ" });
      if (a === "top") await updateDoc(ref, { priority: Math.max(0, ...allJobs.map(j => Number(j.priority) || 0)) + 1 });
      ctx.toast("Đã cập nhật.");
    } catch (err) { ctx.toast("Không được: " + err.code); }
  });
}
const vnDate = t => new Date(t + 7 * 36e5).toISOString().slice(0, 10);
const ago = t => { const s = Math.max(0, (Date.now() - ms(t)) / 1e3); return s < 90 ? Math.round(s) + "s" : s < 5400 ? Math.round(s / 60) + " phút" : s < 172800 ? (s / 3600).toFixed(1) + " giờ" : Math.round(s / 86400) + " ngày"; };
const pct = x => x == null ? "?" : Math.round(x * 100) + "%";
function sumDays() {
  const keys = [...Array(range)].map((_, i) => vnDate(Date.now() - i * 864e5)), days = stats?.days || {};
  const T = { jobs: 0, done: 0, errors: 0, errorKinds: {}, claude: { calls: 0, inTok: 0, outTok: 0, costUsd: 0 }, gemini: { calls: 0, inTok: 0, outTok: 0, byModel: {} }, durSec: {}, qaRounds: {}, qaReasons: {}, badQuotes: 0 };
  const add = (o, src) => { for (const [k, v] of Object.entries(src || {})) o[k] = (o[k] || 0) + (Number(v) || 0); };
  for (const k of keys) {
    const d = days[k]; if (!d) continue;
    T.jobs += d.jobs || 0; T.done += d.done || 0; T.errors += d.errors || 0; T.badQuotes += d.badQuotes || 0;
    add(T.errorKinds, d.errorKinds); add(T.durSec, d.durSec); add(T.qaRounds, d.qaRounds); add(T.qaReasons, d.qaReasons);
    const { byModel, ...g } = d.gemini || {}; add(T.gemini, g); add(T.gemini.byModel, byModel); add(T.claude, d.claude);
  }
  return T;
}
const list = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(" · ") || "—";
function workerView() {
  const b = ms(worker?.lastBeat), awake = !sleeping(), paused = !!control?.paused, a = stats?.agy || {}, T = sumDays();
  const cur = stats?.current || [], q = stats?.queue || {};
  const ratio = T.gemini.calls ? (T.claude.calls / T.gemini.calls).toFixed(2) : "—";
  const avg = k => T.done ? Math.round((T.durSec[k] || 0) / T.done) + "s" : "—";
  return `<div class="rm-card"><h2>⚙️ Admin máy chấm</h2>
  <div class="rm-grid">
   <div class="rm-crit"><b>${awake ? "✅ Đang thức" : "😴 Đang ngủ"}</b><p class="log">Nhịp tim: ${b ? ago(worker.lastBeat) + " trước" : "chưa có"} · chạy từ ${stats?.startedAt ? ago(stats.startedAt) + " trước" : "?"} · v${esc(stats?.version || worker?.version || "?")}</p>
    <label class="chk"><input type="checkbox" id="rm-pause" ${paused ? "checked" : ""}> Tạm dừng nhận bài mới</label>${paused ? `<p class="rm-bad">Đang tạm dừng — bài mới sẽ nằm chờ.</p>` : ""}</div>
   <div class="rm-crit"><b>Quota Gemini còn lại</b><p class="log">Tuần: <b>${pct(a.geminiWeekly)}</b>${a.geminiWeeklyReset ? " · reset " + when(a.geminiWeeklyReset) : ""}<br>5 giờ: <b>${pct(a.gemini5h)}</b>${a.gemini5hReset ? " · reset " + when(a.gemini5hReset) : ""}<br>${a.checkedAt ? "đo " + ago(a.checkedAt) + " trước" : "chưa đo"}</p></div>
   <div class="rm-crit"><b>Hàng chờ: ${esc(q.count ?? 0)} bài</b><p class="log">${q.oldestAt ? "Bài cũ nhất chờ " + ago(q.oldestAt) : "Không có bài chờ"}</p></div>
  </div>
  <h3>Đang chạy (${cur.length})</h3>${cur.map(c => `<a class="rm-row" href="#/rmit/job/${esc(c.jobId)}"><b>${esc(c.asmName)}</b><span class="meta">${esc(c.ownerName)} · <span class="pill">${STATUS[c.status] || esc(c.status)}</span> · bước này ${c.stepStartedAt ? ago(c.stepStartedAt) : "?"}</span></a>`).join("") || "<p class='log'>Không có bài nào đang chạy.</p>"}
  <div class="rm-sh"><h3>Thống kê</h3><span>${[1, 7, 30].map(n => `<button class="btn sm ${range === n ? "pri" : ""}" data-r="${n}">${n === 1 ? "Hôm nay" : n + " ngày"}</button>`).join(" ")}</span></div>
  <table class="rm-tbl">
   <tr><td>Bài</td><td>${T.jobs} nộp · ${T.done} xong · ${T.errors} lỗi</td></tr>
   <tr><td>Loại lỗi</td><td>${list(T.errorKinds)}</td></tr>
   <tr><td>Claude</td><td>${T.claude.calls} lần · ${tok(T.claude)} token · ~$${T.claude.costUsd.toFixed(2)} <span class="log">(quy đổi giá API, không phải tiền thật)</span></td></tr>
   <tr><td>Gemini</td><td>${T.gemini.calls} lần · ${tok(T.gemini)} token<br><span class="log">${list(T.gemini.byModel)}</span></td></tr>
   <tr><td>Claude : Gemini</td><td>${ratio} <span class="log">(theo số lần gọi)</span></td></tr>
   <tr><td>TB mỗi bài</td><td>đọc ${avg("reading")} · soi ${avg("reviewing")} · viết ${avg("writing")} · QA ${avg("qa")} · tổng ${avg("total")}</td></tr>
   <tr><td>Số vòng QA</td><td>${list(T.qaRounds)}</td></tr>
   <tr><td>Lý do QA hay gặp</td><td>${list(Object.fromEntries(Object.entries(T.qaReasons).sort((a, b) => b[1] - a[1]).slice(0, 8)))}</td></tr>
   <tr><td>Quote sai</td><td>${T.badQuotes}</td></tr>
  </table>
  <h3>Theo người dùng</h3><table class="rm-tbl"><tr><th>Người</th><th>7 ngày / giới hạn</th><th>Gần nhất</th></tr>
  ${users.map(u => { const js = allJobs.filter(j => j.ownerEmail === u.id); const wk = js.filter(j => Date.now() - ms(j.createdAt) < WEEK).length; return `<tr><td>${esc(u.name || u.id)}</td><td>${wk} / ${lim(u.weeklyLimit ?? 3)}</td><td>${js[0] ? when(js[0].createdAt) : "—"}</td></tr>`; }).join("")}</table></div>`;
}
function wireWorker() {
  ctx.root.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { range = +b.dataset.r; draw(true); });
  ctx.root.querySelector("#rm-pause").onchange = e => setDoc(doc(ctx.db, "rmit_worker", "control"), { paused: e.target.checked }, { merge: true }).then(() => ctx.toast(e.target.checked ? "Đã tạm dừng nhận bài." : "Đã mở nhận bài.")).catch(err => ctx.toast(err.code));
}
