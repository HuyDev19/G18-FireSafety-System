# HƯỚNG DẪN DEMO CHUẨN A–Z — HỆ THỐNG QUẢN LÝ AN TOÀN PCCC (G1.8)
*(Áp dụng thống nhất cho **Đánh giá Giữa kỳ** và **Bảo vệ Cuối kỳ** — HKDN UTH – GTel OTS)*

---

## 1. TỔNG QUAN KỊCH BẢN & SƠ ĐỒ LUỒNG HOẠT ĐỘNG

Hệ thống được trình diễn theo **vòng đời dữ liệu sống khép kín** trên một đối tượng thực tế duy nhất: **Công ty Cổ phần Sản xuất Nhựa Duy Tân (`CS-HCM-BTA-001`, quận Bình Tân)**. Thay vì chỉ bấm xem dữ liệu nạp sẵn, nhóm trình diễn trực tiếp từ bước đưa cơ sở mới vào hệ thống cho tới khi phát hiện vi phạm, cảnh báo đỏ trên bản đồ, người dân tra cứu công khai, doanh nghiệp khắc phục và hệ thống tự động hạ mức nguy cơ.

```mermaid
flowchart LR
    S0["0. Reset DB sạch\n(6 tài khoản, 39 cơ sở)"] --> S1["1. Nhập Excel\nDuy Tân -> 67đ (Đỏ)"]
    S1 --> S2["2. Thêm 09 bình MFZ4\nChốt nền 58đ (Vàng)"]
    S2 --> S3["3. Cấp TK Chủ cơ sở\nĐổi MK lần đầu"]
    S3 --> S4["4. Lập lịch & Chấm PC03\nTC-07 Không đạt"]
    S4 --> S5["5. Lãnh đạo duyệt PC03\n58 -> 66đ (Đỏ) + PDF QR"]
    S5 --> S6["6. Người dân /tra-cuu\nQuét QR & Tra cứu"]
    S6 --> S7["7. Chủ cơ sở nộp ảnh\nMinh chứng (FIXING)"]
    S7 --> S8["8. Cán bộ nghiệm thu Đạt\n66 -> 58đ (Vàng) + Map"]
```

### Phân định Phạm vi Demo Giữa kỳ vs Cuối kỳ

| Mốc bảo vệ | Thời lượng khuyến nghị | Các phần trình diễn trong tài liệu này |
| :--- | :---: | :--- |
| **Đánh giá Giữa kỳ (MVP — Milestone M1)** | **12 – 15 phút** | **Phần 2** (Chuẩn bị trước giờ) → **Phần 3** (Trọn luồng 8 bước A–H: `67 → 58 → 66 → 58`) → **Phần 4** (2 tình huống bảo mật nhanh). |
| **Bảo vệ Cuối kỳ (Full System — M5)** | **18 – 20 phút** | Toàn bộ **Phần 3** + **Phần 4** (đủ 4 kịch bản bảo mật) + **Phần 5** (Mở rộng Cuối kỳ: Form khắc phục 6 nhóm tiêu chí, Cronjob cảnh báo 06:00, 7 Báo cáo thống kê Excel & Quét QR di động). |

---

## 2. CHUẨN BỊ TRƯỚC GIỜ DEMO (5 PHÚT)

### 2.1. Đưa CSDL về trạng thái sạch bằng 1 lệnh duy nhất
> **Lưu ý:** Báo trước trong nhóm chat trước khi chạy lệnh này trên CSDL Neon dùng chung.

```powershell
cd d:\DH_GTVT_HCM\G18_FireSafety_System\backend-api
npx prisma db seed
```
- **Chuyện gì xảy ra phía sau?** Script `prisma/seed.ts` tự động xóa sạch dữ liệu thử nghiệm cũ trên toàn bộ 16 bảng theo đúng thứ tự khóa ngoại (con → cha), sau đó nạp lại bộ nền sạch: **11 loại hình cơ sở**, **16 tiêu chí PC03**, **6 tài khoản nền**, **39 cơ sở nền** (khớp 100% công thức điểm FR-03) và **6 lịch mẫu** không lỗi mạng. Cơ sở `CS-HCM-BTA-001` và tài khoản `chucoso@duytan.com` được **để trống** để demo trực tiếp.

### 2.2. Khởi chạy hệ thống ở chế độ chuẩn
1. **Backend (`:3000`):**
   ```powershell
   cd d:\DH_GTVT_HCM\G18_FireSafety_System\backend-api
   npm run build
   npm run start:prod
   ```
   *(Hoặc `npm run start:dev` nếu đang cần xem log trực tiếp).*
2. **Frontend (bản đóng gói thật `:4173`):**
   - Kiểm tra tệp `frontend-web/.env` có đủ các dòng cấu hình demo:
     - `VITE_DOCUMENT_STORAGE_ORIGINS=https://s3.us-east-005.backblazeb2.com,http://localhost:3000`
     - `VITE_PUBLIC_DEMO_OWNER_EMAIL=chucoso@duytan.com`
     - `VITE_PUBLIC_DEMO_OWNER_PASSWORD=Password123@` *(khớp với mật khẩu mới đặt ở Bước 3)*
   - Chạy đóng gói và mở cổng preview:
     ```powershell
     cd d:\DH_GTVT_HCM\G18_FireSafety_System\frontend-web
     npm run build
     npm run preview
     ```
