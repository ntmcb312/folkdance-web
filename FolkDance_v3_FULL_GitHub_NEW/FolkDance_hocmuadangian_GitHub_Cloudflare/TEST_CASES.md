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

## Tin tức & hoạt động

[ ] Người xem (chưa nhập mật khẩu) đọc được danh sách, bài và ảnh; KHÔNG thấy khung "Đăng bài".
[ ] Sau khi xác minh "Quyền giáo viên": đăng được bài có ảnh trên máy tính và điện thoại.
[ ] Giáo viên sửa/xóa được bài; ảnh cũ bị xóa khỏi R2 khi đổi ảnh hoặc xóa bài.
[ ] Khóa quyền giáo viên thì khung đăng bài và nút Sửa/Xóa biến mất.
[ ] `POST /api/news` không có mật khẩu → 401; từ website khác → 403.
[ ] Nội dung có `<script>` hoặc thẻ HTML hiển thị như chữ thường, không chạy.
[ ] Trên điện thoại không bị tràn ngang.
[ ] Đăng bài kèm 1 video MP4/WebM (> 8 MB để tải nhiều phần) và 1 liên kết YouTube: người xem phát được video và thấy khung YouTube.
[ ] Video đính kèm lớn hơn 300 MB bị từ chối ngay khi chọn tệp.
[ ] Dán liên kết không phải YouTube/Vimeo hoặc thêm quá 4 video thì bị từ chối.
[ ] Sửa bài, bỏ video đã tải lên: tệp biến mất khỏi R2; xóa bài cũng xóa mọi video kèm theo.
[ ] Video tua được (kéo thanh thời gian) và chạy trên điện thoại.

## So sánh nhóm với video mẫu

[ ] Video mẫu 1 người, nhóm 3–4 học sinh: chọn "Số người trong video mẫu = 1"; báo cáo có điểm và dòng "So sánh với mẫu: Theo một người mẫu".
[ ] Video mẫu 2–3 người, học sinh đều theo một người: chọn "Cả nhóm theo một người mẫu dẫn" + đúng vị trí người dẫn; xem lại khung xương để chắc AI bám đúng người dẫn.
[ ] Chọn "Theo đội hình" khi mẫu ít người hơn học sinh thì bị chặn kèm hướng dẫn.
[ ] Học sinh tập soi gương: bật "Đối xứng gương" thì điểm không bị trừ vì đổi tay trái/phải.
[ ] Phông nền có hình người: với "Số người trong video mẫu = 1", AI không bắt thêm hình người trên phông.

## Biểu đồ điểm & so khớp nhịp (DTW)

[ ] Báo cáo nhóm có ô "Độ khớp nhịp", dòng "Lệch nhịp trung bình" và "Chính xác nếu không bù nhịp".
[ ] Biểu đồ điểm hiện đúng; rê chuột thấy giây · điểm · độ lệch; bấm vào biểu đồ thì video học sinh và video mẫu tua tới đúng chỗ.
[ ] Cho học sinh cố ý múa chậm hơn mẫu khoảng 1 giây: độ chính xác vẫn cao, độ khớp nhịp giảm, có cảnh báo "Chậm nhịp so với mẫu".
[ ] Mở báo cáo cũ đã lưu trước khi có tính năng này: vẫn hiện biểu đồ, không lỗi.
[ ] Biểu đồ đọc rõ trên điện thoại, không tràn ngang.

## Luyện tập camera nhóm

[ ] Chọn "Số người trước camera = 3", đứng đủ xa: camera vẽ 3 khung xương, mỗi người có nhãn "1 · điểm", "2 · điểm", "3 · điểm" đọc xuôi (không bị ngược chữ).
[ ] Điểm trực tiếp hiện dạng "82/100 · 3/3 người"; khi thiếu người có nhắc "Camera đang thấy 2/3 người".
[ ] Video mẫu nhiều người: chọn đúng người mẫu dẫn thì điểm cao; chọn sai thì điểm thấp rõ.
[ ] Có người ngoài đi ngang khung hình: AI vẫn giữ những người đang tập; báo cáo có lời khuyên "Camera thấy nhiều người hơn số đã chọn".
[ ] Kết thúc: báo cáo "Luyện tập camera nhóm N người", có độ đồng đều, độ khớp nhịp, biểu đồ, xem lại được video đã ghi.
[ ] 1 người: báo cáo "Luyện tập camera", không ghi "Cả nhóm".
[ ] Đo tốc độ trên máy tính và điện thoại thật với 3–4 người (không bị đơ).
[ ] Bài chỉ có video (không có ảnh minh họa): danh sách tin hiện ảnh nền lấy từ video kèm nút ▶; bài YouTube hiện ảnh thu nhỏ YouTube.
[ ] Bài cũ chưa có ảnh bìa: giáo viên bấm Sửa → Lưu thì có ảnh bìa.
[ ] Báo cáo nhóm có dòng "Khung không chấm được" tách theo lý do; tổng khớp với số khung.
[ ] Video dài > 60 giây: số mã người (T1, T2…) không tăng liên tục khi các bạn đứng yên vị trí.

## Nhận xét AI

[ ] Báo cáo có điểm: vòng điểm đúng màu/biểu tượng xếp loại, công thức tính điểm, nhận xét từng chỉ số, hướng dẫn cải thiện và thang điểm (mức hiện tại được tô viền).
[ ] Báo cáo nhóm dùng "nhóm của bạn / cả nhóm"; báo cáo 1 người dùng "bạn" và không có độ đồng đều.
[ ] Báo cáo chưa đủ dữ liệu: không xếp loại, nêu số khung theo từng lý do và cách quay lại video.
