import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, arrayUnion, runTransaction, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const fb = initializeApp(firebaseConfig), auth = getAuth(fb), db = getFirestore(fb);
const P = {
  nam: { n: "Quốc Nam", e: "voquocnam2004@gmail.com", c: "#c0392b", admin: 1, ai: 1 },
  ta: { n: "Thảo Anh", e: "thaoanhtruong2001@gmail.com", c: "#2f5d8a", admin: 1 },
  pa: { n: "Phương Anh", e: "phuonganh121904@gmail.com", c: "#8e5ea2" }
};
const byEmail = e => Object.keys(P).find(k => P[k].e === e);
const COLS = [["todo", "Cần làm", "#9b8b6e"], ["doing", "Đang làm", "#d9a521"], ["review", "Chờ duyệt", "#c0392b"], ["done", "Done", "#1E7443"]];
const TYPES = ["KV", "Video", "Content", "Ads", "Báo cáo", "Khác"];
let me = null, brand = "bb", T = [], N = [], openId = null, firstN = true;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const now = () => new Date().toISOString();
const fmt = s => { if (!s) return ""; const x = new Date(s); return x.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) + " " + x.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }); };
const nm = u => u === "claude" ? "Claude" : u === "codex" ? "Codex" : (P[u]?.n || u);
const av = u => (u === "claude" || u === "codex") ? `<span class="av" style="background:#2b2420">AI</span>` : `<span class="av" style="background:${P[u]?.c || "#888"}">${esc(String(nm(u) ?? "").split(" ").map(w => w[0]).join(""))}</span>`;
function safeUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return "";
  try { return new URL(value).href; } catch { return ""; }
}
const brandName = b => b === "bb" ? "Bonbon Mobility" : "VETC Rửa Xe";
const reviewTasks = () => T.filter(t => t.st === "review");
let view = "board", reviewId = null, questions = [], questionsError = false;
let showAnswered = false, questionsLoaded = false, rooms = {}, village, villageLoading;
const answerDrafts = new Map();
const pendingAnswers = new Set();

$("#bLogin").onclick = async () => {
  $("#lerr").textContent = "";
  try { const pv = new GoogleAuthProvider(); if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) await signInWithRedirect(auth, pv); else await signInWithPopup(auth, pv); } catch (e) { $("#lerr").textContent = "Không đăng nhập được: " + e.code; }
};
getRedirectResult(auth).catch(e => { $("#lerr").textContent = "Không đăng nhập được: " + e.code; });
$("#bOut").onclick = () => signOut(auth);

let unsub = [];

function sysNotify(x) {
  try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification("Bonbon Marketing", { body: x, icon: "icon-192.png" }); } catch (e) {}
}
$("#bPush").onclick = async () => {
  if (!("Notification" in window)) { toast("Trình duyệt này không hỗ trợ thông báo. Trên iPhone, hãy thêm app vào Màn hình chính trước."); return; }
  const r = await Notification.requestPermission();
  toast(r === "granted" ? "Đã bật thông báo trên thiết bị này" : "Thông báo chưa được cho phép");
};

function dueTag(t) {
  if (t.st === "done" || !t.due) return "";
  const h = (new Date(t.due) - new Date()) / 36e5;
  return h < 0 ? `<span class="pill late">Trễ ${Math.ceil(-h / 24)} ngày</span>` : h < 24 ? `<span class="pill soon">Còn &lt;24 giờ</span>` : `<span class="pill">Hạn ${fmt(t.due).split(" ")[0]}</span>`;
}
function wk(s) { const x = new Date(s), d = (x.getDay() + 6) % 7; x.setDate(x.getDate() - d); return "Tuần từ " + x.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }); }

