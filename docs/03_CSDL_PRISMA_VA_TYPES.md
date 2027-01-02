# 03. THIẾT KẾ CƠ SỞ DỮ LIỆU PRISMA & HỢP ĐỒNG KIỂU DỮ LIỆU

## 1. Quy ước Cơ sở dữ liệu & Ràng buộc Kỹ thuật
1. **Hệ quản trị:** PostgreSQL 16 + PostGIS, quản lý thông qua Prisma ORM (`backend-api/prisma/schema.prisma`).
2. **Quy tắc Migration:** Tuyệt đối không sửa CSDL bằng tay trên môi trường dùng chung. Mọi thay đổi bảng/cột phải do **Role 3 (Backend Lead)** thực hiện qua Prisma Migration và Pull Request.
3. **Xóa mềm (Soft Delete):** Không xóa cứng (`DELETE`) đối với `User` và `Facility` đã phát sinh dữ liệu lịch sử; luôn cập nhật trường `deletedAt = new Date()`.
4. **Quy tắc Seed Data (`prisma/seed.ts`):** Phải có tính chất **Idempotent** (dùng `upsert` theo mã `code` hoặc `email` để chạy nhiều lần không bị lỗi trùng dữ liệu). Khởi tạo sẵn: 4 vai trò, 8–10 loại cơ sở, 15–20 tiêu chí checklist và 30–50 cơ sở giả có tọa độ thật.

---

## 2. Schema Prisma Chuẩn 16 Bảng (Bổ sung theo Góp ý Nghiệp vụ UTH) (`backend-api/prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum RoleCode {
  ADMIN          // Quản trị người dùng, danh mục, cấu hình hệ thống
  LEADER         // Lãnh đạo: Phân công lịch, duyệt kết quả kiểm tra, xem báo cáo
  INSPECTOR      // Cán bộ kiểm tra: Quản lý cơ sở được giao, thực hiện kiểm tra, ghi vi phạm
  OWNER          // Chủ cơ sở: Xem hồ sơ cơ sở mình, báo cáo khắc phục vi phạm
}

enum RiskLevelCode {
  LOW            // Thấp (0 - 34 điểm) - Màu Xanh
  MEDIUM         // Trung bình (35 - 64 điểm) - Màu Vàng
  HIGH           // Cao (65 - 100 điểm) - Màu Đỏ
}

enum FacilityStatus {
  ACTIVE         // Đang hoạt động
  SUSPENDED      // Tạm đình chỉ / Tạm ngừng
  CLOSED         // Ngừng hoạt động
}

// 1. Bảng Tài khoản & Phân quyền GovTech (FR-01)
model User {
  id                  String               @id @default(uuid())
  email               String               @unique
  passwordHash        String
  fullName            String
  phone               String?
  role                RoleCode             @default(INSPECTOR)
  areaCode            String?              // Quận/Phường phụ trách
  isActive            Boolean              @default(true)
  mustChangePassword  Boolean              @default(false) // Bắt buộc đổi mật khẩu ở lần đăng nhập đầu
  failedLoginCount    Int                  @default(0)     // Số lần đăng nhập sai liên tiếp
  lockedUntil         DateTime?            // Khóa tạm 15 phút sau 5 lần đăng nhập sai (Anti-Brute force)
  twoFactorSecret     String?              // Khóa bí mật TOTP MFA (Google Authenticator) cho Cán bộ/Admin
  isTwoFactorEnabled  Boolean              @default(false) // Bật/tắt xác thực 2 bước
  provisionedById     String?              // Cán bộ/Admin trực tiếp cấp phát tài khoản (Audit Danh tính)
  provisionedBy       User?                @relation("UserProvisioning", fields: [provisionedById], references: [id])
  provisionedUsers    User[]               @relation("UserProvisioning")
  lastLoginAt         DateTime?
  assignedFacilities  Facility[]           @relation("AssignedInspector")
  ownedFacilities     Facility[]           @relation("FacilityOwner") // Cơ sở thuộc quyền sở hữu (Role OWNER)
  schedules           InspectionSchedule[]
  inspections         Inspection[]         @relation("InspectorUser")
  approvedInspections Inspection[]         @relation("ApproverUser")
  auditLogs           AuditLog[]
  notifications       Notification[]
  uploadedEvidences   ViolationEvidence[]
  createdAt           DateTime             @default(now())
  updatedAt           DateTime             @updatedAt
  deletedAt           DateTime?            // Xóa mềm
}

