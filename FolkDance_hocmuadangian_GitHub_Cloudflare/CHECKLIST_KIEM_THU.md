# Kiểm thử FolkDance trước khi sử dụng link mới

Đánh dấu sau khi **thực sự thử trên https://hocmuadangian.pages.dev** (hoặc đường dẫn Cloudflare cấp).

- [ ] Truy cập từ Chrome máy tính; giao diện hồng và ảnh nền sân khấu không còn logo.
- [ ] Trang ghi tên **FolkDance**, không có chữ “AI” trong tên thương hiệu chính (tính năng AI vẫn được nhắc trong nội dung).
- [ ] Chuyển các mục: Luyện tập, Phân tích nhóm, Thư viện, Báo cáo.
- [ ] Thêm một **video mẫu từ máy** → video hiển thị trong thư viện sau tải lại trang ở **cùng trình duyệt**.
- [ ] Thêm một liên kết YouTube/Vimeo hợp lệ → phát được, ghi rõ chỉ phát không dùng làm mẫu chấm điểm.
- [ ] Bấm Bật camera → cho phép quyền → cơ thể hiện khung xương 33 điểm khi đứng đủ xa.
- [ ] Chọn video mẫu từ máy, luyện tập và kết thúc → báo cáo xuất hiện; thử xuất JSON/CSV nếu hiện nút.
- [ ] Thử bài múa video 30–45 giây, thời lượng dài hơn chỉ thử trên thiết bị đủ mạnh.
- [ ] Thử video nhóm **2 người** và xác minh cảnh báo ID/tracking nhóm là thử nghiệm.
- [ ] Mở từ điện thoại qua HTTPS; camera và layout không tràn màn hình.
- [ ] Chặn quyền camera: web có thông báo lỗi dễ hiểu và không làm treo trang.
- [ ] Tắt Internet: thông báo/giới hạn nạp mô hình MediaPipe từ CDN; không nhầm thành mất dữ liệu đã lưu.
- [ ] Thử trình duyệt khác: thư viện video không tự đồng bộ; đó là giới hạn hiện tại.
- [ ] So sánh các chức năng quan trọng với site cũ. Nếu thiếu gì **không chuyển link chính thức**.
- [ ] Kiểm tra quyền sử dụng ảnh/video và quyền riêng tư học sinh trước khi phổ biến trong trường.

**Kết quả kiểm tra tự động ở thời điểm đóng gói:** Các bài kiểm tra đơn vị `tests/scoring.test.mjs` đã đạt 7/7. Điều này **không** thay cho thử nghiệm camera và video trong trình duyệt thực tế.
