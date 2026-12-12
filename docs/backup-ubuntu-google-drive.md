# Khôi phục media và sao lưu lên Google Drive trên Ubuntu

Làm trên VPS **mới**, sau khi đặt code ở `/var/www/noxh-an-dong` và trước khi mở ứng dụng cho người dùng. Các ví dụ dùng tài khoản Linux `noxhandong` cho cả ứng dụng lẫn tác vụ backup. Nếu dùng tài khoản khác, đổi đồng thời chủ thư mục, đường dẫn home và `User=` của service.

## 1. Chuẩn bị công cụ và thư mục

```bash
sudo apt update
sudo apt install rclone rsync
pg_dump --version
pg_restore --version
id noxhandong || sudo useradd --system --create-home --home-dir /var/lib/noxhandong --shell /usr/sbin/nologin noxhandong
getent passwd noxhandong | cut -d: -f6
sudo install -d -m 0700 -o noxhandong -g noxhandong /var/lib/noxhandong/restore /srv/noxhandong/uploads /srv/noxhandong/admin-uploads /var/backups/noxh-an-dong/postgres
sudo install -d -m 0750 /etc/noxhandong
```

Dùng PostgreSQL client cùng major với server để dump và restore, ví dụ `postgresql-client-17` cho PostgreSQL 17. Các bước dưới giả định home ở `/var/lib/noxhandong`. Tài khoản chạy ứng dụng cần đọc và ghi được hai thư mục media.

## 2. Kết nối đúng thư mục Drive đã có dữ liệu

```bash
sudo -u noxhandong -H rclone config
```

Tạo remote tên `backupdrive`, chọn **Google Drive**, cấp quyền đọc và ghi file hiện có. Trong cấu hình nâng cao, đặt `root_folder_id` bằng ID của thư mục **DB_Backups** hiện có, lấy từ URL khi mở thư mục. Cách này cũng dùng được khi thư mục được chia sẻ cho tài khoản. Trên VPS không có trình duyệt, chọn **n** khi được hỏi dùng trình duyệt trên máy này, chạy đúng lệnh `rclone authorize` mà VPS hiển thị trên PC có rclone, đăng nhập tài khoản có quyền chỉnh sửa thư mục, rồi dán kết quả vào phiên cấu hình riêng trên VPS. Giữ token ngoài repo và ngoài log.

```bash
sudo -u noxhandong -H rclone config file
sudo -u noxhandong -H rclone lsf backupdrive: --max-depth 1
sudo -u noxhandong -H rclone lsd backupdrive:Media
```

