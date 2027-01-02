# HỆ THỐNG QUẢN LÝ AN TOÀN PHÒNG CHÁY CHỮA CHÁY (G1.8 PCCC)

> **Chương trình:** Học kỳ Doanh nghiệp (HKDN) Trường ĐH Giao thông vận tải TP.HCM (UTH) – GTel OTS  
> **Cơ quan đối chiếu nghiệp vụ:** Phòng Cảnh sát PCCC & CNCH (PC07) – Công an TP.HCM  
> **Kiến trúc:** Modular Monolith (React 18 + Vite Frontend | NestJS + Prisma ORM + Cloud PostgreSQL 16 PostGIS Backend)  
> **CSDL & Hạ tầng:** Neon Serverless Postgres (**16 bảng Prisma**), MinIO S3 (`pccc-documents` Private), GitHub Actions CI  
> **Dữ liệu chuẩn:** 40 cơ sở PCCC thực tế tại 9 khu vực TP.HCM (tọa độ GPS xác minh, thiết kế chịu tải ≥ 1.000 cơ sở)  
> **Repository:** https://github.com/HuyDev19/G18-FireSafety-System

---

## 1. Giới thiệu Đề tài & Cơ sở Pháp lý

**Hệ thống Quản lý An toàn PCCC (G1.8)** là nền tảng GovTech số hóa khép kín quy trình quản lý nhà nước về an toàn PCCC từ khâu lập hồ sơ cơ sở, lập lịch kiểm tra, đánh giá hiện trường theo biểu mẫu pháp lý, theo dõi khắc phục vi phạm đến giám sát trực quan trên Bản đồ số GIS và cổng tra cứu công khai cho người dân.

### Cơ sở pháp lý tham chiếu
* **Luật PCCC và CNCH số 55/2024/QH15**
* **Nghị định 105/2025/NĐ-CP** (sửa đổi bởi **NĐ 347/2026/NĐ-CP**): Danh mục cơ sở thuộc diện quản lý, hồ sơ PCCC, quy trình kiểm tra và 3 biểu mẫu cốt lõi Phụ lục VIII (**PC01** Phiếu thông tin cơ sở, **PC02** Biên bản tự kiểm tra, **PC03** Biên bản kiểm tra của cơ quan Công an).
* **Nghị định 106/2025/NĐ-CP** (sửa đổi bởi **NĐ 69/2026/NĐ-CP**): Căn cứ hành vi vi phạm và biện pháp khắc phục.