function render() {
  if (!me) return;
  document.querySelectorAll(".tab").forEach(e => e.classList.toggle("on", e.dataset.b === brand));
  const mine = $("#mine").checked, bc = brand === "bb" ? "#32C864" : "#2f5d8a";
  $("#board").innerHTML = COLS.map(([k, l, c]) => {
    const L = T.filter(t => t.b === brand && t.st === k && (!mine || t.a === me));
    let body = "";
    if (k === "done") { L.sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt)); let g = ""; L.forEach(t => { const w = wk(t.doneAt); if (w !== g) { g = w; body += `<div class="wk">${w}</div>`; } body += card(t, bc); }); }
    else { L.sort((a, b) => new Date(a.due || 0) - new Date(b.due || 0)); body = L.map(t => card(t, bc)).join(""); }
    return `<div class="col" data-c="${k}" style="--c:${c}"><h3>${l}<span>${L.length}</span></h3>${body}</div>`;
  }).join("");
  const un = N.filter(n => n.to?.includes(me) && !n.r?.includes(me));
  $("#nCount").textContent = un.length; $("#nCount").style.display = un.length ? "" : "none";
  $("#nlist").innerHTML = N.filter(n => n.to?.includes(me)).map(n => `<div class="nt ${n.r?.includes(me) ? "" : "new"}" data-t="${esc(n.t)}" data-n="${esc(n.id)}">${esc(n.x)}<small>${fmt(n.at)}</small></div>`).join("") || `<div class="nt">Chưa có thông báo</div>`;
  bind();
}
function card(t, bc) {
  const ai = t.ai && t.st !== "done";
  return `<div class="card" draggable="true" data-id="${esc(t.id)}" style="--bc:${bc}"><div class="t">${esc(t.t)}</div><div class="meta">${av(t.a)}<span class="pill">${esc(t.ty)}</span>${t.pr === "Cao" ? '<span class="pill hi">Ưu tiên cao</span>' : ""}${dueTag(t)}${t.ai ? `<span class="pill ai">${t.ai.engine === "codex" ? "Codex" : "Claude"}</span>` : ""}${t.rep ? '<span class="pill">↻ lặp lại</span>' : ""}${t.st === "done" ? `<span>✓ ${fmt(t.doneAt)}</span>` : ""}</div>${ai ? `<div class="meta" style="margin-top:5px">${esc(t.ai.step)}</div><div class="prog"><i style="width:${+t.ai.p || 0}%"></i></div>` : ""}</div>`;
}
function bind() {
  document.querySelectorAll(".card").forEach(c => { c.onclick = () => openTask(c.dataset.id); c.ondragstart = e => e.dataTransfer.setData("id", c.dataset.id); });
  document.querySelectorAll(".col").forEach(c => {
    c.ondragover = e => { e.preventDefault(); c.classList.add("drag"); };
    c.ondragleave = () => c.classList.remove("drag");
    c.ondrop = e => { e.preventDefault(); c.classList.remove("drag"); move(e.dataTransfer.getData("id"), c.dataset.c); };
  });
  document.querySelectorAll(".nt[data-n]").forEach(e => e.onclick = () => { readN(e.dataset.n); $("#panel").classList.remove("on"); openTask(e.dataset.t); });
}
function readN(id) { const n = N.find(x => x.id === id); if (n && !n.r?.includes(me)) updateDoc(doc(db, "notifications", id), { r: arrayUnion(me) }).catch(() => {}); }
async function notify(x, t, to) {
  to = [...new Set(to)].filter(u => u !== me);
  if (!to.length) return;
  await addDoc(collection(db, "notifications"), { x, t: t.id, at: now(), from: me, to, r: [] });
}
function toast(x) { const e = document.createElement("div"); e.className = "toast"; e.innerHTML = `<div class="ic">B</div><div><b>Bonbon Marketing</b><br>${esc(x)}</div>`; $("#toasts").appendChild(e); setTimeout(() => e.remove(), 5000); }
const H = x => arrayUnion([me, x, now()].join("|"));
const hist = t => (t.h || []).map(s => typeof s === "string" ? s.split("|") : s);
async function save(t, patch, x) { try { await updateDoc(doc(db, "tasks", t.id), x ? { ...patch, h: H(x) } : patch); } catch (e) { toast("Không lưu được: " + (e.code === "permission-denied" ? "bạn không có quyền làm việc này" : e.code)); throw e; } }