Trước khi tiếp tục, đối chiếu tên một bản `.dump` đã thấy trên Chrome và hai thư mục `public_uploads`, `admin_uploads`. Nếu kết quả khác, kiểm tra lại tài khoản, ID và quyền trên Drive. [Hướng dẫn xác thực rclone trên server](https://rclone.org/remote_setup/) · [Cấu hình Google Drive](https://rclone.org/drive/).

## 3. Khôi phục media trước khi chạy app

Tải về vùng tạm riêng. Các lệnh kiểm tra theo chiều Drive → VPS xác nhận mọi file đọc được ở nguồn cũng có ở đích.

```bash
stage=/var/lib/noxhandong/restore
for folder in public_uploads admin_uploads; do
  sudo -u noxhandong -H rclone copy --checksum "backupdrive:Media/$folder" "$stage/$folder" || exit 1
  sudo -u noxhandong -H rclone check --one-way "backupdrive:Media/$folder" "$stage/$folder" || exit 1
done
```

Vì VPS cũ từng có sự cố chèn mã, rà soát file trong vùng tạm trước khi đưa vào app. Với media public, đối chiếu tên, loại file thực và đường dẫn mà ứng dụng dùng. Đưa file đáng ngờ ra ngoài vùng chuẩn bị và điều tra trước khi mở web. Với dữ liệu mới phát sinh sau bản backup, chốt thời điểm dừng ghi trên VPS cũ và đối chiếu bản dump cùng media cuối trước khi chuyển traffic.

```bash
sudo -u noxhandong rsync -rt --ignore-existing "$stage/public_uploads/" /srv/noxhandong/uploads/
sudo -u noxhandong rsync -rt --ignore-existing "$stage/admin_uploads/" /srv/noxhandong/admin-uploads/
sudo -u noxhandong -H rclone check --one-way backupdrive:Media/public_uploads /srv/noxhandong/uploads
sudo -u noxhandong -H rclone check --one-way backupdrive:Media/admin_uploads /srv/noxhandong/admin-uploads
```

Chỉ tiếp tục khi cả hai lệnh check thành công. Trước lần mount đầu tiên, kiểm tra các file sẵn có trong checkout. Mount sẽ che nội dung cũ ở đường dẫn đích. Đối chiếu và bổ sung file hợp lệ còn thiếu vào `/srv/noxhandong` trước khi mount.

```bash
cd /var/www/noxh-an-dong
sudo mkdir -p public/uploads .local/admin-uploads
sudoedit /etc/fstab
```

Thêm mỗi dòng sau đúng một lần vào `/etc/fstab`.

```fstab
/srv/noxhandong/uploads       /var/www/noxh-an-dong/public/uploads        none bind 0 0
/srv/noxhandong/admin-uploads /var/www/noxh-an-dong/.local/admin-uploads  none bind 0 0
```

```bash
sudo systemctl daemon-reload
sudo mount /var/www/noxh-an-dong/public/uploads
sudo mount /var/www/noxh-an-dong/.local/admin-uploads
findmnt --mountpoint /var/www/noxh-an-dong/public/uploads
findmnt --mountpoint /var/www/noxh-an-dong/.local/admin-uploads
```

Giữ hai thư mục mount ngoài thao tác xoá, dọn Git hoặc ghi đè khi deploy. Chạy app sau khi cả hai mount đã sẵn sàng. File sao kê và Excel gốc thuộc `.local/admin-uploads`, chỉ ứng dụng có quyền truy cập. Sau khi restore DB, mở thử thông báo, ảnh bằng chứng và ảnh công việc qua app bằng tài khoản phù hợp. Một file thiếu cả ở nguồn Drive vẫn cần khôi phục riêng.

## 4. Cấu hình tài khoản PostgreSQL và đích backup

Tạo hoặc sửa file mật khẩu của tài khoản Linux chạy backup.

```bash
sudo -u noxhandong -H bash -c 'umask 077; touch ~/.pgpass; chmod 600 ~/.pgpass'
sudo -u noxhandong -H nano /var/lib/noxhandong/.pgpass
```

Điền một dòng theo mẫu `127.0.0.1:5432:apartment_fee_reviewer:apartment_app:MẬT_KHẨU_DB`, dùng role có quyền đọc đầy đủ DB. Trong mật khẩu, escape dấu hai chấm thành `\:` và dấu gạch ngược thành `\\`.

Tạo file `/etc/noxhandong/backup.env` bằng `sudoedit`, điền các giá trị sau. Điều chỉnh `RCLONE_CONFIG` theo kết quả `rclone config file` ở bước 2.

```ini
PGHOST=127.0.0.1
PGPORT=5432
PGUSER=apartment_app
PGDATABASE=apartment_fee_reviewer
PGPASSFILE=/var/lib/noxhandong/.pgpass
BACKUP_DIR=/var/backups/noxh-an-dong/postgres
RCLONE_CONFIG=/var/lib/noxhandong/.config/rclone/rclone.conf
RCLONE_DEST=backupdrive:
PUBLIC_UPLOADS_DIR=/var/www/noxh-an-dong/public/uploads
ADMIN_UPLOADS_DIR=/var/www/noxh-an-dong/.local/admin-uploads
```

## 5. Chạy thử rồi bật lịch 02:00 giờ Việt Nam

```bash
cd /var/www/noxh-an-dong
sudo install -m 0644 deploy/systemd/noxhandong-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start noxhandong-backup.service
sudo journalctl -u noxhandong-backup.service -n 80 --no-pager
sudo -u noxhandong -H rclone lsf backupdrive: --files-only | sort | tail -5
```

Kiểm tra service thành công, log có dòng `Verified database dump and both media directories` và Drive có đúng tên dump vừa tạo. Script giữ bản dump tại VPS, kiểm tra mục lục bằng `pg_restore --list`, copy media lên Drive, đối chiếu media rồi mới tải và đối chiếu dump. File cùng đường dẫn có nội dung thay đổi sẽ khiến job báo lỗi để người vận hành xử lý. File chỉ còn trên Drive được giữ lại. Theo dõi dung lượng thư mục dump và hạn mức Drive vì script giữ các bản dump hằng ngày. [Lệnh copy](https://rclone.org/commands/rclone_copy/) · [Lệnh check](https://rclone.org/commands/rclone_check/).

Trước khi nghỉ VPS cũ, tải lại **đúng tên dump vừa tạo** vào vùng tạm và restore vào DB thử riêng, mới tạo. Thay giá trị `dump` bên dưới. Chạy trên VPS mới với tài khoản quản trị PostgreSQL có quyền tạo DB thử. Nếu tên DB thử đã tồn tại, chọn tên mới.

```bash
dump='apartment_fee_reviewer-YYYYMMDD-HHMMSS.dump'
trial="backup_verify_$(date +%Y%m%d_%H%M%S)"
sudo -u noxhandong -H rclone copyto "backupdrive:$dump" "/var/lib/noxhandong/restore/$dump" &&
  sudo -u postgres createdb "$trial" &&
  sudo -u noxhandong cat "/var/lib/noxhandong/restore/$dump" | sudo -u postgres pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -d "$trial"
sudo -u postgres psql -d "$trial" -c 'SELECT count(*) FROM public.can_ho;'
```

Đối chiếu số căn hộ với dữ liệu tại thời điểm dump. Sau khi chạy thử đạt yêu cầu, bật timer trên máy mới và kiểm tra lần chạy tiếp theo.

```bash
sudo systemctl enable --now noxhandong-backup.timer
systemctl list-timers --all noxhandong-backup.timer
systemctl show noxhandong-backup.service -p Result -p ExecMainStatus
```

Timer dùng múi giờ `Asia/Ho_Chi_Minh`. Nếu VPS tắt qua 02:00, `Persistent=true` cho phép chạy bù khi timer được kích hoạt lại. Sau khi chuyển nguồn ghi sang VPS mới và xác nhận backup từ nguồn này, tắt lịch backup cũ để hai máy không cùng đẩy vào một thư mục Drive. [Tài liệu systemd.timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html).