3. **Chuẩn bị trình duyệt & tệp mẫu:**
   - Mở **Cửa sổ Thường** (đăng nhập Cán bộ / Lãnh đạo / Quản trị viên) và **Cửa sổ Ẩn danh** (đăng nhập Chủ cơ sở & mở Cổng Công khai `/tra-cuu`).
   - Nếu trước đó trình duyệt đang đăng nhập tài khoản cũ, hãy bấm **Đăng xuất** (hoặc xóa `localStorage`) sau khi reset DB.
   - Chuẩn bị sẵn trên máy:
     - Tệp Excel nhập cơ sở: `docs/demo/Mau_Import_Nhua_Duy_Tan_CS-HCM-BTA-001.xlsx`
     - 01 ảnh định dạng `.jpg` hoặc `.png` (≤ 10MB, ảnh bình chữa cháy mới) để nộp minh chứng.
     - *(Tùy chọn)* 01 tệp `.pdf` nhỏ để demo tải lên Hồ sơ điện tử (FR-08).

### 2.3. Bảng tra cứu nhanh Bộ Tài khoản Demo
*(Mật khẩu chung các tài khoản nền: `password123` · Mã OTP 2FA môi trường demo: `123456`)*

| Vai trò | Email | Cổng đăng nhập | Địa bàn / Phạm vi | 2FA | Dùng ở bước nào? |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Quản trị viên (`ADMIN`)** | `admin@pccc.gov.vn` | `/admin-portal/login` | Toàn TP.HCM | Bật | Bước 3 (Cấp tài khoản), Dashboard tổng |
| **Lãnh đạo TP (`LEADER`)** | `lanhdao@pccc.gov.vn` | `/admin-portal/login` | Toàn TP.HCM | Bật | Bước 4 (Lập lịch), Bước 5 (Duyệt PC03), Bước 8 (Nghiệm thu) |
| **Lãnh đạo Q7 (`LEADER`)** | `lanhdao.q7@pccc.gov.vn` | `/admin-portal/login` | Quận 7, TP. Thủ Đức | Bật | Phần 4 (Chứng minh phân quyền theo địa bàn) |
| **Cán bộ 1 (`INSPECTOR`)** | `canbo@pccc.gov.vn` | `/admin-portal/login` | Quận 1, Quận 3, Bình Tân | Tắt | Bước 1 (Nhập Excel), Bước 2 (Thiết bị), Bước 4 (Chấm PC03), Bước 8 |
| **Cán bộ 2 (`INSPECTOR`)** | `canbo2@pccc.gov.vn` | `/admin-portal/login` | Quận 7, TP. Thủ Đức | Tắt | Phần 4 (Chứng minh chặn `403` ngoài địa bàn Bình Tân) |
| **Chủ cơ sở Rex (`OWNER`)** | `chucoso@rexsaigon.vn` | `/doanh-nghiep/login` | Chỉ Rex Sài Gòn (`CS-HCM-Q1-001`) | Không | Phần 4 (Chứng minh chặn `403` chéo chủ cơ sở) |
| **Chủ Duy Tân (`OWNER`)** | `chucoso@duytan.com` | `/doanh-nghiep/login` | Chỉ Nhựa Duy Tân (`CS-HCM-BTA-001`) | Không | **Tạo trực tiếp ở Bước 3**, dùng ở Bước 7 |

---

## 3. QUY TRÌNH THAO TÁC CHI TIẾT A → H (LÕI DEMO GIỮA KỲ & CUỐI KỲ)

---

### BƯỚC 1 (A) — Nhập cơ sở Nhựa Duy Tân từ Excel (`FR-13` · Khởi tạo `67 điểm – Cao`)
- **Bước này là gì?** Trình diễn khả năng đưa nhanh dữ liệu cơ sở PCCC mới từ danh sách Excel vào hệ thống thay vì nhập tay từng hồ sơ, kèm kiểm tra hợp lệ trước khi lưu.
- **Bắt đầu từ đâu?** Đăng nhập `canbo@pccc.gov.vn` / `password123` tại `/admin-portal/login` → Menu **Cơ sở PCCC** (`/facilities`) → bấm nút **Nhập từ Excel**.
- **Thao tác từng bước:**
  1. Chọn tệp `docs/demo/Mau_Import_Nhua_Duy_Tan_CS-HCM-BTA-001.xlsx`.
  2. Quan sát màn hình **Xem trước (Preview)**: hệ thống báo **1 dòng hợp lệ / 0 lỗi**, địa bàn **Bình Tân**, điểm dự kiến **67 điểm (Mức Cao)**.
  3. Bấm **Xác nhận nhập**.
