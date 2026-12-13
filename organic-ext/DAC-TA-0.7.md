# BonBon Organic 0.7 — đặc tả (chốt 13/12/2026)

Phạm vi file: `extension/*` (manifest 0.7.0), `07_BonBon_Desktop_Bridge_0.4.gs` (giữ nguyên 0.3, KHÔNG sửa 0.3 và `02_*.gs`), `../app/tools.js`, `../app/app.js` chỉ khi bắt buộc. Kế thừa đặc tả 0.6 (DAC-TA-0.6.md) trừ chỗ đổi dưới đây.

## 1. Quyết định đã chốt
1. Có SĐT → Status "Done" (như bridge 0.3).
2. Lỗi `missingPhones` và lỗi quét từng trang cá nhân: chạy tiếp, ĐẾM lỗi và liệt kê tên người / bài lỗi trong summary + bảng app. Cấm `catch(e){}` rỗng.
3. Bridge `listPosts` trả `date` (cột A tab ORGANIC_POST, dạng `yyyy-MM-dd` theo múi giờ Sheet). Bài thiếu/sai ngày: bridge vẫn trả bài với `date:null` + `dateError` (nêu số dòng); tiện ích chế độ 30 ngày coi đó là LỖI của bài (ghi vào summary với số dòng), bỏ qua bài đó, chạy tiếp các bài khác. TUYỆT ĐỐI không còn nhánh "20 bài mới nhất".
4. Tab `LOAI_TRU_SEEDING` (A Tên, B Link Facebook, C Ghi chú; dòng 1 tiêu đề). Mã Facebook lấy từ B (text hiển thị HOẶC link rich-text) bằng `bbDesktopProfile_`. Bridge loại người có mã trong tab (như loại owner), `listPosts` trả thêm `excluded: [mã…]` (+ `excludedWarnings` cho dòng có tên nhưng link không đọc được). Tiện ích bỏ qua các mã này khi quét trang cá nhân và khi gửi. Tab chưa có → rỗng, không lỗi.
5. Xoá dòng seeding khỏi MKT LEAD_ORGANIC: hai hàm chạy tay `bonbonSeedingXemTruoc()` (chỉ console.log danh sách dòng sẽ xoá, không ghi gì) và `bonbonSeedingXoa()` (xoá thật). Chỉ xét dòng có `snap.commentImport.authorKey` thuộc danh sách seeding. Chỉ xoá dòng CHƯA sang MKT LEAD (cột S mainId trống) và cột M không phải TRUE; dòng khác chỉ liệt kê "cần xử lý tay". Xoá trong `LockService.getDocumentLock()`, ngay trước khi xoá kiểm lại neo RAW (`bb8KeyNote(note C,'RAW') === recordId`) và authorKey; xoá từ dưới lên; không tự chạy, không trigger.
6. Lượt đầu "Quét toàn bộ": mọi bài trong ORGANIC_POST, không trần trang cá nhân, nghỉ ngẫu nhiên 8–20 s giữa hai trang cá nhân, lưu tiến độ vào `chrome.storage.local` (khóa `bbFull`: `{runId, startedAt, order:[postId], done:[postId], rows:[...], summary:{...}}`) sau MỖI bài; đứt thì "Chạy tiếp" từ bài chưa xong; có "Bỏ tiến độ".
7. Lượt tự động: `chrome.alarms` (quyền `alarms`) đúng 9:00, 12:00, 15:00 thứ 2–6 giờ máy; không chạy cuối tuần; không chạy bù (alarm trễ quá 10 phút so với giờ hẹn → bỏ lượt, đặt lượt kế); qua 17:00 thì xong bài hiện tại rồi dừng. Phạm vi bài 30 ngày. Chỉ lấy comment mới: lưu theo bài `{count, keys:[author_key đã thấy], at}` trong `chrome.storage.local` khóa `bbSeen`; bài không đổi (count bằng và không có key mới) thì bỏ qua (không quét profile, không gửi); người đã có trong Sheet (action `knownAuthors`) không quét lại trang cá nhân, không gửi lại; KHÔNG gọi `missingPhones` ở lượt tự động. Công tắc bật/tắt lưu `bbAuto:{enabled}`; app hiện giờ lượt kế tiếp. Lượt tự động không chạy nếu đang có lượt khác (ghi lý do vào `lastAuto`).
   Nút "Chạy thu thập" thủ công (30 ngày) dùng cùng logic tăng dần như lượt tự động nhưng có gọi `missingPhones`; trần trang cá nhân 30/lượt chia đều giữa các bài (mục 3).
