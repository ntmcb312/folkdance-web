# FolkDance 3.0 — Bản hợp nhất

FolkDance là ứng dụng web hỗ trợ học múa dân gian Việt Nam, so sánh tư thế AI trong trình duyệt và quản lý học liệu/buổi tập bằng Cloudflare R2.

## Chức năng chính

- Giao diện hồng với 5 trang: Luyện tập cùng AI, Phân tích nhóm, Thư viện bài múa, Báo cáo kết quả, Hướng dẫn sử dụng.
- **Thư viện video mẫu trực tuyến** qua API `/api/videos` (công khai đọc; chỉ giáo viên có mật khẩu mới tải lên/xóa).
- Camera luyện tập: đối chiếu video mẫu, nhận diện khung xương, ghi video camera (nếu trình duyệt hỗ trợ).
- Phân tích video nhóm tối đa 4 người bằng MediaPipe Pose: báo cáo điểm chung, độ bao phủ, cảnh báo thiếu người, che khuất, người gần nhau.
- Ngưỡng tự động đánh dấu cần xem lại = **70/100**, không có thanh trượt.
- Xem lại video học sinh có **bộ xương 6 mức màu xanh → đỏ và xám** (xám = thiếu dữ liệu), tua đến mốc cảnh báo, xem song song video mẫu.
- Chuyên gia AI tư vấn: nhận xét và lời khuyên **sinh theo quy tắc từ kết quả tư thế**, không sử dụng API mô hình ngôn ngữ trả phí; không giả danh chuyên gia người thật.
- **Lịch sử buổi tập trực tuyến**: giáo viên chủ động lưu video + JSON khung xương/báo cáo vào R2; xem lại và xóa bằng mật khẩu.
- CSV, JSON, in/lưu PDF bằng chức năng in của trình duyệt.
- **Luyện tập cùng AI bằng camera cho cả nhóm (1–4 người)**: chọn số người trước camera, số người trong video mẫu, người mẫu dẫn và đối xứng gương; mỗi người có khung xương và điểm trực tiếp (đánh số 1…N từ trái sang phải màn hình); AI ưu tiên giữ đúng những người đang tập khi có người khác đi vào khung. Kết thúc buổi tập ra báo cáo nhóm (DTW, độ đồng đều, biểu đồ). Một người thì báo cáo cá nhân như trước. Nhiều người tốn tài nguyên hơn nên nhịp nhận diện tự giãn (170–600 ms/lần) theo sức máy.
- **Nhận xét AI chi tiết** (tạo từ số liệu đo, chạy offline, không gọi dịch vụ AI bên ngoài): vòng điểm theo màu xếp loại kèm biểu tượng, công thức tính điểm đúng với báo cáo, "Nhận xét từ chuyên gia AI" (lời chào, nhận xét từng chỉ số, tổng kết điểm mạnh/yếu), "Nhận xét & hướng dẫn cải thiện" (tiêu đề xếp loại, bộ phận cần sửa, bài tập gợi ý) và thang điểm 5 mức: Xuất sắc 85–100 · Tốt 75–84 · Khá 65–74 · Đang phát triển 50–64 · Cần cải thiện < 50.
- **Bám người ổn định hơn**: thời gian giữ người mất dấu tự kéo dài khi lấy mẫu thưa (video dài > 60 giây lấy 1 khung/giây); người xuất hiện lại đúng chỗ người vừa mất dấu (≤ 4 giây) được giữ mã cũ thay vì coi là người mới. Khi bộ phát hiện bỏ sót một người, AI đo lại khung xương ở vị trí dự đoán và chỉ nhận nếu đo được rõ (≥ 7/12 khớp chính).
- **Báo cáo "Khung không chấm được"**: tách theo lý do (thiếu người · chưa chắc đúng người · thiếu khớp để so · thiếu khung mẫu) kèm lời khuyên quay video phù hợp.
- **So khớp chuỗi động tác (DTW)** trong ±2 giây quanh mốc nhạc: học sinh làm đúng động tác nhưng chậm/nhanh nhịp không bị trừ oan ở *độ chính xác*; độ lệch thời gian được đo riêng thành *độ khớp nhịp* (kèm "chậm/nhanh X giây" và cảnh báo đoạn lệch nhịp). Điểm chung nhóm = chính xác 35% + nhịp 15% + ổn định 25% + đồng đều 25% (báo cáo cũ không có DTW giữ công thức 40/30/30). Báo cáo vẫn hiện "chính xác nếu không bù nhịp" để giáo viên đối chiếu.
- **Biểu đồ điểm theo thời gian** trong báo cáo: đường điểm, ngưỡng 70, dải màu đánh dấu đoạn lệch nhịp/động tác; rê chuột xem giây–điểm–độ lệch, bấm để tua video học sinh và video mẫu.
- **So sánh nhóm với video mẫu linh hoạt**: chọn riêng số người trong video mẫu (mặc định 1) và số học sinh; khi mẫu có nhiều người, chọn "Cả nhóm theo một người mẫu dẫn" (người bên trái / giữa / phải / to nhất, bám theo mã tracking suốt video) hoặc "Theo đội hình"; tùy chọn "Đối xứng gương" khi học sinh tập kiểu soi gương.
- **Tin tức & hoạt động của nhà trường**: ai cũng xem được; **chỉ giáo viên (mật khẩu quản trị) đăng, sửa, xóa bài** và tải ảnh minh họa. Nội dung là văn bản thuần (không HTML); ảnh JPG/PNG/WebP được nén ở trình duyệt và máy chủ kiểm tra lại bằng chữ ký tệp. Mỗi bài có thể đính kèm tối đa 4 video: tệp MP4/WebM (≤ 300 MB, tải lên R2 theo từng phần 8 MB) hoặc liên kết YouTube/Vimeo. Bài không có ảnh minh họa tự lấy ảnh nền từ video: khi đăng/sửa bài, trình duyệt chụp một khung hình làm ảnh bìa (lưu `news/images/`); liên kết YouTube dùng ảnh thu nhỏ của YouTube; bài cũ chưa có ảnh bìa hiện khung hình đầu của video và sẽ có ảnh bìa khi giáo viên bấm Sửa → Lưu.

