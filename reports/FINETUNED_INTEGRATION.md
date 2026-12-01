# Tích hợp ArcFace Fine-tuned vào bản clone PBL4

Ngày kiểm tra: 2026-11-28
Trạng thái: **PARTIAL — clone chạy ở chế độ demo/preview, chưa đủ điều kiện dùng để ghi chấm công thật.**

## Phạm vi và an toàn

Bản thử nghiệm nằm tại `<clone root>` và được sao chép từ source local hiện có. Production `<production root>` không được sửa, không đổi model, gallery, ngưỡng, database hay dịch vụ. Clone không dùng dữ liệu nhân viên, ảnh enrollment hoặc database production. Không có thao tác Git push/commit.

Kiosk write gate đang tắt (`KIOSK_ATTENDANCE_WRITES_ENABLED=0`). Database MariaDB clone chạy riêng trên `127.0.0.1:3311`; cổng Web là `127.0.0.1:8081`, relay camera `127.0.0.1:5100`, AI1 `127.0.0.1:5101`. Hai schema riêng:

- `pbl4_arcface_finetuned_test`
- `pbl4_buffalo_original_test`

Đã xác nhận MariaDB đang dùng datadir trong `runtime\mariadb\database`. Mỗi schema có 15 bảng; số dòng trong `NhanVien`, `FaceEmbedding`, `ChamCong` đều bằng 0. Tài khoản demo Admin độc lập được ghi trong `runtime\demo_admin_credentials.txt`; mật khẩu không được ghi vào báo cáo.

## Mô hình và cấu hình

| Profile | Model nhận diện | SHA-256 | Gallery DB |
|---|---|---|---|
| Mặc định clone | `models/finetuned/iresnet50_arcface_final.onnx` | `38bcf8038914effe0b6172012d5d76dbf183c5c5025edac0ee7656cdec1e1373` | `pbl4_arcface_finetuned_test` |
| Rollback | `models/buffalo_l/w600k_r50.onnx` | `4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43` | `pbl4_buffalo_original_test` |

AI1 health thực tế xác nhận profile hiện tại là `buffalo_l_finetuned`, SHA khớp manifest, embedding 512 chiều, model/gallery sẵn sàng. Bộ trích xuất dùng đường căn chỉnh 5 điểm của InsightFace, đầu vào 112×112 và embedding L2 chuẩn hóa. SCRFD/bộ phát hiện Buffalo-L được giữ riêng với ONNX nhận diện fine-tuned.

File `models/model_profiles.json` giữ profile fine-tuned làm mặc định và profile Buffalo-L gốc để rollback. Hai model không dùng chung gallery. Ngưỡng trong profile chỉ là tham chiếu lấy từ validation, chưa được duyệt để bật ghi chấm công.

## Kết quả nhận diện hiện có và ý nghĩa

Independent-test audit trên DigiFace tổng hợp (không phải người thật, webcam hay phiên chụp độc lập) ghi nhận:

| Chỉ số | Buffalo-L gốc | Fine-tuned |
|---|---:|---:|
| Known accuracy | 92,96% (3288/3537) | 95,65% (3383/3537) |
| Unknown rejection | 65,24% (2337/3582) | 57,04% (2043/3582) |
| FAR | 34,76% (1245/3582) | 42,96% (1539/3582) |
| FRR | 3,53% (125/3537) | 1,58% (56/3537) |
| Nhầm danh tính trong known probes | 3,51% (124/3537) | 2,77% (98/3537) |
| Open-set accuracy | 79,01% | 76,22% |
| Macro-F1 | 0,81555 | 0,80491 |
| ONNX embedding CPU | 257,03 ms/ảnh | 268,97 ms/ảnh |

Phép thử dùng 50 người trong gallery, 3537 known probes và 3582 unknown probes; threshold được giữ từ validation có gallery nhỏ hơn (5 known identities). Vì vậy đây là kết quả thăm dò trên DigiFace với điều kiện gallery khác validation, không xác nhận ngưỡng vận hành. Fine-tuned tốt hơn ở known accuracy/FRR/nhầm danh tính nhưng có FAR cao hơn và open-set accuracy thấp hơn Buffalo-L gốc. Kết quả **không đủ căn cứ để đề xuất thay model production**.

## Khởi động và rollback

Từ PowerShell:

```powershell
cd <clone root>
.\scripts\start_test_clone.ps1 -ModelProfile finetuned
```

Web demo: `http://127.0.0.1:8081/?action=login`
AI1 health: `http://127.0.0.1:5101/health`

Đổi sang Buffalo-L gốc chỉ trong clone: dừng đúng phiên clone bằng `.\scripts\stop_test_clone.ps1`, rồi chạy:

```powershell
.\scripts\start_test_clone.ps1 -ModelProfile original
```

