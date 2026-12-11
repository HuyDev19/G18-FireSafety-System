# 04. PHÂN CÔNG 5 THÀNH VIÊN, LỘ TRÌNH 16 TUẦN & QUY TRÌNH GITFLOW

## 1. Bảng Phân công 5 Role (100% Thành viên Đều Code & Có Module Bảo Vệ Riêng)

| Mã Role | Vai trò | Module phụ trách (FR) | Thư mục Code Độc quyền (Chống Conflict) | Công việc & Sản phẩm Bàn giao |
| :--- | :--- | :--- | :--- | :--- |
| **ROLE 1**<br>*(Leader)* | **Team Leader, GIS & Public Portal Architect** | FR-09, FR-16 (FE), Kiến trúc, SRS | - Khung gốc `frontend-web/`, `App.tsx`, `stores/`, `services/`, `types/`, `utils/`<br>- `src/features/gis-map/`<br>- `src/features/public-lookup/` | 1. Dựng khung repo, Router, Axios, Types chống Conflict.<br>2. Code **Bản đồ số PCCC (FR-09)** (Marker màu mức nguy hiểm, Clustering, Heatmap, Chọn tọa độ).<br>3. Code **Cổng Tra cứu Công khai (`/tra-cuu` - FR-16)**.<br>4. Quản lý Jira, điều phối báo cáo tuần/tháng theo quy định UTH – GTel OTS. |
| **ROLE 2** | **Frontend 1 (Core Management UI)** | FR-01, 02, 04, 05, 07, 08, 13 (FE) | - `frontend-web/src/layouts/`<br>- `src/features/auth/`<br>- `src/features/facilities/`<br>- `src/features/equipments/`<br>- `src/features/schedules/` | 1. Giao diện Login, Đổi mật khẩu bắt buộc, Guard ẩn/hiện menu & Quản trị User (FR-01).<br>2. Bảng danh sách cơ sở, Import Excel & **Chi tiết cơ sở 7 Tabs** (FR-02, 08, 13).<br>3. Giao diện Quản lý Thiết bị PCCC (FR-04), Lịch kiểm tra (FR-05) & **Màn hình Chủ cơ sở nộp ảnh minh chứng khắc phục vi phạm (FR-07)**. |
| **ROLE 3** | **Backend 1 (Cloud DB, Auth, Risk & Audit)** | FR-01, 02, 03, 04, 12, 13 (BE) | - `backend-api/prisma/schema.prisma`<br>- `src/main.ts`, `src/common/`<br>- `src/modules/auth/`, `users/`, `facilities/`, `equipments/`, `audit/` | 1. Thiết lập Cloud PostgreSQL + PostGIS (Neon Serverless Postgres), quản lý Migration **16 bảng Prisma**; phối hợp Role 4 bổ sung các trường mở rộng phôi in PC03 (`parentAgencyName`, `inspectingAgencyName`, `facilityStatement`, `previousRemedyResult`, `finishedAt`) ở Tuần 6-7.<br>2. Xây dựng Auth JWT + 2FA TOTP + RBAC Guard (FR-01), Audit Log (FR-12) & Chống IDOR.<br>3. API Cơ sở, Thiết bị & **Engine kích hoạt Trigger cập nhật điểm rủi ro FR-03 (tăng khi duyệt PC03, giảm khi nghiệm thu vi phạm)**. |
| **ROLE 4** | **Backend 2 (Inspection, Files, Public & CI/CD)** | FR-05, 06, 07, 08, 14, 16 (BE) | - `.github/workflows/`<br>- `src/modules/schedules/`, `inspections/`, `violations/`, `documents/`, `public/`, `src/jobs/` | 1. Cấu hình MinIO S3 Cloud Storage & GitHub Actions CI/CD kiểm tra cả FE + BE (`ci.yml`).<br>2. API Lịch kiểm tra (FR-05), Biên bản PC03 đầy đủ thông tin thành phần đoàn, đại diện cơ sở, nội dung trình bày (FR-06), tự sinh Vi phạm & Lãnh đạo duyệt (FR-07).<br>3. **Quản lý File Minh chứng `ViolationEvidence` (FR-08):** Lưu metadata (ai nộp, lúc nào, quyền xem), cấp Presigned URL 5 phút, Cronjob 06:00 (FR-14) & API Công khai (FR-16). |
| **ROLE 5** | **Fullstack 2 (Inspection UI, Dashboard, Report & QA)** | FR-06, 07, 10, 11, 15 + Seed/QA | - **BE:** `prisma/seed.ts`, `src/modules/reports/`<br>- **FE:** `src/features/inspections/`, `src/features/dashboard/` | 1. Phân tích bóc tách **Biểu mẫu PC01, PC02, PC03 và 16 vị trí Mẫu PC03 (Tài liệu kỹ thuật `R5-02.md`)**; viết `seed.ts` nạp danh mục, checklist & dữ liệu Kịch bản mẫu.<br>2. Giao diện đánh giá Checklist (Mobile/PC, lưu nháp `localStorage`), duyệt biên bản PC03, Timeline Vi phạm & **In PDF chuẩn 16 vị trí có QR SHA-256 (FR-06, 07, 15)**.<br>3. API & UI **Dashboard ECharts + 7 Báo cáo xuất Excel/PDF (FR-10, 11)**; Kiểm thử QA. |

