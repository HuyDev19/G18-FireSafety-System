# 06. BỘ SƠ ĐỒ KIẾN TRÚC, NGHIỆP VỤ & CƠ SỞ DỮ LIỆU HỆ THỐNG G1.8 (PCCC)

Tài liệu này tổng hợp 5 sơ đồ chuẩn hóa dựa trên cấu trúc thư mục, 16 bảng Prisma và 16 module chức năng (`FR-01` -> `FR-16`) của dự án, tuân thủ nghiêm ngặt mô hình an toàn thông tin GovTech 3 phân vùng mạng và bảo mật tài khoản đặc quyền.

*(Mẹo: Cài extension **"Markdown Preview Mermaid Support"** rồi bấm **`Ctrl + Shift + V`** để xem trực tiếp sơ đồ đồ họa).*

---

## 1. Sơ đồ Kiến trúc Tổng thể 4 Tầng & Ranh giới 5 Role (System Architecture)
*Khớp với cấu trúc thư mục tại `02_KIEN_TRUC_VA_CONG_NGHE.md`, phân tách 3 cổng độc lập tại `05_HOP_DONG_API_VA_BAO_MAT.md` và phân công tại `04_PHAN_CONG_TASK_VA_GITFLOW.md`.*

```mermaid
%%{init: {'theme': 'base', 'flowchart': {'curve': 'stepAfter', 'nodeSpacing': 40, 'rankSpacing': 50}}}%%
flowchart TB
    %% ==================== TẦNG 1: ACTORS ====================
    subgraph T1 ["TẦNG 1: 3 PHÂN VÙNG TRUY CẬP & ĐỐI TƯỢNG NGƯỜI DÙNG"]
        direction LR
        ACT_INTERNAL["👮 Cán bộ PCCC & Quản trị (GovNet / VPN / IP Whitelist)<br/>ADMIN | LEADER | INSPECTOR (Bắt buộc 2FA MFA)"]
        ACT_OWNER["🏢 Chủ cơ sở Doanh nghiệp (Internet Public)<br/>OWNER (Tài khoản do Cán bộ Cấp phát - Zero Self-Reg)"]
        ACT_PUB["👥 Người dân & Xã hội (Internet Public)<br/>PUBLIC (Tra cứu không cần Login, Rate Limited)"]
    end

    %% ==================== TẦNG 2: FRONTEND ====================
    subgraph T2 ["TẦNG 2: FRONTEND SPA (React 18 + Vite + TS + Tailwind - Port 5173)"]
        direction TB
        subgraph FE_PORTALS ["3 Cổng Giao diện Độc lập (App.tsx Router)"]
            direction LR
            PORTAL_INTERNAL["🔐 Cổng Nội bộ PCCC<br/>/admin-portal/login<br/>(2FA TOTP Form + AdminLayout)"]
            PORTAL_OWNER["🏢 Cổng Doanh nghiệp<br/>/doanh-nghiep/login<br/>(OwnerLayout)"]
            PORTAL_PUBLIC["🌐 Cổng Tra cứu Dân sự<br/>/tra-cuu<br/>(PublicLayout)"]
        end

        subgraph FE_DIRS ["Thư mục src/features/ (Chia độc lập theo Role)"]
            direction LR
            FE_R1["🗺️ ROLE 1 (Leader)<br/>• features/gis-map/ (FR-09)<br/>• features/public-lookup/ (FR-16)"]
            FE_R2["📋 ROLE 2 (FE 1)<br/>• features/auth/ (FR-01: 2 Cổng Login, 2FA, Provision)<br/>• features/facilities/ (FR-02, 08, 13)<br/>• features/equipments/ (FR-04)<br/>• features/schedules/ (FR-05)"]
            FE_R5["📊 ROLE 5 (Fullstack 2)<br/>• features/inspections/ (FR-06, 07, 15)<br/>• features/dashboard/ (FR-10, 11)"]
        end

        API_CLIENT["🔌 src/services/apiClient.ts (Axios Interceptor gắn Bearer Token) + React Query"]
    end

    %% ==================== TẦNG 3: BACKEND ====================
    subgraph T3 ["TẦNG 3: BACKEND MONOLITH (NestJS + TypeScript - Port 3000/api)"]
        direction TB
        BE_GUARD{{"🛡️ src/common/: JwtAuthGuard | RolesGuard | MfaGuard | AntiBruteForce (Lock 15p) | RateLimit"}}

        subgraph BE_DIRS ["Thư mục src/modules/, src/common/storage/ & src/jobs/ (Chia độc lập theo Role)"]
            direction LR
            BE_R3["⚙️ ROLE 3 (BE 1)<br/>• modules/auth/ (internal/login, 2fa, owner/login)<br/>• modules/users/ (provision-owner, cấm tự đăng ký)<br/>• modules/facilities/ & equipments/ (FR-02, 03, 04)<br/>• modules/documents/ (FR-08 Presigned URL 5 phút)<br/>• modules/public/ (FR-16 Tra cứu & QR PC03, Rate Limit)<br/>• modules/audit/ (Ghi log Brute-force & Thao tác)"]
            BE_R4["🔍 ROLE 4 (BE 2)<br/>• modules/schedules/ (FR-05)<br/>• modules/inspections/ (FR-06)<br/>• modules/violations/ (FR-07 Vi phạm & Sự cố)<br/>• common/storage/ (StorageService MinIO + Local Fallback)<br/>• src/jobs/ Cron 06:00 (FR-14)"]
            BE_R5["📈 ROLE 5 (Fullstack 2)<br/>• modules/reports/ (FR-10, 11 Dashboard KPI)<br/>• prisma/seed.ts (40 cơ sở mẫu + 7 tài khoản demo)"]
        end

        PRISMA_ORM["🔗 Prisma Client ORM (prisma/schema.prisma - Owner: Role 3)"]
    end

    %% ==================== TẦNG 4: INFRASTRUCTURE ====================
    subgraph T4 ["TẦNG 4: HẠ TẦNG CLOUD & BẢO MẬT (PostgreSQL + PostGIS & S3 Storage)"]
        direction LR
        PG_DB[("☁️ Cloud PostgreSQL 16 + PostGIS<br/>Neon Serverless Postgres (16 Bảng CSDL dùng chung)")]
        MINIO_S3[("📦 MinIO / S3 Cloud Storage<br/>Bucket: pccc-documents (PDF & Ảnh <= 10MB)")]
    end

    %% ==================== LUỒNG KẾT NỐI ====================
    ACT_INTERNAL ==> PORTAL_INTERNAL
    ACT_OWNER ==> PORTAL_OWNER
    ACT_PUB -. "Truy cập trực tiếp" .-> PORTAL_PUBLIC

    PORTAL_INTERNAL --> FE_R2
    PORTAL_INTERNAL --> FE_R1
    PORTAL_INTERNAL --> FE_R5
    PORTAL_OWNER --> FE_R2
    PORTAL_OWNER --> FE_R5
    PORTAL_PUBLIC --> FE_R1

    FE_R1 --> API_CLIENT
    FE_R2 --> API_CLIENT
    FE_R5 --> API_CLIENT

    API_CLIENT == "HTTP RESTful JSON" ==> BE_GUARD

    BE_GUARD --> BE_R3
    BE_GUARD --> BE_R4
    BE_GUARD --> BE_R5

    BE_R3 --> PRISMA_ORM
    BE_R4 --> PRISMA_ORM
    BE_R5 --> PRISMA_ORM

    PRISMA_ORM ==> PG_DB
    BE_R3 -. "Documents Presigned URL 5p" .-> MINIO_S3
    BE_R4 -. "ViolationEvidence Presigned URL 5p" .-> MINIO_S3

    classDef actor fill:#0f172a,stroke:#334155,color:#ffffff,stroke-width:2px;
    classDef gateway fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:2px,font-weight:bold;
    classDef fe fill:#eff6ff,stroke:#2563eb,color:#1e3a8a,stroke-width:1.5px;
    classDef be fill:#f0fdf4,stroke:#16a34a,color:#14532d,stroke-width:1.5px;
    classDef db fill:#faf5ff,stroke:#9333ea,color:#581c87,stroke-width:2px;

    class ACT_INTERNAL,ACT_OWNER,ACT_PUB actor;
    class BE_GUARD,PRISMA_ORM gateway;
    class PORTAL_INTERNAL,PORTAL_OWNER,PORTAL_PUBLIC,FE_R1,FE_R2,FE_R5,API_CLIENT fe;
    class BE_R3,BE_R4,BE_R5 be;
    class PG_DB,MINIO_S3 db;
```

