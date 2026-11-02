# Hướng dẫn từng bước: FolkDance → hocmuadangian.pages.dev

## A. GitHub — tạo kho chứa mã nguồn

1. Vào https://github.com/ đăng nhập hoặc tạo tài khoản.
2. Truy cập https://github.com/new.
3. Repository name: **folkdance-web**. Chọn **Private**. Chọn tạo repository.
4. Vào repository vừa tạo → **Add file → Upload files**. Giải nén gói ZIP trên máy và kéo nội dung thư mục đã giải nén lên, gồm thư mục `public` (không kéo nguyên ZIP). Nếu giao diện web không nhận thư mục đầy đủ, dùng GitHub Desktop hoặc Git CLI để push thư mục đã giải nén.
5. Bấm **Commit changes**. Kiểm tra repo có đường dẫn `public/index.html` và `public/assets/folkdance-stage.webp`.
6. Nhánh cần dùng là **main**.

## B. Cloudflare Pages — tạo website từ GitHub

1. Vào https://dash.cloudflare.com → đăng nhập/tạo tài khoản Cloudflare.
2. Chọn **Workers & Pages** → **Create application** → **Pages** → **Connect to Git** (nhãn có thể thay đổi đôi chút trong giao diện).
3. Chọn GitHub → **Install & Authorize**, chỉ cấp quyền cho repo `folkdance-web` nếu có lựa chọn.
4. Chọn repository, bắt đầu cài đặt.
5. **Project name:** `hocmuadangian` — nếu không khả dụng chọn tên khác. Đừng nhầm đây là thao tác đổi tên site cũ.
6. **Production branch:** `main`.
7. **Framework:** None / no framework.
8. **Build command:** `exit 0`.
9. **Build output directory:** `public`.
10. **Root directory (advanced):** để trống (gốc repo).
11. **Save and Deploy**. Chờ trong dashboard đến khi có trạng thái triển khai thành công; mở link Cloudflare cấp để thử.

**Lưu ý:** `https://hocmuadangian.pages.dev` là tên mong muốn, *chưa được xác minh đã đăng ký thành công*. Nếu truy cập chưa được trước khi triển khai, điều đó hoàn toàn bình thường.

## C. Kiểm tra và chuyển người dùng

1. Mở cả hai trang: site cũ `https://folkdance-ai-minh-beta.aqualarch67.chatgpt.site` và site mới Cloudflare.
2. Làm hết checklist trong `CHECKLIST_KIEM_THU.md`, ưu tiên máy tính và điện thoại thật.
3. Video mẫu trong bộ nhớ của tên miền cũ không tự đồng bộ sang tên miền mới. Nếu không còn file gốc, hãy sao lưu/tải lại từ nguồn hợp pháp trước khi bỏ site cũ.
4. Khi mọi chức năng đủ tốt, mới chia sẻ link mới. **Giữ link cũ hoạt động** để dự phòng.
5. Những bản cập nhật sau này: chỉnh mã nguồn trên GitHub → commit vào `main` → Cloudflare tự triển khai. Nên thử trên branch/PR trước khi merge.

## D. Giới hạn và lưu ý

- Hosting tĩnh trên Cloudflare Pages chạy JavaScript MediaPipe trong trình duyệt; không thay thế hệ thống Windows Python/FastAPI/YOLO theo thời gian thực.
- Các video Youtube/Vimeo chỉ dùng để phát theo giới hạn nguồn mẫu; video từ máy mới hỗ trợ chấm điểm tự động ở demo này.
- Chấm điểm AI chỉ là tham khảo, chưa được kiểm nghiệm đồng nhất với giáo viên; khi đổi chỗ liên tục tracking nhóm không bảo đảm ID ổn định.
- Cần chạy bằng HTTPS để trình duyệt xin cấp quyền camera. `pages.dev` cấp HTTPS sau triển khai.
- Cloudflare Pages không tự sao chép dữ liệu `IndexedDB`, `localStorage` giữa các tên miền, không tự chia sẻ học liệu giữa các thiết bị.
- Không đẩy password, token hay khóa API lên GitHub; không cần đưa thông tin đăng nhập cho trợ lý.