### Các phân hệ chức năng cốt lõi (FR-01 → FR-16)
* **FR-01 & FR-12 — Bảo mật 3 Cổng tách biệt, Cấp phát Định danh 2 Tầng, MFA & Audit Log:** Tách biệt Cổng Nội bộ (`/admin-portal/login` kèm MFA TOTP 2FA) và Cổng Doanh nghiệp (`/doanh-nghiep/login`), cấm tự đăng ký — phân cấp định danh tập trung (`ADMIN` tạo nhân sự nội bộ qua `users/staff`, Cán bộ/Lãnh đạo/Admin cấp Chủ cơ sở qua `provision-owner`, bắt buộc đổi mật khẩu tạm lần đầu), khóa tạm 15 phút sau 5 lần sai, chống IDOR theo `areaCode`/`ownerUserId` và lưu nhật ký bất biến `AuditLog`.
* **FR-02, FR-04 & FR-13 — Quản lý Cơ sở, Thiết bị & Import Excel:** Hồ sơ cơ sở 7 Tabs, đối chiếu thiết bị PCCC bắt buộc theo loại hình, cảnh báo thiết bị sắp hết hạn (≤ 30 ngày) và nhập hàng loạt từ Excel có preview lỗi.
* **FR-03 — Engine Chấm điểm Nguy hiểm Cháy nổ Tự động (0–100đ):** Tính lại toàn bộ 4 nhóm tiêu chí (*Loại hình ≤ 30đ · Quy mô ≤ 20đ · Thiết bị ≤ 25đ · Vi phạm chưa `RESOLVED` & Sự cố 12 tháng ≤ 25đ*, trong đó `MINOR` +3đ, `MAJOR`/`CRITICAL` +8đ, sự cố +10đ). Phân loại tự động: **Thấp (`LOW` 0–34đ - Xanh)** · **Trung bình (`MEDIUM` 35–64đ - Vàng)** · **Cao (`HIGH` 65–100đ - Đỏ)**. Lưu snapshot cấu thành vào `RiskAssessment` và chuỗi biến thiên vào `RiskScoreHistory`.
* **FR-05, FR-06, FR-15 — Lập lịch, Kiểm tra PC03 & In PDF có QR:** Lịch định kỳ (báo trước ≥ 3 ngày làm việc theo Điều 14 NĐ 105/2025, gợi ý chu kỳ 3/6/12 tháng), Checklist 16 tiêu chí tự lưu nháp `localStorage`, tự sinh `Violation` khi `FAIL`, Lãnh đạo phê duyệt và in PDF chuẩn 16 vị trí Mẫu PC03 kèm mã QR SHA-256.
* **FR-07 & FR-08 — Xử lý Vi phạm 2 bước & Hồ sơ MinIO S3:** Chủ cơ sở nộp ảnh khắc phục (`ViolationEvidence` lưu đủ `violationId`, `uploadedById`, `uploadedByRole`, `createdAt`, `accessLevel`) lên bucket Private `pccc-documents` (xem qua Presigned URL 5 phút) → Cán bộ/Lãnh đạo nghiệm thu `verify-resolve` → Tự động tính giảm lại điểm rủi ro.
* **FR-09 — Bản đồ số PCCC (GIS):** Hiển thị 40+ cơ sở TP.HCM theo màu mức độ rủi ro, popup trạng thái vi phạm, bộ lọc đa tiêu chí, Marker Clustering và lớp Heatmap rủi ro.
* **FR-10, FR-11, FR-14 & FR-16 — Dashboard, Báo cáo, Cronjob & Tra cứu Công khai:** Dashboard ECharts, xuất 7 báo cáo Excel (`.xlsx`), Cronjob 06:00 sáng hàng ngày quét cảnh báo và Cổng tra cứu dân sự `/tra-cuu` ẩn tuyệt đối dữ liệu nhạy cảm.

---

## 2. Công nghệ Sử dụng (Tech Stack)

* **Frontend (`frontend-web/`):** React 18, Vite 5, TypeScript (Strict), Tailwind CSS, Lucide-react, Zustand (`useAuthStore`), TanStack React Query, Axios (`apiClient`), Leaflet / MapLibre GL JS, Apache ECharts.
* **Backend (`backend-api/`):** Node.js 20 LTS, NestJS 10, TypeScript, Prisma ORM 5, Passport JWT, `otplib` (MFA TOTP), `bcrypt`, `helmet`, `class-validator`, `@nestjs/swagger`, Jest (Unit Testing).
* **CSDL & Lưu trữ:**
  * **Cloud Database:** Neon Serverless PostgreSQL 16 + PostGIS (`sslmode=require`) — **16 bảng Prisma** dùng chung cho cả 5 thành viên.
  * **Object Storage:** MinIO / S3 tương thích chuẩn S3 — bucket **`pccc-documents`** (chế độ `PRIVATE`, cấp Presigned URL thời hạn 5 phút).
* **CI/CD & Quy trình:** GitHub Actions (`.github/workflows/ci.yml` tự động chạy `prisma generate`, `tsc`, `jest`, `build` cho cả BE & FE trên mọi PR/Push vào `develop`/`main`).

---

## 3. Thành viên Nhóm, Phân công 5 Role & Ranh giới Thư mục (Anti-Conflict)

Mỗi thành viên sở hữu thư mục code độc quyền để phát triển song song, triệt tiêu xung đột Git:

| Role | Thành viên | Vai trò & Phân hệ (FR) | Thư mục Code Độc quyền |
| :---: | :--- | :--- | :--- |
| **ROLE 1**<br>*(Leader)* | **Huỳnh Nhất Huy** | Team Leader, GIS & Public Portal<br>*(FR-09, FR-16 FE, Kiến trúc & SRS)* | `frontend-web/src/features/gis-map/`<br>`frontend-web/src/features/public-lookup/`<br>File dùng chung: `App.tsx`, `stores/`, `services/`, `types/`, `utils/` |
| **ROLE 2** | **Nguyễn Minh Trí** | Frontend 1 (Core Management UI)<br>*(FR-01, 02, 04, 05, 07, 08, 13 FE)* | `frontend-web/src/layouts/`<br>`frontend-web/src/features/auth/`<br>`frontend-web/src/features/facilities/`<br>`frontend-web/src/features/equipments/`<br>`frontend-web/src/features/schedules/` |
| **ROLE 3** | **Bùi Văn Ý** | Backend 1 (Cloud DB, Auth, Risk, Docs & Public)<br>*(FR-01, 02, 03, 04, 08, 12, 13, 16 BE)* | `backend-api/prisma/schema.prisma`<br>`backend-api/src/main.ts`, `src/common/` *(trừ `storage/`)*<br>`src/modules/auth/`, `users/`, `facilities/`, `equipments/`, `documents/`, `public/`, `audit/` |
| **ROLE 4** | **Vũ Mạnh Huynh** | Backend 2 (Schedules, Inspections, S3, CI/CD)<br>*(FR-05, 06, 07, 14 BE + Storage/CI)* | `.github/workflows/ci.yml`<br>`src/common/storage/`<br>`src/modules/schedules/`, `inspections/`, `violations/`, `src/jobs/` |
| **ROLE 5** | **Nguyễn Tiến Đức** | Fullstack 2 (Checklist UI, Reports, Seed & QA)<br>*(FR-06, 07, 10, 11, 15 + Seed/QA)* | `backend-api/prisma/seed.ts`, `src/modules/reports/`<br>`frontend-web/src/features/inspections/`<br>`frontend-web/src/features/dashboard/` |

---

## 4. Lộ trình Triển khai (16 Tuần Kỹ thuật / 18 Tuần Học phần UTH)

* **Mốc 16 tuần làm việc kỹ thuật (Technical Sprint):** 4 giai đoạn M0–M4 phát triển sản phẩm cùng Mentor GTel OTS (đã trừ 02 tuần nghỉ Tết Nguyên Đán Tuần 14–15: `01/02 – 14/02/2027`).
* **Mốc 18 tuần học phần UTH:** Bao gồm **Tuần 17** (Đánh giá chéo giữa các nhóm) và **Tuần 18** (Nghiệm thu & bảo vệ trước Hội đồng UTH – GTel OTS ngày `07/03/2027`).

