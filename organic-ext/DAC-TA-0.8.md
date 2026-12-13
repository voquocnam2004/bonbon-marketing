# BonBon Organic 0.8 — đặc tả (chốt 13/12/2026, "chỉ cần kết quả cuối")

Nền: 0.7 (`DAC-TA-0.7.md`). Phạm vi file: `extension/*` (manifest 0.8.0), `07_BonBon_Desktop_Bridge_0.5.gs` (bản sao 0.4; KHÔNG sửa 0.3, 0.4, `02_*.gs`), `../tools.js` (MIN_EXT), `tests/`. Triết lý: **trống tốt hơn sai**; lọc 2 lớp (tiện ích trước, bridge lọc lại).

## 1. Lỗi dữ liệu thật và quy tắc

### A. Tên gara / địa chỉ rác
Nguồn tên gara CHỈ là: (1) phần Giới thiệu của trang cá nhân; (2) tên Trang (Page) khi chính tài khoản là Trang. KHÔNG lấy từ nội dung bài đăng. Bỏ hẳn `GARA_NAME`, `ADDR_FREE` và việc `pick()` trên `postText` cho tên gara.

Hàm thuần mới trong `extension/filters.js` (UMD như core.js, `globalThis.BBOrganicFilters`, `module.exports` khi có `module`; nạp cùng `profile.js`):
- `cleanGaraName(raw)` → tên hợp lệ hoặc `''`. Thứ tự: chứa `?` hoặc `!` ở bất kỳ đâu → loại ngay; chuẩn hoá khoảng trắng → cắt từ `with|cùng với|cùng` trở về sau → cắt từ chỗ có ngày tháng (`\d{1,2}[/.-]\d{1,2}`, có thể kèm "ngày") trở về sau → cắt tại `· • | \n` → bỏ từ nối cuối (`is|at|tại|của|và|&|-|,`). Sau đó loại (trả `''`) nếu: rỗng; > 50 ký tự; > 8 từ; chứa `?` hoặc `!`; chứa số dạng ngày/giờ (`\d{1,2}[:h]\d{2}`, `\d{1,2}[/.]\d{1,2}`) hoặc SĐT; bắt đầu bằng động từ/đại từ thường gặp (`rửa xe mà|cần|ai|có ai|tìm|nhờ|cho hỏi|hỏi|làm sao|muốn|bạn|mình|em|anh|chị|xin|nên|không|có thể`); không chứa từ khoá gara (`GARA_WORDS`); hoặc KHÔNG có từ riêng: sau khi bỏ từ khoá/từ chung (`gara garage rửa xe rửa sửa chữa chăm sóc trung tâm cửa hàng tiệm xưởng dịch vụ chuyên detailing spa car wash carwash care auto ô tô oto ôto xe và & the is`) phải còn ≥ 1 từ ≥ 2 ký tự (so không dấu, không phân biệt hoa thường).
- `garaFromIntro(intro)`: `intro` giữ xuống dòng. Duyệt từng dòng: dòng công việc `^(làm việc tại|chủ sở hữu tại|quản lý tại|nhà sáng lập tại|works at|owner at|manager at|founder at)\s+(.+)$` (KHÔNG nhận "Từng làm việc tại"/"Formerly"/"Previously") → `cleanGaraName(phần sau)`; nếu không dòng công việc nào ra tên thì xét dòng bio ngắn (≤ 60 ký tự, không phải dòng "Sống tại/Đến từ/Lives in/From/Theo học/Độc thân/…") có từ khoá gara → `cleanGaraName(dòng)`. Không chắc → `''`.
- `garaFromPageName(name)` → `cleanGaraName(name)` (cho tài khoản là Trang).
- `cleanAddress(raw)` → chuỗi hợp lệ hoặc `''`: chuẩn hoá khoảng trắng; cắt tại SĐT, dấu `·`/`•`/`|`, xuống dòng; loại nếu chứa `followers|người theo dõi|follow|\b(AM|PM)\b|https?:|@|#|!`, hoặc năm `20\d\d` kèm giờ (`\d{1,2}:\d{2}`), hoặc còn SĐT, hoặc < 6 hay > 120 ký tự, hoặc không có chữ số lẫn từ hành chính (`đường|phố|phường|quận|huyện|xã|tp|thành phố|tỉnh|ngõ|hẻm|kiệt|ql|quốc lộ|thị trấn|p\.|q\.`).
- `addressFromIntro(intro)`: dòng `^(sống tại|đang sống tại|đến từ|lives in|from)\s+(.+)$` (KHÔNG nhận "Từng sống tại"/"Previously") → CHỈ tỉnh/thành = đoạn cuối sau dấu phẩy, ≤ 30 ký tự, ≤ 5 từ, không chữ số, không `!?`; hoặc chuỗi có nhãn (hàm dưới) trong intro.
- `addressFromLabel(text)`: nhãn bắt buộc có dấu hai chấm: `(địa chỉ|đ/c|đ.c|đc)\s*[:：]\s*(...)` → `cleanAddress(...)`; dùng cho intro và 5 bài gần nhất. Bỏ hẳn nhãn không dấu `:`.