## Cấu trúc

```
public/
  index.html               Giao diện
  styles.css               Chủ đề hồng
  app.js                   Logic chạy trên trình duyệt
  scoring.mjs              So sánh góc khớp
  group-analysis.mjs       Phân tích nhóm không định danh
  reference-select.mjs     Chọn người mẫu dẫn, đối xứng gương cho video mẫu
  dtw-align.mjs            So khớp chuỗi động tác (DTW) và điểm khớp nhịp
  score-timeline.mjs       Biểu đồ điểm theo thời gian (SVG)
  news.mjs / news.css      Trang Tin tức & hoạt động
  assets/folkdance-stage.webp
functions/
  api/videos/index.js      Danh sách, đăng video mẫu
  api/videos/[id].js       Phát, xóa video mẫu
  api/sessions/index.js    Danh sách, lưu báo cáo riêng tư
  api/sessions/[id].js     Đọc/xóa báo cáo riêng tư
  api/sessions/video/[id].js  Tải, đọc, xóa video luyện tập riêng tư
  api/news/index.js        Danh sách (công khai), đăng bài (giáo viên)
  api/news/[id].js         Đọc bài (công khai), sửa/xóa (giáo viên)
  api/news/image/          Tải/xóa ảnh (giáo viên), xem ảnh (công khai)
  api/news/video/[id].js   Phát video đính kèm (công khai, có tua), dọn video mồ côi (giáo viên)
src/video-api.mjs          Kiểm tra mật khẩu/quy tắc video mẫu
src/session-api.mjs        Quy tắc bảo mật và dữ liệu lịch sử
src/news-api.mjs           Quy tắc, kiểm tra dữ liệu tin tức và ảnh
wrangler.toml              Cloudflare Pages + bucket R2
package.json               npm test
```

## Cấu hình Cloudflare

