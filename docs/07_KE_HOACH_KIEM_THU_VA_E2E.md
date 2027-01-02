# 07. KẾ HOẠCH KIỂM THỬ & KỊCH BẢN NGHIỆM THU E2E (TEST PLAN)

Tài liệu này quy định phạm vi kiểm thử tự động, danh sách tài khoản kiểm thử, kịch bản nghiệm thu liên thông 4 bước (E2E) và ma trận kiểm thử bảo mật GovTech cho hệ thống **G1.8 — Quản lý An toàn PCCC TP. Hồ Chí Minh** trước mốc Demo Giữa kỳ (Tuần 9) và Bảo vệ Cuối kỳ.

---

## 1. Mục tiêu & 4 Tầng Kiểm thử

| Tầng kiểm thử | Công cụ / Môi trường | Phạm vi & Mục tiêu đạt |
| :--- | :--- | :--- |
| **1. Kiểm thử đơn vị (Unit Test BE)** | Jest (`npm test` trong `backend-api`) | Kiểm tra toàn bộ nghiệp vụ cốt lõi: tính điểm rủi ro 4 nhóm, phân quyền/phạm vi địa bàn, lịch kiểm tra & múi giờ VN (`UTC+7`), biên bản PC03, vi phạm/sự cố, hồ sơ điện tử, CORS whitelist, API công khai & StorageService. **Yêu cầu: 100% PASS (hiện 72 suites / 568 tests đạt, 0 bài bỏ qua).** |
| **2. Kiểm tra kiểu & Đóng gói (Build Gate)** | TypeScript (`tsc --noEmit`), NestJS Build, Vite Build | Chạy trên cả Backend và Frontend trong git worktree tách biệt trước mỗi lần merge vào `develop` và tự động qua GitHub Actions CI. **Yêu cầu: 0 lỗi TypeScript, 0 lỗi build.** |
| **3. Kiểm thử Bảo mật & Phân quyền (API/Security QA)** | Kịch bản gọi API trực tiếp + Swagger trên Neon DB | Kiểm tra tách cổng đăng nhập, MFA TOTP, chống Brute-force (khóa 15 phút), chống IDOR theo địa bàn/chủ sở hữu, Rate Limit `/api/public`, ẩn thông tin nhạy cảm (PII) và Presigned URL hết hạn sau 5 phút. |
| **4. Kiểm thử Luồng liên thông (E2E UI + DB)** | Trình duyệt thực tế (Desktop & Mobile) kết nối Neon Cloud DB | Chạy thông suốt 4 bước nghiệp vụ trên cơ sở mẫu **Công ty CP SX Nhựa Duy Tân (`CS-HCM-BTA-001`)**: `58 → 66 → 58`, đổi màu bản đồ GIS và xác thực mã QR biên bản PC03. |

---

## 2. Bộ 7 Tài khoản Demo & Phạm vi Kiểm thử (Đồng bộ `prisma/seed.ts`)

*(Lưu ý: Trước khi chạy tổng duyệt E2E trên Neon Cloud DB, cần chạy `npx prisma db seed` để đồng bộ cấu hình MFA mẫu và hạn khắc phục mới nhất).*

