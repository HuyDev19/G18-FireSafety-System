# 05. HỢP ĐỒNG GIAO TIẾP API (API CONTRACTS), BẢO MẬT & KỊCH BẢN DEMO

## 1. Quy chuẩn Định dạng RESTful API Chung
- **Base URL:** `http://localhost:3000/api` (Tài liệu Swagger UI tự động tại: `http://localhost:3000/api/docs`).
- **Format JSON Trả về Bắt buộc:**
  ```json
  {
    "success": true,
    "message": "Thao tác thành công",
    "data": { ... },
    "meta": { "page": 1, "limit": 20, "total": 45 }
  }
  ```

---

## 2. Danh mục Endpoints Cốt lõi & Ma trận Phân quyền (RBAC)

*(Ghi chú: Kiểm tra quyền phải thực hiện ở cả `@RolesGuard` lẫn kiểm tra phạm vi dữ liệu `areaCode`/`assignedInspectorId`/`ownerUserId` trong tầng Service).*

| Phân hệ (FR) | Method & Endpoint chính | Quyền được phép gọi | Ghi chú Hợp đồng Dữ liệu & Nghiệp vụ Chuẩn BA |
| :--- | :--- | :--- | :--- |
| **FR-01: Auth & Users (Cổng Nội bộ & Cổng Doanh nghiệp)** | `POST /api/auth/internal/login`<br>`POST /api/auth/2fa/verify`<br>`POST /api/auth/owner/login`<br>`POST /api/users/staff`<br>`POST /api/users/provision-owner`<br>`POST /api/auth/refresh`<br>`PATCH /api/auth/change-password`<br>`POST /api/users/:id/reset-password`<br>`GET /api/users`<br>`PATCH /api/users/:id/status` | Cán bộ/Admin (`internal/login`, `2fa/verify`)<br>Chủ cơ sở (`owner/login`)<br>Chỉ `ADMIN` (`POST /api/users/staff`, `PATCH /users/:id/status`)<br>`ADMIN`, `LEADER`, `INSPECTOR` (`provision-owner` theo địa bàn)<br>`ADMIN`, `INSPECTOR` (Reset MK)<br>Authenticated (Đổi MK, Refresh) | - **Tuyệt đối không có API tự đăng ký (`POST /api/auth/register` -> 404/403)**.<br>- `internal/login` & `2fa/verify`: Nếu tài khoản bật 2FA trả về `{ mfaRequired: true, tempToken }`, xác thực TOTP 6 số mới cấp Access/Refresh Token.<br>- `POST /api/users/staff` *(mở rộng hoàn thiện UI & chuẩn hóa ở Tuần 10 `G18-OPT`)*: Chỉ `ADMIN` khởi tạo nhân sự nội bộ (`INSPECTOR`, `LEADER` — chặn truyền `OWNER`), chọn địa bàn Quận/Huyện chuẩn NFC, tùy chọn cấu hình 2FA và trả mật khẩu tạm một lần (`mustChangePassword = true`).<br>- `provision-owner`: Cấp tài khoản gắn `facilityId`, trả mật khẩu tạm `temporaryPassword`, bật `mustChangePassword = true`.<br>- `POST /api/auth/refresh`: Gia hạn cặp Token *(Tuần 10 nâng cấp tự xoay phiên ngầm tại `apiClient` không làm mất hộp thoại đang mở)*.<br>- Khóa tạm 15 phút nếu sai mật khẩu 5 lần liên tiếp trên bất kỳ cổng nào. |
| **FR-02 & 03: Cơ sở & Điểm Rủi ro** | `GET /api/facilities`<br>`GET /api/facilities/:id`<br>`POST/PATCH /api/facilities`<br>`POST /api/facilities/:id/override-risk`<br>`POST /api/facilities/import-excel` | Xem: `ADMIN`, `LEADER`, `INSPECTOR` (được giao), `OWNER` (theo `ownerUserId`)<br>Tạo/Sửa: `ADMIN`, `INSPECTOR` | Khi tạo/sửa tự động gọi `calculateRiskScoreAndLevel` cập nhật `riskScore` (0-100) và `riskLevel` (`LOW`, `MEDIUM`, `HIGH`). |
| **FR-04: Thiết bị PCCC** | `GET /api/facilities/:id/equipments`<br>`POST/PATCH/DELETE /api/equipments` | `ADMIN`, `INSPECTOR` (Xem thêm: `LEADER`, `OWNER`) | Hỗ trợ query `?expiringWithinDays=30` để lọc thiết bị sắp hết hạn kiểm định. |
| **FR-05: Lịch Kiểm tra** | `GET /api/schedules`<br>`POST /api/schedules`<br>`PATCH /api/schedules/:id/status` | Tạo/Phân công: `ADMIN`, `LEADER`<br>Xem lịch được giao: `INSPECTOR` | - Hỗ trợ lọc theo khoảng thời gian (lịch tháng/tuần) và trạng thái quá hạn (`OVERDUE`).<br>- Lịch Định kỳ (`PERIODIC`) bắt buộc báo trước tối thiểu **3 ngày làm việc** theo múi giờ `Asia/Ho_Chi_Minh` (`UTC+7`, NĐ 105/2025/NĐ-CP Điều 14).<br>- Lịch chỉ chuyển trạng thái **`COMPLETED`** khi Leader duyệt biên bản (`APPROVED`), chặn dời/hủy lịch đã `COMPLETED`/`CANCELLED`. |
| **FR-06: Thực hiện Kiểm tra & Duyệt** | `GET /api/inspections`<br>`GET /api/inspections/:id`<br>`GET /api/inspections/criteria`<br>`PATCH /api/inspections/:scheduleId/draft`<br>`POST /api/inspections/:scheduleId/evidences`<br>`POST /api/inspections/:scheduleId/submit`<br>`PATCH /api/inspections/:id/approve` | Xem danh sách/chi tiết: `ADMIN`, `LEADER`, `INSPECTOR` (cùng địa bàn), `OWNER` (chỉ danh sách biên bản `APPROVED` của cơ sở mình)<br>Thực hiện, tải ảnh & Nộp: `INSPECTOR`<br>Phê duyệt / Trả lại: `ADMIN`, `LEADER` | - **Chống mất dữ liệu hiện trường:** Frontend tự động lưu nháp Checklist vào `localStorage` mỗi khi tick chọn và hỗ trợ lưu bản nháp (`DRAFT`).<br>- **Ảnh minh chứng hiện trường (Tuần 10 `G18-OPT`):** Cán bộ chụp/tải ảnh (`JPG/PNG <= 10MB`, kiểm tra Magic Bytes) qua `POST /api/inspections/:scheduleId/evidences` gắn vào `InspectionItem.imageUrls` (tối đa 10 ảnh/tiêu chí) lưu trên bucket private và xem qua **Presigned URL 5 phút** khi Lãnh đạo phê duyệt đối chiếu *(không nhúng ảnh vào phôi in PDF PC03 / `pdfHash` và ẩn tuyệt đối khỏi API Công khai)*.<br>- Khi `submit`: Kiểm tra đủ tiêu chí bắt buộc & hạn khắc phục (từ ngày kế tiếp theo giờ VN `UTC+7`), nhắc điền đủ thông tin phôi in hành chính, tính điểm Checklist lượt kiểm tra và chuyển trạng thái `SUBMITTED` chờ Lãnh đạo xét duyệt.<br>- Khi `approve` (`APPROVED`): Khóa chỉnh sửa, sinh mã xác thực `pdfHash` SHA-256, **tự động sinh `Violation` (`OPEN`)** cho các mục `FAIL`, chuyển lịch sang `COMPLETED`, cập nhật `lastInspectedAt` + tự tính `nextInspectionDue`, tính lại điểm rủi ro 4 nhóm (`INSPECTION_APPROVED`) & ghi `AuditLog`. |
| **FR-07: Vi phạm & Sự cố (Luồng 2 bước)** | `GET /api/violations`<br>`GET /api/violations/:id`<br>`POST /api/violations/:id/evidences`<br>`POST /api/violations/:id/verify-resolve`<br>`GET/POST /api/incidents` | Nộp ảnh minh chứng (`evidences`): `OWNER` (đúng `ownerUserId`), `ADMIN`, `INSPECTOR` (đúng địa bàn)<br>Nghiệm thu (`verify-resolve`): `ADMIN`, `LEADER`, `INSPECTOR` (đúng địa bàn — cấm `OWNER`)<br>Sự cố (`incidents`): `ADMIN`, `LEADER` (xem), `INSPECTOR` (xem/ghi nhận đúng địa bàn) | - **Bước 1 (`POST /api/violations/:id/evidences`):** Chủ cơ sở tải ảnh minh chứng khắc phục (`JPG/PNG <= 10MB`) + ghi chú *(Tuần 10 nâng cấp Phương án B nhận thêm `remediationData` JSON có cấu trúc theo 6 nhóm tiêu chí PC03 & gắn `criteriaId` chống sinh trùng)* -> Lưu `ViolationEvidence` (`accessLevel: OFFICER_AND_OWNER`), đổi trạng thái `OPEN`/`OVERDUE` -> **`FIXING` (Chờ nghiệm thu)**, chưa trừ điểm rủi ro.<br>- **Bước 2 (`POST /api/violations/:id/verify-resolve`):** Cán bộ/Lãnh đạo xem ảnh qua Presigned URL 5 phút và gửi `decision: APPROVED | REJECTED` (bắt buộc `reviewNote` khi từ chối). Khi `APPROVED` -> **`RESOLVED`**, tự động tính lại `riskScore` (Nhựa Duy Tân: **66 → 58**).<br>- Khi ghi nhận sự cố mới (`POST /api/incidents`), tự động kích hoạt tính lại rủi ro (`INCIDENT_REPORTED`, +10đ Nhóm 4, trần 25đ). |
| **FR-08: Hồ sơ Điện tử & Lưu trữ tệp** | `POST /api/documents/upload`<br>`GET /api/facilities/:facilityId/documents`<br>`GET /api/documents`<br>`GET /api/documents/:id`<br>`GET /api/documents/:id/download`<br>`DELETE /api/documents/:id`<br>`GET /api/storage/local/:token` | Upload/Xóa: `ADMIN`, `INSPECTOR` (đúng địa bàn)<br>Xem/Tải: `ADMIN`, `LEADER`, `INSPECTOR`, `OWNER` (chống IDOR theo phạm vi)<br>`storage/local/:token`: Signed token hết hạn sau 5 phút (fallback khi `STORAGE_DRIVER=local`) | Chỉ nhận file `PDF/JPG/PNG` <= 10MB (kiểm tra magic bytes), lưu vào `StorageService` (MinIO/S3 **bucket `pccc-documents` PRIVATE** hoặc local fallback không mở static folder), cấp **Presigned URL 5 phút**, tăng `version` nếu tải bản mới và ghi `AuditLog`. |
| **FR-09: Bản đồ số PCCC** | `GET /api/facilities/map-markers` | `ADMIN`, `LEADER`, `INSPECTOR` (phạm vi được giao) | Trả về mảng nhẹ gồm `id`, `code`, `name`, `latitude`, `longitude`, `riskScore`, `riskLevel`, `status`, `hasOpenViolation`. |
| **FR-10 & 11: Báo cáo & Dashboard** | `GET /api/reports/dashboard-summary`<br>`GET /api/reports/statistics`<br>`GET /api/reports/export-excel` | `ADMIN`, `LEADER`, `INSPECTOR` (theo phạm vi) | Tổng hợp số liệu KPI (RepeatableRead snapshot), biểu đồ ECharts phân bố rủi ro/quận/huyện/xu hướng và xuất báo cáo `.xlsx` (giai đoạn mở rộng). |
| **FR-16: Tra cứu Công khai & Xác thực QR PC03** | `GET /api/public/facilities`<br>`GET /api/public/facilities/:id`<br>`GET /api/public/inspections/verify?pdfHash=...` | `PUBLIC` (Không cần Token, Rate Limit 30 req/phút/IP) | - **Chỉ trả về:** `id`, `code`, `name`, `facilityTypeName`, `address`, `ward`, `district`, `province`, `latitude`, `longitude`, `riskLevel`, `status`, `complianceStatus`, `lastInspectedAt` (tuyệt đối ẩn thông tin chủ cơ sở/nội bộ).<br>- Chuẩn hóa lọc quận/huyện giữa tiền tố hành chính FE (`Quận Bình Tân`, `TP. Thủ Đức`, `TP.Thủ Đức`) và tên ngắn CSDL (`Bình Tân`), chống dính nhầm quận đánh số (`Quận 1` vs `Quận 10`).<br>- `inspections/verify`: Xác thực mã SHA-256 trên mã QR biên bản PC03 (`VALID` / `NOT_FOUND` / `INVALID_FORMAT`). |