8. Sửa phụ: app `showJobs` cộng `phonesUpdated` và `rowsUpdated`; chia đều lượt quét giữa các bài ở chế độ có trần; chữ Phản hồi giữ đúng cái bridge 0.3 đang ghi: **"Có - Không có Data"** (chữ D hoa; `02_*.gs` không chứa cụm này, Sheet đang dùng theo bridge 0.3, nên giữ nguyên; DAC-TA-0.6 ghi "data" thường là bản ghi lỡ). Gói thành hằng `BBD_REPLY_NODATA_`. App kiểm phiên bản tối thiểu 0.7.0, đổi chữ "0.5" thành "0.7".

## 2. Hàm thuần mới — `extension/schedule.js` (UMD như core.js, `globalThis.BBOrganicSchedule`, `module.exports` khi có `module`; nạp bằng `importScripts` trong background.js)
- `isWorkday(date)` → bool (thứ 2–6 theo giờ máy).
- `nextSlot(now, hours=[9,12,15])` → `Date` giờ hẹn kế tiếp (> now), ngày làm việc, giây/ms = 0; từ chiều thứ 6 nhảy sang sáng thứ 2.
- `isSlotFresh(firedAt, slotTime, graceMs=600000)` → `0 <= firedAt-slotTime <= graceMs` (cho phép lệch nhỏ âm ≤ 60 s).
- `beforeCutoff(now, cutoffHour=17)` → bool (`giờ < 17`).
- `pickPosts(posts, days, now)` → `{posts:[…đủ ngày trong khoảng], errors:[{row,id,label,error}], note}`. `posts[i].date` là `yyyy-MM-dd` hoặc null; trong khoảng khi `date >= ngày(now) - days` (so theo ngày, giờ máy) và không ở tương lai quá 1 ngày. Giữ thứ tự đầu vào. Thiếu/sai ngày → vào `errors` (error nêu "Dòng <row>"), không vào posts.
- `pickAll(posts)` → toàn bộ bài, bỏ trùng id, giữ thứ tự dòng.
- `splitBudget(total, n)` → mảng n phần nguyên tổng = total chia đều nhất, phần dư dồn cho bài đầu; `total===null/undefined` → mảng n phần `Infinity`.
- `diffPost(prev, keys, count)` → `{newKeys:[…], unchanged:bool}`; `prev={count,keys}` hoặc null (→ mọi key là mới, unchanged=false). `unchanged` khi prev tồn tại, `prev.count===count` và `newKeys` rỗng.
- `filterPeople(people, {excluded, known})` (`excluded`, `known` là Set hoặc mảng mã `author_key`) → `{people, skippedExcluded, skippedKnown}`. Người trong `excluded` luôn bị loại. Người trong `known` bị loại, TRỪ khi `p.existing===true` (người thiếu SĐT lấy từ `missingPhones`).
- `fullPending(order, done)` → mã bài còn lại theo thứ tự `order`.
- `pushError(errors, kind, item, max=200)` → thêm `item` vào `errors[kind]` (tạo mảng nếu chưa có), tối đa `max` phần tử mỗi loại, đồng thời tăng `errors.counts[kind]` (đếm đủ kể cả khi vượt max).
- `hhmm(date)` không cần.