| Vai trò | Email đăng nhập | Cổng đăng nhập | Phạm vi địa bàn / Cơ sở | MFA (TOTP) | Mục đích kiểm thử chính |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **`ADMIN`** | `admin@pccc.gov.vn` | `/admin-portal/login` | Toàn TP.HCM (40 cơ sở) | Bật | Quản trị người dùng, khóa/mở khóa, toàn quyền nghiệp vụ & Dashboard |
| **`LEADER`** | `lanhdao@pccc.gov.vn` | `/admin-portal/login` | Toàn TP.HCM (`areaCode = null`) | Bật | Lập lịch, phê duyệt biên bản PC03, nghiệm thu vi phạm, ghi đè rủi ro |
| **`LEADER`** | `lanhdao.q7@pccc.gov.vn` | `/admin-portal/login` | `Quận 7, TP. Thủ Đức` | Bật | Kiểm thử cô lập địa bàn Lãnh đạo (không thấy/duyệt cơ sở ngoài địa bàn) |
| **`INSPECTOR`** | `canbo@pccc.gov.vn` | `/admin-portal/login` | `Quận 1, Quận 3, Bình Tân` | Tắt | Thực hiện kiểm tra PC03 tại Nhựa Duy Tân (`CS-HCM-BTA-001`) & Rex Sài Gòn; nghiệm thu vi phạm |
| **`INSPECTOR`** | `canbo2@pccc.gov.vn` | `/admin-portal/login` | `Quận 7, TP. Thủ Đức` | Tắt | Kiểm thử chống IDOR chéo địa bàn (bị chặn `403` khi mở Nhựa Duy Tân ở Bình Tân) |
| **`OWNER`** | `chucoso@duytan.com` *(cấp trực tiếp trên Web)* | `/doanh-nghiep/login` | Cơ sở `CS-HCM-BTA-001` (Nhựa Duy Tân) | Không | Demo cấp tài khoản & đổi mật khẩu lần đầu; nộp ảnh minh chứng khắc phục vi phạm (Bước 2 E2E), xem hồ sơ điện tử |
| **`OWNER`** | `chucoso@rexsaigon.vn` | `/doanh-nghiep/login` | Cơ sở `CS-HCM-Q1-001` (Rex Sài Gòn) | Không | Kiểm thử chống IDOR giữa 2 chủ cơ sở (bị chặn `403` khi truy cập Nhựa Duy Tân) |

---

## 3. Kịch bản Nghiệm thu Liên thông 4 Bước (E2E Demo Giữa kỳ)

Đối tượng chuẩn: **Công ty CP Sản xuất Nhựa Duy Tân (`CS-HCM-BTA-001`, Bình Tân)** — mức nền khi không có vi phạm mở là **58 điểm (`MEDIUM` — Màu Vàng)**.
*(Lưu ý dữ liệu `seed.ts` Phương án B: Khi chạy `npx prisma db seed`, hệ thống dọn sạch dữ liệu cũ theo thứ tự khóa ngoại và nạp sẵn **6 tài khoản + 39 cơ sở nền**, để trống `CS-HCM-BTA-001` và `chucoso@duytan.com` để trình diễn trực tiếp từ đầu trên Web: Nhập Excel `docs/demo/Mau_Import_Nhua_Duy_Tan_CS-HCM-BTA-001.xlsx` [67đ] → Thêm 09 bình MFZ4 [chốt nền **58đ MEDIUM**] → Cấp tài khoản `chucoso@duytan.com` & đổi mật khẩu lần đầu → Chạy trọn chu trình Bước 1A → 1B → 1C → 2 → 3 → 4: **58 → 66 → 58**).*