---

## 3. Checklist Bảo mật GovTech Bắt buộc (Security Checklist)

1. **Phân tách Cổng & Phân vùng Mạng (Network Segmentation & Portal Isolation):**
   - Tách biệt hoàn toàn 3 luồng: Cổng Nội bộ PCCC (`/admin-portal/login`), Cổng Doanh nghiệp (`/doanh-nghiep/login`), và Cổng Tra cứu Dân sự (`/tra-cuu`).
   - Cổng Nội bộ bắt buộc kiểm tra IP Whitelist/VPN mạng công an chuyên dùng và áp dụng xác thực 2 bước (MFA).

2. **Cấp phát Định danh Tập trung 2 Tầng (Zero Self-Registration / Identity Provisioning):**
   - Nghiêm cấm hoàn toàn tính năng tự do đăng ký tài khoản (`POST /api/auth/register` bị cấm hoặc trả về 404/403).
   - **Tầng 1 (Nhân sự nội bộ):** Chỉ `ADMIN` được khởi tạo tài khoản Cán bộ / Lãnh đạo (`POST /api/users/staff`), phân vùng địa bàn từ danh mục Quận/Huyện chuẩn NFC (chặn truyền nhầm vai trò `OWNER`).
   - **Tầng 2 (Doanh nghiệp):** Mọi tài khoản `OWNER` (Chủ cơ sở) đều phải được Cán bộ kiểm tra/Lãnh đạo/Admin cấp phát định danh chính thức (`POST /api/users/provision-owner`) gắn liền với `facilityId` và lưu vết `provisionedById`.
   - Cấp mật khẩu ngẫu nhiên tạm thời và kích hoạt cờ `mustChangePassword = true` bắt buộc đổi mật khẩu ngay lần đầu.