async function move(id, st) {
  const t = T.find(x => x.id === id); if (!t || t.st === st) return;
  if ((st === "done" || t.st === "done") && !P[me].admin) { toast("Chỉ Thảo Anh hoặc Quốc Nam được chuyển vào hoặc ra khỏi Done. Hãy gửi sang Chờ duyệt."); return; }
  const lb = COLS.find(c => c[0] === st)[1];
  const patch = { st }; if (st === "done") patch.doneAt = now();
  await save(t, patch, "chuyển sang " + lb);
  if (st === "review") notify(`${P[me].n} gửi "${t.t}" chờ duyệt`, t, ["nam", "ta"]);
  if (st === "done") notify(`${P[me].n} duyệt Done: "${t.t}"`, t, ["nam", "ta", "pa"]);
}

function openTask(id, refresh) {
  const t = T.find(x => x.id === id); if (!t) { openId = null; return; }
  if (refresh && ($("#dlg").querySelector("textarea:focus,input:focus") || $('#dlg [data-fix-field="fixbox"]')?.style.display === "block" || $("#rbox")?.style.display === "block")) return;
  openId = id; N.filter(n => n.t === id).forEach(n => readN(n.id));
  const adm = P[me].admin, lb = COLS.find(c => c[0] === t.st)?.[1] || "—", link = safeUrl(t.link), cap = safeUrl(t.capcut), kv = "";
  const run = t.aiRun?.status;
  $("#dlg").innerHTML = `<h2>${esc(t.t)}</h2>
 <div class="meta" style="margin-bottom:10px">${av(t.a)} ${esc(nm(t.a))} · <span class="pill">${brandName(t.b)}</span><span class="pill">${esc(t.ty)}</span><span class="pill">${lb}</span>${dueTag(t)}${t.rep ? `<span class="pill">↻ ${esc(t.rep)}</span>` : ""}</div>
 <div class="row"><label>Người giao</label><div>${esc(nm(t.by))}</div><label>Hạn chót</label><div>${fmt(t.due)}</div><label>Ưu tiên</label><div>${esc(t.pr)}</div><label>Mô tả</label><div style="white-space:pre-wrap">${esc(t.desc) || "<i style='color:#998'>Chưa có</i>"}</div>${link ? `<label>Link</label><div><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></div>` : ""}</div>
 ${t.ai ? `<div class="sec"><h4>${t.ai.engine === "codex" ? "Codex làm, Claude QA" : "Claude đang làm"}</h4><div class="meta">${esc(t.ai.step)}</div><div class="prog"><i style="width:${+t.ai.p || 0}%"></i></div>${kv ? `<img src="${esc(kv)}" style="width:100%;margin-top:10px;border-radius:8px" alt="KV chờ duyệt">` : ""}</div>` : ""}
 ${run === "queued" ? `<div class="sec"><div class="meta">Đang chờ Claude trên Mac nhận việc</div></div>` : ""}
 ${cap ? `<div class="sec"><h4>Video</h4><a href="${esc(cap)}" target="_blank" rel="noopener">Mở bản dựng trên CapCut ↗</a></div>` : ""}
 <div class="acts">
  ${t.st !== "done" && t.st !== "review" ? `<button class="btn" data-a="review">${adm ? "Gửi chờ duyệt" : "Báo Done"}</button>` : ""}
  ${t.st === "review" && adm ? `<button class="btn ok" data-a="approve">Duyệt — Done</button><button class="btn" data-a="fix">Yêu cầu sửa</button>` : ""}
  ${t.st !== "done" && t.st === "todo" ? `<button class="btn" data-a="doing">Bắt đầu làm</button>` : ""}
  <button class="btn" data-a="ping">🔔 Báo cả team</button>
  ${P[me].ai && t.st !== "done" && run !== "queued" && (!t.ai || t.ai.wait) ? `<button class="btn ai" data-a="rerun">${t.ai ? "Sửa prompt và chạy lại" : "Giao cho AI"}</button>` : ""}
  ${adm ? `<button class="btn sm" data-a="del">Xoá</button>` : ""}
  <span class="sp"></span><button class="btn" data-a="close">Đóng</button></div>
 ${P[me].ai ? `<div id="rbox" style="display:none;background:#efe4c8;border-radius:8px;padding:10px;margin-bottom:8px"><b style="font-size:13px">Prompt gửi AI (chỉ Quốc Nam thấy) — Tự động chọn Claude hoặc Codex</b><textarea id="rx" style="min-height:110px">${esc(t.t + "\n" + (t.desc || "") + (t.link ? "\nLink: " + t.link : "") + "\n" + (t.cm || []).filter(c => c.x.startsWith("Yêu cầu sửa")).map(c => "- " + nm(c.u) + ": " + c.x).join("\n"))}</textarea><div class="acts" style="margin:6px 0 0"><button class="btn ai sm" data-a="rerunok">Chạy</button></div></div>` : ""}
 <div data-fix-field="fixbox" style="display:none;background:#fff3d6;border-radius:8px;padding:10px;margin-bottom:8px"><b style="font-size:13px">Cần sửa gì?</b><textarea data-fix-field="fixx" placeholder="Headline to hơn, đổi ảnh nền sáng hơn"></textarea><div data-fix-field="fixe" style="color:#c0392b;font-size:12px"></div><div class="acts" style="margin:6px 0 0"><button class="btn pri sm" data-a="fixok">Gửi yêu cầu sửa</button></div></div>
 <div class="sec"><h4>Bình luận</h4>${(t.cm || []).map(c => `<div class="cm">${av(c.u)} <b>${esc(nm(c.u))}</b>: ${esc(c.x)} <span class="log">${fmt(c.at)}</span></div>`).join("")}
  <div style="display:flex;gap:6px;margin-top:6px"><input id="cmx" placeholder="Viết bình luận"><button class="btn sm" data-a="cm">Gửi</button></div></div>
 <div class="sec"><h4>Lịch sử</h4>${hist(t).slice().reverse().map(h => `<div class="log">${fmt(h[2])} — ${esc(nm(h[0]))} ${esc(h[1])}</div>`).join("")}</div>`;
  $("#ov").classList.add("on");
  $("#dlg").querySelectorAll("[data-a]").forEach(b => b.onclick = () => act(t, b.dataset.a).catch(() => {}));
}
function closeDlg() { openId = null; $("#ov").classList.remove("on"); }