---

## 2. Sơ đồ Phân quyền Tác nhân & Chức năng (Use Case Diagram theo FR-01 -> FR-16)
*Khớp với Ma trận RBAC tại `01_TongQuan_DeTai.md` và `05_HOP_DONG_API_VA_BAO_MAT.md`.*

```mermaid
%%{init: {'theme': 'base', 'flowchart': {'curve': 'stepAfter', 'rankSpacing': 85, 'nodeSpacing': 30}}}%%
flowchart LR
    subgraph ACTORS ["5 NHÓM NGƯỜI DÙNG"]
        direction TB
        A1(["👮 ADMIN (Mạng nội bộ/VPN)"])
        A2(["👨‍💼 LEADER (Mạng nội bộ/VPN)"])
        A3(["🕵️ INSPECTOR (Mạng nội bộ/VPN)"])
        A4(["🏢 OWNER (Doanh nghiệp)"])
        A5(["👥 PUBLIC (Người dân)"])
    end

    subgraph SYSTEM ["16 MODULE CHỨC NĂNG HỆ THỐNG G1.8 PCCC"]
        direction TB
        
        subgraph GRP_ADMIN ["Nhóm Quản trị Hệ thống (Cổng /admin-portal/login + MFA)"]
            UC_ADM["• FR-01: Tạo Cán bộ/Lãnh đạo (POST /api/users/staff), Quản lý Users, Reset MK & Khóa/Mở khóa<br/>• FR-02: Xóa mềm Cơ sở & Quản lý Danh mục gốc"]
        end

        subgraph GRP_LEADER ["Nhóm Chỉ đạo, Phân công & Phê duyệt (Cổng /admin-portal/login + MFA)"]
            UC_LDR["• FR-05: Tạo & Phân công Lịch kiểm tra (/api/schedules)<br/>• FR-06: Phê duyệt Kết quả Kiểm tra (/api/inspections/:id/approve)<br/>• FR-03 & 12: Ghi đè Điểm rủi ro & Tra cứu Audit Log cảnh báo an ninh<br/>• FR-10 & 11: Xem Dashboard Tổng quan & Xuất 7 Báo cáo Excel"]
        end

        subgraph GRP_INSP ["Nhóm Tác nghiệp Kiểm tra Địa bàn (Cổng /admin-portal/login + MFA)"]
            UC_INS["• FR-01: Cấp phát Tài khoản Chủ cơ sở (POST /api/users/provision-owner)<br/>• FR-02, 04, 08, 13: Tạo/Sửa Cơ sở, Thiết bị, Hồ sơ & Import Excel<br/>• FR-06 & 15: Thực hiện Checklist Kiểm tra & In Biên bản PDF có QR<br/>• FR-07 & 09: Ghi nhận/Nghiệm thu Vi phạm (verify-resolve) & Xem Bản đồ số"]
        end

        subgraph GRP_OWNER ["Nhóm Chủ cơ sở Tự theo dõi (Cổng /doanh-nghiep/login)"]
            UC_OWN["• FR-01: Bắt buộc đổi mật khẩu lần đầu (mustChangePassword)<br/>• FR-02, 06 & 08: Xem Thông tin cơ sở, Biên bản PC03 đã duyệt & Hồ sơ điện tử<br/>• FR-07: Gửi ảnh minh chứng khắc phục vi phạm -> Chờ nghiệm thu (POST /api/violations/:id/evidences)"]
        end

        subgraph GRP_PUBLIC ["Cổng Tra cứu Công khai (Route /tra-cuu - Không cần Token)"]
            UC_PUB["• FR-16: Tra cứu thông tin cơ sở & tình trạng PCCC công khai (/api/public/facilities - Rate limited)<br/>• FR-15 & 16: Quét / Xác thực mã QR SHA-256 biên bản PC03 (/api/public/inspections/verify)"]
        end
    end

    A1 ==> GRP_ADMIN
    A1 --> GRP_LEADER

    A2 ==> GRP_LEADER
    A2 -. "Xem toàn địa bàn" .-> GRP_INSP

    A3 ==> GRP_INSP

    A4 ==> GRP_OWNER

    A5 ==> GRP_PUBLIC

    classDef adm fill:#fee2e2,stroke:#dc2626,color:#7f1d1d,stroke-width:2px;
    classDef ldr fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:2px;
    classDef ins fill:#dbeafe,stroke:#2563eb,color:#1e3a8a,stroke-width:2px;
    classDef own fill:#dcfce7,stroke:#16a34a,color:#14532d,stroke-width:2px;
    classDef pub fill:#f1f5f9,stroke:#64748b,color:#0f172a,stroke-width:2px;

    class A1,UC_ADM adm;
    class A2,UC_LDR ldr;
    class A3,UC_INS ins;
    class A4,UC_OWN own;
    class A5,UC_PUB pub;
```

