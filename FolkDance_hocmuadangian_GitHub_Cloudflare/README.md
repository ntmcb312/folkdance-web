# FolkDance — GitHub + Cloudflare Pages

**Tên website muốn đăng ký:** `https://hocmuadangian.pages.dev` (chưa xác minh có còn trống; Cloudflare sẽ quyết định khi tạo project).  
**Kho GitHub đề xuất:** `folkdance-web` (Private, nhánh `main`).

> **Cảnh báo về phiên bản:** Mã nguồn trong gói được lấy từ bản FolkDance Online Demo Source đã lưu ngày 28/10/2026, giữ nguyên lõi `app.js` và `scoring.mjs`, bổ sung giao diện màu hồng và nền sân khấu đã loại bỏ logo. **Chưa được xác minh giống toàn bộ mã nguồn mới nhất của bản `chatgpt.site`.** Đừng xóa bản cũ cho đến khi kiểm thử hai bản.

## Các file chính

- `public/index.html` — giao diện FolkDance.
- `public/styles.css` — tông hồng và nền ảnh sân khấu.
- `public/assets/folkdance-stage.webp` — ảnh nền đã tối ưu, không còn logo.
- `public/app.js` — xử lý tương tác camera/video, thư viện, nhóm thử nghiệm, báo cáo.
- `public/scoring.mjs` — thuật toán hỗ trợ tính điểm.
- `tests/scoring.test.mjs` — 7 bài kiểm tra logic điểm.
- `.github/workflows/test.yml` — tự chạy kiểm thử khi có commit hoặc PR.
- `HUONG_DAN_TRIEN_KHAI.md` — hướng dẫn từng bước.
- `CHECKLIST_KIEM_THU.md` — những việc cần thử trước khi chuyển link.

## Triển khai

1. Vào https://github.com/new tạo repo `folkdance-web`, chọn **Private** và nhánh `main`.
2. Giải nén gói ZIP, tải *nội dung bên trong* lên repository. **Không tải nguyên file ZIP**.
3. Vào https://dash.cloudflare.com → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
4. Kết nối GitHub, chọn repo `folkdance-web`.
5. **Project name:** `hocmuadangian` (nếu Cloudflare chấp nhận). **Production branch:** `main`.
6. **Framework preset:** None. **Build command:** `exit 0`. **Build output directory:** `public`. **Root directory:** thư mục gốc repository (để mặc định).
7. **Save and Deploy**. Xem địa chỉ thực tế Cloudflare cấp. Nếu tên đã bị sử dụng, phải chọn tên khác.
8. Kiểm thử theo `CHECKLIST_KIEM_THU.md`; giữ nguyên site cũ trong giai đoạn đối chiếu.

## Quyền riêng tư và dữ liệu trình duyệt

- Video mẫu tải lên được lưu tại `IndexedDB`, danh sách và báo cáo được giữ trong `localStorage` ở trình duyệt hiện dùng. Chúng **không tự chuyển giữa** `chatgpt.site` và `pages.dev`, và không tự chia sẻ giữa các người dùng. Tải lại video mẫu sau khi chuyển.
- Không tự đăng video học sinh lên Internet trong phiên bản demo; nhưng các kết nối CDN để tải thư viện/mô hình AI vẫn cần Internet.
- Khi dùng học liệu có bản quyền hoặc hình ảnh học sinh, cần xin phép và có căn cứ sử dụng hợp pháp.
- Tính điểm và tracking nhóm là demo hỗ trợ luyện tập, chưa đạt mức xác minh để chấm điểm học tập chính thức.

## Chạy thử cục bộ

Tại thư mục chứa `public`, chạy `python -m http.server 8080 --directory public` rồi mở http://localhost:8080. Tránh mở `index.html` bằng cách nhấp đúp vì trình duyệt có thể chặn module JS.

Kiểm thử thuật toán: `node --test tests/scoring.test.mjs`.

## Khi sửa website

Chỉnh file → commit/push GitHub nhánh `main` → Cloudflare tự triển khai. Dùng branch riêng/Pull Request để thử trước khi cập nhật trang chính.

Nguồn tài liệu: https://developers.cloudflare.com/pages/get-started/git-integration/ và https://developers.cloudflare.com/pages/framework-guides/deploy-anything/.