## 3. Bridge 0.4 (`07_BonBon_Desktop_Bridge_0.4.gs`, bản sao 0.3 + thay đổi)
- Mọi chuỗi phiên bản `0.3` → `0.4` (`listPosts.version`, `desktop-0.4`, `bonbonDesktopCheck`). Thêm `seedingCount` vào kết quả `bonbonDesktopCheck`.
- `bbDesktopSeeding_(ss)` → `{keys:Set, warnings:[…], rows:[{row,name,key}]}` đọc tab `LOAI_TRU_SEEDING` (tab thiếu → rỗng).
- `bbDesktopPosts_`: thêm `date` (+ `dateError`). Ngày cột A có thể là Date, serial số, hoặc chuỗi `dd/MM/yyyy[ HH:mm:ss]`.
- `listPosts` trả thêm `excluded`, `excludedWarnings`.
- Action mới `knownAuthors` `{postId}` → `{ok,keys:[authorKey…],count}` (mọi bản ghi có `commentImport.postId===postId`; tối đa 5000).
- `bbDesktopPlan_`: người có mã trong seeding bị loại như owner, đếm vào `seedingSkipped`; trả `seedingSkipped` trong summary preview/import. `bbDesktopMissing_` cũng bỏ seeding.
- `bonbonSeedingXemTruoc`, `bonbonSeedingXoa` theo mục 1.5. Báo qua `console.log(JSON.stringify(...))`: `{seedingKeys, matchedRows:[{row,name,authorKey,state}], willDelete:[…], skipped:[{row,reason}]}`.
- Giữ nguyên toàn bộ hàm khác (không refactor), giữ `bb82*`/`bb8*` từ runtime 8.6.

## 4. Tiện ích (`extension/`)
- `manifest.json` → `0.7.0`, thêm quyền `alarms`; mô tả cập nhật. `background.js` `importScripts('core.js','schedule.js')` (importScripts chạy ở đầu file).
- `bridge()` cho phép thêm action `knownAuthors`.
- `app-bridge.js`: cho phép thêm message `resume`, `discardFull`, `auto`, `status`.
- Giao thức page→ext: `hello`, `status`, `run {mode:'recent'|'full', days}`, `resume`, `discardFull`, `auto {enabled}`, `stop`, `ping`, `jobs`, `options`. ext→page: `hello`/`state` = `{version,busy,configured,auto:{enabled,next(ms|null),lastAuto},full:{exists,total,done,startedAt}|null,last:{summary,rows,note,mode}|null}`; cộng `plan`, `progress`, `post`, `done`, `error` như cũ. Mọi thay đổi trạng thái (bật/tắt auto, xong lượt, đổi tiến độ full) phát lại `state` cho port đang mở.
- Chế độ `recent` (thủ công và auto): `pickPosts(posts,30,now)`; lỗi ngày → summary.errors.posts. Mỗi bài: thu bình luận → bỏ seeding → `knownAuthors` (lượt tự động bắt buộc; thủ công cũng dùng) → `diffPost` với `bbSeen` (bài không đổi: ghi `row.skipped='Không có bình luận mới'` rồi sang bài kế) → `filterPeople` → quét profile theo ngân sách `splitBudget(30, số bài)` (phần dư của bài này không dùng chuyển sang bài sau) → gửi → cập nhật `bbSeen` CHỈ sau khi gửi thành công.
- Chế độ `full`: `pickAll`, không trần (budget=Infinity), lưu `bbFull` sau mỗi bài; `missingPhones` có gọi; `knownAuthors` + `filterPeople` + seeding như trên; kết thúc thì xóa `bbFull` và cập nhật `bbSeen` cho mọi bài đã xong.
- Auto: alarm `bb-auto` một lần, `when = nextSlot(now).getTime()`; khi nổ → kiểm `isSlotFresh` (lưu `bbAutoSlot` lúc đặt) rồi mới chạy, luôn đặt lại alarm kế tiếp; `onInstalled`/`onStartup` đặt lại alarm nếu `enabled`; bỏ alarm khi tắt. Trước mỗi bài kiểm `beforeCutoff`; hết giờ thì dừng với `summary.stoppedReason='Qua 17:00'`.
- Lỗi: `enrichPeople` và `missingPhones` không còn `catch` rỗng; dùng `pushError` với `{post, name|—, profile_url, error}`; summary có `errors{posts,profiles,missingPhones,counts}`; `row.profileErrors` (tên người lỗi, tối đa 10) hiện ở bảng.
- `options.html/js`: không đổi trừ khi cần.