// 2. Bảng Danh mục Loại hình Cơ sở (FR-02, FR-03)
model FacilityType {
  id                     String     @id @default(uuid())
  code                   String     @unique // KARAOKE, APARTMENT, WAREHOUSE, GAS_STATION...
  name                   String
  baseRiskScore          Int        @default(15)  // Điểm rủi ro cơ bản (Tối đa 30)
  inspectionIntervalDays Int        @default(180) // Chu kỳ gợi ý kiểm tra (ngày)
  requiredEquipments     Json?      // Danh mục thiết bị bắt buộc tối thiểu theo loại cơ sở (FR-04)
  facilities             Facility[]
}

// 3. Bảng Cơ sở thuộc diện Quản lý PCCC (FR-02, FR-03, FR-09, FR-16)
model Facility {
  id                  String               @id @default(uuid())
  code                String               @unique // Mã cơ sở tự sinh (VD: "CS-HCM-0001")
  name                String
  facilityTypeId      String
  facilityType        FacilityType         @relation(fields: [facilityTypeId], references: [id], onDelete: Restrict)
  address             String
  ward                String
  district            String
  province            String               @default("TP. Hồ Chí Minh")
  areaM2              Float                @default(100)
  floors              Int                  @default(1)
  builtYear           Int?
  ownerName           String
  ownerPhone          String
  ownerEmail          String?
  ownerUserId         String?              // Khóa ngoại liên kết tài khoản Chủ cơ sở (OWNER)
  ownerUser           User?                @relation("FacilityOwner", fields: [ownerUserId], references: [id])
  assignedInspectorId String?
  assignedInspector   User?                @relation("AssignedInspector", fields: [assignedInspectorId], references: [id])
  latitude            Float                // Vĩ độ hiển thị trên Bản đồ số PCCC
  longitude           Float                // Kinh độ hiển thị trên Bản đồ số PCCC
  riskScore           Int                  @default(20) // Điểm nguy hiểm (0 - 100)
  riskLevel           RiskLevelCode        @default(LOW)
  riskOverridden      Boolean              @default(false)
  status              FacilityStatus       @default(ACTIVE)
  lastInspectedAt     DateTime?
  nextInspectionDue   DateTime?
  equipments          Equipment[]
  schedules           InspectionSchedule[]
  inspections         Inspection[]
  violations          Violation[]
  incidents           Incident[]
  documents           Document[]
  riskAssessments     RiskAssessment[]
  riskScoreHistories  RiskScoreHistory[]
  createdAt           DateTime             @default(now())
  updatedAt           DateTime             @updatedAt
  deletedAt           DateTime?            // Xóa mềm

  @@index([riskLevel, facilityTypeId])
  @@index([district, ward])
  @@index([ownerUserId])
  @@index([nextInspectionDue])
}

// 4. Bảng Lịch sử Đánh giá Mức độ Nguy hiểm (FR-03)
model RiskAssessment {
  id         String        @id @default(uuid())
  facilityId String
  facility   Facility      @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  score      Int
  riskLevel  RiskLevelCode
  breakdown  Json          // Chi tiết điểm 4 nhóm tiêu chí
  isManual   Boolean       @default(false)
  reason     String?
  assessedBy String?
  assessedAt DateTime      @default(now())
}