3. **Bảo mật Đặc quyền Đa yếu tố (Privileged Access Management - PAM & MFA TOTP):**
   - Hỗ trợ xác thực 2 yếu tố TOTP (RFC 6238 - Google Authenticator / Microsoft Authenticator) cho toàn bộ tài khoản nội bộ (`ADMIN`, `LEADER`, `INSPECTOR`); trong bộ dữ liệu mẫu Demo bật mặc định `isTwoFactorEnabled = true` cho toàn bộ `ADMIN` và `LEADER`.
   - Secret key được mã hóa AES-256 trước khi lưu vào CSDL (`twoFactorSecret`).

4. **Cơ chế Phòng vệ Đa tầng Chống Brute-force & Khóa tài khoản:**
   - **Tầng 1 (Rate Limiting per IP):** Tối đa 5 yêu cầu đăng nhập/phút trên cùng 1 IP. Vượt ngưỡng trả về `HTTP 429 Too Many Requests`.
   - **Tầng 2 (Progressive Delay & CAPTCHA):** Thử sai từ lần 3 trở đi, hệ thống tăng độ trễ phản hồi (exponential backoff 1s - 2s - 4s) và yêu cầu xác thực CAPTCHA.
   - **Tầng 3 (Account Lockout & Security Audit):** Sai 5 lần liên tiếp sẽ tự động kích hoạt `isLocked = true` và `lockedUntil = NOW() + 15 phút`. Mọi lần thử sai và sự kiện khóa tài khoản đều được ghi log mức `CRITICAL` vào bảng `AuditLog`.