`extension/profile.js` (sửa): giữ `intro` có xuống dòng (dùng `innerText` có `\n`, chỉ chuẩn hoá từng dòng); phát hiện tài khoản là Trang (`isPage`: đầu trang có `\d[\d.,]*\s*(lượt thích|người theo dõi|likes|followers)` và không có tab "Bạn bè/Friends"); `pageName` = văn bản `h1` đầu trong `main`. `gara_name = garaFromIntro(intro) || (isPage ? garaFromPageName(pageName) : '')`. `address = addressFromLabel(intro) || addressFromIntro(intro) || addressFromLabel(posts)`. Nhãn: `Gara` chỉ khi `gara_name` hợp lệ HOẶC ≥ 2 từ khoá gara trong `intro` (không đếm bài); `Có thể` khi còn ≥ 1 từ khoá trong intro+bài; còn lại `Không phải`. Reason không còn cụm "từ khóa gara trong bài" cho nhãn Gara.

Bridge 0.5 (lớp phòng thủ, cùng quy tắc): `bbGaraOk_(s)`, `bbAddrOk_(s)` (mô phỏng `cleanGaraName`/`cleanAddress`); `bbDesktopGaraName_` gọi `bbGaraOk_` (kết quả cuối, thay cho phần cắt cũ nhưng vẫn giữ cắt `chuyên|hotline|…|`); `bbAddrParse_` đầu hàm: `const s=bbAddrOk_(text)`; rỗng → trả `{street:'',ward:'',province:''}`; `rawAddress` trong snapshot cũng chỉ lưu sau lọc.

### B. Tên người sai nhãn trợ năng
Nhãn rác (`isJunkName`, không phân biệt hoa thường/dấu): `online status indicator`, `status indicator`, `active now`, `active`, `đang hoạt động`, `hoạt động X trước` (`active … ago`), `verified account`, `tài khoản đã xác minh`, `đã xác minh`, `profile picture`, `ảnh đại diện`, chuỗi chỉ gồm chữ số/ký hiệu, chuỗi rỗng. Có trong `core.js` (`isJunkName`) và bridge (`bbJunkName_`).
- `core.js` thêm `pickName(cands)`: nhận mảng chuỗi (aria-label, innerText, textContent …), tách theo `\n`, trả dòng đầu tiên (đã trim) không phải nhãn rác và dài 2–200; không có → `''`.
- `auto.js read()`: với mỗi thẻ bình luận lấy MỌI link hồ sơ trực tiếp (cùng `profileKey`), chọn tên bằng `C.pickName` trên (aria-label, innerText, textContent của từng link, theo thứ tự); link nào ra tên thật thì dùng link đó làm `profile_url`/tên. Không ra tên → bỏ hàng (không đưa nhãn rác lên).
- Bridge `bbDesktopPlan_`: người có tên `bbJunkName_` → bỏ qua, đếm `nameRejected` trong summary. Khi `import` gặp dòng cũ cùng `authorKey` mà tên hiện tại là nhãn rác và tên mới hợp lệ → cập nhật cột C (tên) (`cells[3]`), qua cùng cơ chế kiểm neo RAW + cột P hiện có.

### C. Ẩn danh dạng bí danh nhóm
`core.js isAnonymous` thêm regex `/^[A-Z][a-z]+(?:[A-Z][a-z]+)+\d{2,5}$/` (không dấu cách; áp trên tên đã trim) + danh sách `ANON` cũ. Xử lý như ẩn danh cũ: chỉ giữ khi bình luận có SĐT, tên ghi "Ẩn danh (<SĐT>)", không quét trang cá nhân. Bridge `bbAnonName_(s)` cùng quy tắc; trong `bbDesktopPlan_`: ẩn danh không SĐT → bỏ qua (đếm `anonSkipped`); có SĐT → tên `Ẩn danh (<SĐT đầu>)`.

