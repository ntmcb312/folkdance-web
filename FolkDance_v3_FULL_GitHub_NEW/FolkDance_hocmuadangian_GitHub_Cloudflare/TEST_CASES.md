# FolkDance 3.0 — Checklist nghiệm thu

[ ] Giao diện không còn các dòng ONLINE DEMO, TRẢI NGHIỆM AI, HỌC LIỆU, PHẢN HỒI AI, CHẾ ĐỘ THỬ NGHIỆM.
[ ] Sidebar gồm 5 mục, Hướng dẫn sử dụng ngay dưới Báo cáo kết quả.
[ ] Không có thanh kéo ngưỡng; tự động dùng 70/100.
[ ] API `/api/videos` đọc video múa mẫu R2 đang lưu.
[ ] Giáo viên nhập mật khẩu và đăng/xóa video mẫu; người xem thông thường không thể xóa.
[ ] Video mẫu phát được, có thể dùng làm mẫu để phân tích pose.
[ ] Camera HTTPS bật/tắt được và không tự động tải dữ liệu khi chưa chọn Lưu.
[ ] Phân tích video nhóm, số người dự kiến 1–4, kết quả không gắn mã học sinh.
[ ] Chạy video có người bị che: AI ghi nhận thiếu dữ liệu, không tự trừ điểm 0.
[ ] Chạy video có người giao nhau: AI cảnh báo nguy cơ nhầm thứ tự, không xác nhận đổi ID.
[ ] Phát lại video phân tích và thấy màu xanh/vàng/cam/đỏ theo từng phần cơ thể.
[ ] Khung không đủ dữ liệu hiển thị xám.
[ ] Bấm mốc lỗi để tua video; đồng bộ mốc với video mẫu.
[ ] Có lời khuyên AI theo lỗi tư thế quan sát được; không đưa ra khẳng định ở đoạn thiếu tracking.
[ ] Lưu video và báo cáo vào R2 bằng quyền giáo viên với xác nhận sử dụng.
[ ] Thử tải lại lịch sử trên máy khác: xem được báo cáo và video sau xác minh.
[ ] Truy cập `/api/sessions` hoặc `/api/sessions/video/<id>` không có mật khẩu thì bị từ chối.
[ ] Xóa báo cáo đồng thời xóa được video tương ứng.
[ ] Xuất CSV/JSON và Print to PDF.
[ ] Kiểm tra giao diện trên máy tính/điện thoại bằng trình duyệt thực.
