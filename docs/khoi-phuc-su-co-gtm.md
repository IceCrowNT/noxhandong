# Khôi phục noxhandong.vn sau sự cố chèn Google Tag Manager

Ngày 11/12/2026, phản hồi HTTPS công khai của `/`, `/tra-cuu-phi` và `/admin/login` đều trả HTTP 200 và chứa một thẻ script tải `www.googletagmanager.com/gtm.js` với ID `GTM-PJB7D937` ngay trước thẻ đóng `head`. Cả ba phản hồi thiếu header Content-Security-Policy. Chuỗi này vắng mặt trong bản clone ở commit `efee5b8` và tìm kiếm diff trên các ref Git đã tải. Chưa có bằng chứng xác định điểm xâm nhập hoặc dữ liệu nào đã bị đọc.

## 1. Cô lập và giữ bằng chứng trên VPS cũ

Từ bảng điều khiển nhà cung cấp, lưu snapshot ổ đĩa và giữ log của dịch vụ Next.js, Caddy, Windows và CDN cùng mốc thời gian. Chuyển lưu lượng công khai sang trang bảo trì sạch và giới hạn truy cập máy cũ. Lưu bản sao cấu hình đang thực sự được service nạp, thư mục build, cấu hình DNS/CDN, danh sách tài khoản, service và Scheduled Tasks để đối chiếu. Giữ bằng chứng ở nơi riêng vì log có thể chứa dữ liệu cư dân.

## 2. Khoanh vùng lớp chèn mã

Trên bản sao điều tra hoặc console được phép của máy cũ, lấy HTML từ Next.js ở cổng nội bộ. So sánh với HTML qua Caddy trên cùng máy và qua tên miền bên ngoài. Lệnh thứ hai gửi đúng hostname và TLS SNI tới Caddy trên loopback. Chỉ đọc phản hồi.

```powershell
curl.exe -fsS http://127.0.0.1:3000/admin/login | Select-String -Quiet -Pattern 'PJB7D937|googletagmanager'
curl.exe -fsS --resolve noxhandong.vn:443:127.0.0.1 https://noxhandong.vn/admin/login | Select-String -Quiet -Pattern 'PJB7D937|googletagmanager'
curl.exe -fsS https://noxhandong.vn/admin/login | Select-String -Quiet -Pattern 'PJB7D937|googletagmanager'
```

Kiểm tra mã thoát của curl và HTTP 200 ở từng lớp trước khi diễn giải. Lặp lại cho trang chủ và trang tra cứu. Nếu Next.js đã trả tag, so sánh source, `.next`, thư viện, tham số service, biến môi trường và dữ liệu render với bản build sạch. Nếu tag bắt đầu xuất hiện ở Caddy, rà cấu hình thực nạp, module, upstream và quy tắc sửa HTML. Nếu chỉ tên miền công khai có tag, rà DNS, CDN, worker, quy tắc biến đổi và cache. So sánh cả log triển khai và thay đổi quyền quanh thời điểm phát hiện.

## 3. Thu hồi thông tin xác thực

Từ thiết bị tin cậy, đổi mật khẩu DB production từng xuất hiện trong lịch sử Git và thay `ADMIN_SESSION_SECRET` để vô hiệu hóa cookie cũ. Đặt lại mật khẩu của quản trị viên có thể đã đăng nhập qua site bị chèn. Rà tài khoản ứng dụng, VPS, Git/deploy, DNS/CDN, khóa và token mà máy cũ có quyền đọc. Thu hồi giá trị cũ và bật MFA cho tài khoản quản trị hỗ trợ MFA. Nếu có quyền quản lý container GTM, rà người có quyền Publish và lịch sử phiên bản. Ghi lại thời gian, người thực hiện và kết quả.

## 4. Dựng VPS mới và phục hồi dữ liệu

Dùng hệ điều hành và bộ cài từ nguồn chính thức, cập nhật bản vá, checkout commit đã kiểm tra. Tạo DB, role chỉ quản lý DB ứng dụng và `.env` production mới. Dùng mật khẩu ngẫu nhiên riêng cho từng dịch vụ. Caddy nhận HTTPS và proxy tới Next.js ở `127.0.0.1:3000`. Giới hạn PostgreSQL và cổng ứng dụng vào mạng nội bộ. Cấu hình service chạy với tài khoản chỉ có quyền ghi các thư mục dữ liệu cần thiết.

Đối chiếu tài khoản và số liệu nghiệp vụ với bản backup tin cậy. Kiểm tra danh sách object trong dump, trigger/function và dữ liệu có thể xuất hiện trên trang, phục hồi thử vào DB mới tách biệt. Đối chiếu loại, chữ ký tệp và quét nội dung trước khi phục hồi uploads. Build lại bằng lockfile. Không sao chép `.next`, `node_modules`, service, task hay `.env` từ VPS cũ. Database trên PC mới chỉ có tài khoản và quy tắc phí khởi tạo. Dùng nhầm nó với quy trình ghi đè DB trong tài liệu Phase 2 sẽ làm mất dữ liệu thật.

```powershell
npm.cmd ci
npm.cmd run prisma:generate
npm.cmd run prisma:migrate:deploy
npm.cmd exec -- prisma migrate status
npm.cmd audit
npm.cmd test
npm.cmd run build
npm.cmd run prod:start
```

Chỉ dùng `seed:v2` trên DB mới cần tạo admin lần đầu. Script này đặt lại mật khẩu tài khoản `admin` nếu tài khoản đã tồn tại.

## 5. Nghiệm thu trước và sau khi chuyển DNS

Chạy từ PC hoặc máy kiểm thử có Playwright Chromium. Trước khi chuyển DNS, dùng bản ghi hosts riêng trên máy kiểm thử trỏ tên miền tới VPS mới và kiểm tra chứng thư TLS. Sau khi chuyển DNS, xóa bản ghi thử, làm mới cache CDN và chạy lại qua tên miền công khai.

```powershell
npm.cmd exec -- playwright install chromium
$env:BASE_URL = 'https://noxhandong.vn'
npm.cmd run test:security
Remove-Item Env:BASE_URL
```

Bộ test yêu cầu cả ba URL trả HTTP 200, vắng dấu hiệu GTM, dùng nonce mới giữa hai phản hồi, chỉ tải tài nguyên từ origin của ứng dụng và không phát sinh lỗi JavaScript hoặc CSP trong lần tải trang. Kiểm tra riêng đăng nhập, quyền quản trị, xem ảnh/PDF và xuất báo cáo sau phục hồi. Theo dõi phản hồi qua origin và tên miền sau khi khởi động lại dịch vụ. Nếu mã xuất hiện lại, giữ trang bảo trì và quay về bước 2. Nếu Google đã gắn cảnh báo, yêu cầu xét duyệt sau khi kiểm tra tên miền công khai thành công. [Hướng dẫn của Google](https://support.google.com/webmasters/answer/6347750)