## 5. App (`planner/app/tools.js`)
- Hằng `MIN_EXT="0.7.0"`; so sánh phiên bản theo từng số; bản cũ → pill vàng "Tiện ích <v> cũ, cần 0.7.0 trở lên" và khóa nút chạy. Sửa mọi chữ "0.5" → "0.7".
- `showJobs` cộng `added`, `phonesUpdated`, `rowsUpdated`.
- Nút: "Quét toàn bộ" (xác nhận; khi có `full.exists` đổi thành "Chạy tiếp (x/y bài)" + "Bỏ tiến độ"), "Chạy thu thập (30 ngày, chỉ bình luận mới)", "Dừng", "Kiểm tra kết quả nhập". Công tắc "Tự động chạy 9:00 / 12:00 / 15:00, thứ 2–6" + dòng "Lượt kế tiếp: <ngày giờ>" (hoặc "Đang tắt"), và dòng lượt tự động gần nhất (`lastAuto`: giờ, kết quả hay lý do bỏ).
- Bảng kết quả: thêm cột "Lỗi" liệt kê tên người/bài lỗi (esc kỹ); `doneText` nêu số lỗi trang cá nhân / missingPhones / bài; dòng bỏ qua "Không có bình luận mới". Hiện `last` do tiện ích gửi (kể cả lượt tự động) nếu mới hơn bản lưu localStorage.
- Mô tả cập nhật cho đúng 0.7 (không còn câu "tối đa 30 trang cá nhân mỗi lượt" cho chế độ toàn bộ).

## 6. Tiêu chí chấp nhận
A. `node --check` pass mọi `.js` (kể cả `schedule.js`, tools.js); bridge `.gs` qua `node --check` bằng bản sao đổi đuôi `.js`.
B. `node planner/organic/tests/schedule.test.js` pass (Claude viết; hàm thuần đúng chữ ký mục 2: thứ 6 15:01 → thứ 2 9:00; thứ 2 08:00 → 9:00; 12:00 đúng giờ → 15:00; chủ nhật → thứ 2 9:00; pickPosts không có nhánh 20 bài; filterPeople giữ `existing` nhưng loại seeding; splitBudget(30,7) tổng 30; diffPost; pushError giới hạn nhưng đếm đủ).
C. Không còn `catch(e){}` / `catch{}` rỗng trong `background.js`, `profile.js` ngoài các chỗ cố ý ghi chú lý do.
D. Không có chuỗi `Không có data` thường; không còn "0.5" trong tools.js; `slice(-20)` không còn.
E. Bridge 0.4: `bonbonSeedingXoa` có `getDocumentLock`, kiểm `bb8KeyNote`, xoá từ dưới lên, không trigger/ScriptApp; `bonbonSeedingXemTruoc` không có `deleteRow`.
F. manifest `version:"0.7.0"`, có `alarms`; `importScripts` có `schedule.js`.
G. Không đổi file ngoài danh sách phạm vi; không commit/deploy; không chạm `planner/secrets`; không chạy trên Facebook hoặc Sheet thật.

## 7. Giới hạn đã biết / rủi ro
- Alarm MV3 chỉ nổ khi Chrome đang mở; Chrome đóng suốt 9–17h thì lượt đó bỏ (đúng quyết định "không chạy bù").
- Tiến độ "Quét toàn bộ" lưu theo bài, đứt giữa bài thì bài đó làm lại từ đầu (Sheet tự bỏ người đã có, `knownAuthors` tránh quét lại profile đã gửi).
- Bridge triển khai mới phải "Triển khai lại → Phiên bản mới" và chạy `bonbonDesktopCheck`; xoá seeding chạy tay sau khi xem trước.
- Cấm logic "bài không đổi" dựa vào số bình luận hiển thị của Facebook (không ổn định); dùng số bình luận tiện ích đọc được + tập author_key.