- **Luồng hoạt động phía sau (Flow):**
  `UI gửi file .xlsx (dryRun=true)` → `BE kiểm tra định dạng ZIP/XLSX, chuẩn hóa tên cột, kiểm tra địa bàn Bình Tân có thuộc phạm vi của canbo@pccc.gov.vn không` → `Khi xác nhận (dryRun=false): lưu Facility, tự gán assignedInspectorId = Nguyễn Hoàng Long, kích hoạt Engine tính điểm FR-03 (Loại hình FACTORY 22đ + Quy mô 250.000m² 20đ + Thiếu 26/26 thiết bị 25đ = 67đ HIGH) và ghi RiskScoreHistory`.
- **Kết quả cần chỉ cho Hội đồng:** Cơ sở `CS-HCM-BTA-001 – Công ty Cổ Phần Sản Xuất Nhựa Duy Tân` xuất hiện ở đầu danh sách với mức **67đ (Cao – Đỏ)**, tự động gắn đúng Cán bộ phụ trách Nguyễn Hoàng Long.

---

### BƯỚC 2 (B) — Bổ sung Thiết bị PCCC để chốt điểm nền (`FR-04` · Hạ `67 → 58 điểm – Trung bình`)
- **Bước này là gì?** Chứng minh điểm nguy hiểm cháy nổ thay đổi tự động ngay khi cơ sở trang bị thiết bị PCCC đạt chuẩn, đồng thời trình diễn cơ chế cảnh báo thiết bị sắp hết hạn kiểm định (≤ 30 ngày).
- **Bắt đầu từ đâu?** Vẫn tài khoản `canbo@pccc.gov.vn` → mở Chi tiết cơ sở **Nhựa Duy Tân** → chọn Tab **Thiết bị** (hoặc vào menu `/equipments`) → bấm **+ Thêm thiết bị**.
- **Thao tác từng bước:** Nhập chính xác các trường sau:

| Trường nhập liệu | Giá trị cần nhập | Ghi chú bắt buộc |
| :--- | :--- | :--- |
| Cơ sở | `CS-HCM-BTA-001 – Công ty CP SX Nhựa Duy Tân` | Tự chọn sẵn nếu mở từ Tab Thiết bị |
| Mã nhóm thiết bị | `EXTINGUISHER` | Nhóm bình chữa cháy xách tay |
| Tên thiết bị | `Bình chữa cháy bột ABC MFZ4` | Khớp kịch bản mẫu |
| Hãng / model | `Dragon Powder MFZ4` | Tùy chọn |
| Số lượng | **`9`** | **Bắt buộc đúng số 9** để công thức ra tròn **58đ** |
| Tình trạng thiết bị | **`Tốt`** (`GOOD`) | Phải là Tốt mới được tính là thiết bị hợp lệ |
| Vị trí lắp đặt / ghi chú | `Khu vực nhà xưởng sản xuất tầng 1 - 3` | Bắt buộc |
| Hạn kiểm định tiếp theo | **Ngày cách ngày demo từ 5 đến 25 ngày** *(VD: nếu demo 28/12/2026 chọn `15/01/2027`)* | Phải **sau ngày demo** (để còn hiệu lực) và **trong vòng 30 ngày** (để hiện nhãn *Sắp hết hạn*) |

- **Luồng hoạt động phía sau (Flow):**
  `UI gọi POST /api/equipments` → `BE lưu thiết bị và tự động kích hoạt RiskService.recalculateFacilityRisk trong cùng transaction` → `Loại hình FACTORY yêu cầu 26 thiết bị; có 9 bình hợp lệ nên còn thiếu 17/26 thiết bị → Điểm nhóm thiết bị giảm từ 25đ xuống round(17/26 × 25) = 16đ → Tổng điểm = 22 + 20 + 16 + 0 = 58đ (MEDIUM)` → `Ghi thêm 1 mốc 67 → 58 vào RiskScoreHistory`.
- **Kết quả cần chỉ cho Hội đồng:**
  - Điểm cơ sở lập tức hạ **`67 → 58 điểm (Trung bình – Màu Vàng)`**.
  - Thiết bị hiện nhãn cảnh báo **Sắp hết hạn (≤ 30 ngày)**.
  - Mở nhanh **Bản đồ PCCC (`/map`)**, tìm `CS-HCM-BTA-001` → pin hiển thị **Màu Vàng (58đ)** kèm nút **Chỉ đường Google Maps**.
  - *(Tùy chọn nếu dư thời gian)* Mở Tab **Hồ sơ** (`FR-08`) tải lên 1 tệp PDF *Phương án chữa cháy*, bấm xem trước và tải về để minh họa lưu trữ hồ sơ pháp lý.

---

### BƯỚC 3 (C) — Cấp tài khoản Chủ cơ sở & Bắt buộc Đổi mật khẩu lần đầu (`FR-01`)
- **Bước này là gì?** Chứng minh chính sách bảo mật GovTech: hệ thống **cấm tự đăng ký**, tài khoản doanh nghiệp phải do cơ quan PCCC cấp phát kèm mật khẩu tạm thời và bắt buộc chủ cơ sở đổi mật khẩu ngay lần đăng nhập đầu tiên.
- **Bắt đầu từ đâu?**
  - **Cửa sổ Thường:** Đăng nhập `admin@pccc.gov.vn` / `password123` → nhập mã OTP 2FA **`123456`** → vào **Quản lý người dùng** (`/admin/users`) → bấm **+ Cấp tài khoản chủ cơ sở**.
