import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { ViolationEvidenceService } from './violation-evidence.service';

const user = (role: RoleCode, id: string, areaCode: string | null = null): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@x.vn`,
  fullName: id,
});

describe('ViolationEvidenceService', () => {
  let service: ViolationEvidenceService;
  let tx: {
    violationEvidence: { create: jest.Mock };
    violation: {
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
  };
  let prisma: { violation: { findUnique: jest.Mock }; $transaction: jest.Mock };
  let storage: {
    uploadFile: jest.Mock;
    deleteFile: jest.Mock;
    getPresignedUrl: jest.Mock;
  };
  let audit: { createLog: jest.Mock };

  const owner = user(RoleCode.OWNER, 'o1');
  const file = { originalname: 'a.jpg' } as Express.Multer.File;
  const stored = {
    key: 'evidences/x.jpg',
    fileName: 'a.jpg',
    fileSize: 100,
    mimeType: 'image/jpeg',
  };

  const violation = (status: string, ownerUserId = 'o1', district = 'Quận 1') => ({
    id: 'v1',
    status,
    facility: { id: 'f1', district, ownerUserId },
  });

  const evidenceRow = {
    id: 'e1',
    violationId: 'v1',
    fileUrl: stored.key,
    fileName: 'a.jpg',
    fileSize: 100,
    mimeType: 'image/jpeg',
    uploadedById: 'o1',
    uploadedBy: { id: 'o1', fullName: 'Chủ' },
    uploadedByRole: 'OWNER',
    accessLevel: 'OFFICER_AND_OWNER',
    note: null,
    createdAt: new Date(),
  };

  beforeEach(() => {
    tx = {
      violationEvidence: { create: jest.fn().mockResolvedValue(evidenceRow) },
      violation: {
        findUnique: jest.fn().mockResolvedValue({ status: 'OPEN' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'v1', status: 'FIXING' }),
      },
    };
    prisma = {
      violation: { findUnique: jest.fn() },
      $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    storage = {
      uploadFile: jest.fn().mockResolvedValue(stored),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      getPresignedUrl: jest.fn().mockResolvedValue('http://signed'),
    };
    audit = { createLog: jest.fn().mockResolvedValue(null) };
    service = new ViolationEvidenceService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      audit as unknown as AuditService,
    );
  });

  it('OWNER đúng cơ sở: FIXING, accessLevel OFFICER_AND_OWNER, ghi audit', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    const res = await service.uploadEvidence(
      owner,
      'v1',
      file,
      { note: ' ghi chú ' },
      '1.1.1.1',
    );
    expect(tx.violationEvidence.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accessLevel: 'OFFICER_AND_OWNER',
          uploadedByRole: RoleCode.OWNER,
          fileUrl: 'evidences/x.jpg',
          note: 'ghi chú',
        }),
      }),
    );
    expect(tx.violation.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', status: { in: ['OPEN', 'OVERDUE'] } },
      data: { status: 'FIXING' },
    });
    expect(res.violationStatus).toBe('FIXING');
    expect(res.evidence.presignedUrl).toBe('http://signed');
    expect(audit.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'UPLOAD_VIOLATION_EVIDENCE', ipAddress: '1.1.1.1' }),
    );
  });

  it('OWNER khác cơ sở -> 403 và không upload', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN', 'o2'));
    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('LEADER bị chặn 403', async () => {
    const leader = user(RoleCode.LEADER, 'l1');
    await expect(service.uploadEvidence(leader, 'v1', file, {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('vi phạm RESOLVED -> 400', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('RESOLVED'));
    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('OVERDUE -> FIXING', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OVERDUE'));
    await service.uploadEvidence(owner, 'v1', file, {});
    expect(tx.violation.updateMany).toHaveBeenCalledTimes(1);
    expect(audit.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ beforeData: { status: 'OVERDUE' } }),
    );
  });

  it('đang FIXING giữ nguyên FIXING', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('FIXING'));
    tx.violation.updateMany.mockResolvedValue({ count: 0 });
    const res = await service.uploadEvidence(owner, 'v1', file, {});
    expect(res.violationStatus).toBe('FIXING');
  });

  it('lỗi transaction -> xóa tệp đã lưu rồi ném lỗi', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    prisma.$transaction.mockRejectedValue(new Error('DB lỗi'));
    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow('DB lỗi');
    expect(storage.deleteFile).toHaveBeenCalledWith('evidences/x.jpg');
    expect(audit.createLog).not.toHaveBeenCalled();
  });

  it('lỗi tệp từ storage lan ra, không ghi DB', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    storage.uploadFile.mockRejectedValue(new BadRequestException('Tệp rỗng'));
    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow('Tệp rỗng');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('trước tx là OPEN nhưng trong tx đã RESOLVED -> 400 và xóa tệp đã lưu', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    tx.violation.findUnique.mockResolvedValue({ status: 'RESOLVED' });

    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow(
      new BadRequestException(
        'Vi phạm đã được khắc phục, không thể nộp thêm ảnh',
      ),
    );
    expect(tx.violationEvidence.create).not.toHaveBeenCalled();
    expect(storage.deleteFile).toHaveBeenCalledWith('evidences/x.jpg');
    expect(audit.createLog).not.toHaveBeenCalled();
  });

  it('trong tx không còn bản ghi vi phạm -> 404 và xóa tệp đã lưu', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    tx.violation.findUnique.mockResolvedValue(null);

    await expect(service.uploadEvidence(owner, 'v1', file, {})).rejects.toThrow(
      new NotFoundException('Không tìm thấy vi phạm'),
    );
    expect(tx.violationEvidence.create).not.toHaveBeenCalled();
    expect(storage.deleteFile).toHaveBeenCalledWith('evidences/x.jpg');
    expect(audit.createLog).not.toHaveBeenCalled();
  });
});
