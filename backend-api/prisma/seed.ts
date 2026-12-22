import { Prisma, PrismaClient, RoleCode, RiskLevelCode, FacilityStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { buildInspectionHash } from '../src/modules/inspections/inspection-rules';

const prisma = new PrismaClient();

type DemoActor = { id: string; fullName: string; role: RoleCode };
type DemoAction = 'CREATE' | 'SAVE_DRAFT' | 'SUBMIT' | 'REJECT' | 'APPROVE';
type DemoChange = { field: string; before: Prisma.InputJsonValue | null; after: Prisma.InputJsonValue | null };

async function seedInspectionHistory(tx: Prisma.TransactionClient, dedicated: boolean,
  report: { id: string; scheduleId: string }, status: string, started: Date,
  inspector: DemoActor, leader: DemoActor, changes: DemoChange[], reviewNote?: string, approvedAt?: Date) {
  const events: [DemoAction, DemoActor, DemoChange[]][] = [
    ['CREATE', inspector, [{ field: 'status', before: null, after: 'DRAFT' }]],
    ['SAVE_DRAFT', inspector, changes],
  ];
  if (['SUBMITTED', 'REJECTED', 'APPROVED'].includes(status)) events.push(['SUBMIT', inspector, [{ field: 'status', before: 'DRAFT', after: 'SUBMITTED' }]]);
  if (status === 'REJECTED' || status === 'APPROVED') events.push([status === 'REJECTED' ? 'REJECT' : 'APPROVE', leader, [{ field: 'status', before: 'SUBMITTED', after: status }]]);
  for (const [i, [action, actor, delta]] of events.entries()) {
    const at = action === 'APPROVE' && approvedAt ? approvedAt : new Date(started.getTime() + i * 60000);
    const note = action === 'REJECT' ? reviewNote : null;
    if (dedicated) {
      // Optional PC03 audit migration installed by the API team.
      await tx.$executeRaw`INSERT INTO "InspectionAuditLog"
        ("id","inspectionId","scheduleId","actorId","actorName","actorRole","action","createdAt","changes","note","userAgent")
        SELECT ${randomUUID()},${report.id},${report.scheduleId},${actor.id},${actor.fullName},${actor.role}::"RoleCode",
          ${action}::"InspectionAuditAction",${at},${JSON.stringify(delta)}::jsonb,${note ?? null},'prisma-seed'
        WHERE NOT EXISTS (SELECT 1 FROM "InspectionAuditLog" WHERE "inspectionId"=${report.id}
          AND "action"=${action}::"InspectionAuditAction" AND "userAgent"='prisma-seed')`;
    } else {
      const where = { entity: 'INSPECTION', entityId: report.id, action,
        afterData: { path: ['source'], equals: 'prisma-seed' } };
      if (!await tx.auditLog.findFirst({ where, select: { id: true } })) {
        await tx.auditLog.create({ data: { entity: where.entity, entityId: report.id, action, userId: actor.id, createdAt: at,
          afterData: { source: 'prisma-seed', scheduleId: report.scheduleId, actorName: actor.fullName,
            actorRole: actor.role, changes: delta, note: note ?? null } } });
      }
    }
  }
}

const criteriaData = [
  // Nhóm 1: Lối thoát nạn
  { groupName: 'Lối & Đường thoát nạn', content: 'Lối đi, hành lang, cầu thang thoát nạn thông thoáng, không có vật cản trở.', weight: 10, isMandatory: true },
  { groupName: 'Lối & Đường thoát nạn', content: 'Cửa thoát nạn mở theo chiều thoát, không khóa trái, tay nắm panic bar hoạt động tốt.', weight: 8, isMandatory: true },
  { groupName: 'Lối & Đường thoát nạn', content: 'Đèn chiếu sáng sự cố và đèn Exit chỉ dẫn thoát nạn hoạt động bình thường khi mất điện lưới.', weight: 7, isMandatory: true },
  // Nhóm 2: Hệ thống báo cháy tự động
  { groupName: 'Hệ thống Báo cháy tự động', content: 'Tủ trung tâm báo cháy hoạt động bình thường, không hiển thị lỗi mất nguồn/mất zone.', weight: 10, isMandatory: true },
  { groupName: 'Hệ thống Báo cháy tự động', content: 'Đầu báo khói/nhiệt không bị bám bụi bẩn, không bị che khuất trong bán kính 0.5m.', weight: 6, isMandatory: false },
  { groupName: 'Hệ thống Báo cháy tự động', content: 'Nút ấn báo cháy khẩn cấp và chuông/còi báo động hoạt động tốt khi kích hoạt thử nghiệm.', weight: 8, isMandatory: true },
  // Nhóm 3: Phương tiện & Hệ thống Chữa cháy
  { groupName: 'Phương tiện Chữa cháy ban đầu', content: 'Bình chữa cháy xách tay đủ số lượng, bố trí đúng vị trí, áp suất kim đồng hồ ở vạch xanh.', weight: 8, isMandatory: true },
  { groupName: 'Phương tiện Chữa cháy ban đầu', content: 'Hạn kiểm định và bảo dưỡng bình chữa cháy còn hiệu lực (< 12 tháng từ lần nạp sạc gần nhất).', weight: 7, isMandatory: true },
  { groupName: 'Hệ thống Cấp nước Chữa cháy', content: 'Máy bơm chữa cháy chính và máy bơm dự phòng khởi động tự động bình thường khi tụt áp.', weight: 10, isMandatory: true },
  { groupName: 'Hệ thống Cấp nước Chữa cháy', content: 'Họng nước vách tường có đủ cuộn vòi, lăng phun, áp lực nước tại lăng đạt chuẩn (>= 2.5 bar).', weight: 8, isMandatory: true },
  // Nhóm 4: An toàn Hệ thống Điện
  { groupName: 'An toàn Hệ thống Điện', content: 'Hệ thống dây dẫn điện bọc ống chống cháy, không câu móc tùy tiện hoặc để trần tiếp xúc vật liệu dễ cháy.', weight: 8, isMandatory: true },
  { groupName: 'An toàn Hệ thống Điện', content: 'Tủ điện có trang bị Aptomat chống giật, chống quá tải phù hợp công suất tiêu thụ thực tế.', weight: 7, isMandatory: true },
  { groupName: 'An toàn Hệ thống Điện', content: 'Bố trí biển cảnh báo nguy hiểm điện và ngắt nguồn điện khu vực không sử dụng ngoài giờ làm việc.', weight: 5, isMandatory: false },
  // Nhóm 5: Hồ sơ & Phương án PCCC
  { groupName: 'Hồ sơ Quản lý & Phương án PCCC', content: 'Có Giấy chứng nhận thẩm duyệt thiết kế và Văn bản chấp thuận nghiệm thu PCCC theo quy định.', weight: 10, isMandatory: true },
  { groupName: 'Hồ sơ Quản lý & Phương án PCCC', content: 'Phương án chữa cháy và cứu nạn cứu hộ (CNCH) của cơ sở được cấp có thẩm quyền phê duyệt.', weight: 7, isMandatory: true },
  { groupName: 'Hồ sơ Quản lý & Phương án PCCC', content: 'Đội PCCC cơ sở được huấn luyện nghiệp vụ, có chứng nhận huấn luyện PCCC & CNCH còn hiệu lực.', weight: 6, isMandatory: true },
];

async function seedInspectionExamples() {
  const account = (email: string) => prisma.user.findUniqueOrThrow({
    where: { email }, select: { id: true, fullName: true, role: true },
  });
  const [inspectorUser, leaderUser, adminUser] = await Promise.all([
    account('canbo@pccc.gov.vn'), account('lanhdao@pccc.gov.vn'), account('admin@pccc.gov.vn'),
  ]);
  const [{ present }] = await prisma.$queryRaw<{ present: boolean }[]>`SELECT to_regclass('"InspectionAuditLog"') IS NOT NULL AS present`;
  const demoCriteria = await prisma.inspectionCriteria.findMany({
    where: { content: { in: criteriaData.map(c => c.content) } }, select: { id: true, content: true },
  });
  const checklist = criteriaData.map(({ content }, index) => {
    const criterion = demoCriteria.find(c => c.content === content);
    if (!criterion) throw new Error('Thiếu tiêu chí mẫu: ' + content);
    return { ...criterion, label: 'TC-' + String(index + 1).padStart(2, '0') + ' · ' + content };
  });
  const approvedSample = await prisma.inspection.findFirstOrThrow({
    where: { facility: { code: 'CS-HCM-BTA-001' }, status: 'APPROVED',
      schedule: { plannedDate: new Date('2026-11-19T08:30:00+07:00'), inspectionType: 'PERIODIC' } },
    select: { id: true, scheduleId: true, startedAt: true, approvedAt: true,
      items: { select: { criteriaId: true, result: true, note: true } } },
  });
  await prisma.$transaction(tx => seedInspectionHistory(tx, present, approvedSample, 'APPROVED',
    approvedSample.startedAt, inspectorUser, leaderUser, approvedSample.items.map(i => ({
      field: checklist.find(c => c.id === i.criteriaId)?.label ?? i.criteriaId, before: null, after: { result: i.result, note: i.note },
    })), undefined, approvedSample.approvedAt));

  const samples = [
    ['CS-HCM-Q1-001', 'PLANNED', null, 8],
    ['CS-HCM-Q1-002', 'IN_PROGRESS', 'DRAFT', 0],
    ['CS-HCM-Q3-001', 'IN_PROGRESS', 'DRAFT', 1],
    ['CS-HCM-Q3-002', 'IN_PROGRESS', 'SUBMITTED', 0],
    ['CS-HCM-Q1-003', 'IN_PROGRESS', 'REJECTED', 0],
    ['CS-HCM-Q3-003', 'OVERDUE', null, -7],
  ] as const;
  for (const [code, scheduleStatus, reportStatus, days] of samples) {
    const fixture = 'PC03-DEMO-' + code;
    const scheduleId = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${fixture}))`;
      const existing = await tx.auditLog.findFirst({ where: { entity: 'INSPECTION_SCHEDULE', action: 'CREATE',
        afterData: { path: ['fixture'], equals: fixture } }, select: { entityId: true } });
      const schedule = existing && await tx.inspectionSchedule.findUnique({ where: { id: existing.entityId }, select: { id: true } });
      if (schedule) return schedule.id; // Keep approvals, reassignments and edits made after the first seed.
      const facility = await tx.facility.findUniqueOrThrow({ where: { code }, select: { id: true } });
      const startedAt = new Date(Date.now() - 10 * 60000);
      const plannedDate = new Date(startedAt);
      plannedDate.setUTCDate(plannedDate.getUTCDate() + days);
      plannedDate.setUTCHours(1, 30, 0, 0);
      const created = await tx.inspectionSchedule.create({ data: { facilityId: facility.id, inspectorId: inspectorUser.id,
        inspectionType: 'PERIODIC', plannedDate, status: scheduleStatus }, select: { id: true } });
      await tx.auditLog.create({ data: { entity: 'INSPECTION_SCHEDULE', entityId: created.id, action: 'CREATE',
        userId: adminUser.id, createdAt: startedAt, afterData: { fixture } } });
      if (reportStatus) {
        const rows = reportStatus === 'DRAFT' ? checklist.slice(0, 2) : checklist;
        const reviewNote = reportStatus === 'REJECTED' ? 'Bổ sung phần trình bày của đại diện cơ sở.' : undefined;
        const report = await tx.inspection.upsert({ where: { scheduleId: created.id }, update: {}, create: {
          scheduleId: created.id, facilityId: facility.id, inspectorId: inspectorUser.id,
          status: reportStatus, startedAt, attendees: [inspectorUser.fullName], reviewNote,
          submittedAt: reportStatus === 'DRAFT' ? undefined : new Date(startedAt.getTime() + 120000),
          items: { create: rows.map(c => ({ criteriaId: c.id, result: 'PASS', imageUrls: [] })) },
        }, select: { id: true, scheduleId: true } });
        await seedInspectionHistory(tx, present, report, reportStatus, startedAt, inspectorUser, leaderUser,
          rows.map(c => ({ field: c.label, before: null, after: { result: 'PASS', note: null } })), reviewNote);
      }
      return created.id;
    });
    console.log(`   ✅ PC03 ${code}: /inspections/${scheduleId}`);
  }
}

async function main() {
  if (process.argv.includes('--pc03-only')) return seedInspectionExamples();
  console.log('🚀 [SEED] Bắt đầu nạp dữ liệu Idempotent lên Database Cloud...');

  // ============================================================================
  // 1. TÀI KHOẢN NGƯỜI DÙNG (7 TÀI KHOẢN CHUẨN PHÂN VÙNG FR-01 & DEMO IDOR)
  // ============================================================================
  console.log('📌 [SEED 1/5] Khởi tạo 7 tài khoản đại diện vai trò & địa bàn...');
  const saltRounds = 10;
  const defaultPasswordHash = await bcrypt.hash('password123', saltRounds);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@pccc.gov.vn' },
    update: {
      fullName: 'Quản Trị Viên Hệ Thống',
      role: RoleCode.ADMIN,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: true,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0901234567',
    },
    create: {
      email: 'admin@pccc.gov.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Quản Trị Viên Hệ Thống',
      phone: '0901234567',
      role: RoleCode.ADMIN,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: true,
      mustChangePassword: false,
    },
  });

  const leaderUser = await prisma.user.upsert({
    where: { email: 'lanhdao@pccc.gov.vn' },
    update: {
      fullName: 'Đại tá Trần Văn Dũng - Lãnh đạo PCCC TP.HCM',
      role: RoleCode.LEADER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: true,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0908889999',
    },
    create: {
      email: 'lanhdao@pccc.gov.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Đại tá Trần Văn Dũng - Lãnh đạo PCCC TP.HCM',
      phone: '0908889999',
      role: RoleCode.LEADER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: true,
      mustChangePassword: false,
    },
  });

  await prisma.user.upsert({
    where: { email: 'lanhdao.q7@pccc.gov.vn' },
    update: {
      fullName: 'Thượng tá Lê Quốc Bảo - Lãnh đạo Khu vực Q7 - Thủ Đức',
      role: RoleCode.LEADER,
      areaCode: 'Quận 7, TP. Thủ Đức',
      isActive: true,
      isTwoFactorEnabled: true,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0908887766',
    },
    create: {
      email: 'lanhdao.q7@pccc.gov.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Thượng tá Lê Quốc Bảo - Lãnh đạo Khu vực Q7 - Thủ Đức',
      phone: '0908887766',
      role: RoleCode.LEADER,
      areaCode: 'Quận 7, TP. Thủ Đức',
      isActive: true,
      isTwoFactorEnabled: true,
      mustChangePassword: false,
    },
  });

  const inspectorUser = await prisma.user.upsert({
    where: { email: 'canbo@pccc.gov.vn' },
    update: {
      fullName: 'Trung úy Nguyễn Hoàng Long - Cán bộ Kiểm tra',
      role: RoleCode.INSPECTOR,
      areaCode: 'Quận 1, Quận 3, Bình Tân',
      isActive: true,
      isTwoFactorEnabled: false,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0912345678',
    },
    create: {
      email: 'canbo@pccc.gov.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Trung úy Nguyễn Hoàng Long - Cán bộ Kiểm tra',
      phone: '0912345678',
      role: RoleCode.INSPECTOR,
      areaCode: 'Quận 1, Quận 3, Bình Tân',
      isActive: true,
      isTwoFactorEnabled: false,
      mustChangePassword: false,
    },
  });

  const inspectorUser2 = await prisma.user.upsert({
    where: { email: 'canbo2@pccc.gov.vn' },
    update: {
      fullName: 'Đại úy Võ Minh Khang - Cán bộ Kiểm tra Khu vực Q7 - Thủ Đức',
      role: RoleCode.INSPECTOR,
      areaCode: 'Quận 7, TP. Thủ Đức',
      isActive: true,
      isTwoFactorEnabled: false,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0912345679',
    },
    create: {
      email: 'canbo2@pccc.gov.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Đại úy Võ Minh Khang - Cán bộ Kiểm tra Khu vực Q7 - Thủ Đức',
      phone: '0912345679',
      role: RoleCode.INSPECTOR,
      areaCode: 'Quận 7, TP. Thủ Đức',
      isActive: true,
      isTwoFactorEnabled: false,
      mustChangePassword: false,
    },
  });

  // Chuyển đổi an toàn tài khoản demo cũ chucoso@anlac.vn -> chucoso@duytan.vn (không tạo rác trùng lặp)
  const legacyOwner = await prisma.user.findUnique({ where: { email: 'chucoso@anlac.vn' }, select: { id: true } });
  const existingDuyTanOwner = await prisma.user.findUnique({ where: { email: 'chucoso@duytan.vn' }, select: { id: true } });
  if (legacyOwner && !existingDuyTanOwner) {
    await prisma.user.update({
      where: { id: legacyOwner.id },
      data: { email: 'chucoso@duytan.vn' },
    });
  }

  const ownerUser = await prisma.user.upsert({
    where: { email: 'chucoso@duytan.vn' },
    update: {
      fullName: 'Phạm Minh Tuấn - Đại diện Công ty CP SX Nhựa Duy Tân',
      role: RoleCode.OWNER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: false,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0987654321',
    },
    create: {
      email: 'chucoso@duytan.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Phạm Minh Tuấn - Đại diện Công ty CP SX Nhựa Duy Tân',
      phone: '0987654321',
      role: RoleCode.OWNER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: false,
      mustChangePassword: false,
    },
  });

  const ownerRexUser = await prisma.user.upsert({
    where: { email: 'chucoso@rexsaigon.vn' },
    update: {
      fullName: 'Nguyễn Thị Lan Anh - Đại diện Khách sạn Rex Sài Gòn',
      role: RoleCode.OWNER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: false,
      failedLoginCount: 0,
      lockedUntil: null,
      mustChangePassword: false,
      deletedAt: null,
      phone: '0987654322',
    },
    create: {
      email: 'chucoso@rexsaigon.vn',
      passwordHash: defaultPasswordHash,
      fullName: 'Nguyễn Thị Lan Anh - Đại diện Khách sạn Rex Sài Gòn',
      phone: '0987654322',
      role: RoleCode.OWNER,
      areaCode: null,
      isActive: true,
      isTwoFactorEnabled: false,
      mustChangePassword: false,
    },
  });

  console.log(`   ✅ Đã khởi tạo 7 Users (ADMIN + 2 LEADER bật 2FA; 2 INSPECTOR + 2 OWNER; Password: password123)`);

  // ============================================================================
  // 2. DANH MỤC LOẠI HÌNH CƠ SỞ (FR-02, FR-03, FR-04)
  // ============================================================================
  console.log('📌 [SEED 2/5] Nạp 11 loại hình cơ sở chuẩn PCCC...');
  const facilityTypesData = [
    {
      code: 'KARAOKE',
      name: 'Cơ sở Karaoke, Vũ trường, Quán Bar',
      baseRiskScore: 20,
      inspectionIntervalDays: 90,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy xách tay', minQuantity: 4 },
        { code: 'SMOKE_DETECTOR', name: 'Đầu báo khói tự động', minQuantity: 6 },
        { code: 'EXIT_LIGHT', name: 'Đèn chỉ dẫn thoát nạn Exit', minQuantity: 2 },
      ],
    },
    {
      code: 'APARTMENT',
      name: 'Nhà chung cư, Nhà tập thể cao tầng',
      baseRiskScore: 12,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'FIRE_PUMP', name: 'Hệ thống bơm chữa cháy dự phòng', minQuantity: 2 },
        { code: 'FIRE_HOSE', name: 'Họng nước chữa cháy vách tường', minQuantity: 10 },
        { code: 'EXIT_LIGHT', name: 'Hệ thống đèn Exit và chiếu sáng sự cố', minQuantity: 8 },
      ],
    },
    {
      code: 'WAREHOUSE',
      name: 'Kho hàng hóa, Hóa chất, Vật liệu dễ cháy',
      baseRiskScore: 30,
      inspectionIntervalDays: 90,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy xe đẩy 35kg', minQuantity: 6 },
        { code: 'SPRINKLER', name: 'Hệ thống Sprinkler tự động', minQuantity: 1 },
        { code: 'SMOKE_DETECTOR', name: 'Hệ thống báo khói độ nhạy cao', minQuantity: 12 },
      ],
    },
    {
      code: 'GAS_STATION',
      name: 'Cửa hàng kinh doanh Xăng dầu, Khí đốt hóa lỏng',
      baseRiskScore: 30,
      inspectionIntervalDays: 90,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình bột chữa cháy MFZ8/MFZ35', minQuantity: 8 },
        { code: 'SAND_BUCKET', name: 'Bể cát và xẻng chữa cháy chuyên dụng', minQuantity: 2 },
        { code: 'FOAM_SYSTEM', name: 'Hệ thống màng ngăn bọt chữa cháy', minQuantity: 1 },
      ],
    },
    {
      code: 'COMMERCIAL_CENTER',
      name: 'Trung tâm Thương mại, Siêu thị',
      baseRiskScore: 20,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'FIRE_ALARM_PANEL', name: 'Tủ trung tâm báo cháy địa chỉ', minQuantity: 1 },
        { code: 'FIRE_HOSE', name: 'Cuộn vòi & Lăng chữa cháy vách tường', minQuantity: 12 },
        { code: 'EXIT_LIGHT', name: 'Đèn thoát nạn Exit chuẩn dạ quang', minQuantity: 15 },
      ],
    },
    {
      code: 'HOSPITAL',
      name: 'Bệnh viện, Phòng khám đa khoa, Viện dưỡng lão',
      baseRiskScore: 12,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'SMOKE_DETECTOR', name: 'Đầu báo khói quang học', minQuantity: 20 },
        { code: 'FIRE_HOSE', name: 'Hệ thống họng nước chữa cháy', minQuantity: 8 },
        { code: 'EXTINGUISHER', name: 'Bình khí CO2 MT3 cho phòng thiết bị', minQuantity: 10 },
      ],
    },
    {
      code: 'SCHOOL',
      name: 'Trường học, Cơ sở Giáo dục, Nhà trẻ',
      baseRiskScore: 12,
      inspectionIntervalDays: 365,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình bột MFZ4 hành lang các tầng', minQuantity: 12 },
        { code: 'FIRE_ALARM_BUTTON', name: 'Nút ấn báo cháy khẩn cấp', minQuantity: 6 },
        { code: 'EXIT_LIGHT', name: 'Đèn Exit cầu thang thoát hiểm', minQuantity: 6 },
      ],
    },
    {
      code: 'OFFICE_BUILDING',
      name: 'Tòa nhà Văn phòng làm việc',
      baseRiskScore: 5,
      inspectionIntervalDays: 365,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy CO2 và bột', minQuantity: 6 },
        { code: 'SMOKE_DETECTOR', name: 'Đầu báo khói trần thạch cao', minQuantity: 10 },
        { code: 'EXIT_LIGHT', name: 'Biển chỉ dẫn thoát nạn', minQuantity: 4 },
      ],
    },
    {
      code: 'FACTORY',
      name: 'Nhà máy, Nhà xưởng Sản xuất Công nghiệp',
      baseRiskScore: 22,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'FIRE_PUMP', name: 'Trạm bơm chữa cháy công suất lớn', minQuantity: 2 },
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy phân bổ khu vực máy', minQuantity: 16 },
        { code: 'FIRE_HOSE', name: 'Hệ thống họng nước bao quanh nhà xưởng', minQuantity: 8 },
      ],
    },
    {
      code: 'MARKET',
      name: 'Chợ dân sinh',
      baseRiskScore: 20,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy xách tay', minQuantity: 8 },
        { code: 'FIRE_HOSE', name: 'Họng nước chữa cháy', minQuantity: 2 },
        { code: 'EXIT_LIGHT', name: 'Đèn chỉ dẫn thoát nạn', minQuantity: 4 },
      ],
    },
    {
      code: 'HOTEL',
      name: 'Khách sạn',
      baseRiskScore: 12,
      inspectionIntervalDays: 180,
      requiredEquipments: [
        { code: 'EXTINGUISHER', name: 'Bình chữa cháy xách tay', minQuantity: 8 },
        { code: 'SMOKE_DETECTOR', name: 'Đầu báo khói tự động', minQuantity: 10 },
        { code: 'EXIT_LIGHT', name: 'Đèn chỉ dẫn thoát nạn', minQuantity: 4 },
      ],
    },
  ];

  const typeMap: Record<string, string> = {};
  for (const item of facilityTypesData) {
    const record = await prisma.facilityType.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        baseRiskScore: item.baseRiskScore,
        inspectionIntervalDays: item.inspectionIntervalDays,
        requiredEquipments: item.requiredEquipments,
      },
      create: {
        code: item.code,
        name: item.name,
        baseRiskScore: item.baseRiskScore,
        inspectionIntervalDays: item.inspectionIntervalDays,
        requiredEquipments: item.requiredEquipments,
      },
    });
    typeMap[item.code] = record.id;
  }
  console.log(`   ✅ Đã nạp 11 Loại hình cơ sở (Karaoke, Chung cư, Kho hàng, Cây xăng, TTTM, v.v.)`);

  // ============================================================================
  // 3. DANH MỤC TIÊU CHÍ CHECKLIST KIỂM TRA (FR-06)
  // ============================================================================
  console.log('📌 [SEED 3/5] Nạp 16 tiêu chí checklist kiểm tra hiện trường...');


  for (const crit of criteriaData) {
    const existing = await prisma.inspectionCriteria.findFirst({
      where: { content: crit.content },
    });
    if (!existing) {
      await prisma.inspectionCriteria.create({
        data: {
          groupName: crit.groupName,
          content: crit.content,
          weight: crit.weight,
          isMandatory: crit.isMandatory,
          isActive: true,
        },
      });
    }
  }
  console.log(`   ✅ Đã nạp 16 Tiêu chí kiểm tra hiện trường theo 5 nhóm nghiệp vụ`);

  // ============================================================================
  // 4. KHỞI TẠO 40 CƠ SỞ DEMO THEO G18-04B TẠI TP.HCM (FR-02, FR-03, FR-09)
  // ============================================================================
  async function seedFacilities() {
    console.log('📌 [SEED 4/5] Nạp 40 cơ sở PCCC demo (upsert theo code)...');

  // Hạn khắc phục DÙNG CHUNG cho kịch bản E2E PC03 (docs/01 mục 5.4 & 6):
  // Inspection.remediationDeadline === Violation.deadline (duyệt 19/11/2026 + 7 ngày).
  const PC03_REMEDIATION_DEADLINE = new Date('2026-12-26T17:00:00+07:00');

  const sampleFacilities = [
    // --- QUẬN 1 ---
    {
      code: 'CS-HCM-Q1-001',
      name: 'Khách sạn Rex Sài Gòn',
      typeCode: 'HOTEL',
      address: '141 Nguyễn Huệ',
      ward: 'Sài Gòn',
      district: 'Quận 1',
      areaM2: 8000,
      floors: 8,
      builtYear: null,
      ownerName: 'Ban quản lý Khách sạn Rex Sài Gòn',
      ownerPhone: '0900000001',
      ownerEmail: 'chucoso@rexsaigon.vn',
      lat: 10.77587887447524,
      lng: 106.70135315416914,
      riskScore: 40,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q1-002',
      name: 'Chợ Bến Thành',
      typeCode: 'MARKET',
      address: 'Lê Lợi',
      ward: 'Bến Thành',
      district: 'Quận 1',
      areaM2: 13056,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Chợ Bến Thành',
      ownerPhone: '0900000002',
      ownerEmail: 'cs-hcm-q1-002@demo.local',
      lat: 10.772674972923484,
      lng: 106.69802238945226,
      riskScore: 55,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q1-003',
      name: 'TTTM Vincom Center Đồng Khởi',
      typeCode: 'COMMERCIAL_CENTER',
      address: '72 Lê Thánh Tôn',
      ward: 'Sài Gòn',
      district: 'Quận 1',
      areaM2: 50790,
      floors: 26,
      builtYear: null,
      ownerName: 'Ban quản lý TTTM Vincom Center Đồng Khởi',
      ownerPhone: '0900000003',
      ownerEmail: 'cs-hcm-q1-003@demo.local',
      lat: 10.778212689316788,
      lng: 106.70163278174063,
      riskScore: 42,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q1-004',
      name: 'Bitexco Financial Tower',
      typeCode: 'OFFICE_BUILDING',
      address: '2 Hải Triều',
      ward: 'Sài Gòn',
      district: 'Quận 1',
      areaM2: 100000,
      floors: 68,
      builtYear: null,
      ownerName: 'Ban quản lý Bitexco Financial Tower',
      ownerPhone: '0900000004',
      ownerEmail: 'cs-hcm-q1-004@demo.local',
      lat: 10.771839940030757,
      lng: 106.70449910869338,
      riskScore: 27,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    // --- QUẬN 3 ---
    {
      code: 'CS-HCM-Q3-001',
      name: 'Bệnh viện Mắt TP.HCM',
      typeCode: 'HOSPITAL',
      address: '280 Điện Biên Phủ',
      ward: 'Xuân Hòa',
      district: 'Quận 3',
      areaM2: 3500,
      floors: 6,
      builtYear: null,
      ownerName: 'Ban giám đốc Bệnh viện Mắt TP.HCM',
      ownerPhone: '0900000005',
      ownerEmail: 'cs-hcm-q3-001@demo.local',
      lat: 10.77869265474936,
      lng: 106.68521571352638,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q3-002',
      name: 'Trường THPT Lê Quý Đôn',
      typeCode: 'SCHOOL',
      address: '110 Nguyễn Thị Minh Khai',
      ward: 'Xuân Hòa',
      district: 'Quận 3',
      areaM2: 4500,
      floors: 4,
      builtYear: null,
      ownerName: 'Ban giám hiệu Trường THPT Lê Quý Đôn',
      ownerPhone: '0900000006',
      ownerEmail: 'cs-hcm-q3-002@demo.local',
      lat: 10.779485794940006,
      lng: 106.69458612305567,
      riskScore: 30,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q3-003',
      name: 'Trường Đại học Kinh tế TP.HCM (cơ sở A)',
      typeCode: 'SCHOOL',
      address: '59C Nguyễn Đình Chiểu',
      ward: 'Xuân Hòa',
      district: 'Quận 3',
      areaM2: 4200,
      floors: 5,
      builtYear: null,
      ownerName: 'Ban giám hiệu Trường Đại học Kinh tế TP.HCM (cơ sở A)',
      ownerPhone: '0900000007',
      ownerEmail: 'cs-hcm-q3-003@demo.local',
      lat: 10.783751597801237,
      lng: 106.69450737360991,
      riskScore: 29,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q3-004',
      name: 'Cửa hàng xăng dầu (Petrolimex/Saigon Petro) trên đường Cách Mạng Tháng Tám',
      typeCode: 'GAS_STATION',
      address: '118 Cách Mạng Tháng Tám, Xuân Hòa, Hồ Chí Minh',
      ward: 'Xuân Hòa',
      district: 'Quận 3',
      areaM2: 800,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Cửa hàng xăng dầu (Petrolimex/Saigon Petro) trên đường Cách Mạng Tháng Tám',
      ownerPhone: '0900000008',
      ownerEmail: 'cs-hcm-q3-004@demo.local',
      lat: 10.778027847278526,
      lng: 106.6838150168805,
      riskScore: 66,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    // --- QUẬN 5 ---
    {
      code: 'CS-HCM-Q5-001',
      name: 'Chợ Kim Biên (chợ hóa chất)',
      typeCode: 'MARKET',
      address: '33/1 Đ. Vạn Tượng, Chợ Lớn, Hồ Chí Minh',
      ward: 'Chợ Lớn',
      district: 'Quận 5',
      areaM2: 3000,
      floors: 2,
      builtYear: null,
      ownerName: 'Ban quản lý Chợ Kim Biên (chợ hóa chất)',
      ownerPhone: '0900000009',
      ownerEmail: 'cs-hcm-q5-001@demo.local',
      lat: 10.750538426900357,
      lng: 106.65599151926097,
      riskScore: 66,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q5-002',
      name: 'Hùng Vương Plaza',
      typeCode: 'COMMERCIAL_CENTER',
      address: '126 Hồng Bàng',
      ward: 'Chợ Lớn',
      district: 'Quận 5',
      areaM2: 36000,
      floors: 8,
      builtYear: null,
      ownerName: 'Ban quản lý Hùng Vương Plaza',
      ownerPhone: '0900000010',
      ownerEmail: 'cs-hcm-q5-002@demo.local',
      lat: 10.756386715644176,
      lng: 106.66306591756808,
      riskScore: 51,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q5-003',
      name: 'Bệnh viện Chợ Rẫy',
      typeCode: 'HOSPITAL',
      address: '201B Nguyễn Chí Thanh',
      ward: 'Chợ Lớn',
      district: 'Quận 5',
      areaM2: 60000,
      floors: 9,
      builtYear: null,
      ownerName: 'Ban giám đốc Bệnh viện Chợ Rẫy',
      ownerPhone: '0900000011',
      ownerEmail: 'cs-hcm-q5-003@demo.local',
      lat: 10.75798061818228,
      lng: 106.65954745724044,
      riskScore: 45,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q5-004',
      name: 'Khách sạn Windsor Plaza',
      typeCode: 'HOTEL',
      address: '1 Sư Vạn Hạnh, An Đông, Hồ Chí Minh',
      ward: 'An Đông',
      district: 'Quận 5',
      areaM2: 38000,
      floors: 25,
      builtYear: null,
      ownerName: 'Ban quản lý Khách sạn Windsor Plaza',
      ownerPhone: '0900000012',
      ownerEmail: 'cs-hcm-q5-004@demo.local',
      lat: 10.75816101503901,
      lng: 106.67370005725728,
      riskScore: 34,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q5-005',
      name: 'Tổng công ty SABECO (nhà máy bia Sài Gòn)',
      typeCode: 'FACTORY',
      address: '187 Nguyễn Chí Thanh',
      ward: 'Chợ Lớn',
      district: 'Quận 5',
      areaM2: 25000,
      floors: 3,
      builtYear: null,
      ownerName: 'Ban quản lý Tổng công ty SABECO (nhà máy bia Sài Gòn)',
      ownerPhone: '0900000013',
      ownerEmail: 'cs-hcm-q5-005@demo.local',
      lat: 10.75916626759773,
      lng: 106.6634987280614,
      riskScore: 65,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    // --- QUẬN 7 ---
    {
      code: 'CS-HCM-Q7-001',
      name: 'Crescent Mall',
      typeCode: 'COMMERCIAL_CENTER',
      address: '101 Tôn Dật Tiên',
      ward: 'Tân Phú',
      district: 'Quận 7',
      areaM2: 90000,
      floors: 6,
      builtYear: null,
      ownerName: 'Ban quản lý Crescent Mall',
      ownerPhone: '0900000014',
      ownerEmail: 'cs-hcm-q7-001@demo.local',
      lat: 10.728703106715885,
      lng: 106.71892150653522,
      riskScore: 43,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q7-002',
      name: 'Chung cư Sunrise City',
      typeCode: 'APARTMENT',
      address: '23 Nguyễn Hữu Thọ',
      ward: 'Tân Hưng',
      district: 'Quận 7',
      areaM2: 200000,
      floors: 25,
      builtYear: null,
      ownerName: 'Ban quản lý Chung cư Sunrise City',
      ownerPhone: '0900000015',
      ownerEmail: 'cs-hcm-q7-002@demo.local',
      lat: 10.741540100734566,
      lng: 106.70061297754143,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q7-003',
      name: 'Bệnh viện FV',
      typeCode: 'HOSPITAL',
      address: '6 Nguyễn Lương Bằng',
      ward: 'Tân Phú',
      district: 'Quận 7',
      areaM2: 20000,
      floors: 7,
      builtYear: null,
      ownerName: 'Ban giám đốc Bệnh viện FV',
      ownerPhone: '0900000016',
      ownerEmail: 'cs-hcm-q7-003@demo.local',
      lat: 10.732639943243742,
      lng: 106.71808247857767,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q7-004',
      name: 'Khu chế xuất Tân Thuận, Quận 7',
      typeCode: 'FACTORY',
      address: 'Đường Tân Thuận',
      ward: 'Tân Thuận',
      district: 'Quận 7',
      areaM2: 8000,
      floors: 2,
      builtYear: null,
      ownerName: 'Ban quản lý Khu chế xuất Tân Thuận, Quận 7',
      ownerPhone: '0900000017',
      ownerEmail: 'cs-hcm-q7-004@demo.local',
      lat: 10.75441317588773,
      lng: 106.7322102662635,
      riskScore: 57,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q7-005',
      name: 'Kho bãi Cảng Bến Nghé',
      typeCode: 'WAREHOUSE',
      address: '9 Đường Bến Nghé',
      ward: 'Phú Thuận',
      district: 'Quận 7',
      areaM2: 20000,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Kho bãi Cảng Bến Nghé',
      ownerPhone: '0900000018',
      ownerEmail: 'cs-hcm-q7-005@demo.local',
      lat: 10.763429393721413,
      lng: 106.73643163443444,
      riskScore: 68,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    // --- QUẬN 10 ---
    {
      code: 'CS-HCM-Q10-001',
      name: 'Bệnh viện Nhi Đồng 1',
      typeCode: 'HOSPITAL',
      address: '341 Sư Vạn Hạnh',
      ward: 'Vườn Lài',
      district: 'Quận 10',
      areaM2: 25000,
      floors: 8,
      builtYear: null,
      ownerName: 'Ban giám đốc Bệnh viện Nhi Đồng 1',
      ownerPhone: '0900000019',
      ownerEmail: 'cs-hcm-q10-001@demo.local',
      lat: 10.768938110106824,
      lng: 106.670212055667,
      riskScore: 45,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q10-002',
      name: 'Vạn Hạnh Mall',
      typeCode: 'COMMERCIAL_CENTER',
      address: '11 Sư Vạn Hạnh',
      ward: 'Hòa Hưng',
      district: 'Quận 10',
      areaM2: 90000,
      floors: 11,
      builtYear: null,
      ownerName: 'Ban quản lý Vạn Hạnh Mall',
      ownerPhone: '0900000020',
      ownerEmail: 'cs-hcm-q10-002@demo.local',
      lat: 10.770944238616032,
      lng: 106.6700019705331,
      riskScore: 43,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q10-003',
      name: 'Chợ Nhật Tảo (vật tư điện, linh kiện)',
      typeCode: 'MARKET',
      address: 'Đường Nhật Tảo',
      ward: 'Phường 7',
      district: 'Quận 10',
      areaM2: 3500,
      floors: 2,
      builtYear: null,
      ownerName: 'Ban quản lý Chợ Nhật Tảo (vật tư điện, linh kiện)',
      ownerPhone: '0900000021',
      ownerEmail: 'cs-hcm-q10-003@demo.local',
      lat: 10.76408191675291,
      lng: 106.6646700307123,
      riskScore: 66,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-Q10-004',
      name: 'Trường Đại học Bách khoa TP.HCM',
      typeCode: 'SCHOOL',
      address: '268 Lý Thường Kiệt',
      ward: 'Diên Hồng',
      district: 'Quận 10',
      areaM2: 18000,
      floors: 8,
      builtYear: null,
      ownerName: 'Ban giám hiệu Trường Đại học Bách khoa TP.HCM',
      ownerPhone: '0900000022',
      ownerEmail: 'cs-hcm-q10-004@demo.local',
      lat: 10.772444242986808,
      lng: 106.65780773375724,
      riskScore: 37,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    // --- BÌNH THẠNH ---
    {
      code: 'CS-HCM-BTH-001',
      name: 'Vinhomes Central Park / Landmark 81',
      typeCode: 'APARTMENT',
      address: '720A Điện Biên Phủ',
      ward: 'Thạnh Mỹ Tây',
      district: 'Bình Thạnh',
      areaM2: 240000,
      floors: 81,
      builtYear: null,
      ownerName: 'Ban quản lý Vinhomes Central Park / Landmark 81',
      ownerPhone: '0900000023',
      ownerEmail: 'cs-hcm-bth-001@demo.local',
      lat: 10.795348953064678,
      lng: 106.72200834209507,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTH-002',
      name: 'Chợ Bà Chiểu',
      typeCode: 'MARKET',
      address: 'Bùi Hữu Nghĩa',
      ward: 'Gia Định',
      district: 'Bình Thạnh',
      areaM2: 3800,
      floors: 2,
      builtYear: null,
      ownerName: 'Ban quản lý Chợ Bà Chiểu',
      ownerPhone: '0900000024',
      ownerEmail: 'cs-hcm-bth-002@demo.local',
      lat: 10.801678605768329,
      lng: 106.69884030676657,
      riskScore: 48,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTH-003',
      name: 'Karaoke iCool – Xô Viết Nghệ Tĩnh',
      typeCode: 'KARAOKE',
      address: '693 Xô Viết Nghệ Tĩnh',
      ward: 'Bình Thạnh',
      district: 'Bình Thạnh',
      areaM2: 1200,
      floors: 4,
      builtYear: null,
      ownerName: 'Ban quản lý Karaoke iCool – Xô Viết Nghệ Tĩnh',
      ownerPhone: '0900000025',
      ownerEmail: 'cs-hcm-bth-003@demo.local',
      lat: 10.812777777892883,
      lng: 106.7152610743526,
      riskScore: 58,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTH-004',
      name: 'Maison De Camille Boutique Hotel',
      typeCode: 'HOTEL',
      address: '174/21 Điện Biên Phủ',
      ward: 'Gia Định',
      district: 'Bình Thạnh',
      areaM2: 480,
      floors: 6,
      builtYear: null,
      ownerName: 'Ban quản lý Maison De Camille Boutique Hotel',
      ownerPhone: '0900000026',
      ownerEmail: 'cs-hcm-bth-004@demo.local',
      lat: 10.797432155885764, 
      lng: 106.70547237989251,
      riskScore: 25,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    // --- GÒ VẤP ---
    {
      code: 'CS-HCM-GV-001',
      name: 'Trường Đại học Công nghiệp TP.HCM',
      typeCode: 'SCHOOL',
      address: '12 Nguyễn Văn Bảo',
      ward: 'Hạnh Thông',
      district: 'Gò Vấp',
      areaM2: 4800,
      floors: 5,
      builtYear: null,
      ownerName: 'Ban giám hiệu Trường Đại học Công nghiệp TP.HCM',
      ownerPhone: '0900000027',
      ownerEmail: 'cs-hcm-gv-001@demo.local',
      lat: 10.825493805465266,
      lng: 106.68697147529295,
      riskScore: 30,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-GV-002',
      name: 'Karaoke Gold Star',
      typeCode: 'KARAOKE',
      address: '142 Đ. Lê Văn Thọ',
      ward: 'Thông Tây Hội',
      district: 'Gò Vấp',
      areaM2: 900,
      floors: 4,
      builtYear: null,
      ownerName: 'Ban quản lý Karaoke Gold Star',
      ownerPhone: '0900000028',
      ownerEmail: 'cs-hcm-gv-002@demo.local',
      lat: 10.844465805999121, 
      lng: 106.65574881131809,
      riskScore: 66,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-GV-003',
      name: 'CỬA HÀNG BÁN LẺ XĂNG DẦU NGUYỄN OANH',
      typeCode: 'GAS_STATION',
      address: 'đường Nguyễn Oanh',
      ward: 'Gò Vấp',
      district: 'Gò Vấp',
      areaM2: 600,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý CỬA HÀNG BÁN LẺ XĂNG DẦU NGUYỄN OANH',
      ownerPhone: '0900000029',
      ownerEmail: 'cs-hcm-gv-003@demo.local',
      lat: 10.840570311900557,
      lng: 106.67567733163709,
      riskScore: 53,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-GV-004',
      name: 'Khách Sạn Eden Gò Vấp',
      typeCode: 'HOTEL',
      address: '1421 Đ. Phan Văn Trị',
      ward: 'Gò Vấp',
      district: 'Gò Vấp',
      areaM2: 700,
      floors: 8,
      builtYear: null,
      ownerName: 'Ban quản lý Khách Sạn Eden Gò Vấp',
      ownerPhone: '0900000030',
      ownerEmail: 'cs-hcm-gv-004@demo.local',
      lat: 10.835234197488544,
      lng: 106.66564505056736,
      riskScore: 52,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    // --- BÌNH TÂN ---
    {
      code: 'CS-HCM-BTA-001',
      name: 'Công ty Cổ Phần Sản Xuất Nhựa Duy Tân',
      typeCode: 'FACTORY',
      address: '298 Hồ Học Lãm, An Lạc',
      ward: 'An Lạc',
      district: 'Bình Tân',
      areaM2: 250000,
      floors: 4,
      builtYear: null,
      ownerName: 'Ban quản lý Công ty Cổ Phần Sản Xuất Nhựa Duy Tân',
      ownerPhone: '0900000031',
      ownerEmail: 'chucoso@duytan.vn',
      lat: 10.721726054904853,
      lng: 106.61202838586914,
      riskScore: 66, // Sau khi duyệt PC03 (58 + 8đ MAJOR) -> HIGH. Khi nghiệm thu RESOLVED sẽ hạ về 58 (MEDIUM)
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTA-002',
      name: 'Khu căn hộ Akari City',
      typeCode: 'APARTMENT',
      address: '77 Võ Văn Kiệt',
      ward: 'An Lạc',
      district: 'Bình Tân',
      areaM2: 90000,
      floors: 25,
      builtYear: null,
      ownerName: 'Ban quản lý Khu căn hộ Akari City',
      ownerPhone: '0900000032',
      ownerEmail: 'cs-hcm-bta-002@demo.local',
      lat: 10.718060781242949,
      lng: 106.60659440865234,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTA-003',
      name: 'Công Ty Cp Kim Khí Tp.Hcm - Kho Xí Nghiệp 7',
      typeCode: 'WAREHOUSE',
      address: 'RHHQ+762, Đường Số 7',
      ward: 'Vĩnh Lộc',
      district: 'Bình Tân',
      areaM2: 6000,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Công Ty Cp Kim Khí Tp.Hcm - Kho Xí Nghiệp 7',
      ownerPhone: '0900000033',
      ownerEmail: 'cs-hcm-bta-003@demo.local',
      lat: 10.828208377346991,
      lng: 106.58816387152898,
      riskScore: 73,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTA-004',
      name: 'TTC Logistics - Kho KCN Tân Tạo',
      typeCode: 'WAREHOUSE',
      address: 'Lô 21 Đ. Số 4, KCN Tân Tạo',
      ward: 'Tân Tạo',
      district: 'Bình Tân',
      areaM2: 2500,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý TTC Logistics - Kho KCN Tân Tạo',
      ownerPhone: '0900000034',
      ownerEmail: 'cs-hcm-bta-004@demo.local',
      lat: 10.744051788883194,
      lng: 106.58886864199123,
      riskScore: 56,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-BTA-005',
      name: 'Nam Phúc - Cửa hàng Bán lẻ Xăng dầu số 1',
      typeCode: 'GAS_STATION',
      address: '547 Đ. Kinh Dương Vương',
      ward: 'An Lạc',
      district: 'Bình Tân',
      areaM2: 700,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Nam Phúc - Cửa hàng Bán lẻ Xăng dầu số 1',
      ownerPhone: '0900000035',
      ownerEmail: 'cs-hcm-bta-005@demo.local',
      lat: 10.743840304485223,
      lng: 106.61507592621363,
      riskScore: 45,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    // --- TP. THỦ ĐỨC ---
    {
      code: 'CS-HCM-TD-001',
      name: 'Samsung Electronics HCMC CE Complex (SHCC)',
      typeCode: 'FACTORY',
      address: '11 Đ. D2, Khu Công Nghệ Cao',
      ward: 'Thủ Đức',
      district: 'TP. Thủ Đức',
      areaM2: 150000,
      floors: 5,
      builtYear: null,
      ownerName: 'Ban quản lý Samsung Electronics HCMC CE Complex (SHCC)',
      ownerPhone: '0900000036',
      ownerEmail: 'cs-hcm-td-001@demo.local',
      lat: 10.826597661133594,
      lng: 106.79811903832342,
      riskScore: 44,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-TD-002',
      name: 'Gigamall Thủ Đức',
      typeCode: 'COMMERCIAL_CENTER',
      address: '240–242 Phạm Văn Đồng',
      ward: 'Hiệp Bình',
      district: 'TP. Thủ Đức',
      areaM2: 90000,
      floors: 6,
      builtYear: null,
      ownerName: 'Ban quản lý Gigamall Thủ Đức',
      ownerPhone: '0900000037',
      ownerEmail: 'cs-hcm-td-002@demo.local',
      lat: 10.827970021498867,
      lng: 106.72135147526812,
      riskScore: 45,
      riskLevel: RiskLevelCode.MEDIUM,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-TD-003',
      name: 'Cảng Cát Lái (kho bãi hàng hóa)',
      typeCode: 'WAREHOUSE',
      address: 'Nguyễn Thị Định',
      ward: 'Cát Lái',
      district: 'TP. Thủ Đức',
      areaM2: 600000,
      floors: 1,
      builtYear: null,
      ownerName: 'Ban quản lý Cảng Cát Lái (kho bãi hàng hóa)',
      ownerPhone: '0900000038',
      ownerEmail: 'cs-hcm-td-003@demo.local',
      lat: 10.760654913438945,
      lng: 106.78727872503666,
      riskScore: 71,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-TD-004',
      name: 'Chung cư Masteri Thảo Điền',
      typeCode: 'APARTMENT',
      address: '159 Võ Nguyên Giáp',
      ward: 'An Khánh',
      district: 'TP. Thủ Đức',
      areaM2: 120000,
      floors: 33,
      builtYear: null,
      ownerName: 'Ban quản lý Chung cư Masteri Thảo Điền',
      ownerPhone: '0900000039',
      ownerEmail: 'cs-hcm-td-004@demo.local',
      lat: 10.802218350130767,
      lng: 106.73963084134142,
      riskScore: 32,
      riskLevel: RiskLevelCode.LOW,
      status: FacilityStatus.ACTIVE,
    },
    {
      code: 'CS-HCM-TD-005',
      name: 'Karaoke Rio',
      typeCode: 'KARAOKE',
      address: '489a Nguyễn Thị Định, Khu phố 1',
      ward: 'Cát Lái',
      district: 'TP. Thủ Đức',
      areaM2: 1500,
      floors: 5,
      builtYear: null,
      ownerName: 'Ban quản lý Karaoke Rio',
      ownerPhone: '0900000040',
      ownerEmail: 'cs-hcm-td-005@demo.local',
      lat: 10.778221864078345,
      lng: 106.76422172223236,
      riskScore: 67,
      riskLevel: RiskLevelCode.HIGH,
      status: FacilityStatus.ACTIVE,
    },
  ];

  if (sampleFacilities.length !== 40 || new Set(sampleFacilities.map((f) => f.code)).size !== 40) {
    throw new Error('[SEED] Danh sách cơ sở phải có đúng 40 mã khác nhau');
  }

  const INSPECTOR_1_DISTRICTS = new Set(['Quận 1', 'Quận 3', 'Bình Tân']);
  const INSPECTOR_2_DISTRICTS = new Set(['Quận 7', 'TP. Thủ Đức']);
  const OWNER_USER_BY_CODE: Record<string, string> = {
    'CS-HCM-BTA-001': ownerUser.id,
    'CS-HCM-Q1-001': ownerRexUser.id,
  };

  for (const f of sampleFacilities) {
    const fTypeId = typeMap[f.typeCode];
    if (!fTypeId) throw new Error(`Thiếu FacilityType: ${f.typeCode} (${f.code})`);

    const defaultOwnerUserId = OWNER_USER_BY_CODE[f.code] ?? null;
    const defaultInspectorId = INSPECTOR_1_DISTRICTS.has(f.district)
      ? inspectorUser.id
      : INSPECTOR_2_DISTRICTS.has(f.district)
        ? inspectorUser2.id
        : null;

    const facility = await prisma.facility.upsert({
      where: { code: f.code },
      update: {
        name: f.name,
        facilityTypeId: fTypeId,
        address: f.address,
        ward: f.ward,
        district: f.district,
        province: 'TP. Hồ Chí Minh',
        areaM2: f.areaM2,
        floors: f.floors,
        builtYear: f.builtYear,
        ownerName: f.ownerName,
        ownerPhone: f.ownerPhone,
        ownerEmail: f.ownerEmail,
        ...(defaultOwnerUserId ? { ownerUserId: defaultOwnerUserId } : {}),
        ...(defaultInspectorId ? { assignedInspectorId: defaultInspectorId } : {}),
        latitude: f.lat,
        longitude: f.lng,
        riskScore: f.riskScore,
        riskLevel: f.riskLevel,
        riskOverridden: false,
        status: f.status,
        deletedAt: null,
        lastInspectedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000), // Cách đây 45 ngày
        nextInspectionDue: new Date(Date.now() + 135 * 24 * 60 * 60 * 1000), // 135 ngày tới
      },
      create: {
        code: f.code,
        name: f.name,
        facilityTypeId: fTypeId,
        address: f.address,
        ward: f.ward,
        district: f.district,
        province: 'TP. Hồ Chí Minh',
        areaM2: f.areaM2,
        floors: f.floors,
        builtYear: f.builtYear,
        ownerName: f.ownerName,
        ownerPhone: f.ownerPhone,
        ownerEmail: f.ownerEmail,
        ownerUserId: defaultOwnerUserId,
        assignedInspectorId: defaultInspectorId,
        latitude: f.lat,
        longitude: f.lng,
        riskScore: f.riskScore,
        riskLevel: f.riskLevel,
        status: f.status,
        lastInspectedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
        nextInspectionDue: new Date(Date.now() + 135 * 24 * 60 * 60 * 1000),
      },
    });

    // ========================================================================
    // 5. NẠP DỮ LIỆU BỔ TRỢ: THIẾT BỊ, LỊCH SỬ ĐÁNH GIÁ, VI PHẠM (FR-03, 04, 07)
    // ========================================================================
    // Thiết bị mẫu cho mỗi cơ sở
    const existingEquip = await prisma.equipment.findFirst({
      where: { facilityId: facility.id },
    });
    if (!existingEquip) {
      await prisma.equipment.createMany({
        data: [
          {
            facilityId: facility.id,
            categoryCode: 'EXTINGUISHER',
            name: 'Bình chữa cháy bột ABC MFZ4',
            brandModel: 'Dragon Powder MFZ4',
            // CS-HCM-BTA-001 (Nhựa Duy Tân): 9 bình để RiskService tính tròn 58 -> 66 -> 58 khi duyệt PC03; các cơ sở khác giữ 8.
            quantity: f.code === 'CS-HCM-BTA-001' ? 9 : 8,
            locationNote: 'Hành lang các tầng 1 - 3',
            expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000), // Sắp hết hạn (còn 20 ngày -> Trigger FR-04 cảnh báo)
            condition: 'GOOD',
          },
          {
            facilityId: facility.id,
            categoryCode: 'SMOKE_DETECTOR',
            name: 'Đầu báo khói quang điện địa chỉ',
            brandModel: 'Hochiki SOC-24VN',
            quantity: 12,
            locationNote: 'Trần khu vực công cộng',
            expiresAt: new Date(Date.now() + 300 * 24 * 60 * 60 * 1000),
            condition: 'GOOD',
          },
          {
            facilityId: facility.id,
            categoryCode: 'EXIT_LIGHT',
            name: 'Đèn thoát nạn chỉ dẫn Exit LED dạ quang',
            brandModel: 'Paragon PEXA13SW',
            quantity: 4,
            locationNote: 'Cửa cầu thang bộ thoát hiểm',
            expiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
            condition: 'GOOD',
          },
        ],
      });
    } else if (f.code === 'CS-HCM-BTA-001') {
      await prisma.equipment.updateMany({
        where: { facilityId: facility.id, categoryCode: 'EXTINGUISHER', brandModel: 'Dragon Powder MFZ4', quantity: 8 },
        data: { quantity: 9 },
      });
    }

    // Ghi nhận bản ghi RiskAssessment ban đầu
    const existingRisk = await prisma.riskAssessment.findFirst({
      where: { facilityId: facility.id },
    });
    if (!existingRisk) {
      await prisma.riskAssessment.create({
        data: {
          facilityId: facility.id,
          score: f.riskScore,
          riskLevel: f.riskLevel,
          breakdown: {
            typeScore: f.riskScore >= 65 ? 25 : f.riskScore >= 35 ? 15 : 10,
            scaleScore: f.floors >= 7 ? 20 : 10,
            equipmentScore: f.riskScore >= 65 ? 18 : 5,
            historyScore: f.riskScore >= 65 ? 15 : 0,
          },
          isManual: false,
          assessedBy: 'Hệ thống tự động chấm điểm ban đầu',
        },
      });
    }
  }

  // Dọn liên kết seed cũ trên Cloud DB (gỡ liên kết OWNER/INSPECTOR mẫu bị gắn lệch khỏi cơ sở/địa bàn chuẩn, KHÔNG ghi đè tài khoản OWNER/phân công tạo mới qua UI)
  const [detachedDuyTanOwners, detachedRexOwners, detachedInspectors1, detachedInspectors2] =
    await Promise.all([
      prisma.facility.updateMany({
        where: {
          ownerUserId: { in: [ownerUser.id, ...(legacyOwner ? [legacyOwner.id] : [])] },
          code: { notIn: ['CS-HCM-BTA-001'] },
        },
        data: { ownerUserId: null },
      }),
      prisma.facility.updateMany({
        where: {
          ownerUserId: ownerRexUser.id,
          code: { notIn: ['CS-HCM-Q1-001'] },
        },
        data: { ownerUserId: null },
      }),
      prisma.facility.updateMany({
        where: {
          assignedInspectorId: inspectorUser.id,
          district: { notIn: Array.from(INSPECTOR_1_DISTRICTS) },
        },
        data: { assignedInspectorId: null },
      }),
      prisma.facility.updateMany({
        where: {
          assignedInspectorId: inspectorUser2.id,
          district: { notIn: Array.from(INSPECTOR_2_DISTRICTS) },
        },
        data: { assignedInspectorId: null },
      }),
    ]);
  const detachedOwnersCount = detachedDuyTanOwners.count + detachedRexOwners.count;
  const detachedInspectorsCount = detachedInspectors1.count + detachedInspectors2.count;
  console.log(
    `   ✅ Phân vùng dữ liệu demo: gỡ ${detachedOwnersCount} liên kết OWNER thừa, ${detachedInspectorsCount} liên kết INSPECTOR ngoài địa bàn`,
  );

    // Khởi tạo Vi phạm mẫu để test quy trình 2 bước FR-07 và khớp kịch bản báo cáo tuần
  const duyTanFacility = await prisma.facility.findFirst({
    where: { code: 'CS-HCM-BTA-001' }, // Công ty CP SX Nhựa Duy Tân (HIGH) - tình huống DEMO
  });



    // ========================================================================
    // 6. DỮ LIỆU DÙNG CHUNG CHO KỊCH BẢN E2E THÁNG 2
    //    1 Cơ sở (CS-HCM-BTA-001) + 1 Lịch + 1 Biên bản PC03 + Vi phạm xuyên suốt
    //    Idempotent: chạy lại nhiều lần không tạo trùng, kể cả khi Neon DB đã có
    //    Vi phạm từ lần seed trước (inspectionId đang null).
    // ========================================================================
    if (duyTanFacility) {
      const pc03PlannedDate = new Date('2026-11-19T08:30:00+07:00');
      const pc03StartedAt = new Date('2026-11-19T08:30:00+07:00');
      const pc03FinishedAt = new Date('2026-11-19T11:30:00+07:00');
      const pc03ApprovedAt = new Date('2026-11-19T15:00:00+07:00');

      // 6.1. Lịch kiểm tra mẫu (COMPLETED) - kiểm tra tồn tại trước khi tạo
      let pc03Schedule = await prisma.inspectionSchedule.findFirst({
        where: {
          facilityId: duyTanFacility.id,
          inspectionType: 'PERIODIC',
          status: 'COMPLETED',
          plannedDate: pc03PlannedDate,
        },
      });
      if (!pc03Schedule) {
        pc03Schedule = await prisma.inspectionSchedule.create({
          data: {
            facilityId: duyTanFacility.id,
            inspectorId: inspectorUser.id,
            inspectionType: 'PERIODIC',
            plannedDate: pc03PlannedDate,
            status: 'COMPLETED',
          },
        });
      }

      // 6.2. Biên bản PC03 mẫu - upsert theo scheduleId (@unique) nên không bao giờ trùng
      const pc03Data = {
        facilityId: duyTanFacility.id,
        inspectorId: inspectorUser.id,
        startedAt: pc03StartedAt,
        submittedAt: pc03FinishedAt,
        finishedAt: pc03FinishedAt,
        score: 78,
        result: 'FAILED',
        status: 'APPROVED',
        approvedById: leaderUser.id,
        approvedAt: pc03ApprovedAt,
        attendees: [
          'Ông NGUYỄN VĂN A - Đội trưởng – Trưởng đoàn kiểm tra',
          'Bà TRẦN THỊ B - Cán bộ Đội Công tác PCCC',
        ],
        representativeName: 'LÊ VĂN C',
        representativeTitle: 'Tổng Giám đốc',
        parentAgencyName: 'CÔNG AN TP. HỒ CHÍ MINH',
        inspectingAgencyName: 'PHÒNG CẢNH SÁT PCCC VÀ CNCH',
        facilityStatement:
          'Đại diện Công ty (Ông LÊ VĂN C - Tổng Giám đốc; Bà PHẠM THỊ D - Trưởng phòng Hành chính – An toàn) trình bày tóm tắt việc thực hiện quy định PCCC tại cơ sở.',
        previousRemedyResult:
          'Các kiến nghị của lần kiểm tra trước đã được cơ sở khắc phục xong, không còn tồn tại chuyển tiếp.',
        conclusion:
          'Hệ thống báo cháy tự động, họng nước vách tường, lối thoát nạn và khoảng cách ngăn cháy: ĐẠT. Tồn tại vi phạm: 02 bình chữa cháy bột MFZ4 tại khu vực sản xuất hết áp lực (kim đồng hồ tụt về vạch đỏ).',
        recommendation:
          'Yêu cầu người đứng đầu cơ sở nạp sạc lại hoặc thay mới 02 bình chữa cháy MFZ4; hoàn thành trước ngày 26/12/2026 và nộp ảnh minh chứng khắc phục qua Cổng Doanh nghiệp.',
        remediationDeadline: PC03_REMEDIATION_DEADLINE,
      };

      const pc03Inspection = await prisma.inspection.upsert({
        where: { scheduleId: pc03Schedule.id },
        update: pc03Data,
        create: { scheduleId: pc03Schedule.id, ...pc03Data },
      });

      // 6.3. Gắn Vi phạm 1 (MFZ4) vào PC03 và đồng bộ severity/deadline theo docs mới nhất.
      //      Chỉ động vào bản ghi chưa gắn biên bản nào (inspectionId = null) hoặc đã gắn đúng PC03 này
      //      -> không tạo trùng, không đụng vi phạm của biên bản khác do E2E sinh ra.
      //      Cập nhật cả bản ghi cũ trên Neon (trước đây MINOR + deadline = now + 7 ngày).
      const existingViolation = await prisma.violation.findFirst({
        where: {
          facilityId: duyTanFacility.id, description: { contains: 'MFZ4' },
          OR: [{ inspectionId: null }, { inspectionId: pc03Inspection.id }],
        },
      });
      if (!existingViolation) {
        // Vi phạm 1: bình chữa cháy (khớp kịch bản báo cáo tuần)
        await prisma.violation.create({
          data: {
            facilityId: duyTanFacility.id,
            inspectionId: pc03Inspection.id,
            description: '02 bình chữa cháy bột MFZ4 tại khu vực sản xuất có kim đồng hồ áp suất tụt về vạch đỏ (hết áp lực).',
            severity: 'MAJOR', // risk.service: MINOR +3đ, MAJOR +8đ -> 58 + 8 = 66 (HIGH)
            legalBasis: 'Điểm a Khoản 2 Điều 21 Nghị định 106/2025/NĐ-CP',
            actionTaken: 'Yêu cầu nạp sạc lại hoặc thay bình mới và gửi ảnh chụp minh chứng nghiệm thu.',
            deadline: PC03_REMEDIATION_DEADLINE, // = Inspection.remediationDeadline
            status: 'OPEN',
            evidenceImageUrls: ['https://images.unsplash.com/photo-1542385151-efd9000785a0?w=800'],
          },
        });
      }
      const linkedV1 = await prisma.violation.updateMany({
        where: {
          facilityId: duyTanFacility.id,
          description: { contains: 'MFZ4' },
          OR: [{ inspectionId: null }, { inspectionId: pc03Inspection.id }],
        },
        data: {
          inspectionId: pc03Inspection.id,
          severity: 'MAJOR',
          deadline: PC03_REMEDIATION_DEADLINE,
          status: 'OPEN',
          resolvedAt: null,
          resolutionNote: null,
        },
      });
      // Vi phạm 2 (lối thoát nạn) đã bị loại khỏi kịch bản dùng chung -> xóa nếu còn từ lần seed trước
      const removedV2 = await prisma.violation.deleteMany({
        where: { facilityId: duyTanFacility.id, description: { contains: 'Lối thoát nạn khu nhà xưởng' } },
      });

      // 6.4. Lưu vết điểm rủi ro trước/sau duyệt PC03: 58 (MEDIUM) -> 66 (HIGH)
      const existingRiskHistory = await prisma.riskScoreHistory.findFirst({
        where: {
          facilityId: duyTanFacility.id,
          inspectionId: pc03Inspection.id,
          triggerEvent: 'INSPECTION_APPROVED',
        },
      });
      const pc03RiskData = {
            facilityId: duyTanFacility.id,
            inspectionId: pc03Inspection.id,
            scoreBefore: 58,
            scoreAfter: 66,
            triggerEvent: 'INSPECTION_APPROVED',
            changeReason:
              'Duyệt Biên bản PC03 (CS-HCM-BTA-001) phát hiện 01 vi phạm MAJOR (+8đ): bình chữa cháy MFZ4 hết áp lực. ' +
              'Điểm 58→66 (MEDIUM→HIGH) theo kịch bản E2E (docs/01 mục 6).',
            recordedAt: pc03ApprovedAt,
          };
      if (existingRiskHistory) {
        // Đã có từ lần seed trước -> cập nhật lại nội dung (vd. changeReason), không tạo trùng
        await prisma.riskScoreHistory.update({ where: { id: existingRiskHistory.id }, data: pc03RiskData });
      } else {
        await prisma.riskScoreHistory.create({ data: pc03RiskData });
      }

      // 6.5. Checklist 16 tiêu chí (TC-01..TC-16) của PC03: TC-07 (bình chữa cháy) FAIL, còn lại PASS.
      //      Thứ tự TC-xx = thứ tự trong criteriaData (khớp CRITERIA của InspectionExecutionPage).
      //      InspectionItem không có unique (inspectionId, criteriaId) -> xóa rồi tạo lại để idempotent.
      const FAIL_CRITERIA_CODES = new Set(['TC-07']);
      const criteriaRecords = await prisma.inspectionCriteria.findMany({
        where: { content: { in: criteriaData.map((c) => c.content) } },
      });
      const criteriaIdByContent = new Map(criteriaRecords.map((c) => [c.content, c.id]));

      const pc03Items = criteriaData.map((crit, idx) => {
        const code = `TC-${String(idx + 1).padStart(2, '0')}`;
        const criteriaId = criteriaIdByContent.get(crit.content);
        if (!criteriaId) throw new Error(`[SEED] Thiếu InspectionCriteria cho ${code}`);
        const isFail = FAIL_CRITERIA_CODES.has(code);
        return {
          inspectionId: pc03Inspection.id,
          criteriaId,
          result: isFail ? 'FAIL' : 'PASS',
          note: isFail
            ? '02 bình chữa cháy bột MFZ4 tại khu vực sản xuất hết áp lực (kim đồng hồ tụt về vạch đỏ).'
            : null,
          imageUrls: isFail
            ? ['https://images.unsplash.com/photo-1542385151-efd9000785a0?w=800']
            : [],
        };
      });

      const pdfHash = buildInspectionHash({
        id: pc03Inspection.id,
        approvedAt: pc03ApprovedAt.toISOString(),
        facilityId: duyTanFacility.id,
        scheduleId: pc03Schedule.id,
        conclusion: pc03Data.conclusion,
        items: pc03Items.map((i) => ({
          criteriaId: i.criteriaId,
          result: i.result,
          note: i.note ?? null,
        })),
      });
      await prisma.$transaction([
        prisma.inspectionItem.deleteMany({ where: { inspectionId: pc03Inspection.id } }),
        prisma.inspectionItem.createMany({ data: pc03Items }),
        prisma.inspection.update({ where: { id: pc03Inspection.id }, data: { pdfHash } }),
      ]);

      console.log(
        `   ✅ PC03 Nhựa Duy Tân: Schedule ${pc03Schedule.id} | Inspection ${pc03Inspection.id} | gắn Vi phạm 1: ${linkedV1.count} | xóa Vi phạm 2: ${removedV2.count}`,
      );
    }

  } // Kết thúc hàm seedFacilities()

  await seedFacilities()

  await seedInspectionExamples();

  console.log(`   ✅ Đã nạp 40 cơ sở PCCC demo tại 9 khu vực TP.HCM`);
  console.log(`   ✅ Đã phân bổ đầy đủ 3 mức rủi ro: LOW (Xanh), MEDIUM (Vàng), HIGH (Đỏ)`);
  console.log(`   ✅ Đã tạo thiết bị sắp hết hạn (<= 30 ngày) và vi phạm GIẢ LẬP để kiểm thử`);

  console.log('\n🎉 [SEED] Nạp dữ liệu hoàn tất thành công 100%! Toàn bộ 5 thành viên đã có thể kết nối Cloud DB.');
}

main()
  .catch((e) => {
    console.error('❌ [SEED ERROR] Lỗi khi nạp dữ liệu:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