- **Thao tác từng bước:**
  1. Chọn cơ sở: **`CS-HCM-BTA-001 – Công ty Cổ Phần Sản Xuất Nhựa Duy Tân`**.
  2. Họ tên: **`Phạm Minh Tuấn`** · Email: **`chucoso@duytan.com`** · SĐT: **`0987654321`** → bấm **Xác nhận**.
  3. Hộp thoại kết quả hiển thị **Mật khẩu tạm thời** → bấm nút **Sao chép**.
  4. Chuyển sang **Cửa sổ Ẩn danh**, mở `/doanh-nghiep/login`, đăng nhập bằng `chucoso@duytan.com` và dán mật khẩu tạm vừa sao chép.
  5. Màn hình khóa **Bắt buộc đổi mật khẩu lần đầu** tự bật ra → đổi sang mật khẩu mới (VD: `Password123@`) → xác nhận.
- **Luồng hoạt động phía sau (Flow):**
  `POST /api/users/provision-owner` → `BE tạo User vai trò OWNER gắn mustChangePassword = true, khóa liên kết Facility.ownerUserId = user.id (1 cơ sở chỉ 1 tài khoản chủ) và trả mật khẩu tạm một lần duy nhất` → `Khi đăng nhập ở /doanh-nghiep/login, Frontend chặn truy cập mọi trang nghiệp vụ cho tới khi gọi xong API đổi mật khẩu (mustChangePassword → false)`.
- **Kết quả cần chỉ cho Hội đồng:** Sau khi đổi mật khẩu, tài khoản `chucoso@duytan.com` vào giao diện doanh nghiệp và **chỉ nhìn thấy duy nhất 1 cơ sở Nhựa Duy Tân** (hoàn toàn bị cô lập khỏi 39 cơ sở còn lại).

---

### BƯỚC 4 (D) — Lãnh đạo Lập lịch & Cán bộ Chấm Biên bản Kiểm tra PC03 (`FR-05`, `FR-06`)
- **Bước này là gì?** Trình diễn nghiệp vụ hiện trường: Lãnh đạo phân công lịch kiểm tra, Cán bộ xuống cơ sở chấm Checklist 16 tiêu chí theo Luật 55/2024 & NĐ 105/2025 (có tự lưu nháp chống mất dữ liệu) và nộp duyệt.
- **Bắt đầu từ đâu?**
  - **Phần 4.1 (Lãnh đạo):** Trên Cửa sổ Thường đăng nhập `lanhdao@pccc.gov.vn` / `password123` + OTP **`123456`** → vào **Lịch kiểm tra** (`/schedules`) → bấm **+ Tạo lịch kiểm tra**.
  - **Phần 4.2 (Cán bộ):** Đăng xuất, đăng nhập `canbo@pccc.gov.vn` / `password123` → vào **Biên bản kiểm tra** (`/inspections`).
- **Thao tác từng bước:**
  1. *(Lãnh đạo)* Tạo lịch cho **Nhựa Duy Tân (`CS-HCM-BTA-001`)**, loại kiểm tra: **Đột xuất (`SURPRISE`)** *(chọn Đột xuất để chọn được ngày hôm nay mà không bị quy tắc báo trước 3 ngày làm việc của lịch Định kỳ)*, phân công Cán bộ: **Nguyễn Hoàng Long (`canbo@pccc.gov.vn`)** → Lưu.
  2. *(Cán bộ)* Mở lịch Nhựa Duy Tân vừa được giao → bấm **Thực hiện kiểm tra**.
  3. Điền đầy đủ thông tin hành chính (để bản in PDF ở Bước 5 đẹp hoàn chỉnh, không có dòng chấm trống):
     - Đại diện cơ sở: **`Phạm Minh Tuấn`** · Chức vụ: **`Giám đốc Nhà máy`**
     - Nội dung cơ sở trình bày: **`Cơ sở đang vận hành sản xuất bình thường, đã trang bị bình chữa cháy tại các phân xưởng.`**
     - Kết quả khắc phục lần trước: **`Lần kiểm tra đầu tiên trong kỳ.`**
  4. Chấm Checklist 16 tiêu chí:
     - Tick **`Không đạt`** duy nhất tiêu chí **`TC-07`** *(Bình chữa cháy xách tay đủ số lượng, bố trí đúng vị trí, áp suất kim đồng hồ ở vạch xanh)* → Ghi chú: **`02 bình bột MFZ4 khu vực sản xuất tầng 2 hết áp lực, kim đồng hồ tụt về vạch đỏ`**.
     - 15 tiêu chí còn lại chấm **`Đạt`**.
  5. Điền **Kết luận**: **`Không đạt yêu cầu an toàn PCCC, còn tồn tại 01 vi phạm nghiêm trọng về phương tiện chữa cháy ban đầu.`** · **Kiến nghị**: **`Yêu cầu nạp sạc hoặc thay mới ngay 02 bình MFZ4 đạt chuẩn kiểm định.`** · **Hạn khắc phục**: chọn ngày tương lai từ ngày mai trở đi theo giờ Việt Nam `UTC+7` (VD: sau ngày demo 7 ngày).
  6. Bấm **Lưu nháp** (có thể nhấn `F5` để chứng minh dữ liệu được lưu nháp không mất) → bấm **Nộp duyệt** *(nếu lỡ bỏ trống các mục văn bản phôi in, hộp thoại hệ thống sẽ tự động nhắc kiểm tra trước khi gửi)*.
