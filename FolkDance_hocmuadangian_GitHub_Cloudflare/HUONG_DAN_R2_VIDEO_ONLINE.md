# FOLKDANCE — HƯỚNG DẪN THƯ VIỆN VIDEO MẪU ONLINE (R2)

**Gói thử nghiệm, chưa triển khai lên Cloudflare thay cho bạn.** Mã nguồn dựa trên bản FolkDance ZIP được lưu ngày 02/11/2026, không tự đồng bộ các chỉnh sửa phát sinh sau đó trên GitHub.

## 1. Tính năng

- Học sinh: xem thư viện R2 dùng chung, phát video, chọn mẫu để chấm điểm và phân tích nhóm thử nghiệm. Video nhóm/camera học sinh tiếp tục chỉ xử lý trong trình duyệt.
- Giáo viên có mật khẩu: tải video mẫu MP4/WebM (tối đa 50 MiB) lên R2, xóa video đã công bố.
- Video cá nhân đã lưu trên trình duyệt vẫn được giữ; lưu tại `localStorage` và `IndexedDB` theo tên miền (đổi tên miền không tự chuyển dữ liệu).
- R2 **vẫn giữ Private**: chỉ Pages Functions truy cập binding `VIDEO_BUCKET`; URL video công bố được phát qua `/api/videos/<id>`.

## 2. Đặt cấu trúc thư mục

**Quan trọng:** Copy các file/thư mục trong ZIP vào **bên trong thư mục gốc của dự án Pages**. Dự án của bạn từng dùng root `FolkDance_hocmuadangian_GitHub_Cloudflare`, build output `public`. Không upload một thư mục ZIP mới lồng thêm một tầng.

- `public/` — giữ ứng dụng web; bổ sung giao diện R2
- `functions/api/videos/index.js` và `functions/api/videos/[id].js` — Cloudflare Pages Functions
- `src/video-api.mjs` — hỗ trợ kiểm tra quyền và thông số
- `wrangler.toml` — Pages + bucket binding (nếu đã có file, **đối chiếu rồi chỉ gộp thay đổi cần thiết**, không tạo thêm file trùng)
- `tests/` — kiểm thử Node.js.

Thư mục `functions` phải **cùng cấp** `public`, không được để trong `public`. Các Pages Functions triển khai qua tích hợp Git.

## 3. Secret bắt buộc cho giáo viên

Cloudflare Dashboard → Workers & Pages → dự án đang dùng → Settings → Variables and secrets → Add:

- **Name:** `FOLKDANCE_ADMIN_PASSWORD`
- **Type:** `Secret` (không phải plaintext variable)
- **Value:** một mật khẩu dài, ngẫu nhiên tối thiểu 12 ký tự, không phải mật khẩu GitHub/Cloudflare.
- **Environment:** Production; nếu thử Preview phải cấu hình tương ứng.

**Tuyệt đối không đưa mật khẩu vào wrangler.toml, GitHub, chat hoặc mã JavaScript.** Sau khi lưu Secret, triển khai lại để có hiệu lực.

MVP này dùng mật khẩu chung của giáo viên, chưa có tài khoản/nhật ký từng người hoặc chống thử mật khẩu tự động. Nếu dùng chính thức ở trường, cần Cloudflare Access/đăng nhập theo tài khoản, giới hạn tốc độ và phân quyền chi tiết.

## 4. Triển khai an toàn

1. Tạo branch `feature/r2-library` từ `main`, thêm mã nguồn **không ghi đè những thay đổi đang chạy mà bạn muốn giữ**.
2. Trong Cloudflare Pages, kiểm tra tên project (`folkdance-web` theo ảnh gần nhất), build output `public`, root directory; đối chiếu `wrangler.toml`. File Wrangler là **nguồn cấu hình chính**, có thể thay thế các cấu hình đã tạo trong Dashboard.
3. Tạo Secret trên Preview để kiểm tra upload, rồi thử trên URL Preview; **lưu ý** nếu Preview trỏ cùng bucket Production thì video kiểm thử cũng có thể xuất hiện trên Production. Khuyến nghị tạo bucket thử riêng và binding preview riêng nếu muốn dữ liệu tách biệt.
4. Thử trang web (camera, thư viện cá nhân, chấm điểm) và R2, sau đó hợp nhất vào `main`.
5. Trên website vào **Thư viện bài múa → Tải video mẫu lên thư viện chung (R2)**, nhập video và mật khẩu. Sau khi thành công, mở trình duyệt/thiết bị khác để xác nhận video có trong thư viện chung.

## 5. Kiểm thử API và giới hạn

- `GET /api/videos`: danh sách video mẫu công bố (không cần đăng nhập)
- `POST /api/videos`: tải video MP4/WebM có mật khẩu, <=50 MiB
- `GET /api/videos/<uuid>.mp4`: phát video, hỗ trợ Range cho tua
- `DELETE /api/videos/<uuid>.mp4`: xóa video có mật khẩu
- File video lưu `samples/<uuid>.mp4` và metadata trong bucket R2.
- **Không tải video học sinh** lên R2 bằng tính năng này.
- Người biết đường dẫn video có thể xem video mẫu đã công bố. Bucket private không đồng nghĩa video công bố chỉ giáo viên xem.
- Hệ thống hiện chưa tự động làm sạch video vi phạm bản quyền, chưa có kiểm duyệt nội dung và chưa thử tải lớn trên thiết bị thật.

## 6. Nếu có lỗi

- `R2 chưa kết nối` / HTTP 503: kiểm tra `wrangler.toml`, build config root, binding `VIDEO_BUCKET` và deploy mới.
- `Chưa cấu hình Secret`: kiểm tra Secret Production và triển khai lại.
- HTTP 401: mật khẩu sai.
- HTTP 413: video quá 50 MiB; nén MP4 bằng H.264 để giảm dung lượng.
- Không thấy video ở máy khác: mở lại trang, nhấn “Làm mới thư viện online”; kiểm tra `GET /api/videos`.
- Khi Cloudflare Pages Functions không hoạt động: kiểm tra `functions/` ở root dự án và bản triển khai mới nhất.

Tài liệu: https://developers.cloudflare.com/pages/functions/get-started/ và https://developers.cloudflare.com/pages/functions/bindings/
