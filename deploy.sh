#!/bin/bash
# Deploy app: ghi mục mới vào changelog.json (tab Cập nhật) rồi đưa lên Firebase Hosting.
# Dùng: planner/app/deploy.sh "thay đổi 1; thay đổi 2"
# Không tự commit/push GitHub (việc đó cần người dùng đồng ý riêng).
cd "$(dirname "$0")" || exit 1
MSG="${1:?Cần nội dung thay đổi, ví dụ: deploy.sh \"Sửa lỗi X; thêm Y\"}"
node -e '
const fs=require("fs"),f="changelog.json",msg=process.argv[1];
let log=[];if(fs.existsSync(f)){try{log=JSON.parse(fs.readFileSync(f,"utf8"))}catch(e){console.error("changelog.json hỏng, dừng để không ghi đè:",e.message);process.exit(1)}}
const today=new Date(Date.now()+7*36e5).toISOString().slice(0,10);
const items=msg.split(/;\s*/).map(s=>s.trim()).filter(Boolean).map(s=>s[0].toUpperCase()+s.slice(1));
let ext="";try{ext=JSON.parse(fs.readFileSync("organic-ext/extension/manifest.json","utf8")).version}catch{}
let bridge="";try{bridge=(fs.readFileSync("../apps-script-organic/Bridge.js","utf8").match(/version:\x27([\d.]+)\x27/)||[])[1]||""}catch{}
const ver=[ext&&"tiện ích "+ext,bridge&&"bridge "+bridge].filter(Boolean).join(", ");
const num=v=>String(v||"0.0").split(".").map(Number);
const top=log.reduce((m,e)=>{const a=num(e.v),b=num(m);return a[0]>b[0]||(a[0]===b[0]&&a[1]>b[1])?e.v:m},"0.0");
if(log[0]&&log[0].date===today){for(const i of items)if(!log[0].items.includes(i))log[0].items.push(i);if(ver)log[0].versions=ver}
else{const [a,b]=num(top);log.unshift({v:a+"."+(b+1),date:today,items,...(ver?{versions:ver}:{})})}
fs.writeFileSync(f,JSON.stringify(log,null,1));
console.log("changelog:",log[0].v,log[0].items.length,"mục");
' "$MSG" && npx -y firebase-tools deploy --only hosting