- **Luồng hoạt động phía sau (Flow):**
  `Lưu nháp (DRAFT)` → `Nộp duyệt (POST /api/inspections/:id/submit)` → `BE kiểm tra đủ 16 tiêu chí, tự tính điểm đạt 15/16 (93.6%), kết luận FAILED do vi phạm tiêu chí bắt buộc TC-07 và khóa biên bản sang trạng thái SUBMITTED chờ Lãnh đạo ký duyệt`.

---

### BƯỚC 5 (E) — Lãnh đạo Phê duyệt PC03 (`58 → 66 điểm – Cao`) & Xuất PDF gắn mã QR (`FR-06`, `FR-07`, `FR-15`)
- **Bước này là gì?** Điểm nhấn trung tâm của hệ thống: một thao tác Phê duyệt của Lãnh đạo tự động kích hoạt chuỗi liên hoàn **Sinh Vi phạm → Tăng điểm rủi ro → Đổi màu Bản đồ GIS → Ký mã băm SHA-256 chống giả mạo biên bản PDF**.
- **Bắt đầu từ đâu?** Cửa sổ Thường đăng nhập `lanhdao@pccc.gov.vn` / `password123` + OTP **`123456`** → vào **Biên bản kiểm tra** (`/inspections`) → mở biên bản **Chờ duyệt** của Nhựa Duy Tân.
- **Thao tác từng bước:**
  1. Rà soát nội dung Cán bộ trình → bấm **Phê duyệt (APPROVED)**.
  2. Bấm nút **In / Xuất PDF PC03** để mở xem trước bản in chuẩn 16 vị trí Mẫu số PC03.
  3. Mở nhanh **Bản đồ PCCC (`/map`)** hoặc **Dashboard (`/dashboard`)** cho Hội đồng xem biến động tức thì.
- **Luồng hoạt động phía sau (Flow):**
  `POST /api/inspections/:id/approve` chạy trong **1 giao dịch (Database Transaction) nguyên tử**:
  1. Đổi `Inspection.status → APPROVED`, `Schedule.status → COMPLETED`, cập nhật `Facility.lastInspectedAt` và tự động tính `Facility.nextInspectionDue` theo chu kỳ loại hình cơ sở.
  2. Tự động sinh **01 Vi phạm (`Violation`)** mức **`MAJOR`** (`+8 điểm`), trạng thái **`OPEN`**, hạn khắc phục lấy đúng từ biên bản.
  3. Kích hoạt `RiskService.recalculateFacilityRisk`: điểm nhảy **`58 → 66 điểm`**, mức rủi ro tự động chuyển **`MEDIUM (Vàng) → HIGH (Đỏ)`**, ghi mốc `INSPECTION_APPROVED` vào `RiskScoreHistory`.
  4. Tính mã băm toàn vẹn **`pdfHash` (SHA-256)** lưu vào CSDL và gắn thành **Mã QR** trên bản in PDF.
- **Kết quả cần chỉ cho Hội đồng:**
  - Trên bản PDF PC03: đủ 16 mục quy chuẩn hành chính, tên cán bộ tự lược quân hàm và tách đúng cột Chức vụ (`NGUYỄN HOÀNG LONG` – `Cán bộ Kiểm tra`), có *Kết quả khắc phục lần trước*, *Hạn khắc phục*, **mã QR** và **chuỗi SHA-256**.
  - Trên **Bản đồ `/map`**: Nhựa Duy Tân lập tức chuyển từ **Pin Vàng → Pin Đỏ (66đ)**.

---

### BƯỚC 6 (F) — Người dân Quét mã QR & Tra cứu Công khai (`FR-16` · Không cần đăng nhập)
- **Bước này là gì?** Chứng minh tính minh bạch với người dân & chống làm giả biên bản giấy, đồng thời tuân thủ nghiêm bảo vệ dữ liệu cá nhân (ẩn tuyệt đối PII và nội dung nghiệp vụ nội bộ).
- **Bắt đầu từ đâu?** Mở một tab mới trên **Cửa sổ Ẩn danh** truy cập `/tra-cuu` (hoặc bấm trực tiếp liên kết QR từ bản in PDF `/tra-cuu?pdfHash=...`).
- **Thao tác từng bước:**
  1. **Tab Xác thực Biên bản PC03:** Dán mã SHA-256 (hoặc tải ảnh chụp mã QR trên PDF) → bấm **Xác thực**.
  2. **Tab Tra cứu Cơ sở:** Chọn bộ lọc Quận/Huyện = **`Quận Bình Tân`** → xem kết quả **Công ty CP SX Nhựa Duy Tân** đang ở mức **Nguy cơ Cao**.