async function act(t, a, root = $("#dlg")) {
  const field = name => root.querySelector(`[data-fix-field="${name}"]`);
  if (["approve", "fix", "fixok"].includes(a)) {
    t = T.find(task => task.id === t.id);
    if (!t || t.st !== "review" || !P[me]?.admin) return;
  }
  if (a === "close") return closeDlg();
  if (a === "review") { await move(t.id, "review"); return; }
  if (a === "doing") { await move(t.id, "doing"); return; }
  if (a === "approve") { await move(t.id, "done"); return; }
  if (a === "fix") { field("fixbox").style.display = "block"; field("fixx").focus(); return; }
  if (a === "fixok") {
    const x = field("fixx").value.trim(); if (!x) { field("fixe").textContent = "Ghi rõ cần sửa gì trước khi gửi"; return; }
    const patch = { st: "doing", cm: arrayUnion({ u: me, x: "Yêu cầu sửa: " + x, at: now() }) };
    if (t.ai && me === "nam") patch.ai = { ...t.ai, step: "Chờ Quốc Nam xem lại góp ý và sửa prompt", wait: 1 };
    await save(t, patch, "yêu cầu sửa, chuyển về Đang làm");
    notify(`${P[me].n} yêu cầu sửa "${t.t}"`, t, t.ai ? ["nam"] : [t.a]);
    if (t.ai && me !== "nam") toast("Đã báo Quốc Nam xem lại và chạy lại AI");
    return;
  }
  if (a === "ping") { await save(t, {}, "báo cả team"); notify(`${P[me].n}: cập nhật "${t.t}" — ${COLS.find(c => c[0] === t.st)[1]}`, t, ["nam", "ta", "pa"]); toast("Đã báo cả team"); return; }
  if (a === "rerun") { $("#rbox").style.display = "block"; return; }
  if (a === "rerunok") {
    const x = $("#rx").value.trim(); if (!x) return;
    await save(t, { st: "doing", aiRun: { status: "queued", engine: "auto", prompt: x, at: now() }, ai: { ...(t.ai || {}), step: "Đang chờ Claude trên Mac nhận việc", p: 2, wait: 0, engine: "auto" } }, t.ai ? "sửa prompt và chạy lại AI" : "giao cho AI");
    toast("Đã xếp hàng. Claude trên Mac sẽ nhận việc ở lần kiểm tra tới."); return;
  }
  if (a === "del") { if (!confirmBox(t)) return; return; }
  if (a === "cm") { const x = $("#cmx").value.trim(); if (!x) return; await save(t, { cm: arrayUnion({ u: me, x, at: now() }) }); notify(`${P[me].n} bình luận ở "${t.t}"`, t, ["nam", "ta", "pa", t.a]); return; }
}
function confirmBox(t) {
  const box = document.createElement("div");
  box.style.cssText = "background:#f8d4cf;border-radius:8px;padding:10px;margin-bottom:8px";
  box.innerHTML = `<b style="font-size:13px">Xoá vĩnh viễn task "${esc(t.t)}"? Không khôi phục được.</b><div class="acts" style="margin:6px 0 0"><button class="btn pri sm" id="delok">Xoá</button><button class="btn sm" id="delno">Huỷ</button></div>`;
  $("#dlg").querySelector(".acts").after(box);
  box.querySelector("#delno").onclick = () => box.remove();
  box.querySelector("#delok").onclick = async () => { try { await deleteDoc(doc(db, "tasks", t.id)); closeDlg(); toast("Đã xoá task"); } catch (e) { toast("Không xoá được: " + e.code); } };
  return false;
}

