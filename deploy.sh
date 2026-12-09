#!/bin/bash
# Cập nhật app Bonbon Marketing: ghi nhật ký (tab Giới thiệu), đưa lên Firebase và lưu code lên GitHub
cd "$(dirname "$0")" || exit 1
MSG="${1:-Cập nhật app}"
node -e '
const fs=require("fs"),f="changelog.json",msg=process.argv[1];
let log=[];try{log=JSON.parse(fs.readFileSync(f,"utf8"))}catch{}
const today=new Date(Date.now()+7*36e5).toISOString().slice(0,10);
const items=msg.split(/;\s*/).map(s=>s.trim()).filter(Boolean).map(s=>s[0].toUpperCase()+s.slice(1));
if(log[0]&&log[0].date===today){for(const i of items)if(!log[0].items.includes(i))log[0].items.push(i)}
else{const [a,b]=String(log[0]?.v||"1.0").split(".").map(Number);log.unshift({v:a+"."+(b+1),date:today,items})}
fs.writeFileSync(f,JSON.stringify(log,null,1));
' "$MSG"
npx -y firebase-tools deploy --only hosting && git add . && (git commit -m "$MSG" || true) && git push