- **Luồng hoạt động phía sau (Flow):**
  `GET /api/public/inspections/verify?pdfHash=...` và `GET /api/public/facilities?district=...` đi qua `PublicRateLimitGuard` (tối đa 30 yêu cầu/phút/IP, chống giả mạo IP `X-Forwarded-For`). Backend đối chiếu `pdfHash` với biên bản `APPROVED` và **chỉ trả danh sách trường công khai** (tuyệt đối không có SĐT, Email, tên chủ cơ sở hay nội dung `conclusion` nội bộ).
- **Kết quả cần chỉ cho Hội đồng:** Thẻ xanh **Biên bản kiểm tra PC03 hợp lệ** hiện rõ tên cơ sở, ngày duyệt, kết quả `15/16` tiêu chí đạt; danh sách công khai không lộ bất kỳ thông tin cá nhân nào của chủ doanh nghiệp.

---

### BƯỚC 7 (G) — Chủ cơ sở Nộp ảnh Minh chứng Khắc phục (`FR-07` · Bước 2 E2E)
- **Bước này là gì?** Doanh nghiệp tương tác hai chiều trực tuyến với cơ quan PCCC: tự nộp ảnh bằng chứng đã thay thế 02 bình chữa cháy mới mà không cần mang hồ sơ giấy lên trụ sở.
- **Bắt đầu từ đâu?** Quay lại **Cửa sổ Ẩn danh** đang đăng nhập `chucoso@duytan.com` → mở Chi tiết **Nhựa Duy Tân** → chọn Tab **Vi phạm**.
- **Thao tác từng bước:**
  1. Quan sát vi phạm `OPEN` vừa phát sinh từ biên bản PC03.
  2. Bấm **Nộp minh chứng khắc phục** → chọn tệp ảnh `.jpg`/`.png` bình chữa cháy mới (≤ 10MB) → nhập ghi chú: **`Đã thay mới 02 bình bột ABC MFZ4 đạt kiểm định, kim áp suất ở vạch xanh.`** → bấm **Gửi**.
- **Luồng hoạt động phía sau (Flow):**
  `POST /api/violations/:id/evidences` → `BE kiểm tra chủ sở hữu đúng cơ sở, kiểm tra chữ ký định dạng tệp thật (Magic Bytes, chặn file .exe đổi đuôi thành .png), tải ảnh lên kho lưu trữ đám mây riêng tư (Backblaze B2 / MinIO bucket private)` → `Lưu ViolationEvidence (accessLevel: OFFICER_AND_OWNER)` → `Chuyển Violation.status từ OPEN → FIXING (Chờ nghiệm thu)`.
- **Kết quả cần chỉ cho Hội đồng:** Trạng thái vi phạm chuyển sang **Chờ nghiệm thu (`FIXING`)**, nhưng **điểm rủi ro vẫn giữ nguyên `66đ (Cao)`** vì chưa được Cán bộ/Lãnh đạo xác nhận nghiệm thu (ngăn chặn doanh nghiệp tự hạ điểm).

---

### BƯỚC 8 (H) — Cán bộ/Lãnh đạo Nghiệm thu Đạt & Tự động Hạ điểm (`66 → 58 điểm – Trung bình`)
- **Bước này là gì?** Khép kín trọn vòng đời xử lý vi phạm: Cán bộ xem ảnh minh chứng qua đường dẫn riêng tư hết hạn sau 5 phút, bấm duyệt Đạt và chứng kiến toàn hệ thống tự động hạ điểm và đổi màu bản đồ.
- **Bắt đầu từ đâu?** Quay lại **Cửa sổ Thường** (`lanhdao@pccc.gov.vn` hoặc `canbo@pccc.gov.vn`) → vào menu **Vi phạm & Sự cố** (`/violations-incidents`).
- **Thao tác từng bước:**
  1. Mở chi tiết vi phạm trạng thái **Chờ nghiệm thu (`FIXING`)** của Nhựa Duy Tân → xem ảnh minh chứng chủ cơ sở vừa nộp.
  2. *(Nhánh phụ tùy chọn nếu muốn minh họa quy trình chặt chẽ)* Có thể bấm **Từ chối** kèm lý do (VD: *"Ảnh chụp mờ đồng hồ áp suất"*) để thấy trạng thái trả về cho doanh nghiệp nộp lại.
  3. Bấm **Xác nhận nghiệm thu (Đạt)** → nhập ghi chú nghiệm thu: **`Đã kiểm tra ảnh và chứng từ thay bình mới, đạt yêu cầu PCCC.`** → Xác nhận.
  4. Mở lại **Chi tiết cơ sở Nhựa Duy Tân** (xem bảng **Lịch sử biến động điểm rủi ro**) và mở **Bản đồ PCCC (`/map`)**.