## 8. Sửa lần 1 sau QA (13/12) — N1..N12 (bỏ N8)
Hàm thuần thêm vào `schedule.js` (Claude viết test trước theo chữ ký này, đừng đổi tên/kiểu):
- `doneKeys(people)` → mảng `author_key` của người có `scanned===true` hoặc `phones.length>0` (loại trùng).
- `mergeSeen(prev, keys, count, at=Date.now())` → `{count, keys: hợp(prev.keys, keys) không trùng, at}`; prev null → chỉ keys mới. (N6)
- `fullFinished(order, done)` → true khi `fullPending(order,done)` rỗng. (N1)
- `dropFailedRecord(rows, summary, postId)` → trả mảng rows mới đã bỏ dòng `id===postId && ok===false`; nếu có bỏ: `summary.failed--` (không âm), xoá khỏi `summary.errors.posts` các phần tử `id===postId` và trừ `summary.errors.counts.posts` đúng số đã xoá (không âm). (N1)
Bridge 0.4 (`07_BonBon_Desktop_Bridge_0.4.gs`):
- N7: `bonbonSeedingXoa` bọc từng dòng trong try/catch (lỗi → `skipped` với lý do); `console.log` báo cáo đặt trong `finally` (kể cả khi lỗi giữa chừng); không nuốt lỗi khoá.
- N9+N4: `knownAuthors {postId}` trả `{ok, keys, pending, scannedAnywhere, count}`: `keys` = authorKey của bản ghi thuộc Post này có `profileScanned===true` hoặc SĐT (cột F) không trống; `pending` = authorKey của Post này KHÔNG scanned và không SĐT; `scannedAnywhere` = authorKey trên TOÀN Sheet (mọi Post) có scanned hoặc SĐT (tối đa 20000). Người ở Post khác nhưng chưa có ở Post này vẫn được import như thường (bridge không đổi chuyện này).
Tiện ích `background.js`:
- N1: chỉ xóa `bbFull` khi `S.fullFinished(order,done)` (nếu có bài lỗi chưa xong → giữ `bbFull`, summary ghi `stoppedReason`/note "còn N bài lỗi, bấm Chạy tiếp để thử lại"); khi thử lại bài trong `resume` gọi `dropFailedRecord` trước khi xử lý bài.
- N2: đầu `executeRun` sau `listPosts`: nếu `list.version` thiếu hoặc so số < 0.4 → `throw Error('Cần triển khai Bridge 0.4 (Apps Script) trước.')`.
- N3: khi `run.active`: `setInterval(()=>chrome.runtime.getPlatformInfo(),20000)` giữ worker, hủy ở `finally`; ghi `bbRunning:{windowId,startedAt,trigger,mode}` khi mở cửa sổ, xóa ở `finally`; khi worker khởi động (`onStartup`/`onInstalled` và đầu file sau `ready`) nếu còn `bbRunning` mà `run.active` false → `chrome.windows.remove` cửa sổ cũ (bắt lỗi, ghi console.warn), xoá marker, ghi `bbLastAuto` {ok:false, reason:'Lượt trước bị ngắt (Chrome/tiện ích khởi động lại).'} và `bbFull` giữ nguyên.
- N4: `bbSeen[postId].keys = mergeSeen(prev, doneKeys(toProcess+đã biết), count).keys` — chỉ người đã quét hoặc có SĐT. Người trong `knownResp.pending` được đánh `existing=true` (để bị quét lại khi còn ngân sách và không bị `filterPeople` loại). Người trong `scannedAnywhere` mà không ở `keys` và không ở `pending`: vẫn gửi nhưng đánh `noScan=true` để `enrichPeople` bỏ qua (không quét lại trang cá nhân). `known` cho `filterPeople` = `keys`.
- N5: `run {mode:'full'}` (không resume) từ chối `throw Error('Còn tiến độ Quét toàn bộ dở; bấm Chạy tiếp hoặc Bỏ tiến độ trước.')` nếu `bbFull` tồn tại.
- N10: `ensureAutoAlarm`, nhánh quá hạn không chạy bù: trước khi `scheduleNextAuto` ghi `bbLastAuto {at, slotAt:bbAutoSlot, ok:false, skipped:true, reason:'Bỏ lượt: Chrome không mở đúng giờ hẹn (không chạy bù).'}` (chỉ khi bbAutoSlot < now - grace).
- N11: cửa sổ thu thập `chrome.windows.create({url:'about:blank', focused: trigger!=='auto', state:'normal', width:1200,height:900})`; không dùng minimized.
App `tools.js`: N12 — khi nhận `error` không đặt `running=false`; `send({type:'status'})` để đồng bộ `busy` từ tiện ích rồi hiển thị lỗi.