Trở lại fine-tuned bằng cùng quy trình với `-ModelProfile finetuned`. Launcher xác minh hash, database allowlist, cổng và model health trước khi báo sẵn sàng. Tùy chọn `-StopDatabase` chỉ dừng MariaDB sau khi xác minh đúng datadir clone và cổng 3311. `-ValidateOnly` chỉ kiểm tra PID/command line/port/datadir, không dừng tiến trình.

Không tái sử dụng embedding cũ khi đổi model. Đăng ký mẫu thử mới vào gallery của profile tương ứng; tuyệt đối không sao chép gallery production.

## File và thành phần đã thay đổi trong clone

- `face_engine.py`, `ai_service.py`: adapter/profile model fine-tuned hoặc original, xác minh hash và dùng gallery theo profile.
- `models/model_profiles.json`, hai thư mục model: ONNX fine-tuned và gói Buffalo-L gốc để fallback.
- `Service/AiClient.php`, `Service/CameraFrameClient.php`: URL loopback riêng cho clone.
- `Controller/KioskController.php`: cổng ghi chấm công thử nghiệm mặc định tắt.
- `Model/Database.php`, `database.py`, `app.py`, `init_db.sql`: database/config clone và schema test.
- `scripts/start_test_clone.ps1`, `scripts/stop_test_clone.ps1`, `scripts/seed_clone_demo_admin.php`: vòng đời dịch vụ và tài khoản demo test.
- `.gitignore`, `requirements-ai1-clone.txt`, `pytest.ini`, các test model/database guard.
- `runtime/`: `.env` clone, MariaDB clone, credential cục bộ và PID manifest. Không đưa các tệp này vào Git.

## Quyết định

Clone **đã chạy được các health check nền tảng** với Fine-tuned làm profile mặc định và Buffalo-L làm profile rollback. Chỉ nên dùng để trình diễn giao diện/AI ở chế độ preview với dữ liệu DigiFace hoặc dữ liệu thử nghiệm được phép. Chưa mở ghi attendance, chưa dùng dữ liệu nhân viên thật, chưa tích hợp production. Do FAR fine-tuned 42,96% trên phép thử tổng hợp và chưa có đánh giá người thật, **không đề xuất thay Buffalo-L production bằng fine-tuned ở thời điểm này**.

## Khóa ghi thử nghiệm và chuẩn bị webcam

`CLONE_TEST_DB_WRITES_ENABLED=0` là mặc định trong `.env`; khi tắt, PHP và Flask từ chối HTTP POST/PUT có thể ghi dữ liệu test bằng HTTP 423. Điều này bao gồm hoàn tất/xóa enrollment, quản lý nhân viên/ca, sensor, device test và attendance. Khởi động bình thường vẫn giữ khóa. Chỉ khi nhóm chủ động muốn ghi vào database test mới dừng clone và khởi động lại bằng:

```powershell
.\scripts\stop_test_clone.ps1
.\scripts\start_test_clone.ps1 -ModelProfile finetuned -EnableTestDbWrites
```

Launcher vẫn xác minh host `127.0.0.1`, cổng 3311, tài khoản giới hạn và database thuộc allowlist. `KIOSK_ATTENDANCE_WRITES_ENABLED` vẫn được đặt bằng `0`, nên lệnh trên chỉ mở các thao tác test DB khác như tạo nhân viên thử và lưu enrollment; không mở ghi check-in/check-out. Để trở về chế độ khóa, dừng và khởi động lại không có `-EnableTestDbWrites`.

Khi nhóm sẵn sàng thử webcam: đăng nhập bằng Admin demo riêng, tạo một nhân viên thử trong database Fine-tuned, mở enrollment AUTO và thực hiện đủ năm tư thế; sau đó xác minh gallery AI1 có năm embedding của đúng profile. Kiểm tra người chưa đăng ký bằng người thử nghiệm đã đồng ý. Chỉ dùng dữ liệu DigiFace/nhân vật thử phù hợp; không lấy ảnh hoặc gallery production. Chấm công thật vẫn khóa.

Chưa thử camera trong lượt này. Không gọi route lấy frame vì route đó sẽ mở camera singleton của clone và có thể thu hình người đang trước webcam. AI1 health, các trang web và hợp đồng API đã được kiểm tra mà không bật camera. Xem `reports/ONNX_HASH_AUDIT_20261129.md` để biết so sánh trực tiếp với ONNX trong gói Colab cuối.


Database privilege audit (2026-11-29): MariaDB is using the clone-local datadir at `<clone root>\runtime\mariadb\database`, port 3311. Account `pbl4_clone_app` has global `USAGE` only and SELECT/INSERT/UPDATE/DELETE grants only on `pbl4_arcface_finetuned_test` and `pbl4_buffalo_original_test`; no grant to any production schema was found. The application default write gate remains off.
