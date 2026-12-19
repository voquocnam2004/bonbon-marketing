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
const ACCEPT = Object.keys(EXT).map(e => "." + e).join(",");
const STATUS = { queued: "🧺 Trong giỏ chuối", reading: "📖 Đang đọc bài", reviewing: "🔍 Đang soi", writing: "✍️ Đang viết feedback", qa: "🧐 Đang tự kiểm", done: "🍌 Xong", error: "⚠️ Lỗi", cancelled: "🚫 Đã huỷ" };
let stats = null, control = null, range = 7, adminInfo = {};
let ctx, unsub = [], jobs = [], allJobs = [], users = [], worker = null, limitN = 3;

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
    stopRmit(); ctx = c; jobs = []; allJobs = []; users = []; worker = null;
    const mail = lower(c.user.email);
    unsub.push(onSnapshot(query(collection(c.db, "rmit_jobs"), where("ownerEmail", "==", mail)), s => { jobs = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)); draw(); }, e => console.warn(e)));
    const tick = setInterval(() => draw(), 60e3); unsub.push(() => clearInterval(tick));
    unsub.push(onSnapshot(doc(c.db, "rmit_worker", "status"), s => { worker = s.data() || null; draw(); }, () => {}));
    getDoc(doc(c.db, "rmit_users", mail)).then(s => { if (s.exists() && Number.isFinite(s.data().weeklyLimit)) limitN = s.data().weeklyLimit; else limitN = c.owner ? UNL : 3; draw(); }).catch(() => { limitN = c.owner ? UNL : 3; });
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

function nav() {
  const p = ctx.path[0] || "";
  const tab = (h, t, on) => `<a class="btn ${on ? "pri" : ""}" href="#/rmit${h}">${t}</a>`;
  return `<nav class="rm-nav">${tab("", "📝 Nộp bài", !p)}${tab("/mine", "🧺 Bài của tôi", p === "mine" || p === "job")}${ctx.owner ? tab("/admin", "🔑 Quản lý", p === "admin") + tab("/worker", "⚙️ Máy chấm", p === "worker") : ""}</nav>`;
}

function draw(force) {
  if (!ctx) return;
  const p = ctx.path[0] || "";
  // Không vẽ lại form khi người dùng đang gõ (snapshot đến liên tục)
  if (!force && !p && ctx.root.querySelector("#rm-form")) { const q = ctx.root.querySelector("#rm-quota"); if (q) q.innerHTML = quota(); const z = ctx.root.querySelector("#rm-sleep"); if (z) z.innerHTML = sleeping() ? `<p class="rm-sleep">${sleepMsg()}</p>` : ""; return; }
  if (!force && p === "admin" && ctx.root.contains(document.activeElement) && document.activeElement.matches("input,select")) return;
  const body = p === "mine" ? mine() : p === "job" ? jobView(ctx.path[1]) : p === "admin" && ctx.owner ? admin() : p === "worker" && ctx.owner ? workerView() : form();
  ctx.root.innerHTML = `<div class="rm">${nav()}${body}</div>`;
  if (!p) wireForm();
  if (p === "admin" && ctx.owner) wireAdmin();
  if (p === "job") wireJob();
  if (p === "worker" && ctx.owner) wireWorker();
}

function quota() {
  const used = weekUsed();
  if (limitN >= UNL) return `Tuần này: ${used} bài · không giới hạn 🍌`;
  return used >= limitN ? `<b class="rm-bad">Bạn đã nộp ${used}/${limitN} bài trong 7 ngày qua. Đợi ít hôm rồi quay lại nhé 🍌</b>` : `Tuần này: ${used}/${limitN} bài.`;
}

const pick = (key, label) => `<fieldset class="rm-pick"><legend>${label}</legend>
  <label class="chk"><input type="radio" name="${key}m" value="text" checked> Tự gõ</label>
  <label class="chk"><input type="radio" name="${key}m" value="file"> Tải file</label>
  <textarea id="rm-${key}-t" maxlength="20000" placeholder="Dán ${label.toLowerCase()} vào đây"></textarea>
  <input type="file" id="rm-${key}-f" accept="${ACCEPT}" hidden></fieldset>`;