| Bước | Tác nhân | Thao tác thực hiện trên hệ thống | Kết quả mong đợi (Tiêu chí Đạt) |
| :---: | :--- | :--- | :--- |
| **1A** | `LEADER` (`lanhdao@pccc.gov.vn`) | Đăng nhập `/admin-portal/login` + xác thực OTP 2FA → vào `/schedules` tạo lịch kiểm tra cho `CS-HCM-BTA-001`, phân công `canbo@pccc.gov.vn` (đảm bảo báo trước ≥ 3 ngày làm việc nếu là lịch định kỳ). | Lịch mới ở trạng thái `PLANNED`, hiển thị trên cả dạng Bảng và Lịch tháng. |
| **1B** | `INSPECTOR` (`canbo@pccc.gov.vn`) | Mở lịch kiểm tra → vào màn hình biên bản PC03 (`/inspections/:scheduleId`), chấm 1 tiêu chí `FAIL` (**`TC-07`** — bình chữa cháy xách tay đủ số lượng, áp suất kim đồng hồ ở vạch xanh / ghi chú MFZ4 hết áp lực — mức `MAJOR`), các tiêu chí còn lại chấm `PASS`, kiểm tra lưu nháp → bấm **Nộp duyệt**. | Biên bản chuyển sang `SUBMITTED`, không mất dữ liệu khi tải lại trang. |
| **1C** | `LEADER` (`lanhdao@pccc.gov.vn`) | Mở biên bản chờ duyệt → bấm **Phê duyệt (APPROVED)** → bấm **In/Xuất PDF PC03**. | - Tự động sinh 1 vi phạm `MAJOR` (`OPEN`).<br>- Điểm rủi ro nhảy **58 (`MEDIUM`) → 66 (`HIGH`)**, ghi 1 dòng `INSPECTION_APPROVED` vào `RiskScoreHistory`.<br>- Lịch kiểm tra chuyển `COMPLETED`, cập nhật `lastInspectedAt` & tự tính `nextInspectionDue`, sinh `pdfHash` SHA-256 gắn mã QR trên file PDF.<br>- Bản đồ `/map` đổi pin Nhựa Duy Tân sang **Màu Đỏ (`HIGH`)**. |
| **2** | `OWNER` (`chucoso@duytan.com`) | Đăng nhập `/doanh-nghiep/login` → mở Chi tiết cơ sở `CS-HCM-BTA-001` → **Tab Vi phạm** → bấm **Nộp ảnh minh chứng khắc phục** (ảnh JPG/PNG ≤ 10MB + ghi chú). | - Gọi `POST /api/violations/:id/evidences` thành công.<br>- Lưu bản ghi `ViolationEvidence` (`accessLevel: OFFICER_AND_OWNER`).<br>- Trạng thái vi phạm chuyển sang **`FIXING` (Chờ nghiệm thu)**; điểm rủi ro **chưa giảm** (vẫn 66đ). |
| **3** | `INSPECTOR` / `LEADER` | Vào `/violations-incidents` → mở chi tiết vi phạm `FIXING` → xem ảnh minh chứng chủ cơ sở vừa nộp → bấm **Xác nhận nghiệm thu (Đạt)**. | - Ảnh hiển thị rõ qua **Presigned URL 5 phút** (`GET /api/violations/:id`).<br>- Gọi `POST /api/violations/:id/verify-resolve` (`decision: APPROVED`) thành công.<br>- Vi phạm chuyển sang **`RESOLVED`**, lưu `resolvedAt` & `resolutionNote`. |
| **4** | Hệ thống & Người dân | Kiểm tra lại Chi tiết cơ sở, Bản đồ GIS `/map`, Dashboard `/dashboard` và mở **cửa sổ ẩn danh** vào `/tra-cuu`. | - Điểm rủi ro tự động hạ **66 (`HIGH`) → 58 (`MEDIUM`)**; bảng `RiskScoreHistory` hiển thị đủ chuỗi **58 → 66 → 58**.<br>- Bản đồ `/map` đổi màu Nhựa Duy Tân từ **Đỏ → Vàng**.<br>- Trên `/tra-cuu`: lọc **Quận Bình Tân** tìm thấy Nhựa Duy Tân (không lộ SĐT/email chủ cơ sở); nhập/quét mã QR `?pdfHash=...` trả kết quả **Biên bản PC03 hợp lệ**. |

---

## 4. Ma trận Kiểm thử Bảo mật GovTech & Biên lỗi (Security QA)

