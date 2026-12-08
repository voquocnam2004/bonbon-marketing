// Gửi thông báo đẩy lên điện thoại mỗi khi app tạo thông báo mới (chạy trên máy chủ Firebase, không cần Mac).
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

initializeApp();
const db = getFirestore();

export const dayThongBao = onDocumentCreated({ document: "notifications/{id}", region: "asia-southeast1", maxInstances: 3 }, async event => {
  const n = event.data?.data(); if (!n) return;
  const to = [...new Set((n.to || []).filter(u => ["nam", "ta", "pa"].includes(u) && u !== n.from))];
  if (!to.length) return;
  const toks = await db.collection("tokens").where("who", "in", to).get();
  const pairs = toks.docs.flatMap(d => (d.data().list || []).map(t => [d.ref, t]));
  if (!pairs.length) return;
  const r = await getMessaging().sendEachForMulticast({
    tokens: pairs.map(p => p[1]),
    data: { title: "Bonbon Marketing", body: String(n.x || "").slice(0, 180), url: "./", tag: event.params.id },
    webpush: { headers: { Urgency: "high" } }
  });
  await Promise.all(r.responses.map((x, i) => !x.success && /not-registered|invalid-argument|invalid-registration/.test(x.error?.code || "")
    ? pairs[i][0].update({ list: FieldValue.arrayRemove(pairs[i][1]) }) : null));
});