5. **Kiểm soát Quyền Dữ liệu (IDOR Prevention):**
   - Cán bộ (`INSPECTOR`) hoặc Chủ cơ sở (`OWNER`) truyền `facilityId` không thuộc phạm vi quyền quản lý (`areaCode` hoặc `ownerUserId`) phải bị chặn bằng mã lỗi `403 Forbidden` ngay tại tầng Service.

6. **Kiểm soát Tệp tải lên (FR-08):**
   - Kiểm tra MIME type thực tế (`PDF`, `JPG`, `PNG`) theo magic bytes và dung lượng `<= 10MB` (đối chiếu cả `file.size` lẫn `file.buffer.length`), đổi tên file ngẫu nhiên UUID trước khi lưu trữ vào MinIO/S3 **bucket `pccc-documents` (PRIVATE)**.
   - Sử dụng **Presigned URL** thời hạn ngắn (5 phút) sau khi xác thực quyền, kết hợp ghi nhận `AuditLog` cho mọi thao tác upload/tải xuống/xóa.

7. **Kiểm soát Nguồn gốc Truy cập (CORS Whitelist) & Chống Giả mạo IP Rate Limit:**
   - Backend chỉ cho phép các tên miền nằm trong danh sách trắng `CORS_ORIGINS` (mặc định môi trường dev: `http://localhost:5173,http://localhost:4173`), không mở phản chiếu tùy ý cho tên miền lạ.
   - `PublicRateLimitGuard` trên `/api/public/*` chống xoay/giả mạo header `X-Forwarded-For` và ẩn tuyệt đối PII cùng trường kết luận nội bộ (`conclusion`).

