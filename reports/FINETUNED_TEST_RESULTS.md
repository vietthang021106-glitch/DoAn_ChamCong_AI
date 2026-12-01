# Kết quả kiểm thử bản clone ArcFace Fine-tuned

Ngày kiểm tra: 2026-11-28
Kết luận tổng: **PARTIAL**. Các kiểm tra mã và dịch vụ clone đạt; luồng camera thật, enrollment nhân viên và ghi chấm công chưa được kiểm chứng.

## PASS

- Fine-tuned ONNX tồn tại; SHA-256 khớp `model_profiles.json`: `38bcf8038914effe0b6172012d5d76dbf183c5c5025edac0ee7656cdec1e1373`.
- ONNX Runtime load/inference 512D hữu hạn và chuẩn hóa L2 đã được kiểm chứng trước đó trên ảnh tổng hợp DigiFace; health đang chạy trả `model_ready=true`, `gallery_ready=true`, `embedding_dimensions=512` và đúng SHA.
- Web clone `http://127.0.0.1:8081/?action=login`: HTTP 200, form đăng nhập có mặt.
- Gallery endpoint nội bộ: HTTP 200; gallery trả rỗng vì database clone không có nhân viên/embedding.
- AI1 health: HTTP 200, `buffalo_l_finetuned`; zero nhân viên; ngưỡng tham chiếu 0,2591921687.
- Các dịch vụ đang nghe loopback trên 8081 (PHP), 5100 (camera relay), 5101 (AI1), 3311 (MariaDB). Command line/PID được xác nhận trỏ vào clone; `runtime/clone_services.json` đã cập nhật.
- MariaDB datadir nằm dưới `<clone root>\runtime\mariadb\database`; hai schema Fine-tuned/Original tách biệt, mỗi schema 15 bảng và không có dòng trong `NhanVien`, `FaceEmbedding`, `ChamCong`.
- Kiosk write gate trả HTTP 423 cho yêu cầu ghi attendance khi `KIOSK_ATTENDANCE_WRITES_ENABLED=0` trong lần kiểm thử tích hợp trước; không có ghi attendance.
- Python allowlisted unit/integration tests: **77 PASS, 0 FAIL** (`pytest -q -p no:cacheprovider`, chạy từ thư mục clone).
- PHP kiểm thử an toàn không cần dữ liệu DB: **17 PASS, 0 FAIL**. `test_scan_history.php` được loại khỏi lượt tự động vì cần dữ liệu nhân viên/ca/thiết bị thật.
- PHP lint: **73 PASS, 0 FAIL**.
- Clone stop-script validate-only: PHP, camera API, AI1 và datadir MariaDB đều được đối chiếu PID, thời điểm tạo, command line, loopback port và datadir; không dừng dịch vụ.
- Database allowlist regression test chặn host/port/database/user/password ngoài phạm vi clone.

## NOT TESTED

- Camera vật lý, preview MJPEG và luồng relay frame: không gọi endpoint mở camera trong lượt này.
- AUTO Enrollment 5 tư thế với người thử nghiệm được cho phép; lưu/nạp gallery có embedding thật.
- Nhận diện người đã đăng ký và từ chối người lạ bằng camera/webcam thực.
- Hai nhân viên thật, ánh sáng/góc mặt thực tế, check-in/check-out hoàn chỉnh, phân ca, chống ghi trùng và ảnh bằng chứng.
- Tải/ghi dữ liệu thực vào DB clone; DB cố ý để trống và ghi attendance đang khóa.
- Legacy Flask endpoints dùng SQL Server: không có SQL Server database test được tạo; chúng không được phép trỏ về SQL Server production.
- Kết quả hiệu năng camera end-to-end trên phần cứng triển khai.

Một lần chạy nhầm lệnh pytest khi thư mục hiện hành là production đã nạp script kiểm thử thủ công ở production. Camera index 0 không khả dụng; kết nối SQL Server thất bại trước thao tác DB. Không có production file/database nào được sửa. Sau đó toàn bộ lượt test được chạy lại đúng từ thư mục clone với allowlist.

## Cảnh báo chất lượng mô hình

Các số liệu dưới đây đến từ DigiFace tổng hợp, không phải phép thử người thật. Independent-test audit báo 50 gallery identities, 3537 known probes và 3582 unknown probes. Threshold giữ từ validation gallery 5 người.

- Buffalo-L gốc: known accuracy 92,96%, unknown rejection 65,24%, FAR 34,76%, FRR 3,53%, open-set accuracy 79,01%, Macro-F1 0,81555.
- Fine-tuned: known accuracy 95,65%, unknown rejection 57,04%, FAR 42,96%, FRR 1,58%, open-set accuracy 76,22%, Macro-F1 0,80491.

Fine-tuned giảm nhầm từ chối người đã biết nhưng tăng chấp nhận người lạ. Nguồn test vẫn là cùng họ dữ liệu DigiFace; không đủ kết luận về nhân viên/webcam thật. Fine-tuned không được coi là mô hình an toàn cho chấm công.

## Artifact và cách mở

- Web clone: `http://127.0.0.1:8081/?action=login`
- AI1 health: `http://127.0.0.1:5101/health`
- Báo cáo tích hợp: `reports/FINETUNED_INTEGRATION.md`
- Model Fine-tuned: `models/finetuned/iresnet50_arcface_final.onnx`
- Model gốc fallback: `models/buffalo_l/w600k_r50.onnx`
- Log dịch vụ: `runtime/logs/`
- Hướng dẫn bật lại profile: `scripts/start_test_clone.ps1 -ModelProfile finetuned|original`

Production không bị thay đổi; không có commit/push.

## Bổ sung xác minh 2026-11-29

- Đối chiếu trực tiếp member ONNX trong gói kết quả Colab cuối với clone và thư mục kết quả huấn luyện: SHA-256 khớp byte-for-byte. Chi tiết và nhận dạng ZIP cũ: `reports/ONNX_HASH_AUDIT_20261129.md`.
- Bộ kiểm thử giao diện JavaScript: **19 PASS, 0 FAIL**.
- HTTP safety checks: **15 PASS**; các endpoint ghi enrollment hoàn tất/xóa, CRUD, thiết bị, sensor và attendance đều trả 423 khi test-write mode tắt. AI1 health trả 200; endpoint ảnh tĩnh trả 409 theo hợp đồng yêu cầu ba snapshot mới.
- Web login bằng tài khoản demo riêng: 200; dashboard và kiosk page: 200. Không bắt đầu phiên camera.
- Database sau các kiểm tra vẫn có 0 dòng NhanVien/FaceEmbedding/ChamCong ở cả hai schema.
- Thêm cổng mặc định khóa `CLONE_TEST_DB_WRITES_ENABLED=0`; chỉ lệnh launcher có `-EnableTestDbWrites` mới mở ghi trong database clone đã allowlist. Kiosk attendance vẫn bị khóa riêng (`KIOSK_ATTENDANCE_WRITES_ENABLED=0`).
- ONNX model→embedding→MAX Cosine smoke PASS trên crop DigiFace tổng hợp trong bộ nhớ. SCRFD không phát hiện mặt trên các crop 112×112 đã thử; detector và webcam thật vẫn NOT TESTED.


Database privilege audit (2026-11-29): MariaDB is using the clone-local datadir at `<clone root>\runtime\mariadb\database`, port 3311. Account `pbl4_clone_app` has global `USAGE` only and SELECT/INSERT/UPDATE/DELETE grants only on `pbl4_arcface_finetuned_test` and `pbl4_buffalo_original_test`; no grant to any production schema was found. The application default write gate remains off.