function form() {
  return `<form id="rm-form" class="rm-card">
  <h2>Nộp bài cho Đại vương soi 🐒</h2>
  <p class="log">Feedback nửa Anh nửa Việt: chỉ nhận xét và gợi ý sửa, không viết hộ, không chấm điểm.</p>
  <label>Tên assignment<input id="rm-name" required maxlength="200" placeholder="VD: COMM2xxx – Assessment 2 Report"></label>
  <label>Dạng bài<select id="rm-type" required><option value="">— Chọn dạng bài —</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
  ${SUBJECT_ON ? `<label>Môn<select id="rm-subject">${Object.entries(SUBJECTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>` : ""}
  <label><span id="rm-url-l">Link Google Docs</span><input id="rm-url" type="url" placeholder="https://docs.google.com/document/d/…"></label>
  <div id="rm-deck-box" hidden><label>…hoặc tải file PDF slides (tối đa 25 MB)<input type="file" id="rm-deck" accept=".pdf,application/pdf"></label>
  <p class="log">Không nhận Google Slides. Xuất slides ra PDF rồi tải lên đây, hoặc để PDF trên Google Drive và dán link.</p></div>
  <p class="log">Nhớ bật chia sẻ "Bất kỳ ai có đường liên kết – Người xem" (hoặc chia sẻ cho Su) để Đại vương đọc được.</p>
  ${pick("brief", "Brief")}${pick("rubric", "Rubric")}
  ${SUBJECT_ON ? `<label>File Excel tính toán (không bắt buộc, .xlsx, tối đa 10 MB)<input type="file" id="rm-workbook" accept=".xlsx,${XLSX}"></label>` : ""}
  <label>Bài mẫu (sample) — 0 đến 3 file<input type="file" id="rm-samples" multiple accept="${ACCEPT}"></label>
  <label>Ghi chú cho Đại vương<textarea id="rm-note" maxlength="2000" placeholder="Muốn soi kỹ phần nào? Deadline khi nào?"></textarea></label>
  <p id="rm-quota" class="log">${quota()}</p>
  <div id="rm-sleep">${sleeping() ? `<p class="rm-sleep">${sleepMsg()}</p>` : ""}</div>
  <div class="acts"><button class="btn pri" id="rm-send">Bỏ vào giỏ chuối 🍌</button><span id="rm-msg" class="log" role="status"></span></div>
  </form>`;
}

function wireForm() {
  const f = ctx.root.querySelector("#rm-form");
  f.querySelector("#rm-type").onchange = e => {
    const sl = e.target.value === "slides";
    f.querySelector("#rm-deck-box").hidden = !sl;
    f.querySelector("#rm-url-l").textContent = sl ? "Link PDF trên Google Drive (Anyone with the link)" : "Link Google Docs";
    f.querySelector("#rm-url").placeholder = sl ? "https://drive.google.com/file/d/…" : "https://docs.google.com/document/d/…";
  };
  for (const key of ["brief", "rubric"]) {
    const t = f.querySelector(`#rm-${key}-t`), fi = f.querySelector(`#rm-${key}-f`);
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
      const deck = type === "slides" ? f.querySelector("#rm-deck").files[0] : null;
      if (type === "slides") {
        if (deck) { if (!/\.pdf$/i.test(deck.name)) return say("Slides phải là file PDF."); if (deck.size > DECK_MAX) return say("PDF quá 25 MB."); }
        else if (!/^https:\/\/drive\.google\.com\/(file\/d\/|open\?id=)/.test(url)) return say(/docs\.google\.com\/presentation/.test(url) ? "Không nhận Google Slides — xuất ra PDF rồi tải lên, hoặc để PDF trên Drive." : "Cần link PDF trên Google Drive (drive.google.com/file/d/…) hoặc tải PDF lên.");
      } else if (!/^https:\/\/docs\.google\.com\//.test(url)) return say("Link phải là Google Docs (https://docs.google.com/…).");
      if (weekUsed() >= limitN) return say(`Đã đủ ${limitN} bài/tuần rồi.`);
      const samples = [...f.querySelector("#rm-samples").files];
      if (samples.length > 3) return say("Tối đa 3 file sample.");
      const parts = {};
      const files = [];
      for (const key of ["brief", "rubric"]) {
        const mode = f.querySelector(`[name=${key}m]:checked`).value;
        if (mode === "file") { const x = f.querySelector(`#rm-${key}-f`).files[0]; if (!x) return say(`Chưa chọn file ${key}.`); files.push([key, x]); }
        else { const x = f.querySelector(`#rm-${key}-t`).value.trim(); if (!x) return say(`Thiếu ${key} (gõ vào hoặc tải file).`); parts[key] = { text: x }; }
      }
      for (const x of [...files.map(a => a[1]), ...samples]) {
        if (!EXT[(x.name.split(".").pop() || "").toLowerCase()]) return say("Chưa nhận loại file: " + x.name + " (nhận pdf, docx, doc, txt, md, ảnh).");
        if (x.size > MAX) return say("File quá 10 MB: " + x.name);
      }
      const wb = f.querySelector("#rm-workbook")?.files[0], subject = f.querySelector("#rm-subject")?.value;
      if (wb && !/\.xlsx$/i.test(wb.name)) return say("File Excel phải là .xlsx (không nhận .xls, .xlsm).");
      if (wb && wb.size > MAX) return say("File Excel quá 10 MB.");
      btn.disabled = true;
      for (const [key, x] of files) { say(`Đang tải ${x.name}…`); parts[key] = { file: await upload(x) }; }
      let deckRef = null;
      if (deck) { say(`Đang tải ${deck.name}…`); deckRef = await upload(deck); }
      let wbRef = null;
      if (wb) { say(`Đang tải ${wb.name}…`); wbRef = await upload(wb); }
      const sref = [];
      for (const [i, x] of samples.entries()) { say(`Đang tải sample ${i + 1}/${samples.length}…`); sref.push(await upload(x)); }
      const note = f.querySelector("#rm-note").value.trim();
      const job = { ownerEmail: lower(ctx.user.email), ownerName: String(ctx.user.displayName || "").slice(0, 100), asmName: name, asmType: type, docUrl: deck && !/^https:\/\/drive\.google\.com\//.test(url) ? "" : url, brief: parts.brief, rubric: parts.rubric, samples: sref, status: "queued", createdAt: serverTimestamp() };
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
   <p class="log"><span class="pill">${typeOf(j)}</span> ${j.subject && j.subject !== "auto" ? `<span class="pill">${esc(SUBJECTS[j.subject] || j.subject)}</span> ` : ""}${j.workbook ? "📊 " + esc(j.workbook.name) + " · " : ""}${j.deck ? "📎 " + esc(j.deck.name) + " · " : ""}${j.docUrl ? `<a href="${esc(j.docUrl)}" target="_blank" rel="noopener">${j.asmType === "slides" ? "Mở PDF trên Drive ↗" : "Mở bài trên Google Docs ↗"}</a>` : ""}</p>${ctx.owner ? ownerBox(j) : ""}`;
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
  const slidesText = sl.map(x => `### Slide ${x.n}${x.title ? " – " + x.title : ""}\nNội dung:\n${x.content || ""}\nHình ảnh:\n${x.visual || ""}`).join("\n\n");
  const slidesHtml = sl.map(x => `<div class="rm-crit"><h4>Slide ${esc(x.n)}${x.title ? " – " + esc(x.title) : ""}</h4><p><b>📝 Nội dung</b></p>${md(x.content || "")}<p><b>🎨 Hình ảnh</b></p>${md(x.visual || "")}</div>`).join("");
  const all = [`# ${j.asmName}`, "## Tổng thể", f.overall || "", "## Theo tiêu chí", critText, ...(slidesText ? ["## Theo từng slide", slidesText] : []), "## Trích dẫn (RMIT Harvard)", f.citations || "", "## 3 việc nên sửa trước", top3.map((x, i) => `${i + 1}. ${x}`).join("\n")].join("\n\n");
  return `<div class="rm-card">${head}<div class="acts"><button class="btn ok" data-copy="all">Copy toàn bộ feedback</button><textarea hidden data-src="all">${esc(all)}</textarea></div>
  ${sec("top3", "🍌 3 việc nên sửa trước", `<ol>${top3.map(x => `<li>${md(x)}</li>`).join("")}</ol>`, top3.map((x, i) => `${i + 1}. ${x}`).join("\n"))}
  ${sec("overall", "🐒 Tổng thể", md(f.overall || ""), f.overall || "")}
  ${sec("criteria", "📋 Theo tiêu chí rubric", crit, critText)}
  ${sl.length ? sec("slides", "🖼️ Theo từng slide", slidesHtml, slidesText) : ""}
  ${sec("cite", "📚 Trích dẫn (RMIT Harvard)", md(f.citations || ""), f.citations || "")}</div>`;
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
  <h3>Danh sách được phép</h3>
  <form id="rm-add" class="rm-add"><input id="rm-ae" type="email" required placeholder="email@gmail.com"><input id="rm-an" placeholder="Tên"><label class="chk" title="Số bài/7 ngày">Bài/tuần <input id="rm-al" type="number" min="0" max="999" value="999" style="width:70px"></label><button class="btn pri">Thêm</button></form>
  <table class="rm-tbl"><tr><th>Email</th><th>Tên</th><th>Bài/tuần (999 = ∞)</th><th>Cho phép</th><th></th></tr>
  ${users.map(u => `<tr data-u="${esc(u.id)}"><td>${esc(u.id)}</td><td>${esc(u.name)}<div class="log">${userUse(u.id)}</div></td><td><input type="number" min="0" max="999" value="${esc(u.weeklyLimit ?? 3)}" data-lim> ${lim(u.weeklyLimit ?? 3) === "∞" ? "∞" : ""}</td><td><input type="checkbox" data-ok ${u.allowed ? "checked" : ""}></td><td><button class="btn sm" data-del>Xoá</button></td></tr>`).join("") || `<tr><td colspan="5">Chưa có ai.</td></tr>`}</table>
  <h3>Mọi bài (${allJobs.length})</h3>${allJobs.map(j => row(j, true) + ownerBtns(j)).join("") || "<p>Chưa có bài.</p>"}</div>`;
}
function wireAdmin() {
  const r = ctx.root, db = ctx.db;
  wireOwnerBtns();
  r.querySelector("#rm-add").onsubmit = async e => {
    e.preventDefault();
    const id = lower(r.querySelector("#rm-ae").value.trim());
    try { await setDoc(doc(db, "rmit_users", id), { name: r.querySelector("#rm-an").value.trim(), allowed: true, weeklyLimit: Math.min(UNL, Number(r.querySelector("#rm-al").value) || 0), addedAt: serverTimestamp() }); ctx.toast("Đã thêm " + id); }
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
   <p class="log">Claude ${m.claude?.calls ?? 0} lần, ${tok(m.claude)} tok, ~$${(m.claude?.costUsd ?? 0).toFixed(3)} (quy đổi giá API, không phải tiền thật) · Gemini ${m.gemini?.calls ?? 0} lần, ${tok(m.gemini)} tok</p>` : info ? `<p class="log">Chưa có số đo.</p>` : ""}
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
   <tr><td>Claude</td><td>${T.claude.calls} lần · ${tok(T.claude)} tok · ~$${T.claude.costUsd.toFixed(2)} <span class="log">(quy đổi giá API, không phải tiền thật)</span></td></tr>
   <tr><td>Gemini</td><td>${T.gemini.calls} lần · ${tok(T.gemini)} tok<br><span class="log">${list(T.gemini.byModel)}</span></td></tr>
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