// 5. Bảng Thiết bị PCCC của Cơ sở (FR-04)
model Equipment {
  id              String    @id @default(uuid())
  facilityId      String
  facility        Facility  @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  categoryCode    String    // EXTINGUISHER, SMOKE_DETECTOR, FIRE_PUMP, EXIT_LIGHT...
  name            String    // Bình chữa cháy bột MFZ4, Đầu báo khói...
  brandModel      String?
  serialNo        String?
  quantity        Int       @default(1)
  locationNote    String    // Tầng / Khu vực lắp đặt
  installedAt     DateTime?
  lastInspectedAt DateTime?
  expiresAt       DateTime  // Hạn kiểm định / bảo dưỡng (Cảnh báo trước 30 ngày)
  condition       String    @default("GOOD") // GOOD, NEEDS_REPAIR, BROKEN, EXPIRED
  qrCode          String?   @unique          // Mã QR định danh thiết bị (nếu dùng EXT-01)
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  @@index([facilityId, expiresAt])
}

// 6. Bảng Danh mục Tiêu chí Checklist Kiểm tra (FR-06)
model InspectionCriteria {
  id             String           @id @default(uuid())
  groupName      String           // Lối thoát nạn, Hệ thống báo cháy, Chữa cháy, Điện, Hồ sơ...
  content        String           // Nội dung tiêu chí kiểm tra
  weight         Int              @default(5)
  isMandatory    Boolean          @default(true)
  facilityTypeId String?          // Null = Áp dụng cho mọi loại cơ sở
  isActive       Boolean          @default(true)
  items          InspectionItem[]
}

// 7. Bảng Lịch Kiểm tra (FR-05)
model InspectionSchedule {
  id             String      @id @default(uuid())
  facilityId     String
  facility       Facility    @relation(fields: [facilityId], references: [id], onDelete: Restrict)
  inspectorId    String
  inspector      User        @relation(fields: [inspectorId], references: [id], onDelete: Restrict)
  inspectionType String      @default("PERIODIC") // PERIODIC, SURPRISE, REINSPECTION
  plannedDate    DateTime
  status         String      @default("PLANNED")  // PLANNED, IN_PROGRESS, COMPLETED, OVERDUE, CANCELLED
  rescheduleNote String?
  inspection     Inspection?
  createdAt      DateTime    @default(now())
  updatedAt      DateTime    @updatedAt

  @@index([inspectorId, plannedDate])
  @@index([status, plannedDate])
}

// 8. Bảng Biên bản & Kết quả Kiểm tra (FR-06, FR-15)
model Inspection {
  id                  String             @id @default(uuid())
  scheduleId          String             @unique
  schedule            InspectionSchedule @relation(fields: [scheduleId], references: [id], onDelete: Restrict)
  facilityId          String
  facility            Facility           @relation(fields: [facilityId], references: [id], onDelete: Restrict)
  inspectorId         String
  inspector           User               @relation("InspectorUser", fields: [inspectorId], references: [id])
  startedAt           DateTime           @default(now())
  submittedAt         DateTime?
  score               Float              @default(100)
  result              String             @default("PASSED") // PASSED, CONDITIONAL, FAILED
  conclusion          String?
  recommendation      String?
  remediationDeadline DateTime?
  status              String             @default("DRAFT")  // DRAFT, SUBMITTED, APPROVED, REJECTED
  approvedById        String?
  approvedBy          User?              @relation("ApproverUser", fields: [approvedById], references: [id])
  approvedAt          DateTime?
  reviewNote          String?
  attendees           String[]           // Danh sách cán bộ trong đoàn kiểm tra (Mẫu PC03: họ tên, chức danh)
  representativeName  String?            // Họ tên người đại diện cơ sở tham gia làm việc
  representativeTitle String?            // Chức vụ của người đại diện cơ sở
  // Các trường mở rộng kết xuất phôi in PC03 (Theo nghiên cứu R5-02 của Role 5, triển khai Tuần 8):
  parentAgencyName    String?            // (1) Tên cơ quan cấp trên trực tiếp (VD: CÔNG AN TP. HỒ CHÍ MINH)
  inspectingAgencyName String?           // (2) Tên cơ quan chủ trì kiểm tra (VD: PHÒNG CẢNH SÁT PCCC VÀ CNCH)
  facilityStatement   String?            // (5) Nội dung cơ sở trình bày về công tác PCCC
  previousRemedyResult String?           // (5) Kết quả khắc phục tồn tại, kiến nghị các lần kiểm tra trước
  finishedAt          DateTime?          // Thời điểm hoàn tất biên bản tại hiện trường (phục vụ in PC03)
  pdfHash             String?            // Mã hash SHA-256 xác thực biên bản điện tử kèm QR (FR-15)
  items               InspectionItem[]
  violations          Violation[]
  riskHistories       RiskScoreHistory[]
  createdAt           DateTime           @default(now())
  updatedAt           DateTime           @updatedAt
}