---

## 4. Đặc tả Ma trận Sự kiện Kích hoạt Cập nhật Điểm Rủi ro (FR-03 Trigger Matrix)

Căn cứ yêu cầu làm rõ của Thầy Long (Coordinator UTH), việc cập nhật điểm rủi ro và xếp loại nguy cơ cơ sở không diễn ra tùy tiện mà được kích hoạt bởi 5 sự kiện có điều kiện rõ ràng:

| Sự kiện Kích hoạt (Trigger Event) | Điều kiện Tiền đề | Quy tắc Tính toán & Nghiệp vụ Áp dụng | Kết quả Hệ thống Phải Lưu Trữ |
| :--- | :--- | :--- | :--- |
| **1. `INSPECTION_APPROVED`**<br>(Lãnh đạo duyệt Biên bản PC03) | Biên bản chuyển từ `SUBMITTED` sang `APPROVED` | - Gọi `calculateRiskScoreAndLevel` **tính lại toàn bộ 4 nhóm từ đầu**.<br>- Nhóm 4 chỉ đếm các vi phạm **chưa `RESOLVED`** trong 12 tháng (`MINOR`: `+3đ`, `MAJOR`/`CRITICAL`: `+8đ`, sự cố: `+10đ`), **chặn trần Nhóm 4 ở `25đ`** và tổng điểm ở `100đ`. | - Cập nhật `Facility.riskScore` & `Facility.riskLevel`.<br>- Lưu snapshot 4 nhóm vào `RiskAssessment` & tạo bản ghi `RiskScoreHistory` (`scoreBefore`, `scoreAfter`, `inspectionId`) cho Trend Chart.<br>- Ghi `AuditLog`. |
| **2. `VIOLATION_RESOLVED`**<br>(Cán bộ nghiệm thu khắc phục) | Cán bộ/Lãnh đạo xác nhận ảnh minh chứng đạt yêu cầu (`decision: APPROVED`), chuyển vi phạm sang `RESOLVED` | - Vi phạm đã `RESOLVED` không còn bị tính vào Nhóm 4.<br>- Gọi `calculateRiskScoreAndLevel` **tính lại toàn bộ 4 nhóm từ đầu** (tránh lệch số khi Nhóm 4 từng chạm trần 25đ).<br>- Tự động hạ mức nguy cơ (VD: Nhựa Duy Tân từ **66 (HIGH) → 58 (MEDIUM)**). | - Cập nhật `Facility.riskScore` & `Facility.riskLevel`.<br>- Cập nhật `Violation.resolvedAt` & `Violation.resolutionNote`.<br>- Lưu snapshot `RiskAssessment` & tạo bản ghi `RiskScoreHistory`.<br>- Đổi màu Marker trên Bản đồ GIS (FR-09). |
| **3. `INCIDENT_REPORTED`**<br>(Ghi nhận sự cố cháy nổ) | Cán bộ/Admin ghi nhận sự cố cháy nổ mới (`POST /api/incidents`) cho cơ sở | - Cộng `+10đ` vào Nhóm 4 (chặn trần `25đ`), gọi `calculateRiskScoreAndLevel` tính lại toàn bộ 4 nhóm. | - Cập nhật `Facility.riskScore` & `Facility.riskLevel`.<br>- Lưu `RiskAssessment`, `RiskScoreHistory` (`triggerEvent: INCIDENT_REPORTED`) và `AuditLog`. |
| **4. `EQUIPMENT_STATUS_CHANGED`**<br>(Thiết bị PCCC quá hạn/thay đổi) | Cronjob 06:00 sáng quét thấy thiết bị hết hạn hoặc thêm/sửa/xóa thiết bị bắt buộc | - Tính lại tỷ lệ thiếu hụt thiết bị PCCC theo công thức Nhóm 3 (Tối đa 25đ). | - Cập nhật `Facility.riskScore`.<br>- Tạo bản ghi `RiskScoreHistory` & `RiskAssessment`.<br>- Bắn thông báo cảnh báo `Notification` cho Cán bộ & Chủ cơ sở. |
| **5. `MANUAL_OVERRIDE`**<br>(Lãnh đạo can thiệp điểm số) | `LEADER` hoặc `ADMIN` ghi đè mức rủi ro trong trường hợp khẩn cấp | - Ghi nhận mức rủi ro mới và bật cờ `riskOverridden = true`.<br>- Bắt buộc nhập văn bản/lý do can thiệp. | - Cập nhật `Facility.riskLevel`.<br>- Tạo bản ghi `RiskScoreHistory` kèm `changeReason`.<br>- Ghi cảnh báo an ninh nghiệp vụ vào `AuditLog`. |