---

## 3. Sơ đồ Tuần tự Trọn Luồng 4 Bước (Biên bản PC03 -> Nộp Ảnh -> Nghiệm thu -> Cập nhật Điểm Rủi ro)
*Minh họa trọn vẹn kịch bản phản hồi theo góp ý của Thầy Long (Coordinator UTH), liên kết giữa Yêu cầu ↔ CSDL Schema ↔ Prototype UI.*

```mermaid
%%{init: {'theme': 'base', 'sequence': {'mirrorActors': false}}}%%
sequenceDiagram
    autonumber
    actor INS as 🕵️ Cán bộ (INSPECTOR)
    actor LDR as 👨‍💼 Lãnh đạo (LEADER)
    actor OWN as 🏢 Chủ cơ sở (OWNER)
    participant FE as 💻 Web Frontend (Next/React)
    participant BE as ⚙️ Backend API (NestJS)
    participant DB as 🗄️ Neon Cloud DB & MinIO

    rect rgb(239, 246, 255)
        Note over INS,DB: BƯỚC 1: LẬP BIÊN BẢN PC03 & LÃNH ĐẠO PHÊ DUYỆT (TĂNG ĐIỂM RỦI RO 58 -> 66)
        INS->>+FE: Lập biên bản kiểm tra PC03 tại hiện trường (Đánh giá tiêu chí, chụp ảnh lỗi)
        FE->>+BE: POST /api/inspections/:scheduleId/submit
        BE->>+DB: Lưu Inspection (status: SUBMITTED) & InspectionItem[]
        DB-->>-BE: Ghi nhận thành công
        BE-->>-FE: Thông báo nộp biên bản thành công
        
        LDR->>+FE: Xem xét biên bản PC03 -> Bấm "Phê duyệt"
        FE->>+BE: PATCH /api/inspections/:id/approve
        BE->>+DB: Cập nhật Inspection (status: APPROVED, approvedAt: NOW(), pdfHash SHA-256)
        BE->>DB: Tự động sinh bản ghi Violation (severity: MAJOR, status: OPEN)
        BE->>DB: Kích hoạt Trigger FR-03: Tính lại 4 nhóm (+8đ vi phạm MAJOR) -> Facility.riskScore = 66 (HIGH)
        BE->>DB: Lưu RiskAssessment & RiskScoreHistory (scoreBefore: 58, scoreAfter: 66, trigger: INSPECTION_APPROVED)
        BE->>DB: Ghi nhật ký AuditLog
        DB-->>-BE: Transaction thành công
        BE-->>-FE: Cập nhật cơ sở Nhựa Duy Tân sang chấm đỏ (HIGH) trên Bản đồ số GIS
    end

    rect rgb(254, 243, 199)
        Note over OWN,DB: BƯỚC 2: CHỦ CƠ SỞ NỘP MINH CHỨNG KHẮC PHỤC (FR-07, FR-08)
        OWN->>+FE: Đăng nhập Cổng Doanh nghiệp (/doanh-nghiep/login)
        FE->>+BE: GET /api/violations?facilityId=:id
        BE-->>-FE: Danh sách vi phạm của cơ sở (1 vi phạm MAJOR đang OPEN)
        OWN->>FE: Bấm "Nộp ảnh minh chứng khắc phục" -> Chọn ảnh chụp hóa đơn/tem nạp bình mới
        FE->>+BE: POST /api/violations/:id/evidences (multipart JPG/PNG <= 10MB + note)
        BE->>+DB: Upload ảnh qua StorageService (MinIO bucket 'pccc-documents' Private / local signed)
        BE->>DB: Tạo ViolationEvidence (uploadedByRole: OWNER, accessLevel: OFFICER_AND_OWNER)
        BE->>DB: Cập nhật Violation (status: FIXING) & ghi AuditLog
        DB-->>-BE: Lưu thành công
        BE-->>-FE: Thông báo "Đã gửi minh chứng, chờ Cán bộ nghiệm thu"
    end

    rect rgb(240, 253, 244)
        Note over INS,DB: BƯỚC 3 & 4: CÁN BỘ NGHIỆM THU ĐẠT & HỆ THỐNG TỰ ĐỘNG GIẢM ĐIỂM RỦI RO (66 -> 58)
        INS->>+FE: Mở xem chi tiết vi phạm chờ nghiệm thu trên /violations-incidents
        FE->>+BE: GET /api/violations/:id (Trả kèm Presigned URL 5 phút cho từng ảnh minh chứng)
        BE->>+DB: Kiểm tra quyền truy cập (Chống IDOR) -> Ký Presigned URL 5 phút
        DB-->>-BE: Trả về danh sách ViolationEvidence kèm link an toàn
        BE-->>-FE: Hiển thị ảnh minh chứng rõ nét trên modal
        
        INS->>FE: Bấm "Xác nhận nghiệm thu (Đạt)"
        FE->>+BE: POST /api/violations/:id/verify-resolve ({ decision: "APPROVED", reviewNote })
        BE->>+DB: Cập nhật Violation (status: RESOLVED, resolvedAt: NOW(), resolutionNote)
        
        Note over BE,DB: BƯỚC 4: KÍCH HOẠT TRIGGER GIẢM ĐIỂM TỰ ĐỘNG (66 -> 58)
        BE->>DB: Tính lại toàn bộ 4 nhóm (bỏ vi phạm RESOLVED) -> Facility.riskScore = 58 (MEDIUM - Vàng)
        BE->>DB: Ghi RiskAssessment & RiskScoreHistory (scoreBefore: 66, scoreAfter: 58, trigger: VIOLATION_RESOLVED)
        BE->>DB: Ghi nhận AuditLog hoàn tất nghiệm thu
        DB-->>-BE: Transaction hoàn tất
        BE-->>-FE: Thông báo nghiệm thu thành công! Điểm rủi ro hạ 66 -> 58 (MEDIUM), Bản đồ đổi Đỏ -> Vàng
    end
```