// 9. Bảng Chi tiết Đánh giá Từng Tiêu chí Checklist (FR-06)
model InspectionItem {
  id           String             @id @default(uuid())
  inspectionId String
  inspection   Inspection         @relation(fields: [inspectionId], references: [id], onDelete: Cascade)
  criteriaId   String
  criteria     InspectionCriteria @relation(fields: [criteriaId], references: [id])
  result       String             @default("PASS") // PASS, FAIL (Tự sinh vi phạm), NA
  note         String?
  imageUrls    String[]
}

// 10. Bảng Lịch sử Vi phạm (FR-07)
model Violation {
  id                String      @id @default(uuid())
  facilityId        String
  facility          Facility    @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  inspectionId      String?
  inspection        Inspection? @relation(fields: [inspectionId], references: [id])
  description       String
  severity          String      @default("MAJOR") // MINOR, MAJOR, CRITICAL
  legalBasis        String?
  actionTaken       String?
  deadline          DateTime
  status            String      @default("OPEN")  // OPEN, FIXING (Chờ cán bộ nghiệm thu), RESOLVED, OVERDUE
  resolvedAt        DateTime?
  resolutionNote    String?
  evidenceImageUrls String[]    // Danh sách URL ảnh nhanh
  evidences         ViolationEvidence[] // Quan hệ chi tiết metadata minh chứng (FR-08)
  createdAt         DateTime    @default(now())
  updatedAt         DateTime    @updatedAt

  @@index([facilityId, status])
  @@index([deadline])
}

// 11. Bảng Lịch sử Sự cố Cháy nổ (FR-07)
model Incident {
  id             String   @id @default(uuid())
  facilityId     String
  facility       Facility @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  occurredAt     DateTime @default(now())
  incidentType   String   @default("ELECTRICAL") // FIRE, ELECTRICAL, LEAK, FALSE_ALARM, OTHER
  description    String
  casualties     Int      @default(0)
  damageEstimate Float    @default(0)
  cause          String?
  handling       String?
  imageUrls      String[]
  createdAt      DateTime @default(now())
}

// 12. Bảng Hồ sơ Điện tử Pháp lý (FR-08)
model Document {
  id               String    @id @default(uuid())
  facilityId       String
  facility         Facility  @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  docType          String    // DESIGN_APPROVAL, ACCEPTANCE, FIRE_PLAN, BUSINESS_LICENSE, INSPECTION_RECORD...
  title            String
  docNumber        String?
  issuedDate       DateTime
  expiresAt        DateTime?
  issuingAuthority String?
  fileUrl          String    // Object key hoặc đường dẫn file trên MinIO
  mimeType         String    @default("application/pdf")
  fileSize         Int       @default(0)
  version          Int       @default(1)
  uploadedBy       String?
  createdAt        DateTime  @default(now())
}