export function newTask() {
  const opt = o => Object.entries(P).map(([k, v]) => `<option value="${k}" ${k === o ? "selected" : ""}>${v.n}</option>`).join("");
  const d = new Date(Date.now() + 3 * 864e5); d.setHours(17, 0, 0, 0);
  const local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  openId = null;
  $("#dlg").innerHTML = `<h2>Task mới</h2>
 <div class="row"><label>Tên task</label><input id="f_t" placeholder="KV ưu đãi rửa xe cuối năm">
 <label>Thương hiệu</label><select id="f_b"><option value="bb" ${brand === "bb" ? "selected" : ""}>Bonbon Mobility</option><option value="vetc" ${brand === "vetc" ? "selected" : ""}>VETC Rửa Xe</option></select>
 <label>Người làm</label><select id="f_a">${opt(me === "ta" ? "pa" : me)}</select>
 <label>Hạn chót</label><input id="f_d" type="datetime-local" value="${local}">
 <label>Ưu tiên</label><select id="f_p"><option>Cao</option><option selected>Trung bình</option><option>Thấp</option></select>
 <label>Loại việc</label><select id="f_y">${TYPES.map(x => `<option>${x}</option>`).join("")}</select>
 <label>Lặp lại</label><select id="f_r"><option value="">Không</option><option>Hằng ngày</option><option>Hằng tuần (thứ Hai)</option><option>Hằng tháng</option></select>
 <label>Mô tả</label><textarea id="f_x" placeholder="Mục tiêu, đối tượng, kênh, yêu cầu"></textarea>
 <label>Link tham khảo</label><input id="f_l" placeholder="https://drive.google.com/..."></div>
 <div id="f_e" style="color:#c0392b;font-size:13px"></div>
 <div class="acts"><button class="btn pri" id="f_ok">Tạo task</button><button class="btn" id="f_c">Huỷ</button></div>`;
  $("#ov").classList.add("on"); $("#f_c").onclick = closeDlg;
  $("#f_ok").onclick = async () => {
    const tt = $("#f_t").value.trim(); if (!tt) { $("#f_e").textContent = "Nhập tên task trước"; return; }
    const l = $("#f_l").value.trim(); if (l && !safeUrl(l)) { $("#f_e").textContent = "Link phải dùng http:// hoặc https://"; return; }
    const t = { b: $("#f_b").value, t: tt, ty: $("#f_y").value, a: $("#f_a").value, by: me, due: new Date($("#f_d").value).toISOString(), pr: $("#f_p").value, st: "todo", rep: $("#f_r").value, desc: $("#f_x").value, link: l, cm: [], h: [[me, "tạo task", now()].join("|")], at: now() };
    try { const r = await addDoc(collection(db, "tasks"), t); brand = t.b; render(); closeDlg(); if (t.a !== me) notify(`${P[me].n} giao cho ${P[t.a].n}: "${t.t}"`, { id: r.id, ...t }, [t.a]); }
    catch (e) { $("#f_e").textContent = "Không tạo được: " + e.code; }
  };
}
document.querySelectorAll(".tab").forEach(e => e.onclick = () => { brand = e.dataset.b; render(); });
$("#mine").onchange = render; $("#bNew").onclick = newTask;
$("#bBell").onclick = () => $("#panel").classList.toggle("on");
$("#ov").onclick = e => { if (e.target.id === "ov") closeDlg(); };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

