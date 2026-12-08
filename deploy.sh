#!/bin/bash
# Cập nhật app Bonbon Marketing: đưa lên Firebase (web + iPhone) và lưu code lên GitHub
cd "$(dirname "$0")" && npx -y firebase-tools deploy --only hosting && git add . && (git commit -m "${1:-Cập nhật app}" || true) && git push