// 13. Bảng Thông báo Cảnh báo Tự động (FR-14)
model Notification {
  id        String   @id @default(uuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      String   // SCHEDULE_DUE, EQUIPMENT_EXPIRED, DOCUMENT_EXPIRED, VIOLATION_OVERDUE
  title     String
  message   String
  link      String?
  isRead    Boolean  @default(false)
  createdAt DateTime @default(now())
}

// 14. Bảng Nhật ký Thao tác Hệ thống (Audit Log - FR-12)
model AuditLog {
  id         String   @id @default(uuid())
  userId     String?
  user       User?    @relation(fields: [userId], references: [id])
  action     String   // CREATE, UPDATE, DELETE, APPROVE, OVERRIDE_RISK
  entity     String   // FACILITY, INSPECTION, VIOLATION, USER
  entityId   String
  beforeData Json?
  afterData  Json?
  ipAddress  String?
  createdAt  DateTime @default(now())

  @@index([entity, entityId])
  @@index([userId, createdAt])
}

// 15. Bảng Lịch sử Biến động Điểm Rủi ro (FR-03 Trend Chart)
model RiskScoreHistory {
  id           String      @id @default(uuid())
  facilityId   String
  facility     Facility    @relation(fields: [facilityId], references: [id], onDelete: Cascade)
  inspectionId String?
  inspection   Inspection? @relation(fields: [inspectionId], references: [id], onDelete: SetNull)
  scoreBefore  Int
  scoreAfter   Int
  triggerEvent String      // INSPECTION_APPROVED, VIOLATION_RESOLVED, INCIDENT_REPORTED, EQUIPMENT_STATUS_CHANGED, MANUAL_OVERRIDE
  changeReason String?
  recordedAt   DateTime    @default(now())

  @@index([facilityId, recordedAt])
  @@index([triggerEvent])
}

// 16. Bảng Quản lý File Minh chứng Khắc phục Vi phạm (FR-07, FR-08)
model ViolationEvidence {
  id              String    @id @default(uuid())
  violationId     String
  violation       Violation @relation(fields: [violationId], references: [id], onDelete: Cascade)
  fileUrl         String    // Object key hoặc đường dẫn file trên MinIO
  fileName        String
  fileSize        Int       @default(0)
  mimeType        String    @default("image/jpeg")
  uploadedById    String
  uploadedBy      User      @relation(fields: [uploadedById], references: [id])
  uploadedByRole  RoleCode
  accessLevel     String    @default("OFFICER_AND_OWNER") // OFFICER_ONLY, OFFICER_AND_OWNER, PUBLIC_AUDIT
  note            String?
  createdAt       DateTime  @default(now())

  @@index([violationId])
  @@index([uploadedById])
}
```

---

## 3. Hợp đồng Kiểu Dữ liệu Frontend (`frontend-web/src/types/pccc.types.ts`)

```typescript
export type RoleCode = 'ADMIN' | 'LEADER' | 'INSPECTOR' | 'OWNER';
export type RiskLevelCode = 'LOW' | 'MEDIUM' | 'HIGH';
export type FacilityStatus = 'ACTIVE' | 'SUSPENDED' | 'CLOSED';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: RoleCode;
  areaCode?: string;
  mustChangePassword?: boolean;
  isTwoFactorEnabled?: boolean;
  provisionedById?: string;
}

export interface LoginResponse {
  mfaRequired?: boolean;
  tempToken?: string;
  token?: string;
  refreshToken?: string;
  user?: UserProfile;
}

export interface VerifyMfaPayload {
  tempToken: string;
  code: string; // Mã TOTP 6 chữ số gửi tới POST /api/auth/2fa/verify
}

export interface Facility {
  id: string;
  code: string;
  name: string;
  facilityTypeId: string;
  facilityTypeName?: string;
  address: string;
  ward: string;
  district: string;
  province: string;
  areaM2: number;
  floors: number;
  builtYear?: number;
  ownerName: string;
  ownerPhone: string;
  ownerEmail?: string;
  ownerUserId?: string;
  assignedInspectorId?: string;
  latitude: number;
  longitude: number;
  riskScore: number;
  riskLevel: RiskLevelCode;
  riskOverridden: boolean;
  status: FacilityStatus;
  lastInspectedAt?: string;
  nextInspectionDue?: string;
  hasOpenViolation?: boolean;
}

