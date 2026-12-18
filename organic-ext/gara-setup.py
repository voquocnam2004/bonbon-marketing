#!/usr/bin/env python3
"""Chuẩn bị dữ liệu cho phần Cào gara của tiện ích BonBon (chạy trên máy, không in mã ra màn hình).

- extension/gara-data.json  : 34 tỉnh (tên, bí danh, phường/xã) + từ khoá, lấy từ tool Python cũ. Công khai được.
- extension/gara-local.json : URL + mã bridge Sheet gara (từ ~/Library/Application Support/BonBonGarageCrawler/sheet.json)
                              và danh sách gara đã có (GARA ĐÃ CHỐT + file leads cũ trong input/). KHÔNG đưa lên GitHub.
Chạy lại khi đổi từ khoá, đổi bridge hoặc cập nhật file GARA ĐÃ CHỐT trong tools/BonBon_Garage_Crawler_v1/input/.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOL = HERE.parents[2] / "tools" / "BonBon_Garage_Crawler_v1"
sys.path.insert(0, str(TOOL))
from bonbon.core import get_home, load_divisions  # noqa: E402
from bonbon.dedupe import load_known  # noqa: E402

ext = HERE / "extension"
team = json.loads((TOOL / "config" / "team.json").read_text(encoding="utf-8"))
divs = load_divisions()
data = {
    "settings": {k: team["settings"][k] for k in ("keywords", "max_per_query", "max_attempts", "request_pause_seconds", "run_hours", "run_weekdays")},
    "paused": ["79"],  # HCM tạm dừng (18/12/2026)
    "provinces": {c: {"name": d["name"], "slug": d["slug"], "aliases": d["aliases"], "wards": [w["name"] for w in d["wards"]]}
                  for c, d in divs.items()},
}
(ext / "gara-data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

sheet = get_home() / "sheet.json"
cfg = json.loads(sheet.read_text(encoding="utf-8")) if sheet.exists() else {}
known, stats = load_known()
local = {"url": cfg.get("url", ""), "token": cfg.get("token", ""),
         "known": {"phone": known.phone, "addr": known.addr, "street": known.street}, "stats": stats}
(ext / "gara-local.json").write_text(json.dumps(local, ensure_ascii=False), encoding="utf-8")
print("Đã ghi gara-data.json (%d tỉnh) và gara-local.json (bridge: %s; gara đã có: %s)."
      % (len(divs), "có" if local["url"] and local["token"] else "CHƯA CÓ", stats))