## 9. Sửa lần 2 (cuối) sau QA vòng 2 — M1..M8
Hàm thuần thêm vào `schedule.js` (chữ ký cố định, Claude đã viết test):
- `isAnon(name)` → bool: tên bắt đầu `Ẩn danh` (không phân biệt hoa thường).
- `bumpFails(fails, key)` → trả object mới `fails` với `fails[key]` +1 (fails null → {}).
- `applyKnown(people, {keys, pending, scannedAnywhere, seenKeys})` → mảng người MỚI (không sửa đối tượng gốc). Thứ tự kiểm cho từng người theo `author_key` (các tham số là Set hoặc mảng, thiếu = rỗng):
  1. `keys.has(k)` → giữ nguyên (filterPeople sẽ loại).
  2. `scannedAnywhere.has(k)` → `noScan=true, scanned=true` (KIỂM TRƯỚC pending; M2). Không đặt `existing`.
  3. `pending.has(k) && !seenKeys.has(k)` → `existing=true` (M1: pending mà đã có trong bbSeen thì bỏ, tránh quét lại mãi).
- `finishedKeys(people, {fails, failLimit=2})` → mảng key (không trùng) đủ điều kiện đưa vào `bbSeen`: `scanned===true` hoặc `phones.length>0` hoặc `noScan` hoặc `locked===true` hoặc `isAnon(name)` hoặc `fails[key] >= failLimit`.
Bridge 0.4:
- M1: trong `bbDesktopPlan_` nhánh cập nhật dòng đã có: nếu `p.scanned||p.locked` và `snap.commentImport.profileScanned!==true` (hoặc `locked` chưa true) → clone snapshot dòng, đặt `commentImport.profileScanned=true` (và `locked=true` nếu p.locked), ghi lại cột X (24) bằng `bb8Json(snap)` qua `cells[24]`; vòng ghi `updates` đã xử lý theo cột, kiểm cột 24 như các cột khác; `before` giữ D..K; dòng chỉ cần đổi snapshot vẫn tính vào `updates`/`rowsUpdated` (nhưng KHÔNG tính vào `phoneUpdates`). Không đổi cột khác. Không ghi đè dòng `r.v[12]===true` hoặc dòng có công thức (giữ như hiện tại).
- M6: `knownAuthors` nhận `skipAnywhere:true` thì không trả `scannedAnywhere` (trả `[]`). `bridge()` của tiện ích cho phép thêm khóa `skipAnywhere`.
Tiện ích `background.js`:
- M1/M2: dùng `S.applyKnown`; `seenKeys = new Set(seenMap[post.id]?.keys)`; `fails` lưu `chrome.storage.local.bbFails` (`{[author_key]:số lần}`): mỗi lần `recordProfileError` gọi `bumpFails` và lưu; `finishedKeys` dùng `S.finishedKeys(toProcess,{fails})` để ghi `bbSeen` (kể cả người ẩn danh/khóa trang/lỗi ≥2 lần). Người `noScan` gửi với `scanned:true` (sendPeople đã gửi `scanned` từ p.scanned nên bridge ghi `profileScanned`); `sendable` phải gồm cả `noScan`/scanned.
- M3: ghi `chrome.storage.session.set({bbSessionAlive:true})` cùng lúc ghi `bbRunning`. `recoverInterruptedRun`: đọc `bbRunning`; nếu không có hoặc `run.active` → thoát. Nếu `storage.session.bbSessionAlive` còn (cùng phiên Chrome, chỉ worker khởi động lại): `chrome.windows.get(id,{populate:true})`, chỉ `windows.remove` khi cửa sổ có đúng 1 tab và URL tab là `about:blank` hoặc host facebook.com; ngược lại không đóng. Nếu không còn cờ session (Chrome khởi động lại): KHÔNG gọi `windows.remove`; chỉ xoá marker và ghi lý do. Trước khi xoá marker đọc lại `bbRunning` và so `startedAt` với bản đã đọc (khác → không xoá).
- M4: chỉ ghi `bbLastAuto` khi `bbRunning.trigger==='auto'`.
- M5: `onAlarm` dùng `alarm.scheduledTime` làm `slotTime` (bỏ `bbAutoSlot||`); `ensureAutoAlarm`: nếu `bbAutoSlot` còn trong hạn (`bbAutoSlot > now - 10 phút`) thì KHÔNG chọn slot mới: nếu thiếu alarm thì `chrome.alarms.create` lại với `when: bbAutoSlot`; chỉ khi quá hạn mới ghi `bbLastAuto` (đã có, N10) và `scheduleNextAuto`.
- M6: gọi `knownAuthors` lần đầu trong lượt với `skipAnywhere:false`, lưu `scannedAnywhere` vào Set `runScanned` cấp lượt; các bài sau gọi `skipAnywhere:true`, dùng `runScanned`; sau khi gửi xong bài, thêm các key `scanned`/có SĐT của bài vào `runScanned`.
- M7: đưa `await pushState()` đầu `executeRun` vào bên trong `try` (finally luôn nhả `run.active`/power/interval).
App `tools.js` M8: khi nhận `error` đặt cờ `errorSticky=true`; khi cờ bật, `progress`/`state`/`done` không ghi đè `statusText` (vẫn cập nhật các phần khác); xoá cờ khi người dùng bấm bất kỳ nút nào (chạy, tiếp, dừng, bỏ tiến độ, bật/tắt tự động, kiểm tra kết quả).