export interface PublicFacilityInfo {
  id: string;
  code: string;
  name: string;
  facilityTypeName: string;
  address: string;
  ward: string;
  district: string;
  latitude: number;
  longitude: number;
  riskLevel: RiskLevelCode;
  complianceStatus: 'COMPLIANT' | 'NEEDS_REMEDIATION' | 'UNINSPECTED';
  lastInspectedAt?: string;
}

export interface RiskScoreHistoryItem {
  id: string;
  facilityId: string;
  inspectionId?: string | null;
  scoreBefore: number;
  scoreAfter: number;
  triggerEvent: string;
  changeReason?: string | null;
  recordedAt: string;
}

export interface ViolationEvidenceItem {
  id: string;
  violationId: string;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedById: string;
  uploadedByRole: RoleCode;
  accessLevel: string;
  note?: string | null;
  createdAt: string;
}
```

---

## 3. Đặc tả Mở rộng CSDL & Kiểu Dữ liệu cho Tuần 10 (`G18-OPT` — Sau Đánh giá Giữa kỳ)

> [!NOTE]
> Trong Tuần 8 – Tuần 9, cấu trúc 16 bảng Prisma ở Mục 1 được **đóng băng 100%** để đảm bảo ổn định tuyệt đối cho Đánh giá Giữa kỳ. Ngay sau khi hoàn tất Giữa kỳ, nhóm triển khai nâng cấp không phá vỡ tương thích ngược cho phân hệ Vi phạm (Phương án B — `BUG-QA-08`) theo hợp đồng thống nhất giữa Role 3, Role 4 và Role 5 như sau:

1. **Mở rộng bảng `Violation` (không ảnh hưởng bản ghi cũ — cả 2 trường đều `nullable`):**
   - `criteriaId String?` *(liên kết tùy chọn tới `InspectionCriteria.id`, kèm chỉ mục `@@index([facilityId, criteriaId, status])`)*: Khi phê duyệt biên bản PC03 mới, nếu cơ sở đang tồn tại vi phạm chưa đóng (`OPEN` / `FIXING` / `OVERDUE`) của cùng `criteriaId` thì cập nhật/gắn kết theo quy tắc chống sinh trùng thay vì nhân bản vi phạm trùng lặp.
   - `remediationData Json?`: Lưu bản khai khắc phục có cấu trúc theo 6 nhóm tiêu chí PC03 khi Chủ cơ sở nộp minh chứng (song song với `note` tóm tắt ở `ViolationEvidence` để tương thích ngược với Phương án A).

2. **Khung TypeScript JSON `RemediationData` thống nhất FE – BE:**
```typescript
export type RemediationGroupCode =
  | 'EGRESS'        // Lối & Đường thoát nạn
  | 'ALARM'         // Hệ thống Báo cháy tự động
  | 'EXTINGUISHER'  // Phương tiện Chữa cháy ban đầu
  | 'WATER_SUPPLY'  // Hệ thống Cấp nước Chữa cháy
  | 'ELECTRICAL'    // An toàn Hệ thống Điện
  | 'DOCUMENTS'     // Hồ sơ Quản lý & Phương án PCCC
  | 'GENERAL';      // Nội dung khác

export interface RemediationData {
  schemaVersion: 2;
  group: RemediationGroupCode;
  common: {
    measure: string;               // Biện pháp khắc phục đã thực hiện
    completedOn: string;           // Ngày hoàn thành (YYYY-MM-DD)
    performer: string;             // Đơn vị / Người thực hiện
    documentNumber: string | null; // Số chứng từ / biên bản nạp sạc / kiểm định
    remarks: string | null;        // Ghi chú bổ sung
    confirmed: boolean;            // Cam kết thông tin trung thực
  };
  details: Record<string, string | number>; // Trường chuyên ngành theo từng nhóm tiêu chí
}
```