const viewButtons = document.querySelectorAll("[data-view]");
function selectView(next) {
  view = next;
  for (const button of viewButtons) {
    const selected = button.dataset.view === next;
    document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (next === "review") renderReview();
  if (next === "office") openOffice();
}
viewButtons.forEach(button => { button.onclick = () => selectView(button.dataset.view); });

function syncVillage() {
  const count = reviewTasks().length;
  $("#ch-wait").textContent = count + " chờ duyệt";
  village?.sync(rooms, T, count);
}

function openOffice() {
  if (villageLoading) return;
  const scene = $("#scene");
  scene.classList.add("loading");
  $("#office-status").textContent = "Đang tải bản đồ 3D…";
  villageLoading = import("./village.js")
    .then(module => module.initVillage({ onReview: () => selectView("review") }))
    .then(instance => {
      village = instance;
      $("#office-status").textContent = "";
      syncVillage();
    })
    .catch(() => {
      scene.classList.add("unavailable");
      $("#office-status").textContent = "Không mở được bản đồ 3D. Hãy tải lại trang để thử lại.";
    })
    .finally(() => scene.classList.remove("loading"));
}
async function leaveSceneFullscreen() {
  if (document.fullscreenElement === $("#scene")) await document.exitFullscreen();
}
$("#tb-new").onclick = async () => { await leaveSceneFullscreen(); newTask(); };
$("#ch-wait").onclick = async () => { await leaveSceneFullscreen(); selectView("review"); };

function updateTaskViews() {
  $("#review-count").textContent = reviewTasks().length;
  syncVillage();
  if (view === "review") renderReview();
  if (questionsLoaded) renderQuestions();
}

function renderReview() {
  const tasks = reviewTasks();
  const root = $("#review-detail");
  const task = tasks.find(t => t.id === reviewId);
  // Keep the open edit request while background task updates arrive.
  const previousBox = root.querySelector('[data-fix-field="fixbox"]');
  const editing = previousBox?.style.display === "block" && root.dataset.task === task?.id;
  const focusedField = editing && previousBox.contains(document.activeElement) ? document.activeElement : null;
  $("#review-list").innerHTML = tasks.map(t => `<button class="btn review-task" data-review-id="${esc(t.id)}"${t.id === task?.id ? ' aria-current="true"' : ""}>
    <strong>${esc(t.t)}</strong><br><span class="pill">${brandName(t.b)}</span></button>`).join("")
    || '<p class="review-muted">Chưa có task chờ duyệt.</p>';
  $("#review-list").querySelectorAll("[data-review-id]").forEach(button => {
    button.onclick = () => { reviewId = button.dataset.reviewId; renderReview(); };
  });
  if (!task) {
    reviewId = null;
    root.removeAttribute("data-task");
    root.innerHTML = '<p class="review-muted">Chọn một task để xem chi tiết.</p>';
    return;
  }
  const kv = "", capcut = safeUrl(task.capcut);
  root.dataset.task = task.id;
  root.innerHTML = `<h2>${esc(task.t)}</h2><span class="pill">${brandName(task.b)}</span>
    ${kv ? `<img class="preview" src="${esc(kv)}" alt="KV chờ duyệt">` : ""}
    ${task.ai?.output ? '<section class="sec"><h4>Nội dung AI</h4><p id="review-output" class="review-copy"></p></section>' : ""}
    ${capcut ? `<section class="sec"><h4>Video</h4><a href="${esc(capcut)}" target="_blank" rel="noopener noreferrer">Mở bản dựng trên CapCut</a></section>` : ""}
    <section class="sec"><h4>Mô tả</h4><p class="review-copy">${esc(task.desc) || "Chưa có mô tả."}</p></section>
    <section class="sec"><h4>Bình luận</h4>${(task.cm || []).map(c =>
      `<div class="cm"><b>${esc(nm(c.u))}</b> <span class="log">${fmt(c.at)}</span><p class="review-copy">${esc(c.x)}</p></div>`).join("") || '<p class="review-muted">Chưa có bình luận.</p>'}</section>
    ${P[me]?.admin ? `<div class="acts"><button class="btn ok" data-a="approve">Duyệt</button><button class="btn" data-a="fix">Yêu cầu sửa</button></div>
    <div data-fix-field="fixbox" class="fixbox" style="display:none">
     <label for="review-fix">Cần sửa gì?</label>
     <textarea id="review-fix" data-fix-field="fixx"></textarea>
     <div data-fix-field="fixe" class="fix-error" role="status"></div>
     <button class="btn pri sm" data-a="fixok">Gửi yêu cầu sửa</button>
    </div>` : ""}`;
  if (task.ai?.output) root.querySelector("#review-output").textContent = task.ai.output;
  if (editing && P[me]?.admin) {
    root.querySelector('[data-fix-field="fixbox"]').replaceWith(previousBox);
    focusedField?.focus({ preventScroll: true });
  }
  root.querySelectorAll("[data-a]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      try { await act(task, button.dataset.a, root); } catch { /* save() báo lỗi qua toast. */ }
      finally { button.disabled = false; }
    };
  });
}