---

## 4. Sơ đồ Lưu đồ Thuật toán Tính Điểm Nguy hiểm Cháy nổ 0–100 Điểm (FR-03 Flowchart)
*Minh họa trực quan công thức tại Mục 4 của `01_TongQuan_DeTai.md` và hàm `riskCalculator.ts`.*

```mermaid
%%{init: {'theme': 'base', 'flowchart': {'curve': 'stepAfter'}}}%%
flowchart TD
    START(["⚡ Kích hoạt khi: Tạo/Sửa Cơ sở | Đổi Thiết bị | Duyệt Biên bản PC03 | Nghiệm thu Vi phạm/Sự cố"])
    
    subgraph CALC ["TÍNH TOÁN 4 NHÓM TIÊU CHÍ (Tổng tối đa 100 điểm)"]
        direction LR
        C1["1. Loại hình cơ sở (Max 30đ)<br/>• Xăng dầu/Hóa chất: 30đ<br/>• Nhà xưởng: 22đ<br/>• Karaoke/Chợ/TTTM: 20đ<br/>• Chung cư/Trường/Viện: 12đ<br/>• Văn phòng nhỏ: 5đ"]
        C2["2. Quy mô (Max 20đ)<br/>• > 5.000m² hoặc >= 7 tầng: 20đ<br/>• 1.000 – 5.000m²: 15đ<br/>• 300 – 1.000m²: 10đ<br/>• < 300m²: 5đ"]
        C3["3. Thiết bị PCCC (Max 25đ)<br/>• Kiểm tra requiredEquipCount > 0<br/>• (Số thiết bị thiếu/hết hạn ÷<br/>  Tổng bắt buộc) × 25đ"]
        C4["4. Lịch sử 12 tháng (Max 25đ)<br/>• Vi phạm nghiêm trọng: +8đ/lỗi<br/>• Vi phạm thường: +3đ/lỗi<br/>• Sự cố cháy nổ: +10đ/vụ"]
    end

    SUM["∑ Cộng tổng: totalScore = min(100, C1 + C2 + C3 + C4)"]
    CHECK_SCORE{"Kiểm tra ngưỡng<br/>totalScore"}

    LOW["🟢 Mức THẤP (LOW)<br/>0 – 34 điểm<br/>Chu kỳ gợi ý: 12 tháng"]
    MED["🟡 Mức TRUNG BÌNH (MEDIUM)<br/>35 – 64 điểm<br/>Chu kỳ gợi ý: 6 tháng"]
    HIGH["🔴 Mức CAO (HIGH)<br/>65 – 100 điểm<br/>Chu kỳ gợi ý: 3 tháng"]

    SAVE[("Lưu vào bảng Facility (riskScore, riskLevel)<br/>& tạo bản ghi lịch sử kèm breakdown trong bảng RiskAssessment")]

    START --> C1 & C2 & C3 & C4
    C1 & C2 & C3 & C4 --> SUM
    SUM --> CHECK_SCORE

    CHECK_SCORE -- "0 -> 34 điểm" --> LOW
    CHECK_SCORE -- "35 -> 64 điểm" --> MED
    CHECK_SCORE -- "65 -> 100 điểm" --> HIGH

    LOW & MED & HIGH --> SAVE

    classDef lowBox fill:#dcfce7,stroke:#16a34a,color:#14532d,stroke-width:2px,font-weight:bold;
    classDef medBox fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:2px,font-weight:bold;
    classDef highBox fill:#fee2e2,stroke:#dc2626,color:#7f1d1d,stroke-width:2px,font-weight:bold;
    class LOW lowBox;
    class MED medBox;
    class HIGH highBox;
```