- GitHub repository: `ntmcb312/folkdance-web`; Production branch: `main`.
- Pages root directory hiện tại: `FolkDance_hocmuadangian_GitHub_Cloudflare`.
- Build command: `exit 0`; output directory: `public`.
- Bucket R2 cần có sẵn: `folkdance-video-mau` và binding `VIDEO_BUCKET`.
- Cloudflare Pages > Settings > Variables and Secrets: Secret tên **`FOLKDANCE_ADMIN_PASSWORD`**, tối thiểu 12 ký tự, không lưu trong GitHub.
- `wrangler.toml` dùng lại tên Pages project `folkdance-web` và binding R2 hiện có. **Nếu tên Pages project thực tế đã đổi, phải chỉnh `name` cho khớp trước khi tải lên.**
- Không cần D1 trong giai đoạn này. R2 giữ cả video lẫn JSON báo cáo của quy mô nhỏ.

Chi tiết xem `HUONG_DAN_TRIEN_KHAI_MAIN.md`.

## Cách tổ chức trong R2

| Đường dẫn object | Quyền truy cập qua ứng dụng |
|---|---|
| `samples/<uuid>.mp4/.webm` | Danh sách và xem công khai; chỉ quản trị đăng/xóa |
| `sessions/videos/<uuid>.mp4/.webm` | **Riêng tư**, chỉ giáo viên có mật khẩu có thể đọc |
| `sessions/reports/<uuid>.json` | **Riêng tư**, chỉ giáo viên có mật khẩu có thể đọc |
| `news/posts/<uuid>.json` | Đọc công khai qua `/api/news`; chỉ giáo viên đăng/sửa/xóa |
| `news/images/<uuid>.jpg/.png/.webp` | Đọc công khai qua `/api/news/image/<id>`; chỉ giáo viên tải/xóa |
| `news/videos/<uuid>.mp4/.webm` | Phát công khai qua `/api/news/video/<id>`; chỉ giáo viên tải/xóa |

**Giữ bucket R2 ở trạng thái private.** Không bật Public Development URL hay public custom domain cho toàn bucket, vì bucket chung còn chứa video học sinh.

## Kiểm tra

Chạy `npm test` để chạy các bài kiểm thử tự động Node.js (không cần npm install, không cần gói bên ngoài). Kiểm thử API sử dụng bucket giả lập trong bộ nhớ. Trước khi dùng với học sinh thực, cần kiểm tra MediaPipe/camera trên trình duyệt, video mẫu R2 thực và quyền truy cập bản Production.

## Giới hạn cần biết

- **Không theo dõi danh tính học sinh và không xác định được chắc chắn lúc AI đổi ID.** Số người thay đổi/đứng gần chỉ là dấu hiệu rủi ro.
- Độ chính xác (40%), độ ổn định (30%), đồng đều (30%) là công thức *tham khảo*; độ ổn định lấy từ sự biến thiên điểm và đồng đều đo độ phân tán điểm tư thế, **không phải phép đo trực tiếp độ khớp nhạc**. Chưa có bộ dữ liệu kiểm định chuyên môn.
- Video mẫu một người được đối chiếu với nhóm giả định cùng làm **một động tác cùng nhịp**, không phù hợp vai múa khác nhau; video tham chiếu và học viên phải được đồng bộ thời gian gần đúng.
- Ngưỡng 70 là giá trị quy ước ban đầu, không phải chuẩn khoa học.
- MediaPipe tải mô hình/WASM qua Internet; không bảo đảm làm việc offline hoặc trên máy cấu hình yếu.
- Phân tích nhận video tối đa 200 MB, nhưng **lưu video R2 tối đa 50 MB** mỗi tệp; báo cáo JSON tối đa 8 MB. Với video lớn cần nén trước khi lưu.
- Cần quyền hình ảnh phù hợp, đặc biệt đối với trẻ em. Hiện dùng **một mật khẩu quản trị chung**, chưa có tài khoản giáo viên, phân quyền theo lớp, nhật ký truy cập hay tự động hết hạn lưu; chỉ thích hợp thí điểm nhỏ có kiểm soát.
- Lịch sử IndexedDB/localStorage của các bản demo cũ **không tự được chuyển** vào kho online mới.