---

## 2. Ranh giới Chủ sở hữu File Dùng Chung (Shared File Owners)

| Đường dẫn File Dùng Chung | Owner Duy Nhất | Quy tắc Phối hợp Bắt buộc |
| :--- | :---: | :--- |
| `frontend-web/src/App.tsx` | **Role 1 (Leader)** | Đã khai báo sẵn toàn bộ Route. Role 2/Role 5 không tự sửa, nếu cần thêm route mới phải nhắn Role 1. |
| `frontend-web/src/services/apiClient.ts` | **Role 1 (Leader)** | Mọi service ở Frontend bắt buộc import `apiClient` này để gọi API. |
| `frontend-web/src/types/pccc.types.ts` | **Role 1 điều phối** | Thay đổi kiểu dữ liệu phải thống nhất với cả nhóm và cập nhật tài liệu. |
| `backend-api/prisma/schema.prisma` | **Role 3 (BE Lead)** | Quản lý kết nối Cloud DB (`DATABASE_URL`). Role 4 và Role 5 chỉ đọc, tuyệt đối không tự chạy migration sửa bảng khi chưa qua Role 3. |
| `backend-api/.env.example` | **Role 3 điều phối** | Mẫu cấu hình `DATABASE_URL` Cloud DB (Neon Serverless Postgres) & JWT chung cho cả nhóm. |

---

## 3. Lịch trình Triển khai & Giải trình Mốc Thời gian 16 Tuần vs 18 Tuần

> [!NOTE]
> **GIẢI TRÌNH RÕ RÀNG VỀ HAI MỐC THỜI GIAN (16 TUẦN VS 18 TUẦN):**
> Nhóm chuẩn hóa và thống nhất sự khác biệt giữa hai mốc thời gian theo đúng quy chế đào tạo:
> - **Mốc 16 tuần làm việc kỹ thuật thực tế (Technical Sprint Timeline):** Là thời gian nhóm làm việc chuyên môn, phát triển phần mềm và phối hợp sprint cùng Cố vấn doanh nghiệp GTel OTS (kéo dài qua 4 giai đoạn M0 - M4, đã trừ 02 tuần nghỉ Tết Nguyên Đán tại Tuần 14-15 từ 01/02 đến 14/02/2027).
> - **Mốc 18 tuần học phần đào tạo UTH (Academic Semester Timeline):** Là tổng thời lượng toàn khóa của Học phần Thực tập tốt nghiệp / Đồ án tốt nghiệp tại Trường ĐH Giao thông vận tải TP.HCM (UTH). Trong đó:
>   - **Tuần 17:** Hội đồng đánh giá chéo kết quả giữa các nhóm sinh viên tại Trường (Task `G18-FINAL1`).
>   - **Tuần 18:** Hoàn thiện hồ sơ nghiệm thu, bảo vệ đồ án chính thức trước Hội đồng chấm thi UTH & Doanh nghiệp GTel OTS (Task `G18-FINAL2`).

