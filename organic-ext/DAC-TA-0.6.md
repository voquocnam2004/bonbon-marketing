# BonBon Organic 0.6 — đặc tả quét trang cá nhân và ghi Sheet (chốt 11/12/2026)

## Phạm vi quét
- Mỗi lượt "Chạy thu thập": sau khi lấy bình luận, xem tối đa **30 trang cá nhân**, cách nhau ngẫu nhiên 8–20 giây.
- Thứ tự ưu tiên: (1) người **đã có trong MKT LEAD_ORGANIC nhưng ô SĐT trống** (từ các lần trước); (2) người mới chưa có SĐT; (3) người mới có SĐT nhưng thiếu tên gara.
- Bỏ qua tài khoản ẩn danh (chỉ giữ khi bình luận có SĐT, tên ghi "Ẩn danh (<SĐT>)").
- Chỉ đọc chữ: phần Giới thiệu + 5 bài gần nhất (tự bấm "Xem thêm"). Không xem ảnh, không tương tác.

## Dữ liệu lấy ra
- SĐT: gộp số trong bình luận + số trên trang cá nhân, bỏ trùng.
- Tên gara: dòng chứa Gara/Garage/Rửa xe/Detailing/Car Wash/Spa xe/Sửa xe/Chăm sóc xe/Auto…; cắt phần mô tả sau " - ", "|", "chuyên…"; giữ nguyên chữ hoa/thường.
- Địa chỉ: chuỗi "Đ/c: …" hoặc dạng "<số> <đường> … phường/xã/quận/tỉnh …".
- Trang khóa: đánh dấu `locked`.

## Ghi vào tab MKT LEAD_ORGANIC (chỉ điền ô trống, không ghi đè)
| Cột | Quy tắc |
|---|---|
| SĐT | Mỗi số một dòng, viết liền không dấu cách, dạng 0xxxxxxxxx |
| Tên Gara | Tên đã cắt gọn |
| Địa Chỉ | Chỉ số nhà + đường (ngắn) |
| Phường | Chỉ điền khi khớp **duy nhất** một phường/xã mới trong tab `ĐỊA CHỈ HÀNH CHÍNH` (đổi từ địa chỉ cũ qua cột quận/huyện cũ nếu khớp duy nhất); không chắc → trống |
| Tỉnh Thành | Luôn điền khi xác định được, theo đúng cách viết đang dùng: "Thành phố Hà Nội", "Tp Hồ Chí Minh", "Tp Đà Nẵng", "Tp Hải Phòng", "Tp Cần Thơ", "Tỉnh <tên>" |
| Phản hồi | Có SĐT → **"Có"**. Không SĐT **và** không có tên gara/địa chỉ (gồm trang khóa) → **"Có - Không có data"**. Không SĐT nhưng có tên gara hoặc địa chỉ → **trống** |
| Zalo | **Để trống** (người dùng tự kiểm tra) |
| Status | Có SĐT → **"Done"** nếu ô Status đang trống. Không đổi Onboard/Decline/giá trị khác |

- Người đã có dòng cũ: **bổ sung vào đúng dòng cũ** (khớp theo mã người Facebook + Post), không tạo dòng mới.
- Không cảnh báo riêng cho dữ liệu lấy từ trang cá nhân.

## Phần cần sửa
- Extension: `profile.js` (cắt gọn tên gara), `background.js` (nhận danh sách người thiếu SĐT từ Sheet, gửi bổ sung cho dòng cũ).
- Apps Script bridge: hành động trả danh sách người thiếu SĐT theo Post; ghi các cột trên theo quy tắc, chuẩn hóa SĐT, tách địa chỉ và tra `ĐỊA CHỈ HÀNH CHÍNH`.