- **Luồng hoạt động phía sau (Flow):**
  `GET /api/violations/:id` sinh **Presigned URL có hiệu lực đúng 300 giây (5 phút)** từ Backblaze B2 → Khi bấm duyệt Đạt (`POST /api/violations/:id/verify-resolve` với `decision: APPROVED`), Backend đổi `Violation.status → RESOLVED`, kích hoạt lại `RiskService.recalculateFacilityRisk` (không còn cộng `+8đ` vi phạm mở) → Điểm rủi ro tự động hạ **`66 → 58 điểm (MEDIUM)`**, ghi mốc `VIOLATION_RESOLVED` vào `RiskScoreHistory` và ghi nhật ký `AuditLog`.
- **Kết quả cần chỉ cho Hội đồng:**
  - Bảng **Lịch sử biến động điểm rủi ro** hiển thị trọn vẹn chuỗi **4 mốc lịch sử sống**: **`67 → 58 → 66 → 58`** có liên kết mở lại biên bản PC03.
  - Trên **Bản đồ `/map`**: Pin Nhựa Duy Tân tự động đổi từ **Màu Đỏ → Màu Vàng (`58đ`)**!

---

## 4. KỊCH BẢN TRÌNH DIỄN BẢO MẬT GOVTECH (2–3 PHÚT GHI ĐIỂM VỚI HỘI ĐỒNG)

*(Giữa kỳ chọn 2 mục đầu; Cuối kỳ trình diễn đủ cả 4 mục)*

1. **Cô lập theo Địa bàn (Chống IDOR Cán bộ/Lãnh đạo):**
   - Đăng nhập `canbo2@pccc.gov.vn` (địa bàn `Quận 7, TP. Thủ Đức`) hoặc `lanhdao.q7@pccc.gov.vn` → chỉ nhìn thấy đúng **10 cơ sở** thuộc Quận 7 & Thủ Đức; hoàn toàn không thấy Nhựa Duy Tân (Bình Tân) và bị máy chủ chặn **`403 Forbidden`** nếu cố truy cập trực tiếp đường dẫn ID.
2. **Cô lập giữa các Chủ cơ sở (Chống IDOR Doanh nghiệp):**
   - Đăng nhập `chucoso@rexsaigon.vn` tại `/doanh-nghiep/login` → chỉ thấy **Khách sạn Rex Sài Gòn**, bị chặn **`403 Forbidden`** khi cố xem hồ sơ hoặc nộp ảnh vào vi phạm của Nhựa Duy Tân.
3. **Tách Cổng Đăng nhập & Bắt buộc 2FA:**
   - Thử dùng tài khoản `chucoso@rexsaigon.vn` đăng nhập ở **Cổng Cán bộ PCCC** (hoặc ngược lại) → hệ thống từ chối ngay **`403`**. Thử đăng nhập `lanhdao.q7@pccc.gov.vn` → bắt buộc xác thực OTP 2 bước trước khi cấp phiên.
4. **Chống Giả mạo Tệp & Bảo vệ Đường dẫn Kho lưu trữ 5 phút:**
   - Giải thích/minh họa cơ chế kiểm tra **Magic Bytes** (đổi đuôi `.exe` thành `.pdf`/`.png` bị chặn `400 Bad Request`), và đường dẫn ảnh minh chứng trên kho S3 tự hết hạn sau **5 phút (`X-Amz-Expires=300`)**, hết hạn bị từ chối `401`.

---

## 5. PHỤ LỤC MỞ RỘNG CHO BẢO VỆ CUỐI KỲ (GIAI ĐOẠN M2–M4: TUẦN 10 – 18)

Khi bảo vệ Cuối kỳ, sau khi hoàn tất Bước 8 (H), nhóm nối thêm **4 điểm trình diễn nâng cao** sau (+5 phút):

1. **Cấp phát Nhân sự Nội bộ 2 Tầng, Ảnh Hiện trường 16 Tiêu chí PC03 & Khắc phục 6 nhóm tiêu chí (`G18-OPT`):**
   - Quản trị viên khởi tạo trực tiếp tài khoản **Cán bộ kiểm tra / Lãnh đạo** mới trên giao diện Quản lý người dùng theo danh mục Quận/Huyện chuẩn kèm mật khẩu tạm một lần.
   - Khi Cán bộ chấm 16 tiêu chí PC03 (đặc biệt tiêu chí `Không đạt`), có thể **chụp trực tiếp hoặc tải ảnh hiện trường** đính kèm ngay dưới từng tiêu chí để Lãnh đạo xem đối chiếu qua Presigned URL 5 phút trước khi phê duyệt.
   - Tiếp nối Tab **Kiểm tra** Chủ cơ sở đã mở sớm từ Tuần 9, biểu mẫu nộp khắc phục tự động hiển thị các trường thông số chuyên ngành theo 6 nhóm tiêu chí PC03 (VD nhóm bình chữa cháy: *số bình thay mới, đơn vị nạp sạc, hạn kiểm định mới*), chống sinh trùng vi phạm theo `criteriaId` và sau khi nghiệm thu Đạt gợi ý cập nhật nhanh sang Tab Thiết bị.
2. **Cảnh báo Tự động hàng ngày lúc 06:00 sáng (`FR-14` — `G18-16A`):**
   - Trình diễn trung tâm thông báo (`Notification`) tự động sinh cảnh báo lịch kiểm tra sắp tới hạn (7 ngày), thiết bị/hồ sơ sắp hết hạn (30 ngày) và vi phạm quá hạn khắc phục.
