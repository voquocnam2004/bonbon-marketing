# Nhật ký phân bổ — BonBon Organic 0.7 (13/12/2026)

[13/12 15:15] Viết DAC-TA-0.7.md + tiêu chí chấp nhận → Claude (automation-sheets) → vừa → cần hiểu quyết định, hợp đồng giữa bridge/tiện ích/app
[13/12 15:18] tests/schedule.test.js (25 test hàm thuần) + organic/package.json (commonjs) → Claude → nhẹ → kiểm tra độc lập với Gemini
[13/12 15:19] Bridge 07_BonBon_Desktop_Bridge_0.4.gs → Gemini (`gem.sh vua`, hydrogen-high) → vừa → Apps Script quen theo đặc tả
[13/12 15:19] Tiện ích extension/ (schedule.js, background.js, manifest 0.7.0, app-bridge.js, content.js chuỗi phiên bản) → Gemini (`gem.sh max`, neon-high) → nặng → tính năng mới, lịch + tiến độ + lỗi
[13/12 15:19] app/tools.js → Gemini (`gem.sh vua`) → vừa → UI theo giao thức đã chốt
[13/12 15:3x] Đọc diff Gemini, `node --check`, chạy test, sửa 1 chỗ: bài lỗi ở "Quét toàn bộ" không đánh dấu xong để "Chạy tiếp" thử lại → Claude → nhẹ → kiểm tra/duyệt
Gemini lỗi: 0 lần. Tỷ lệ việc: Claude 3 / Gemini 3 (khối lượng code: Gemini ~95%).

## Sửa lần 1 sau QA (N1–N12, bỏ N8)
[13/12] Mục 8 DAC-TA-0.7 + test doneKeys/mergeSeen/fullFinished/dropFailedRecord (29 test pass) → Claude → nhẹ → hợp đồng và kiểm tra
[13/12] Bridge 0.4 (N7, N9+N4) → Gemini `gem.sh vua` → vừa → Apps Script theo đặc tả
[13/12] schedule.js + background.js (N1–N6, N10, N11) → Gemini `gem.sh max` → nặng → logic chạy/khôi phục
[13/12] tools.js (N12) → Gemini `gem.sh vua` → nhẹ → UI
[13/12] Đọc diff, node --check, chạy test → Claude → nhẹ. Gemini lỗi: 0 lần.

## Sửa lần 2 (cuối) sau QA vòng 2 — M1–M8
[13/12] Mục 9 DAC-TA-0.7 + 3 test mới (isAnon/bumpFails, applyKnown thứ tự, finishedKeys; tổng 32 pass) → Claude → nhẹ
[13/12] Bridge (M1, M6) → Gemini `gem.sh vua`; schedule.js + background.js (M1–M7) → Gemini `gem.sh max`; tools.js (M8) → Gemini `gem.sh vua`
[13/12] Đọc lại logic background.js/bridge, node --check, chạy test → Claude. Gemini lỗi: 0 lần.

## Sửa lần 3 — L1–L4
[13/12] Mục 10 DAC-TA-0.7 + cập nhật/thêm test (34 pass) → Claude → nhẹ
[13/12] Bridge (L1, L2) → Gemini `gem.sh vua`; schedule.js + background.js (L2–L4) → Gemini `gem.sh max` → vừa/nặng
[13/12] Đọc diff, node --check, chạy test → Claude. Gemini lỗi: 0 lần.

## Sửa nhỏ L4 + L6
[13/12] ensureAutoAlarm (luôn đặt lượt kế, ghi lastAuto khi tải lại sau giờ hẹn) + thêm gợi ý "Chạy Đối soát Organic trong Sheet rồi chạy lại." vào 3 thông báo lệch dòng của bridge → Claude → nhẹ → sửa vài dòng, nhanh hơn viết đặc tả giao Gemini; Gemini lỗi: 0.

[13/12] Bridge: dòng nhập tay không có commentImport khớp tên LOAI_TRU_SEEDING → NAME_MATCH_MANUAL + nameMatches trong bonbonSeedingXemTruoc (không xoá) → Claude → nhẹ → vài dòng, tự làm nhanh hơn; Gemini lỗi: 0

[13/12] Bridge: so tên seeding lỏng (bỏ dấu/ngoặc/hoa thường) cho mọi dòng chưa khớp mã + hàm chạy tay bonbonSeedingChanDoan() (chỉ đọc) → Claude → nhẹ → sửa vài chục dòng, tự làm nhanh hơn; Gemini lỗi: 0