| Mã TC | Nhóm bảo mật | Kịch bản kiểm thử | Kết quả bắt buộc |
| :--- | :--- | :--- | :--- |
| **SEC-01** | Cấm tự đăng ký & Cấp phát 2 tầng | Gọi `POST /api/auth/register`; gọi `POST /api/users/staff` bằng tài khoản khác `ADMIN` hoặc truyền nhầm vai trò `OWNER` *(bổ sung ở Tuần 10 `G18-OPT`)* | `auth/register` trả về `404` / `403`; `users/staff` chặn `403` với vai trò không phải `ADMIN` và chặn `400` nếu truyền `OWNER`. |
| **SEC-02** | Tách cổng đăng nhập | Dùng tài khoản `OWNER` đăng nhập ở `/admin-portal/login` hoặc `INSPECTOR` đăng nhập ở `/doanh-nghiep/login` | Bị từ chối (`401`/`403`), không cấp JWT. |
| **SEC-03** | Xác thực 2 lớp (MFA) | Đăng nhập `admin@pccc.gov.vn`, `lanhdao@pccc.gov.vn`, `lanhdao.q7@pccc.gov.vn` bằng mật khẩu đúng | Trả về `{ mfaRequired: true, tempToken }`; chỉ cấp Access Token sau khi gọi `POST /api/auth/2fa/verify` với mã `code` TOTP hợp lệ. |
| **SEC-04** | Chống Brute-force | Nhập sai mật khẩu 5 lần liên tiếp trên cùng 1 tài khoản | Tài khoản bị khóa tạm **15 phút** (`lockedUntil`), ghi nhận sự kiện vào `AuditLog`. |
| **SEC-05** | Chống IDOR địa bàn | `canbo2@pccc.gov.vn` (Quận 7, Thủ Đức) gọi xem/sửa/nghiệm thu cơ sở hoặc vi phạm tại Bình Tân (`CS-HCM-BTA-001`) | Trả về `403 Forbidden`. |
| **SEC-06** | Chống IDOR Chủ cơ sở | `chucoso@rexsaigon.vn` gọi xem hồ sơ hoặc nộp ảnh minh chứng cho vi phạm của `CS-HCM-BTA-001` | Trả về `403 Forbidden`. |
| **SEC-07** | Chặn leo thang quyền | `OWNER` tự gọi `POST /api/violations/:id/verify-resolve` hoặc `POST /api/documents/upload` | Trả về `403 Forbidden`. |
| **SEC-08** | Kiểm soát tệp & Presigned URL | Upload file giả mạo phần mở rộng (VD: `.exe` đổi tên thành `.png`) hoặc dung lượng > 10MB qua `/documents/upload`, `/violations/:id/evidences`, `/inspections/:scheduleId/evidences`; kiểm tra URL xem ảnh | Từ chối `400 Bad Request` (sai định dạng / magic bytes) hoặc `413 Payload Too Large` (vượt quá 10MB tại tầng Multer). Link xem tệp hết hạn sau **5 phút**, không mở thư mục tĩnh công khai. |
| **SEC-09** | Bảo mật Cổng Công khai | Gọi `GET /api/public/facilities` > 30 lần/phút từ cùng 1 IP (kể cả khi giả mạo xoay header `X-Forwarded-For`); kiểm tra toàn bộ JSON trả về của `facilities` và `inspections/verify` | Vượt ngưỡng trả `429 Too Many Requests` (không thể vượt bằng `X-Forwarded-For`). JSON tuyệt đối không chứa `ownerName`, `ownerPhone`, `ownerEmail`, `ownerUserId`, `assignedInspectorId` hay `conclusion` nội dung vi phạm. |
| **SEC-10** | Chuẩn hóa lọc quận/huyện | Gọi `GET /api/public/facilities?district=Quận 1`, `?district=Quận Bình Tân`, `?district=TP.Thủ Đức` | `Quận 1` **không** dính `Quận 10`/`11`; `Quận Bình Tân` khớp `Bình Tân`; `TP.Thủ Đức` và `TP. Thủ Đức` đều khớp. |

---

## 5. Quy trình Xác minh Trước khi Merge PR (DoD Checklist)

Trước khi Leader phê duyệt bất kỳ Pull Request nào vào nhánh `develop`, phải vượt qua đầy đủ các bước sau trên worktree độc lập:

1. **Kiểm tra xung đột & ranh giới thư mục:** `git merge-tree` không có conflict; PR chỉ sửa đúng thư mục phân công của Role.
2. **Backend (`backend-api`):**
   ```powershell
   npm ci --no-audit --no-fund
   npx prisma generate
   npx tsc --noEmit
   npm test
   npm run build
   ```
3. **Frontend (`frontend-web`):**
   ```powershell
   npm ci --no-audit --no-fund
   npx tsc --noEmit
   npm run build
   ```
4. **Kiểm tra bản đóng gói thật (Production Preview Gate trước Demo):** Cấu hình `VITE_DOCUMENT_STORAGE_ORIGINS` trong `frontend-web/.env` và `CORS_ORIGINS` trong `backend-api/.env`, chạy `npm run build` và `npm run preview`, mở trình duyệt thật bật F12 (0 lỗi Console đỏ, 0 request `404`/`500` ngầm kể cả `/favicon.ico`) xác nhận xem trước/tải xuống hồ sơ điện tử FR-08 và toàn luồng E2E `67 → 58 → 66 → 58` hoạt động mượt mà.