### D. Dọn dữ liệu cũ (chạy tay trong Apps Script, bridge 0.5)
Mỗi hàm có bản `XemTruoc` (chỉ `console.log` JSON, không ghi) và bản chạy thật (`DocumentLock` 5 s, kiểm lại neo RAW (ghi chú cột C) + cột P ngay trước khi ghi, `try/catch` từng dòng, xoá dòng từ dưới lên). BỎ QUA và liệt kê "xử lý tay" mọi dòng đã sang MKT LEAD (cột S có giá trị) hoặc cột M = TRUE.
- `bonbonDonRacXemTruoc()` / `bonbonDonRac()`: xoá trống ô G (Tên Gara) nếu `bbGaraOk_` trả khác giá trị; xoá trống H, I, J (Địa chỉ, Phường, Tỉnh Thành) khi H có giá trị nhưng `bbAddrOk_(H)===''`, hoặc `rawAddress` trong snapshot không qua `bbAddrOk_` trong khi H/I/J còn có chữ. Không đụng cột D (Phản hồi) và không tự điền gì thêm; không đụng nhãn cột Y (chỉ báo `nhanYCanRaSoat` trong báo cáo khi nhãn bắt đầu "Gara –" mà G vừa bị xoá).
- `bonbonAnDanhXemTruoc()` / `bonbonAnDanhXoa()`: xoá dòng có tên ẩn danh (regex mới hoặc `ANON` cũ, kể cả "Ẩn danh" trơn) mà cột F không có SĐT. Tên dạng "Ẩn danh (09…)" luôn giữ.
- Dòng tên nhãn rác: `bonbonTenRacXemTruoc()` (chỉ đọc) liệt kê: (a) dòng tên rác có CÙNG authorKey với dòng khác có tên thật → `trungVoiDongTenThat`; (b) dòng tên rác không có bản tên thật → `canNhapLai` (lần import kế sẽ tự đổi tên); (c) authorKey thuộc `LOAI_TRU_SEEDING` → `thuocSeeding` (do `bonbonSeedingXoa` xử lý). Không xoá gì.

### E. `bonbonOrganicKiemTra()` chỉ đọc
Trả/ghi log JSON: `tongDong`, `anDanhKhongSDT`, `tenRac`, `garaNghiRac`, `diaChiNghiRac`, `daSangMKTLead` (bỏ qua khi dọn), kèm tối đa 20 ví dụ (`row`, giá trị) mỗi loại. Dùng trước/sau khi dọn.

## 2. Phiên bản
- `extension/manifest.json` → `0.8.0` (+ description nhắc lọc gara/địa chỉ); `content.js` dòng trạng thái "Tiện ích 0.8.0"; `background.js` `MIN_BRIDGE_VERSION='0.5'`, `importScripts('core.js','schedule.js')` không đổi nhưng các lệnh `executeScript` cho profile.js thành `['core.js','filters.js','profile.js']`.
- `../tools.js`: `MIN_EXT="0.8.0"`, chữ "0.7" trong hướng dẫn → "0.8".
- Bridge 0.5: `listPosts` trả `version:'0.5'`; snapshot `commentImport.version:'desktop-0.5'`; `bonbonDesktopCheck` `bridge:'desktop-0.5'`.
- Đồng bộ sang `planner/organic/` (extension/, bridge 0.5, DAC-TA-0.8.md, tests/, RELEASE.json nếu có), giữ bản 0.4.

## 3. Test thuần (`tests/filters.test.js`, `node tests/filters.test.js`)
Gồm ví dụ rác ở mục 1 → rỗng; "HP Car Care", "Bol Detailing", "Chăm sóc ôto Khang vũ", "Gara Minh Phát Auto" → giữ; địa chỉ; regex ẩn danh; nhãn tên rác; `pickName`; bridge nạp bằng `vm` và kiểm các hàm `bbGaraOk_`, `bbAddrOk_`, `bbJunkName_`, `bbAnonName_`, `bbDesktopGaraName_`.

## 4. Rủi ro
Không có cách thử lên Facebook/Sheet thật; DOM Facebook đổi có thể làm `isPage`/`pageName` sai (→ tên trống, an toàn). Nhãn cột Y cũ có thể còn ghi tên rác cho đến khi người dùng rà (có báo cáo).

## 5. Ghi chú thực hiện (13/12)
(Lần 1 làm bởi Claude; xem mục 6 cho lần vá sau QA.)
Hai lệnh `gem.sh` (vua cho extension, max cho bridge) treo >25 phút không ghi file nào; Claude dừng và tự làm theo đặc tả này. Test: `node tests/filters.test.js` (23 test) + `node tests/schedule.test.js` (34 test). Bản sao đồng bộ ở `planner/organic/`.