const hasAnswer = q => typeof q.answer === "string" && q.answer.trim() !== "";
function renderQuestions() {
  const pending = $("#questions-list"), answered = $("#answered-list");
  const focused = pending.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = focused?.closest("form")?.dataset.question;
  const selection = focused?.matches("input") ? [focused.selectionStart, focused.selectionEnd] : null;
  const toggle = $("#toggle-answered");
  toggle.setAttribute("aria-expanded", String(showAnswered));
  toggle.textContent = showAnswered ? "Ẩn đã trả lời" : "Xem đã trả lời";
  answered.hidden = !showAnswered;
  const waiting = questions.filter(q => !hasAnswer(q));
  const complete = questions.filter(hasAnswer);
  $("#questions-status").textContent = questionsError ? "Không tải được câu hỏi."
    : !questionsLoaded ? "Đang tải câu hỏi…" : waiting.length ? "" : "Không có câu hỏi chờ trả lời.";
  const questionText = q => `<strong>${esc(q.x)}</strong>
    ${q.bat_buoc ? '<span class="pill">Bắt buộc</span>' : ""}
    ${q.task ? `<div class="log">${esc(T.find(t => t.id === q.task)?.t || q.task)}</div>` : ""}`;
  pending.innerHTML = waiting.map(q => `<article class="review-question">${questionText(q)}
    <form class="question-form" data-question="${esc(q.id)}">
     <input aria-label="Trả lời: ${esc(q.x)}" placeholder="Câu trả lời" required>
     <button class="btn sm" ${pendingAnswers.has(q.id) ? "disabled" : ""}>Lưu</button>
    </form></article>`).join("");
  answered.innerHTML = showAnswered ? complete.map(q => `<article class="review-question">${questionText(q)}
    <p class="review-copy">${esc(q.answer)}</p><div class="log">${esc(nm(q.answeredBy))} ${fmt(q.answeredAt)}</div></article>`).join("")
    || '<p class="review-muted">Chưa có câu hỏi đã trả lời.</p>' : "";
  pending.querySelectorAll("form").forEach(form => {
    const id = form.dataset.question;
    const input = form.querySelector("input");
    input.value = answerDrafts.get(id) || "";
    input.oninput = () => answerDrafts.set(id, input.value);
    form.onsubmit = event => { event.preventDefault(); saveAnswer(id, input.value.trim()); };
    if (selection && id === focusKey) { input.focus({ preventScroll: true }); input.setSelectionRange(...selection); }
  });
}