## 10. Sửa lần 3 — L1..L4
- L1 (bridge): trong vòng ghi `plan.updates`, trước khi đưa `updateCells` của dòng có `u.cells[24]`, kiểm `raw.getRange(u.row,16).getValue()===u.id` (cột P); lệch → `throw Error('Thứ tự dòng Organic vừa thay đổi; đối soát lại trước khi bổ sung.')`. (Áp dụng cho mọi dòng update, đặt cạnh kiểm neo RAW hiện có.)
- L2: người `noScan` gửi cờ riêng `skipped_scan:true`, KHÔNG đặt `scanned`. `applyKnown` (schedule.js) đặt `noScan=true, skipped_scan=true` (bỏ `scanned=true`). `sendPeople` gửi `skipped_scan:!!p.noScan` và `scanned:!!p.scanned`. Bridge: `skipped_scan` nếu có phải là boolean (sai kiểu → throw 'Cờ skipped_scan chưa hợp lệ.'); `p.skippedScan` vào `incoming`; hàng mới: `profileScanned = p.scanned||p.skippedScan`; hàng cũ (M1 snapshot) ghi `profileScanned=true` khi `p.scanned||p.locked||p.skippedScan`; phản hồi "Có - Không có Data" CHỈ tính theo `scanned` thật (không theo skippedScan). Phải chuyển `skipped_scan` qua cả hàng đợi (`item` trong `bbDesktopWeb_`).
- L3: `bbFails` đổi thành `{[key]:{n,at}}`. Hàm thuần (schedule.js): `bumpFails(fails,key,now=Date.now())` → object mới, `n`+1 (giá trị cũ dạng số coi là n), `at=now`; `clearFail(fails,key)` → object mới bỏ key; `pruneFails(fails,now=Date.now(),maxAgeMs=7*86400000)` → object mới bỏ mục có `at` cũ hơn maxAgeMs (mục dạng số cũ hoặc thiếu `at` → bỏ); `failCount(entry)` → số (số hoặc `.n` hoặc 0). `finishedKeys` dùng `failCount`. background: quét profile thành công (`x.ok`) → `clearFail`; nạp `bbFails` thì `pruneFails` rồi lưu.
- L4: `ensureAutoAlarm`: khi KHÔNG có alarm và `bbAutoSlot < now` (đã qua giờ hẹn) → KHÔNG tạo lại alarm quá khứ: nếu quá hạn 10 phút thì ghi lastAuto bỏ lượt và `scheduleNextAuto` (như N10); nếu trong hạn thì chỉ trả null để `onAlarm` lo. Chỉ tạo lại với `when:bbAutoSlot` khi `bbAutoSlot >= now`.