3. **Dashboard Phân tích chuyên sâu & Xuất 7 Báo cáo Thống kê Excel (`FR-10`, `FR-11` — `G18-15A`):**
   - Mở `/dashboard`, lọc theo khoảng thời gian & địa bàn, xuất trực tiếp các biểu mẫu báo cáo thống kê PCCC ra tệp `.xlsx` tiếng Việt có dấu mở ngay trên Excel.
4. **Trình diễn Thực địa trên Điện thoại (Mobile Responsive & Quét QR Camera):**
   - Mở màn hình chấm PC03 trên kích thước điện thoại (lưu nháp khi mất mạng) và dùng camera điện thoại quét trực tiếp mã QR trên biên bản PDF vừa in để mở trang xác thực `/tra-cuu`.

---

## 6. PHÂN VAI THUYẾT TRÌNH 5 THÀNH VIÊN & XỬ LÝ SỰ CỐ TẠI CHỖ

### 6.1. Gợi ý phân vai Demo Giữa kỳ (12 – 15 phút)

| Thành viên | Thời lượng | Phần trực tiếp trình bày & thao tác |
| :--- | :---: | :--- |
| **Role 1 – Huỳnh Nhất Huy** *(Leader)* | 3 phút | Giới thiệu bài toán, kiến trúc hệ thống, trình diễn **Bản đồ số GIS (`/map`)** đổi màu Vàng → Đỏ → Vàng và **Cổng Tra cứu Công khai (`/tra-cuu`) + Quét QR (Bước 6)**. |
| **Role 2 – Nguyễn Minh Trí** | 3 phút | Trình diễn **Bước 1 (Nhập Excel)**, **Bước 2 (Thêm 9 bình MFZ4 & Hồ sơ điện tử FR-08)**, **Bước 3 (Cấp tài khoản chủ cơ sở & đổi mật khẩu lần đầu)** và **Bước 7 (Chủ cơ sở nộp ảnh)**. |
| **Role 3 – Bùi Văn Ý** | 2 phút | Giải thích **Động cơ tính điểm rủi ro 4 nhóm (`67 → 58 → 66 → 58`)**, cơ chế bảo mật **2 cổng + 2FA + Chống IDOR + Chống giả mạo IP Rate Limit** (Phần 4). |
| **Role 4 – Vũ Mạnh Huynh** | 2 phút | Giải thích luồng **Transaction duyệt PC03 tự sinh vi phạm + tự tính hạn kiểm tra tiếp theo + mã băm SHA-256**, **Kho lưu trữ đám mây riêng tư 5 phút (`StorageService`)** và độ phủ **72/72 suites — 568/568 bài kiểm thử tự động CI (0 skip)**. |
| **Role 5 – Nguyễn Tiến Đức** | 3 phút | Trình diễn **Bước 4 (Chấm Checklist 16 tiêu chí TC-07)**, **Bước 5 (Lãnh đạo duyệt & In PDF chuẩn 16 vị trí PC03)**, **Bước 8 (Nghiệm thu hạ điểm)** và **Dashboard KPI (`/dashboard`)**. |

### 6.2. Bảng xử lý nhanh sự cố tại phòng Hội đồng (Backup Plan)

| Tình huống bất ngờ | Nguyên nhân | Cách xử lý trong 10 giây |
| :--- | :--- | :--- |
| Bước 2 thêm thiết bị xong điểm **không ra 58** | Nhập sai số lượng (khác `9`), chọn tình trạng khác `Tốt`, hoặc chọn hạn kiểm định ≤ ngày hôm nay | Mở sửa lại đúng thiết bị vừa thêm: `Số lượng = 9`, `Tình trạng = Tốt`, `Hạn kiểm định = 15/01/2027` → Lưu là điểm tự về đúng `58`. |
| Bước 1 Nhập Excel bị báo lỗi *ngoài địa bàn* | Đang đăng nhập nhầm `canbo2@pccc.gov.vn` (Quận 7) | Đăng xuất, đăng nhập lại `canbo@pccc.gov.vn` (phụ trách Bình Tân) hoặc `admin@pccc.gov.vn`. |
| Bước 4 Tạo lịch bị chặn *báo trước 3 ngày* | Chọn nhầm loại lịch **Định kỳ** cho ngày hôm nay | Đổi loại lịch sang **Đột xuất (`SURPRISE`)** (hoặc chọn ngày cách 4 ngày làm việc tới). |
| Lỡ quên mật khẩu tạm của `chucoso@duytan.com` | Tắt nhầm hộp thoại kết quả trước khi sao chép | Vào `/admin/users` bằng `admin@pccc.gov.vn`, bấm **Đặt lại mật khẩu** cho `chucoso@duytan.com` để lấy mật khẩu tạm mới. |
| Mất mạng Internet / Neon DB chậm tại hội đồng | Lỗi hạ tầng phòng báo cáo | Bật ngay **Video Demo 1080p dự phòng** đã quay sẵn (lưu sẵn offline trên máy trình chiếu) để thuyết minh không bị gián đoạn. |