---

## 5. Quy chế Quản lý & Phân quyền Truy cập File Minh chứng Khắc phục Vi phạm (FR-07, FR-08)

Hệ thống PCCC GovTech không lưu ảnh bừa bãi mà quản lý file minh chứng như một thực thể hành chính có phân quyền nghiêm ngặt:

1. **Cấu trúc Dữ liệu Bắt buộc cho Mỗi File Minh chứng (`ViolationEvidence`):**
   * `violationId`: Thuộc vi phạm cụ thể nào (Liên kết khóa ngoại).
   * `uploadedById`: Ai là người tải lên (User ID).
   * `uploadedByRole`: Vai trò người nộp (`OWNER` tự nộp báo cáo khắc phục hoặc `INSPECTOR` chụp tại hiện trường tái kiểm).
   * `createdAt`: Thời điểm chính xác nộp file (Timestamp có giá trị pháp lý đối chiếu hạn chót `deadline`).
   * `accessLevel`: Quyền truy cập đồng bộ với Prisma schema (`OFFICER_ONLY` - chỉ Cán bộ xem; `OFFICER_AND_OWNER` - Chủ cơ sở & Cán bộ phụ trách; `PUBLIC_AUDIT` - Công khai kiểm toán).
   * **Quyền xác nhận nghiệm thu (`verify-resolve`):** Chỉ `ADMIN`, `LEADER`, hoặc `INSPECTOR` phụ trách địa bàn mới có quyền xác nhận đạt/trả lại ảnh minh chứng (ghi nhận `resolvedAt`, `resolutionNote` và `AuditLog` người xác nhận).
2. **Quy tắc Bảo mật Tệp tin (File Security Policy):**
   * File được lưu trữ trên cụm MinIO S3 bucket `pccc-documents` ở chế độ **Private (`none`)**.
   * Khi người dùng xem ảnh/biên bản, Backend kiểm tra quyền trong CSDL (chống IDOR). Nếu hợp lệ, Backend sinh **Presigned URL có thời hạn 5 phút** trỏ về `MINIO_PUBLIC_URL` để trình duyệt tải tệp. Hết 5 phút đường link tự hủy, ngăn chặn việc chia sẻ link trái phép ra ngoài.