## 0.8 (13/12/2026)
[13/12] Đặc tả DAC-TA-0.8.md, tests/filters.test.js, kiểm diff, đồng bộ sang planner/organic → Claude → vừa → cần hiểu dữ liệu thật, viết luật và kiểm
[13/12] extension 0.8 (filters.js, profile.js, core.js, auto.js, manifest, tools.js) → giao Gemini (gem.sh vua), treo 25+ phút không ra file, đã dừng → Claude làm thay (ghi lý do) → vừa
[13/12] Bridge 0.5 (bộ lọc 2 lớp + 6 hàm dọn/kiểm tra Apps Script) → giao Gemini (gem.sh max), treo 25+ phút không ra file, đã dừng → Claude làm thay (ghi lý do) → nặng
Tỷ lệ 0.8: Claude ~100% / Gemini 0% (2 lần gọi song song đều treo, chưa thử lần 2 do thời gian; Gemini lỗi: 2 lệnh)

## 0.8 vá sau QA (13/12)
[13/12] Vá bridge 0.5 (B1 địa chỉ âm tính, B2 dọn theo mẫu rác, N2, N3, N4, nhỏ) → giao Gemini (gem.sh vua, đơn lẻ, 15 phút) treo không ghi file, đã dừng → Claude làm thay → vừa
[13/12] Vá extension (filters.js N1 từ khoá, core.js N3 vanity) + test mới + HUONG_DAN/DAC-TA mục 6 (N5) → Claude → vừa → cần hiểu ca QA đo
Tỷ lệ cả đợt 0.8: Claude ~100% / Gemini 0% (3 lệnh Gemini đều treo, không ra file).
[14/12 09:37] File khởi động Chrome chạy nền (backlog #1) → Gemini gem.sh nhe → việc nhỏ, đầu ra rõ; cân bằng quota

## 14/12/2026 Sheet Organic chạy tiếp sau Quét toàn bộ (bridge 0.6 + runtime 8.7)
[14/12] Đọc Sheet thật (chỉ đọc), sửa Bridge.js + runtime (bb8Match mới, bb86Approved, bb8Resume, gỡ kẹt, áp dụng xác minh cột O), test handover.test.js → Claude → nặng → Gemini treo 3 lần liên tiếp ở đợt 0.8 (không ra file) và việc sửa nhiều hàm đan nhau trong cùng file nên không giao; Gemini lỗi: 0 lệnh lần này
[14/12 09:41] Tiện ích không dừng khi cửa sổ bị che (backlog #1) → Gemini gem.sh vua → việc nhỏ, cân bằng quota
[14/12 09:42] Ẩn nút chạy mini tools trên điện thoại (backlog #2) → Gemini gem.sh vua → việc nhỏ

## 14/12 vòng sửa 2 sau QA 6,5/10
[14/12] Sửa N1/N2/T1-T4, cờ BB87_RULE_ON, tag FB, bonbonGhiMaFB*, lô 20 dòng + test → Claude → nặng → logic đan nhau trong runtime
[14/12] extension auto.js/schedule.js/background.js: hiddenMs, không ghi bbSeen khi ẩn >5s, hidden.test.js → Gemini (gem.sh max, ~8 phút, đạt, Claude đã đọc lại diff) → vừa → việc tách được
[14/12] Đồng bộ extension app→organic + chạy toàn bộ test → Gemini (gem.sh nhe) → nhẹ → Claude kiểm lại bằng diff -r và chạy test
Tỷ lệ vòng 2: Claude ~70% / Gemini ~30% (2 lệnh, 0 lỗi)
## 14/12 — 3 việc đã duyệt (copy kết quả quét, bổ sung dữ liệu cũ, phân loại lại)
[14/12] Bridge 0.6: chép kết quả quét theo authorKey (việc 1), bonbonBoSungDongCuXemTruoc/BoSungDongCu (việc 2), needClassify/classify (việc 3), test bosung.test.js → Claude → nặng → logic ghi Sheet/khoá bàn giao
[14/12] Tiện ích: pickReclassify/reclassifyPayload/reclassifyPeople, tools.js, classify.test.js → Gemini (gem.sh max, 1 lệnh, 0 lỗi, Claude đọc lại diff, sửa hợp đồng trang khóa phía bridge) → nặng → việc tách được
Tỷ lệ: Claude ~65% / Gemini ~35%
## 14/12 vòng sửa 1 sau QA 6,5/10 (C1, C2, M2–M4)
[14/12] Bridge: needClassify bỏ S/PREPARED, locked qua hàng đợi, nhãn trung hòa, loại (a) bỏ seeding/ẩn danh/"Không phải", DocumentLock cho classify, thu hẹp BBD_SENTENCE_, lyDoBoQua/junkBefore, +6 test → Claude → vừa → logic ghi Sheet
[14/12] Tiện ích: bbClassified (hạn 30 ngày), RECLASSIFY_FULL_CAP 20 (×3 vòng = 60), pruneClassified/classifiedKeys, +3 test → Gemini (gem.sh vua, 1 lệnh, 0 lỗi, Claude đọc lại diff) → vừa → việc tách được
Tỷ lệ vòng sửa 1: Claude ~75% / Gemini ~25%