| Giai đoạn | Thời gian | Mục tiêu & Sản phẩm chính | Trạng thái |
| :--- | :---: | :--- | :---: |
| **M0: Khởi tạo & Hạ tầng** | Tuần 1–4 (`02/11 – 29/11/2026`) | Monorepo, Neon DB 16 bảng, MinIO S3, Auth 2 cổng + MFA + RBAC, UI `/admin/users`, 40 cơ sở thực tế, GitHub Actions CI. | **Hoàn thành 100%** |
| **M1: Core & Nghiệp vụ (Tăng tốc song song)** | Tuần 5–8 (`30/11 – 27/12/2026`) | CRUD Cơ sở & Risk Engine, UI 7 Tabs, Thiết bị, Excel, Lập lịch FR-05, Kiểm tra PC03 & In PDF QR, Upload S3/MinIO 5 phút, Hồ sơ FR-08, Bản đồ GIS, Cổng Công khai `/tra-cuu` FR-16, Dashboard MVP FR-10, E2E `CS-HCM-BTA-001` (`67 → 58 → 66 → 58`), Tổng duyệt 5 lớp (`72 suites / 568 tests PASS`). | **Hoàn thành 100%** |
| **M2–M3: Giữa kỳ & Mở rộng** | Tuần 9–12 (`28/12/2026 – 24/01/2027`) | Đánh giá chéo Giữa kỳ (`v1.0-midterm-ready`, Tuần 9) & hoàn tất Làn 1 (PR #56, #57, #59, #60); Tuần 10 nâng cấp Vi phạm Phương án B, mở UI tạo tài khoản Cán bộ/Lãnh đạo & tự gia hạn phiên ngầm; Cronjob 06:00 (FR-14); mở rộng Dashboard & 7 Báo cáo Excel (FR-10, 11). | **Đang triển khai** |
| **M4–M5: Tinh chỉnh & Bàn giao** | Tuần 13–18 (`25/01 – 07/03/2027`) | Kiểm thử toàn hệ thống, nghỉ Tết (Tuần 14–15), Kiểm thử chịu tải Rate Limit & đóng gói `/tra-cuu` (FR-16), Đánh giá chéo cuối kỳ & Bảo vệ đồ án. | Kế hoạch |

---

## 5. Bộ Tài liệu Kỹ thuật Chuẩn hóa (`/docs`)

1. [docs/01_TongQuan_DeTai.md](docs/01_TongQuan_DeTai.md) — Tổng quan nghiệp vụ, 16 FR, công thức FR-03, bóc tách PC01–PC03 (16 vị trí), kịch bản E2E 4 bước (`CS-HCM-BTA-001`) và phân nhóm A–E.
2. [docs/02_KIEN_TRUC_VA_CONG_NGHE.md](docs/02_KIEN_TRUC_VA_CONG_NGHE.md) — Kiến trúc 4 tầng, cấu trúc Monorepo, hướng dẫn kết nối Neon Cloud DB và thuật toán `riskCalculator.ts`.
3. [docs/03_CSDL_PRISMA_VA_TYPES.md](docs/03_CSDL_PRISMA_VA_TYPES.md) — Thiết kế CSDL **16 bảng Prisma** (bao gồm `RiskScoreHistory`, `ViolationEvidence`, 6 trường mở rộng PC03 của `Inspection`) và TypeScript Interfaces.
4. [docs/04_PHAN_CONG_TASK_VA_GITFLOW.md](docs/04_PHAN_CONG_TASK_VA_GITFLOW.md) — Phân công 5 Role, ranh giới file dùng chung, lộ trình chi tiết 16–18 tuần và quy chế báo cáo UTH – GTel OTS.
5. [docs/05_HOP_DONG_API_VA_BAO_MAT.md](docs/05_HOP_DONG_API_VA_BAO_MAT.md) — Hợp đồng RESTful API, ma trận RBAC, checklist bảo mật GovTech, ma trận Trigger FR-03 và quy chế file minh chứng `ViolationEvidence`.
6. [docs/06_SO_DO_HE_THONG.md](docs/06_SO_DO_HE_THONG.md) — Bộ 5 sơ đồ Mermaid (Kiến trúc 4 tầng, Use Case RBAC, Sequence Diagram 4 bước `58 → 66 → 58`, Flowchart FR-03, ERD 16 bảng).
7. [docs/07_KE_HOACH_KIEM_THU_VA_E2E.md](docs/07_KE_HOACH_KIEM_THU_VA_E2E.md) — Kế hoạch kiểm thử 4 tầng (`72 suites / 568 tests PASS`), bộ 7 tài khoản phân vùng, kịch bản nghiệm thu E2E và ma trận 10 nhóm bảo mật GovTech (`SEC-01..10`).
8. [docs/demo/HUONG_DAN_DEMO_A_DEN_Z.md](docs/demo/HUONG_DAN_DEMO_A_DEN_Z.md) — Cẩm nang thao tác Demo chuẩn A–Z (`67 → 58 → 66 → 58`) cho Đánh giá Giữa kỳ và Bảo vệ Cuối kỳ.

---

## 6. Hướng dẫn Cài đặt & Khởi chạy Nhanh

### 6.1. Yêu cầu Môi trường
* **Node.js:** v20 LTS (khuyến nghị)
* **Cloud Database:** Neon Serverless PostgreSQL 16 + PostGIS (`sslmode=require`)
* **Object Storage (Local dev):** MinIO qua Docker (bucket `pccc-documents`)

### 6.2. Cấu hình Biến Môi trường (`.env`)
* **Backend:** Sao chép `backend-api/.env.example` → `backend-api/.env` và điền `DATABASE_URL` (Neon Cloud DB), `JWT_SECRET`, `JWT_REFRESH_SECRET` (khóa ngẫu nhiên ≥ 32 bytes), danh sách `CORS_ORIGINS` (mặc định `http://localhost:5173,http://localhost:4173`) và cấu hình `MINIO_*`.
* **Frontend:** Sao chép `frontend-web/.env.example` → `frontend-web/.env` *(lưu ý tắt `VITE_PUBLIC_DEMO_ENABLED=false` khi đóng gói Production)*:
  ```env
  VITE_API_BASE_URL=http://localhost:3000/api
  VITE_DOCUMENT_STORAGE_ORIGINS=https://s3.us-east-005.backblazeb2.com,http://localhost:3000
  VITE_FACILITY_DEMO_MODE=true
  # Bật nút "Tài khoản demo nhanh" ở trang Login (chỉ dùng cho môi trường dev/demo)
  VITE_PUBLIC_DEMO_ENABLED=true
  VITE_PUBLIC_DEMO_OFFICER_EMAIL=admin@pccc.gov.vn
  VITE_PUBLIC_DEMO_OFFICER_PASSWORD=password123
  VITE_PUBLIC_DEMO_OWNER_EMAIL=chucoso@duytan.com
  VITE_PUBLIC_DEMO_OWNER_PASSWORD=Password123@
  ```

### 6.3. Khởi chạy Backend (`backend-api`)
```bash
cd backend-api
npm install

# Sinh Prisma Client & đồng bộ 16 bảng lên Neon Cloud DB
npm run prisma:generate
npm run prisma:push

# Dọn sạch dữ liệu cũ & nạp dữ liệu nền chuẩn Demo (6 tài khoản nền, 11 loại hình, 16 tiêu chí, 39 cơ sở nền)
npm run prisma:seed

# Chạy Unit Test & khởi chạy server dev
npm test
npm run start:dev
```

> **Bộ Tài khoản Demo chuẩn (6 tài khoản nền từ `prisma/seed.ts` — mật khẩu chung: `password123`, mã OTP dev: `123456`; riêng `OWNER 1` để trống để demo cấp phát trực tiếp trên Web):**
> * **ADMIN:** `admin@pccc.gov.vn` (Quản trị toàn hệ thống — `40/40` cơ sở)
> * **LEADER (Toàn TP):** `lanhdao@pccc.gov.vn` (Lãnh đạo PCCC TP.HCM — `40/40` cơ sở, duyệt biên bản, lập lịch)
> * **LEADER (Khu vực):** `lanhdao.q7@pccc.gov.vn` (Lãnh đạo khu vực `Quận 7, TP. Thủ Đức` — `10/40` cơ sở)
> * **INSPECTOR 1:** `canbo@pccc.gov.vn` (Cán bộ kiểm tra — địa bàn `Quận 1, Quận 3, Bình Tân` — `13/40` cơ sở, gồm `CS-HCM-BTA-001`)
> * **INSPECTOR 2:** `canbo2@pccc.gov.vn` (Cán bộ kiểm tra — địa bàn `Quận 7, TP. Thủ Đức` — `10/40` cơ sở)
> * **OWNER 1 (Cấp trực tiếp khi Demo):** `chucoso@duytan.com` (Chủ cơ sở `CS-HCM-BTA-001` — Công ty CP SX Nhựa Duy Tân — nhập từ `docs/demo/Mau_Import_Nhua_Duy_Tan_CS-HCM-BTA-001.xlsx`)
> * **OWNER 2:** `chucoso@rexsaigon.vn` (Chủ cơ sở `CS-HCM-Q1-001` — Khách sạn Rex Sài Gòn — `1/40` cơ sở)

### 6.4. Khởi chạy Frontend (`frontend-web`)
```bash
cd frontend-web
npm install
npm run dev
```

* **Cổng đăng nhập 2 cổng:** http://localhost:5173/login (`/admin-portal/login` · `/doanh-nghiep/login`)
* **Quản trị người dùng (Admin/Leader):** http://localhost:5173/admin/users
* **Bản đồ số PCCC (GIS):** http://localhost:5173/map
* **Cổng tra cứu công khai:** http://localhost:5173/tra-cuu
* **Tài liệu API Swagger UI:** http://localhost:3000/api/docs

---

## 7. Quy trình Gitflow & Kiểm soát Chất lượng

```bash
# 1. Cập nhật code mới nhất từ develop
git checkout develop && git pull origin develop

# 2. Tạo nhánh tính năng theo mã task Jira
git checkout -b feature/G18-xx-ten-ngan-gon

# 3. Code đúng trong thư mục độc quyền của Role mình và kiểm tra build/test trước khi push:
# Backend: cd backend-api && npx prisma generate && npx tsc --noEmit && npm test && npm run build
# Frontend: cd frontend-web && npm run build

# 4. Commit theo chuẩn Conventional Commits & đẩy nhánh
git add .
git commit -m "feat(G18-xx): mo ta ngan gon"
git push -u origin feature/G18-xx-ten-ngan-gon
```

Mọi nhánh tính năng bắt buộc mở **Pull Request vào nhánh `develop`** (tuyệt đối không push trực tiếp lên `develop` hoặc tạo PR nhầm vào `main`), vượt qua kiểm tra **GitHub Actions CI** và được Team Leader review trước khi Merge.