---

## 5. Sơ đồ Quan hệ Thực thể 16 Bảng Cơ sở Dữ liệu (Prisma ERD Diagram)
*Khớp 100% với 16 model trong `03_CSDL_PRISMA_VA_TYPES.md`, tích hợp MFA TOTP, cấp phát định danh, RiskScoreHistory và ViolationEvidence.*

```mermaid
erDiagram
    User ||--o{ User : "provisions / provisionedBy"
    User ||--o{ Facility : "assignedInspector / ownerUser"
    User ||--o{ InspectionSchedule : "inspector"
    User ||--o{ Inspection : "inspector / approvedBy"
    User ||--o{ Notification : "receives"
    User ||--o{ AuditLog : "performs"
    User ||--o{ ViolationEvidence : "uploads"

    FacilityType ||--o{ Facility : "classifies"

    Facility ||--o{ RiskAssessment : "has_history"
    Facility ||--o{ Equipment : "equips"
    Facility ||--o{ InspectionSchedule : "scheduled_for"
    Facility ||--o{ Inspection : "inspected_in"
    Facility ||--o{ Violation : "commits"
    Facility ||--o{ Incident : "suffers"
    Facility ||--o{ Document : "stores"
    Facility ||--o{ RiskScoreHistory : "tracks_trend"

    InspectionSchedule ||--o| Inspection : "generates"
    Inspection ||--o{ InspectionItem : "contains"
    InspectionCriteria ||--o{ InspectionItem : "defines"
    Inspection ||--o{ Violation : "detects"
    Inspection ||--o{ RiskScoreHistory : "causes"
    Violation ||--o{ ViolationEvidence : "has_evidence"

    User {
        string id PK
        string email UK
        string phone "SDT lien lac va xac minh"
        RoleCode role "ADMIN | LEADER | INSPECTOR | OWNER"
        string areaCode
        boolean isTwoFactorEnabled "Bat buoc voi Admin va Can bo"
        string twoFactorSecret "Ma bi mat TOTP AES-256"
        string provisionedById FK "Can bo cap tai khoan"
        int failedLoginCount "Dem lan sai de khoa"
        datetime lockedUntil "Khoa tam 15 phut neu sai 5 lan"
        boolean mustChangePassword "Bat buoc doi lan dau"
        boolean isActive
        datetime deletedAt
    }

    FacilityType {
        string id PK
        string code UK
        string name
        int baseRiskScore
        int inspectionIntervalDays
        json requiredEquipments
    }

    Facility {
        string id PK
        string code UK
        string name
        string facilityTypeId FK
        string ownerUserId FK "Tai khoan Chu co so (OWNER)"
        string assignedInspectorId FK "Can bo phu trach (INSPECTOR)"
        float areaM2
        int floors
        float latitude
        float longitude
        int riskScore "0 - 100"
        RiskLevelCode riskLevel "LOW | MEDIUM | HIGH"
        FacilityStatus status "ACTIVE | SUSPENDED | CLOSED"
        datetime nextInspectionDue
        datetime deletedAt
    }

    RiskAssessment {
        string id PK
        string facilityId FK
        int score
        RiskLevelCode riskLevel
        json breakdown
        boolean isManual
    }

    Equipment {
        string id PK
        string facilityId FK
        string categoryCode
        string name
        int quantity
        datetime expiresAt
        string condition
    }

    InspectionCriteria {
        string id PK
        string groupName
        string content
        int weight
        boolean isMandatory
    }

    InspectionSchedule {
        string id PK
        string facilityId FK
        string inspectorId FK
        string inspectionType
        datetime plannedDate
        string status
    }

    Inspection {
        string id PK
        string scheduleId FK
        string facilityId FK
        string inspectorId FK
        string approvedById FK
        float score
        string result
        string status "DRAFT | SUBMITTED | APPROVED | REJECTED"
    }

    InspectionItem {
        string id PK
        string inspectionId FK
        string criteriaId FK
        string result "PASS | FAIL | NA"
        string[] imageUrls
    }

    Violation {
        string id PK
        string facilityId FK
        string inspectionId FK
        string severity "MINOR | MAJOR | CRITICAL"
        datetime deadline
        string status "OPEN | FIXING | RESOLVED | OVERDUE"
    }

    Incident {
        string id PK
        string facilityId FK
        string incidentType
        datetime occurredAt
        float damageEstimate
    }

    Document {
        string id PK
        string facilityId FK
        string docType
        string fileUrl
        datetime expiresAt
        int version
    }

    Notification {
        string id PK
        string userId FK
        string type
        boolean isRead
    }

    AuditLog {
        string id PK
        string userId FK
        string action
        string entity
        string entityId
    }

    RiskScoreHistory {
        string id PK
        string facilityId FK
        string inspectionId FK
        int scoreBefore
        int scoreAfter
        string triggerEvent "INSPECTION_APPROVED | VIOLATION_RESOLVED | INCIDENT_REPORTED"
        datetime recordedAt
    }

    ViolationEvidence {
        string id PK
        string violationId FK
        string fileUrl "MinIO S3 Key"
        string fileName
        string uploadedById FK
        RoleCode uploadedByRole "OWNER | INSPECTOR"
        string accessLevel "OFFICER_AND_OWNER | OFFICER_ONLY"
        datetime createdAt
    }
```