## 6. Vá sau QA 0.8 (lần 1) — quy tắc chốt
Áp dụng cho bridge 0.5 (`07_BonBon_Desktop_Bridge_0.5.gs`) và `extension/` tương ứng.
- **B1 địa chỉ = lọc ÂM TÍNH.** `bbAddrOk_` / `cleanAddress` chỉ chặn rác thật: `followers|người theo dõi|follow`, `AM|PM`, giờ `\d{1,2}:\d{2}`, `http(s):`, SĐT (cắt tại SĐT, còn SĐT sau cắt thì loại), `@ # ! ?`; sau cắt tại `· • | \n` và bỏ dấu cuối, độ dài 2–120. KHÔNG còn yêu cầu có chữ số hay từ hành chính; bảng ĐỊA CHỈ HÀNH CHÍNH quyết tỉnh/phường. "Hà Nội", "Cầu Giấy, Hà Nội", "Nguyễn Trãi, Hà Nội" phải qua và `bbAddrParse_` trả tỉnh/phường như 0.4. `rawAddress` trong snapshot cũng dùng đúng hàm này.
- **B2 dọn rác = khớp mẫu cụ thể.** Hàm `bbGaraJunk_(s)` / `bbAddrJunk_(s)` (khác `bbGaraOk_`/`bbAddrOk_`) trả true khi ô khớp một mẫu rác: SĐT, `followers`, giờ/`AM|PM`, URL, `? !`, mở đầu bằng cụm nghi vấn (`ai|cần|có ai|mọi người|cho em hỏi|cho hỏi|hỏi|rửa xe mà|tìm|nhờ|làm sao|muốn|xin`), độ dài >80; riêng gara thêm: chứa ` with `/` cùng với `, ngày `\d{1,2}/\d{1,2}`, >10 từ hoặc >60 ký tự. `bonbonDonRacXemTruoc/bonbonDonRac` chỉ xoá TỪNG ô G/H/I/J khớp mẫu của chính ô đó (không xoá I/J vì H nghi ngờ; bỏ nhánh `rawAddress`) và chỉ xử lý dòng có `snap.commentImport`; dòng không có commentImport bị bỏ qua hoàn toàn. Dòng cột S/M vẫn liệt kê xử lý tay.
- **N2** `bonbonAnDanhXoa`/`XemTruoc`: dòng có bất kỳ ô D, G, H, I, J, K hoặc Y (cột 25) khác rỗng → liệt kê xử lý tay, không xoá; chỉ xoá dòng có `commentImport`.
- **N3** Bí danh `^[A-Z][a-z]+(?:[A-Z][a-z]+)+\d{2,5}$` chỉ là ẩn danh khi link hồ sơ KHÔNG phải link vanity (`facebook.com/<tên>`; tức link `/groups/<id>/user/<id>`, `profile.php?id=`, `/people/…`) hoặc không có link. `isAnonymous(name, url)` trong core.js và `bbAnonName_(name, url)` trong bridge (url mới: `p.profile_url`; dòng cũ: `snap.commentImport.profileUrl`). Danh sách ẩn danh cũ ("Ẩn danh"…) không phụ thuộc link. BonBon2024, QuocNam2004, GaraMinhTuan88 + link vanity → không ẩn danh.
- **N4** Đổi tên dòng cũ (`cells[3]`) chỉ khi cột S rỗng; ngay trước khi ghi, đọc lại cột C và S: C phải bằng giá trị lúc lập kế hoạch (`nameBefore`), S rỗng, nếu không ném lỗi trước khi ghi bất kỳ ô nào.
- **N1** Từ khoá gara thêm: `ô tô|ôto|oto`, `motor`, `salon`, `bảo dưỡng`, `lốp`, `carcare`; `24/7` không bị coi là ngày; giới hạn 60 ký tự/10 từ; từ bắt đầu chặn chỉ là cụm nghi vấn rõ (danh sách ở B2), KHÔNG chặn "Anh <Tên>".
- **Nhỏ** `isJunkName`/`bbJunkName_` chỉ true khi rỗng hoặc khớp danh sách nhãn rác (không loại tên chữ không-Latin).
- **N5** Sau khi xoá dòng, sổ liên kết có thể báo `ORGANIC_MISSING` (chỉ với bản ghi đã có trong sổ). Runtime 8.6 không có hàm dọn sổ riêng: chạy `bonbonOrganicCanhBaoLienKet` để xem, `bonbonOrganicReconcile` để đối soát; không sửa sổ tay. Các hàm dọn chỉ xoá dòng chưa sang MKT LEAD nên thường không phát sinh cảnh báo.
