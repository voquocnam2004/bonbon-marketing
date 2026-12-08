// Ảnh chất lượng cao lưu trong Firestore, chia nhỏ thành nhiều phần (~600KB/phần).
import { collection, doc, setDoc, getDocs, deleteDoc, query, where, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const MAX = 10 * 1024 * 1024, PART = 600 * 1024;
const OK_MIME = ["image/jpeg", "image/png", "image/webp"];
const IMG = m => OK_MIME.includes(m);
const EXT_MIME = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", pdf: "application/pdf", zip: "application/zip", ai: "application/postscript", psd: "image/vnd.adobe.photoshop", mp4: "video/mp4", mov: "video/quicktime", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const ALL_MIME = OK_MIME.concat(Object.values(EXT_MIME));
const mimeOf = f => IMG(f.type) ? f.type : EXT_MIME[(f.name.split(".").pop() || "").toLowerCase()] || null;
const urlCache = new Map();
let ctx;

const b64 = buf => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";

async function listFiles(taskId) {
  const s = await getDocs(query(collection(ctx.db, "files"), where("task", "==", taskId)));
  return s.docs.map(d => ({ id: d.id, ...d.data() })).filter(f => f.done).sort((a, b) => b.at.localeCompare(a.at));
}
async function fileUrl(f) {
  if (urlCache.has(f.id)) return urlCache.get(f.id);
  const s = await getDocs(collection(ctx.db, "files", f.id, "parts"));
  const parts = s.docs.sort((a, b) => +a.id - +b.id).map(d => unb64(d.data().d));
  if (parts.length !== f.parts || !ALL_MIME.includes(f.mime)) throw new Error("ảnh bị thiếu phần");
  const url = URL.createObjectURL(new Blob(parts, { type: f.mime }));
  urlCache.set(f.id, url); return url;
}
async function upload(taskId, file) {
  const mime = mimeOf(file); if (!mime) throw new Error("Chưa hỗ trợ loại file này: " + file.name);
  if (file.size > MAX) throw new Error("Ảnh quá 10 MB");
  const buf = await file.arrayBuffer(), n = Math.ceil(buf.byteLength / PART);
  const ref = doc(collection(ctx.db, "files"));
  const meta = { task: taskId, name: file.name.slice(0, 120), mime, size: file.size, parts: n, by: ctx.getMe(), at: new Date().toISOString(), done: false };
  await setDoc(ref, meta);
  for (let i = 0; i < n; i++) await setDoc(doc(ctx.db, "files", ref.id, "parts", String(i)), { d: b64(buf.slice(i * PART, (i + 1) * PART)) });
  await setDoc(ref, { ...meta, done: true });
}
async function remove(f) {
  const s = await getDocs(collection(ctx.db, "files", f.id, "parts"));
  const b = writeBatch(ctx.db); s.docs.forEach(d => b.delete(d.ref)); await b.commit();
  await deleteDoc(doc(ctx.db, "files", f.id));
}

async function fill(box, taskId) {
  const me = ctx.getMe(), grid = box.querySelector(".fgrid");
  grid.textContent = "Đang tải ảnh…";
  let files;
  try { files = await listFiles(taskId); } catch (e) { grid.textContent = "Không tải được danh sách ảnh."; return; }
  grid.textContent = files.length ? "" : "Chưa có ảnh hay file.";
  for (const f of files) {
    const card = document.createElement("figure");
    card.style.cssText = "margin:0 0 10px";
    const isImg = IMG(f.mime);
    const img = document.createElement(isImg ? "img" : "div");
    if (!isImg) { img.textContent = "📎 " + f.name; img.className = "cm"; }
    if (isImg) img.alt = f.name; if (isImg) img.style.cssText = "width:100%;max-height:560px;object-fit:contain;border-radius:8px;background:#efe4c8;cursor:zoom-in";
    const cap = document.createElement("figcaption"); cap.className = "log";
    cap.textContent = `${f.name} · ${kb(f.size)} · ${f.by === "claude" ? "Claude" : f.by}`;
    const dl = document.createElement("a"); dl.textContent = " · Tải bản gốc"; dl.download = f.name;
    cap.append(dl);
    if (ctx.isAdmin() || f.by === me) {
      const del = document.createElement("button"); del.className = "btn sm"; del.textContent = "Xoá"; del.style.marginLeft = "8px";
      del.onclick = async () => { if (del.dataset.c !== "1") { del.dataset.c = "1"; del.textContent = "Bấm lần nữa để xoá vĩnh viễn"; return; } try { await remove(f); card.remove(); } catch (e) { ctx.toast("Không xoá được: " + e.code); } };
      cap.append(del);
    }
    card.append(img, cap); grid.append(card);
    fileUrl(f).then(u => { if (isImg) img.src = u; dl.href = u; if (isImg) img.onclick = () => window.open(u, "_blank"); }).catch(() => { img.remove(); cap.prepend("⚠ Không mở được ảnh. "); });
  }
}

function attach(host, taskId) {
  if (!host || !taskId || host.querySelector(".fbox")) return;
  const box = document.createElement("section");
  box.className = "sec fbox";
  box.innerHTML = `<h4>Ảnh và file</h4><div class="fgrid"></div>
    <label class="btn sm" style="display:inline-block;margin-top:6px">Tải ảnh / file lên<input type="file" multiple hidden></label>
    <span class="fmsg log"></span>`;
  const anchor = host.querySelector(".acts") || host.querySelector("h2");
  anchor ? anchor.before(box) : host.append(box);
  const input = box.querySelector("input"), msg = box.querySelector(".fmsg");
  input.onchange = async () => {
    const list = [...input.files]; input.value = "";
    for (const [i, file] of list.entries()) {
      msg.textContent = ` Đang tải ${i + 1}/${list.length}: ${file.name}…`;
      try { await upload(taskId, file); } catch (e) { msg.textContent = " " + (e.message || e.code); return; }
    }
    msg.textContent = " Đã tải lên.";
    const t = ctx.getTasks().find(x => x.id === taskId);
    if (t) ctx.notify(`Có ảnh mới ở "${t.t}"`, t, ["nam", "ta", "pa"]);
    fill(box, taskId);
  };
  fill(box, taskId);
}

export function initFiles(c) {
  ctx = c;
  new MutationObserver(() => {
    attach(document.getElementById("dlg")?.querySelector("h2") && document.getElementById("ov")?.classList.contains("on") && !document.getElementById("f_t") ? document.getElementById("dlg") : null, ctx.getOpenId());
    const rd = document.getElementById("review-detail");
    attach(rd, rd?.dataset.task);
  }).observe(document.body, { childList: true, subtree: true });
}
