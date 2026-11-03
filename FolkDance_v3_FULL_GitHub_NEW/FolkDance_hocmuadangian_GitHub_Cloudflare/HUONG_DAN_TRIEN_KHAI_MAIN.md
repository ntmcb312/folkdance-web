# Hướng dẫn thay FolkDance cũ bằng bản 3.0 trên nhánh main

## 0. KHÔNG xóa những mục sau

- Không xóa GitHub repository `ntmcb312/folkdance-web`.
- Không xóa Cloudflare Pages project đang kết nối repository.
- **Không xóa bucket R2 `folkdance-video-mau`** vì có thể làm mất các video đã đăng.
- Không xóa hoặc đăng công khai Secret `FOLKDANCE_ADMIN_PASSWORD`.

Chỉ cần thay thế **các tệp ứng dụng trong thư mục root mà Cloudflare đang xây dựng**. Bạn yêu cầu không tạo nhánh mới, nên các bước dưới đây sử dụng `main`.

## 1. Sao lưu trước khi thay thế

1. Mở GitHub `https://github.com/ntmcb312/folkdance-web`.
2. Đảm bảo đang ở nhánh **main**. Nhấn **Code → Download ZIP** để giữ bản cũ.
3. Mở Cloudflare Dashboard → Workers & Pages → dự án FolkDance, ghi lại tên dự án, Root directory, Build output directory và trạng thái R2 Binding.
4. Nếu R2 đã có video quan trọng, giữ nguyên bucket; cân nhắc sao lưu video trên máy.

## 2. Thay nội dung thư mục project bằng GitHub Desktop (đề xuất)

1. Cài/đăng nhập GitHub Desktop, chọn **File → Clone repository** và chọn `ntmcb312/folkdance-web`.
2. Chọn nhánh **main**.
3. Nhấn **Repository → Show in Explorer** để mở bản GitHub trên máy.
4. Mở thư mục **`FolkDance_hocmuadangian_GitHub_Cloudflare`** (thư mục đã được cấu hình làm Root directory trong Cloudflare).
5. **Chỉ dọn file bên trong thư mục này**, không xóa thư mục `.git` ở gốc repository và không xóa các file thuộc dự án khác.
6. Giải nén gói FolkDance 3.0. Sao chép nội dung `FolkDance_hocmuadangian_GitHub_Cloudflare/` từ gói ZIP vào thư mục cùng tên vừa dọn.
7. Xác nhận ngay trong thư mục này có `public`, `functions`, `src`, `tests`, `wrangler.toml`, `package.json`. **`functions` phải nằm cạnh `public`**, không bên trong nó.
8. Quay lại GitHub Desktop → điền Summary: `FolkDance 3.0 — bản hợp nhất` → **Commit to main** → **Push origin**.

Nếu không dùng GitHub Desktop, có thể tải file qua GitHub web, nhưng tính năng Upload files **không tự xóa file cũ** và không giải nén ZIP, nên không phải cách tốt nhất để thay toàn bộ ứng dụng.

## 3. Kiểm tra Cloudflare Pages

Theo cấu hình dự án hiện tại:

- Root directory = `FolkDance_hocmuadangian_GitHub_Cloudflare`
- Build command = `exit 0`
- Build output directory = `public`
- Production branch = `main`
- R2 binding = `VIDEO_BUCKET` → bucket `folkdance-video-mau`

File `wrangler.toml` đi kèm cấu hình tương ứng. **Nếu tên dự án Cloudflare trong Dashboard không phải `folkdance-web`, sửa dòng `name = ...` khớp dự án thật trước khi push**.

Vào Cloudflare > Deployments kiểm tra trạng thái Production = Success; dùng đường link Production **thực tế ở Dashboard**, không tự suy đoán địa chỉ `.pages.dev`.

## 4. Các bước chạy thử (trên website vừa triển khai)

1. Mở `/api/videos`. Phải nhận JSON `{"videos":[]}` hoặc danh sách video đã có.
2. Mở `/api/sessions` không có mật khẩu. Phải nhận HTTP 401 — đây là đúng vì lịch sử học sinh phải riêng tư.
3. Trên website, mở **Quyền giáo viên**, nhập mật khẩu và chọn **Xác minh quyền**.
4. Vào **Thư viện bài múa**, tải 1 MP4/WebM dưới 50 MB và bấm **Làm mới thư viện**.
5. Vào **Phân tích nhóm**, chọn video mẫu, chọn video học sinh và điền tên nhóm; thử một video ngắn 20–30 giây.
6. Vào **Báo cáo kết quả**, phát lại khung xương xanh–đỏ, bấm các mốc cảnh báo và xem lời khuyên AI.
7. Tích xác nhận quyền sử dụng video, nhấn **Lưu buổi tập online**.
8. Chuyển sang **Lịch sử phân tích online**, chọn **Tải lại**. Mở lại báo cáo và video vừa lưu; thử trên một máy khác với quyền giáo viên.
9. Xóa thử một báo cáo không quan trọng, sau đó kiểm tra bucket R2.

R2 sẽ xuất hiện các prefix `samples/`, `sessions/videos/`, `sessions/reports/`. Nếu upload thất bại, kiểm tra Pages Secret + R2 binding và mục Logs trong Cloudflare.

## 5. Lưu ý về bảo mật và video học sinh

- Bucket R2 có chứa ảnh/video học sinh nên **tuyệt đối không bật URL công khai trực tiếp cho cả bucket**.
- Chỉ giáo viên được cấp mật khẩu mới có thể lưu/đọc/xóa video học sinh.
- Không tự động tải video camera lên server: giáo viên xác nhận riêng mỗi lần lưu.
- Chưa tích hợp hệ thống tài khoản theo lớp hoặc phân quyền người dùng riêng lẻ. Nếu mở rộng quy mô, nên bổ sung cơ chế đăng nhập và quyền truy cập mạnh hơn trước khi phát cho nhiều trường.
- Đối với trẻ em, cần sự cho phép hợp lệ từ nhà trường/phụ huynh/người có trách nhiệm trước khi lưu video.

## 6. Xử lý nhanh lỗi

- `/api/videos` 404 → thiếu `functions` hoặc Functions không được build đúng thư mục.
- `/api/videos` lỗi 503 → thiếu binding `VIDEO_BUCKET`.
- Quyền giáo viên báo 503 → thiếu `FOLKDANCE_ADMIN_PASSWORD` hoặc mật khẩu dưới 12 ký tự.
- API video mẫu hoạt động nhưng AI không chạy → kiểm tra Internet tới CDN MediaPipe, mở website qua HTTPS.
- Khung xương xám → mẫu chưa phù hợp, AI thiếu khớp hoặc video bị che khuất, không tự động kết luận học sinh múa sai.
- Video quá 50 MB → cần nén trước khi lưu R2.