Toàn bộ 27 nhiệm vụ Jira được chuẩn hóa, phân rã chi tiết và phân chia độc quyền cho từng Role như sau:

| Giai đoạn | Tuần | Mã Task | Role phụ trách | Module (FR) | Thư mục Code Độc quyền | Nội dung Công việc & Tiêu chuẩn Bàn giao (DoD) |
| :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **Giai đoạn 1 (M0): Khởi tạo & Hạ tầng**<br>*(Tuần 1 – Tuần 4)*<br>`02/11 – 29/11/2026` | **Tuần 1** | **`G18-01A`** | **Role 1** | Khung Kiến trúc | `frontend-web/src/` (`App.tsx`, `apiClient.ts`, `types/`, `stores/`) | Khởi tạo repository Monorepo, cấu trúc thư mục 5 roles, Router `App.tsx`, Axios client có interceptor gắn JWT, TypeScript interfaces `pccc.types.ts` và hàm tính rủi ro `riskCalculator.ts`. |
| ^ | ^ | **`G18-02A`** | **Role 4 & Role 3** | Hạ tầng Cloud | - Role 4: `.github/workflows/`<br>- Role 3: `backend-api/prisma/` | Thiết lập Cloud PostgreSQL + PostGIS (kích hoạt extension `postgis` trên Neon Serverless Postgres), kiểm tra kết nối SSL `DATABASE_URL`, và cấu hình MinIO / S3 bucket `pccc-documents`. |
| ^ | ^ | **`G18-03A`** | **Role 3** | CSDL Prisma | `backend-api/prisma/schema.prisma` | Khai báo schema Prisma chuẩn **16 bảng dữ liệu** (bổ sung bảng `RiskScoreHistory` lưu biến thiên rủi ro và `ViolationEvidence` quản lý file minh chứng), cấu hình quan hệ khóa ngoại, index không gian và xóa mềm (`deletedAt`). |
| ^ | ^ | **`G18-04A`** | **Role 5** | Seeding Engine | `backend-api/prisma/seed.ts` | Xây dựng khung script seeding idempotent (`seed.ts`), nạp sẵn 9 loại hình cơ sở (`FacilityType`) và 16 tiêu chí checklist chuẩn Luật 55/2024 & NĐ 105/2025 (kèm khung phạt tham chiếu NĐ 106/2025, NĐ 69/2026). |
| ^ | **Tuần 2** | **`G18-05A`** | **Role 3** | FR-01 (BE) | `backend-api/src/modules/auth/` | Xây dựng Module NestJS Auth: Phân tách 2 luồng Login (Cán bộ PCCC / Doanh nghiệp), tích hợp xác thực 2 bước MFA (TOTP 2FA), cấp JWT Access + Refresh Token, cơ chế khóa tạm 15 phút sau 5 lần sai liên tiếp và Rate Limit chống Brute-force. |
| ^ | ^ | **`G18-06A`** | **Role 2** | FR-01 (FE) | `frontend-web/src/features/auth/` | Xây dựng 2 giao diện đăng nhập phân tách: Cổng Cán bộ (`/admin-portal/login` có modal nhập mã OTP 2FA) & Cổng Doanh nghiệp (`/doanh-nghiep/login`), lưu JWT vào Zustand store `useAuthStore.ts`, xử lý auto-logout khi 401 và RBAC Guard. |
| ^ | ^ | **`G18-12A`** | **Role 5** | FR-01 (Data) | `backend-api/prisma/seed.ts` | Hoàn thiện logic `seed.ts` nạp sẵn **7 tài khoản đại diện vai trò & phân vùng địa bàn** (`admin@pccc.gov.vn`, `lanhdao@pccc.gov.vn`, `lanhdao.q7@pccc.gov.vn`, `canbo@pccc.gov.vn` [`Quận 1, Quận 3, Bình Tân`], `canbo2@pccc.gov.vn` [`Quận 7, TP. Thủ Đức`], `chucoso@duytan.vn` [`CS-HCM-BTA-001`], `chucoso@rexsaigon.vn` [`CS-HCM-Q1-001`]; giữ 38 cơ sở còn lại `ownerUserId = null` để test cấp tài khoản & IDOR) lên Cloud DB. |
| ^ | **Tuần 3** | **`G18-05B`** | **Role 3** | FR-01, FR-03, FR-12 (BE) | `backend-api/src/` (`main.ts`, `common/`, `audit/`, `users/`, `prisma/`) | Khởi tạo khung NestJS chuẩn, Swagger `/api/docs`, thêm quyền `LEADER` vào API cấp tài khoản Doanh nghiệp (`provision-owner` gắn `areaCode`), chống IDOR; bổ sung model `RiskScoreHistory` và đặc tả ma trận Trigger tự động tính điểm rủi ro FR-03 (`INSPECTION_APPROVED`, `VIOLATION_RESOLVED`). |
| ^ | ^ | **`G18-06B`** | **Role 2** | FR-01, FR-07 (FE) | `frontend-web/src/features/auth/` | Hoàn thiện màn hình Quản trị người dùng `UserManagementPage` (đồng bộ API `/users`, khớp biến `phone` & `oldPassword`), giải quyết triệt để CSS, và dựng prototype **Chủ cơ sở nộp ảnh minh chứng khắc phục vi phạm (FR-07)** phục vụ kịch bản báo cáo tuần. |
| ^ | ^ | **`G18-12C`** | **Role 5** | Phân tích Nghiệp vụ | `docs/R5-02.md`, `docs/01_TongQuan_DeTai.md` | Hoàn thành nghiên cứu `R5-02.md`: Bóc tách chi tiết 16 vị trí trên phôi in Mẫu PC03 đối chiếu CSDL G1.8, phân định 3 biểu mẫu PC01, PC02, PC03 và dựng phôi in mẫu Nhựa Duy Tân làm tiền đề cho Module Kiểm tra (chưa sửa CSDL Tuần 3). |
| ^ | **Tuần 4** | **`G18-02B`** | **Role 4** | CI/CD | `.github/workflows/ci.yml` | Cấu hình GitHub Actions CI tự động kiểm tra Lint, TypeScript compile (`tsc`), và Build cả Frontend + Backend mỗi khi có Pull Request vào nhánh `develop`. |
| ^ | ^ | **`G18-04B`** | **Role 5** | FR-02, 03 (Data) | `backend-api/prisma/seed.ts` | Chạy seed thành công 40 cơ sở thực tế đã xác minh tọa độ GPS & địa chỉ hành chính TP.HCM lên Cloud DB Neon (cân đối nhà xưởng, xăng dầu, kho hàng, TTTM, chung cư đủ 3 mức rủi ro LOW/MEDIUM/HIGH; gắn cờ `isDemo`).<br>*(🚩 **Mốc nộp Báo cáo Tháng 1 - 29/11/2026**)* |
| **Giai đoạn 2 (M1): Phát triển Core & Tăng tốc Chạy Song song**<br>*(Tuần 5 – Tuần 8)*<br>`30/11 – 27/12/2026` | **Tuần 5** | **`G18-09B`** | **Role 3 & Role 4** | Chuẩn bị CSDL (BE) *(Kéo sớm)* | `backend-api/prisma/schema.prisma` | **Ngày 1–2 đầu tuần:** Role 3 phối hợp Role 4 bổ sung các trường mở rộng phôi in PC03 (`parentAgencyName`, `inspectingAgencyName`, `facilityStatement`, `previousRemedyResult`, `finishedAt`, `pdfHash`) vào bảng `Inspection` theo `R5-02` và `prisma db push` lên Neon. |
| ^ | ^ | **`G18-07A`** | **Role 3** | FR-02, FR-03 (BE) | `backend-api/src/modules/facilities/` | Viết API CRUD Cơ sở PCCC (phân trang, lọc quận/huyện/mức rủi ro, xóa mềm, chống IDOR), endpoint `/facilities/map-markers` và tích hợp Engine tính điểm rủi ro tự động `calculateRiskScoreAndLevel` (0–100đ). |
| ^ | ^ | **`G18-08A`** | **Role 2** | FR-02 (FE) | `frontend-web/src/layouts/`<br>`src/features/facilities/` | Tách **Sidebar + Header Layout dùng chung** cho các trang nội bộ; xây dựng bảng Danh sách cơ sở phân trang/lọc và khung màn hình Chi tiết cơ sở **7 Tabs dữ liệu**. |
| ^ | ^ | **`G18-10A`** | **Role 4** | FR-05 (BE) *(Kéo sớm)* | `backend-api/src/modules/schedules/` | Viết trước API Lập lịch kiểm tra (`PERIODIC`, `SURPRISE`, `RE_INSPECTION`), gợi ý chu kỳ 3/6/12 tháng theo mức rủi ro, tự đánh dấu quá hạn (`OVERDUE`) và kiểm tra quy tắc báo trước 3 ngày làm việc. |
| ^ | ^ | **`G18-12B`** | **Role 5** | FR-06 (FE) + Seed *(Khởi động sớm)* | `backend-api/prisma/seed.ts`<br>`src/features/inspections/` | Sửa 2 dòng `legalBasis` trong `seed.ts` sang **NĐ 106/2025/NĐ-CP**; dựng trước giao diện đánh giá Checklist 16 tiêu chí trên Mobile/PC (lưu nháp `localStorage` chống mất dữ liệu hiện trường). |
| ^ | ^ | **`G18-14A`** | **Role 1** | FR-09 (FE) *(Khởi động sớm)* | `frontend-web/src/features/gis-map/` | Khởi động sớm **Bản đồ số PCCC (GIS)**: Hiển thị 40 cơ sở theo màu mức nguy hiểm (Xanh/Vàng/Đỏ) và popup thông tin nhanh. |
| ^ | **Tuần 6** | **`G18-09A`** | **Role 3 & Role 2** | FR-04 (BE + FE) | - BE: `src/modules/equipments/`<br>- FE: `src/features/equipments/` | - **Role 3:** Viết API quản lý thiết bị PCCC theo cơ sở, API đối chiếu thiết bị bắt buộc theo loại hình, lọc `?expiringWithinDays=30`.<br>- **Role 2:** UI Quản lý thiết bị, badge Sắp hết hạn (<= 30 ngày) và Đã hết hạn kiểm định. |
| ^ | ^ | **`G18-08B`** | **Role 2 & Role 3** | FR-13 (FE + BE) | - FE: `src/features/facilities/`<br>- BE: `src/modules/facilities/` | Nhập cơ sở từ Excel: Tải file mẫu `.xlsx`, upload, Role 3 validate từng dòng và báo lỗi chi tiết, Role 2 hiển thị bảng preview trước khi xác nhận lưu hàng loạt. |
| ^ | ^ | **`G18-10A`** | **Role 2** | FR-05 (FE) | `frontend-web/src/features/schedules/` | Hoàn thiện UI Lịch kiểm tra dạng bảng và calendar tháng/tuần nối vào API `schedules` của Role 4. |
| ^ | ^ | **`G18-11A`** | **Role 4** | FR-06, FR-07 (BE) *(Kéo sớm)* | `backend-api/src/modules/inspections/` | Viết API nộp & duyệt Biên bản PC03: Nhận đủ thành phần đoàn (`attendees`), đại diện cơ sở, nội dung trình bày; **tự động sinh `Violation` (OPEN)** cho tiêu chí `FAIL`, kích hoạt Trigger cộng điểm rủi ro & ghi `RiskScoreHistory`. |
| ^ | ^ | **`G18-12B`** | **Role 5** | FR-06, FR-15 (FE) | `frontend-web/src/features/inspections/` | Nối UI Checklist vào API `inspections` (map `previousRemediation` $\rightarrow$ `previousRemedyResult`, serialize `attendees` sang `String[]`, lấy 16 tiêu chí từ `GET /api/inspections/criteria` để có `criteriaId` thật, tách nhỏ file `< 300 dòng`), làm màn hình Lãnh đạo duyệt biên bản và tính năng **In Biên bản PDF chuẩn 16 vị trí Mẫu PC03 / PC02 có QR SHA-256**. |
| ^ | **Tuần 7** | **`G18-13A`** | **Role 4 & Role 2** | FR-08 (BE + FE) *(Kéo sớm)* | - BE: `src/modules/documents/`<br>- FE: `src/features/facilities/` | - **Role 4:** API Upload file PDF/JPG/PNG <= 10MB lên MinIO S3 bucket `pccc-documents`, quản lý số văn bản, hạn hiệu lực & version.<br>- **Role 2:** UI Tab Hồ sơ điện tử & xem trước PDF. |
| ^ | ^ | **`G18-11B`** | **Role 4 & Role 5** | FR-07, FR-08 (BE + FE) *(Kéo sớm)* | - BE: `src/modules/violations/`<br>- FE: `src/features/inspections/` | Luồng **Xử lý Vi phạm 2 bước & `ViolationEvidence`**: Lưu metadata, cấp Presigned URL 5 phút; nghiệm thu `verify-resolve` tự động trừ điểm rủi ro (Trigger FR-03); Role 5 dựng Timeline Vi phạm. |
| ^ | ^ | **`G18-14A`** | **Role 1** | FR-09 (FE) | `frontend-web/src/features/gis-map/` | Hoàn thiện Bản đồ số GIS: Gom cụm điểm (**Marker Clustering**), bộ lọc cơ sở vi phạm/quá hạn và lớp **Heatmap rủi ro**. |
| ^ | **Tuần 8** | **`G18-M1-E2E`** | **Cả nhóm** | Kiểm thử Liên thông MVP | Toàn hệ thống | Tổng kiểm thử liên thông End-to-End 4 bước thật (Cán bộ lập/duyệt PC03 $\rightarrow$ Chủ cơ sở nộp ảnh $\rightarrow$ Cán bộ nghiệm thu $\rightarrow$ Bản đồ đổi màu rủi ro), chuẩn bị bản Demo cho Giữa kỳ.<br>*(🚩 **Mốc nộp Báo cáo Tháng 2 - 27/12/2026**)* |
| **Giai đoạn 3 (M2-M3): Hoàn thiện & Mở rộng**<br>*(Tuần 9 – Tuần 12)*<br>`28/12/2026 – 24/01/2027` | **Tuần 9** | **`G18-MID`** | **Cả nhóm** | Mốc Đánh giá UTH | Báo cáo & Slide | **Mốc Đánh giá Chéo Giữa kỳ UTH – GTel OTS:** Hoàn thiện báo cáo phân tích & thiết kế, nộp *Mẫu 4 – Phiếu đánh giá chéo giữa kỳ* và demo trực tiếp các module MVP đã chạy thông suốt. |
| ^ | **Tuần 10** | **`G18-OPT`** | **Role 1, 2, 3, 5** | Tinh chỉnh sau Giữa kỳ | Theo từng Role | Sửa lỗi theo góp ý của Hội đồng Giữa kỳ, tối ưu hiệu năng truy vấn PostGIS và giao diện Mobile hiện trường. |
| ^ | **Tuần 11** | **`G18-16A`** | **Role 4** | FR-14 (BE) | `backend-api/src/jobs/` | Xây dựng Cronjob chạy tự động lúc **06:00 sáng hàng ngày**: Quét lịch sắp đến hạn (7 ngày), thiết bị/hồ sơ hết hạn (30 ngày), vi phạm quá hạn để tạo bản ghi thông báo trong bảng `Notification`. |
| ^ | **Tuần 12** | **`G18-15A`** | **Role 5** | FR-10, FR-11 (Fullstack) | - BE: `src/modules/reports/`<br>- FE: `src/features/dashboard/` | Xây dựng API và giao diện **Dashboard số liệu KPI (ECharts)** kèm phân hệ **7 Báo cáo thống kê** chuẩn hóa, hỗ trợ xuất file Excel tiếng Việt có dấu (`.xlsx`).<br>*(🚩 **Mốc nộp Báo cáo Tháng 3 - 24/01/2027**)* |
| **Giai đoạn 4 (M4-M5): Tinh chỉnh & Bàn giao**<br>*(Tuần 13 – Tuần 18)*<br>`25/01 – 07/03/2027` | **Tuần 13 – 15** | **`G18-TET`** | **Cả nhóm** | Kiểm thử & Nghỉ Tết | Toàn hệ thống | Tích hợp hệ thống liên thông dữ liệu A-Z, kiểm thử luồng nghiệp vụ end-to-end.<br>*(Dự phòng 2 tuần nghỉ Tết Nguyên đán từ 01/02 đến 14/02/2027; thành viên gửi Daily Report nếu có task phát sinh)*. |
| ^ | **Tuần 16** | **`G18-17A`** | **Role 1 & Role 4** | FR-16 (FE + BE) | - BE: `src/modules/public/`<br>- FE: `src/features/public-lookup/` | Xây dựng **Cổng Tra cứu Công khai cho Người dân (`/tra-cuu`)**: Role 4 viết API có Rate Limit theo IP và ẩn tuyệt đối dữ liệu nhạy cảm (SĐT/Email/hồ sơ mật); Role 1 viết UI tra cứu nhanh không cần đăng nhập.<br>*(🚩 **Mốc nộp Báo cáo Tháng 4 - 21/02/2027**)* |
| ^ | **Tuần 17** | **`G18-FINAL1`** | **Cả nhóm** | Đánh giá Chéo Cuối kỳ | Báo cáo, Slide, Video | Tổ chức trình diễn Demo sản phẩm, hoàn thiện Báo cáo tổng kết dự án, nộp *Mẫu 5 – Phiếu đánh giá chéo cuối kỳ* giữa các nhóm theo quy chế UTH. |
| ^ | **Tuần 18** | **`G18-FINAL2`** | **Cả nhóm** | Nghiệm thu & Bàn giao | Repository & Rubric UTH | Bàn giao toàn bộ mã nguồn sạch, tài liệu kỹ thuật, video demo, hoàn thành buổi bảo vệ trước Hội đồng GTel OTS và nộp Bảng đóng góp cá nhân theo Rubric UTH (`07/03/2027`). |