---

## 6. Kịch bản Demo Bảo vệ 10 Phút Trước Hội đồng GTEL OTS (5 Thành viên)

1. **Phút 1 – 2 (Role 3 & Role 2 - Quản lý Cơ sở, Cấp tài khoản Chủ cơ sở & Chấm điểm Rủi ro Tự động):**
   * Đăng nhập Cổng Nội bộ `/admin-portal/login` bằng tài khoản Cán bộ PCCC (xác thực OTP 2FA).
   * Tạo mới cơ sở trên bản đồ, thêm thiết bị và cấp phát tài khoản Chủ cơ sở (`provision-owner`) cho doanh nghiệp quản lý cơ sở đó -> Hệ thống tự động chấm điểm rủi ro ban đầu là **58 điểm (Mức Trung bình - Màu Vàng)**.
2. **Phút 3 – 5 (Role 4 & Role 5 - Lập lịch, Kiểm tra Checklist & Tự sinh Vi phạm):**
   * Lãnh đạo tạo lịch phân công -> Cán bộ mở màn hình Kiểm tra trên điện thoại/tablet (tự động lưu nháp `localStorage`), đánh giá Checklist (tick `Không đạt` tiêu chí **`TC-07`** — Bình chữa cháy MFZ4 hết áp lực, các tiêu chí còn lại chấm `Đạt`) rồi bấm **Nộp** -> Lãnh đạo bấm **Duyệt**.
   * Hệ thống **tự động sinh bản ghi Vi phạm**, cộng điểm phạt làm điểm rủi ro nhảy lên **66 điểm (Tự động chuyển sang Mức Cao - Màu Đỏ)** và lưu vết vào `AuditLog`.
3. **Phút 6 – 7 (Role 1 - Bản đồ số PCCC):**
   * Mở Bản đồ số PCCC (`FR-09`), lọc các cơ sở có vi phạm mở -> Phóng tới cơ sở vừa chuyển sang **Chấm Đỏ**, trình diễn tính năng gom cụm (Clustering) 50 cơ sở và bật lớp **Heatmap rủi ro**.
4. **Phút 8 – 9 (Role 5 - Dashboard, Báo cáo Excel & In Biên bản PDF có QR):**
   * Mở Dashboard xem biểu đồ ECharts, xuất báo cáo thống kê ra file Excel và bấm **In Biên bản kiểm tra ra PDF có gắn mã QR** xác thực.
5. **Phút 9 – 10 (Role 1 & Role 2 - Khép kín Nghiệm thu `66 → 58`, Cổng Doanh nghiệp & Cổng Tra cứu Dân sự):**
   * Mở Cổng Doanh nghiệp `/doanh-nghiep/login`: Đăng nhập bằng `chucoso@duytan.com`, mở Chi tiết cơ sở `CS-HCM-BTA-001` -> Tab Vi phạm -> Upload ảnh minh chứng khắc phục (`POST /api/violations/:id/evidences`) chuyển trạng thái sang `FIXING`.
   * Cán bộ/Lãnh đạo mở `/violations-incidents`, xem ảnh qua Presigned URL 5 phút và bấm **Xác nhận nghiệm thu (Đạt)** (`POST /api/violations/:id/verify-resolve`) -> Điểm rủi ro tự động giảm từ **66 (HIGH - Đỏ) về 58 (MEDIUM - Vàng)**, bản đồ GIS đổi màu tức thì và bảng `RiskScoreHistory` hiển thị đầy đủ chuỗi **58 → 66 → 58**.
   * Mở trang `/tra-cuu` (`FR-16` - cửa sổ ẩn danh không cần đăng nhập), lọc **Quận Bình Tân** tìm Nhựa Duy Tân và quét/xác thực mã QR biên bản PC03 (`/tra-cuu?pdfHash=...`), chứng minh không lộ SĐT/email chủ cơ sở hay dữ liệu nội bộ.