async function saveAnswer(id, answer) {
  if (!me || !answer || pendingAnswers.has(id)) return;
  const user = auth.currentUser;
  const answeredBy = me;
  const ref = doc(db, "questions", id);
  pendingAnswers.add(id);
  renderQuestions();
  try {
    const saved = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists() || hasAnswer(snapshot.data())) return false;
      transaction.update(ref, { answer, answeredBy, answeredAt: now() });
      return true;
    });
    if (auth.currentUser === user) toast(saved ? "Đã lưu câu trả lời." : "Câu hỏi này đã được xử lý.");
  } catch {
    if (auth.currentUser === user) toast("Không lưu được câu trả lời. Hãy thử lại.");
  } finally {
    if (auth.currentUser === user) { pendingAnswers.delete(id); renderQuestions(); }
  }
}
$("#toggle-answered").onclick = () => { showAnswered = !showAnswered; renderQuestions(); };

onAuthStateChanged(auth, u => {
  unsub.forEach(f => f()); unsub = [];
  me = u ? byEmail(u.email) : null;
  if (u && !me) { $("#lerr").textContent = `Tài khoản ${u.email} chưa được duyệt vào app.`; signOut(auth); }
  $("#boot")?.remove();
  $("#login").classList.toggle("hide", !!me); $("#app").classList.toggle("hide", !me);
  T = []; N = []; rooms = {}; questions = []; questionsError = false; questionsLoaded = false;
  firstN = true; reviewId = null; showAnswered = false;
  answerDrafts.clear(); pendingAnswers.clear();
  $("#panel").classList.remove("on");
  closeDlg();
  selectView("board");
  updateTaskViews();
  renderQuestions();
  if (!me) return;
  render();
  $("#who").innerHTML = `${av(me)} ${P[me].n}${P[me].admin ? " · duyệt" : ""}`;
  unsub.push(onSnapshot(collection(db, "tasks"), s => { T = s.docs.map(d => ({ cm: [], h: [], ...d.data(), id: d.id })); render(); updateTaskViews(); if (openId) openTask(openId, true); }));
  unsub.push(onSnapshot(query(collection(db, "notifications"), orderBy("at", "desc"), limit(60)), s => {
    const fresh = s.docChanges().filter(c => c.type === "added").map(c => c.doc.data());
    N = s.docs.map(d => ({ ...d.data(), id: d.id }));
    if (!firstN) fresh.filter(n => n.to?.includes(me) && n.from !== me).forEach(n => { toast(n.x); sysNotify(n.x); });
    firstN = false; render();
  }));
  unsub.push(onSnapshot(doc(db, "office", "agents"), s => {
    rooms = s.data()?.phong || {};
    syncVillage();
  }, () => toast("Không tải được trạng thái văn phòng.")));
  unsub.push(onSnapshot(collection(db, "questions"), s => {
    questions = s.docs.map(d => ({ ...d.data(), id: d.id }));
    questionsLoaded = true;
    for (const question of questions) {
      if (hasAnswer(question)) answerDrafts.delete(question.id);
    }
    renderQuestions();
  }, () => { questionsError = true; renderQuestions(); }));
});

import("./files.js").then(m => m.initFiles({ db, getMe: () => me, getOpenId: () => openId, getTasks: () => T, toast, notify, isAdmin: () => !!P[me]?.admin }));
