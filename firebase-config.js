export const firebaseConfig = {
  apiKey: "AIzaSyCm2wGU0tXPz-CqgBg2W-dr6HpnSkCj0YQ",
  authDomain: "bonbon-marketing-651e0.firebaseapp.com",
  projectId: "bonbon-marketing-651e0",
  storageBucket: "bonbon-marketing-651e0.firebasestorage.app",
  messagingSenderId: "1077954331612",
  appId: "1:1077954331612:web:1daff4a4708d28bec38519"
};

// Firebase → Project settings → Cloud Messaging → Web Push certificates → Key pair
export const vapidKey = "BEBpnD2lxRJZ1LRpF1ijFBtXfkLt2tSfECoPJcdv4i3C3ciBSSQZAsK8L-BcWOPxA_QH-h3xPMDWF-y4e1zeb_E";
// Cloudflare Worker gửi thông báo đẩy (điền sau khi deploy)
export const pushUrl = "https://bonbon-push.bonbon-mkt-quocnam.workers.dev/push";