---

## 4. Cơ chế Báo cáo Định kỳ Theo Quy chế UTH – GTel OTS

1. **Daily Report (Mẫu 1):** Thành viên cập nhật cho Team Leader vào mỗi ngày làm việc (ghi nhận công việc, minh chứng, khó khăn, kế hoạch ngày tiếp theo).
2. **Weekly Report (Mẫu 2):** Team Leader tổng hợp và gửi đồng thời cho Mentor GTel OTS và Giảng viên UTH (Coordinator) trong vòng **01 ngày làm việc sau buổi báo cáo định kỳ**. Tiêu đề email chuẩn hóa:
   `[HKDN UTH-Gtel OTS] - [Mã nhóm] - Weekly Report – Tuần X`
3. **Monthly Report (Mẫu 3):** Leader nộp vào cuối tuần 4, 8, 12 và 16 (tương ứng các ngày 29/11/2026, 27/12/2026, 24/01/2027 và 21/02/2027).
4. **Quy trình Gitflow Hàng ngày:**
   ```bash
   git checkout develop && git pull origin develop
   git checkout -b feature/G18-xx-ten-ngan-gon
   # Code trong đúng thư mục độc quyền của Role mình
   npm run build
   git add . && git commit -m "feat(G18-xx): mo ta ngan gon"
   git push -u origin feature/G18-xx-ten-ngan-gon
   ```
   *Tiêu chuẩn hoàn thành (DoD):* Đạt Acceptance Criteria, build không lỗi, được Leader review và Squash Merge vào `develop`.
