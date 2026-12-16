import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { DocumentsService } from './documents.service';

describe('DocumentsService (FR-08 Electronic Documents)', () => {
  let service: DocumentsService;

  const mockTx = {
    document: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };

  const mockPrisma = {
    facility: {
      findFirst: jest.fn(),
    },
    document: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg(mockTx);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };

  const mockStorageService = {
    uploadFile: jest.fn(),
    getPresignedUrl: jest.fn(),
    deleteFile: jest.fn(),
  };

  const mockAuditService = {
    createLog: jest.fn(),
  };

  const adminUser: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@pccc.gov.vn',
    role: RoleCode.ADMIN,
    areaCode: null,
    fullName: 'Quản trị viên',
  };

  const inspectorQ1: AuthenticatedUser = {
    id: 'insp-q1',
    email: 'canbo@pccc.gov.vn',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    fullName: 'Cán bộ Q1',
  };

  const leaderQ7: AuthenticatedUser = {
    id: 'lead-q7',
    email: 'lanhdao.q7@pccc.gov.vn',
    role: RoleCode.LEADER,
    areaCode: 'Quận 7',
    fullName: 'Lãnh đạo Q7',
  };

  const ownerUser: AuthenticatedUser = {
    id: 'owner-1',
    email: 'owner@example.com',
    role: RoleCode.OWNER,
    areaCode: null,
    fullName: 'Chủ cơ sở A',
  };

  const sampleFile = {
    originalname: 'phuong-an-pccc.pdf',
    mimetype: 'application/pdf',
    size: 2048,
    buffer: Buffer.from('%PDF-1.4\n...'),
  } as Express.Multer.File;

  beforeEach(async () => {
    mockStorageService.getPresignedUrl.mockResolvedValue('https://minio.local/presigned-doc');
    mockStorageService.deleteFile.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StorageService, useValue: mockStorageService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<DocumentsService>(DocumentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('upload', () => {
    it('throws BadRequestException when file is missing', async () => {
      await expect(
        service.upload(
          adminUser,
          undefined as unknown as Express.Multer.File,
          {
            facilityId: 'fac-1',
            docType: 'FIRE_PLAN',
            title: 'Phương án chữa cháy',
            issuedDate: '2026-01-01T00:00:00.000Z',
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when expiresAt is earlier than issuedDate', async () => {
      await expect(
        service.upload(adminUser, sampleFile, {
          facilityId: 'fac-1',
          docType: 'FIRE_PLAN',
          title: 'Phương án chữa cháy',
          issuedDate: '2026-06-01T00:00:00.000Z',
          expiresAt: '2026-05-01T00:00:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('blocks IDOR upload from inspector outside facility area before touching storage', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-bt',
        district: 'Bình Tân',
        ownerUserId: 'owner-2',
        assignedInspectorId: 'other-inspector',
      });

      await expect(
        service.upload(inspectorQ1, sampleFile, {
          facilityId: 'fac-bt',
          docType: 'FIRE_PLAN',
          title: 'Phương án chữa cháy',
          issuedDate: '2026-01-01T00:00:00.000Z',
        }),
      ).rejects.toThrow(ForbiddenException);

      expect(mockStorageService.uploadFile).not.toHaveBeenCalled();
    });

    it('increments version automatically for matching facility, docType, and docNumber, and logs AuditLog', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q1',
        district: 'Quận 1',
        ownerUserId: 'owner-1',
        assignedInspectorId: 'insp-q1',
      });
      mockStorageService.uploadFile.mockResolvedValue({
        key: 'documents/abc.pdf',
        fileName: 'phuong-an-pccc.pdf',
        fileSize: 2048,
        mimeType: 'application/pdf',
      });
      mockTx.document.findFirst.mockResolvedValue({ version: 2 });
      mockTx.document.create.mockResolvedValue({
        id: 'doc-v3',
        facilityId: 'fac-q1',
        docType: 'FIRE_PLAN',
        title: 'Phương án chữa cháy 2026',
        docNumber: '125/PA-PCCC',
        issuedDate: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: new Date('2028-01-01T00:00:00.000Z'),
        issuingAuthority: 'Phòng Cảnh sát PCCC',
        fileUrl: 'documents/abc.pdf',
        mimeType: 'application/pdf',
        fileSize: 2048,
        version: 3,
        uploadedBy: adminUser.id,
        createdAt: new Date('2026-12-15T00:00:00.000Z'),
        facility: {
          id: 'fac-q1',
          code: 'CS-HCM-Q1-001',
          name: 'Khách sạn Rex',
          district: 'Quận 1',
        },
      });

      const res = await service.upload(
        adminUser,
        sampleFile,
        {
          facilityId: 'fac-q1',
          docType: 'FIRE_PLAN',
          title: '  Phương án chữa cháy 2026  ',
          docNumber: ' 125/PA-PCCC ',
          issuedDate: '2026-01-01T00:00:00.000Z',
          expiresAt: '2028-01-01T00:00:00.000Z',
          issuingAuthority: 'Phòng Cảnh sát PCCC',
        },
        '127.0.0.1',
      );

      expect(mockTx.document.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            version: 3,
            fileUrl: 'documents/abc.pdf',
            uploadedBy: 'admin-1',
          }),
        }),
      );
      expect(res.version).toBe(3);
      expect(res.presignedUrl).toBe('https://minio.local/presigned-doc');
      expect((res as unknown as Record<string, unknown>).fileUrl).toBeUndefined();
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPLOAD_DOCUMENT',
          entity: 'DOCUMENT',
          entityId: 'doc-v3',
          ipAddress: '127.0.0.1',
        }),
      );
    });

    it('deletes uploaded storage object if DB save fails (compensating cleanup)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q1',
        district: 'Quận 1',
        ownerUserId: 'owner-1',
        assignedInspectorId: 'insp-q1',
      });
      mockStorageService.uploadFile.mockResolvedValue({
        key: 'documents/temp-orphan.pdf',
        fileName: 'test.pdf',
        fileSize: 2048,
        mimeType: 'application/pdf',
      });
      mockTx.document.findFirst.mockResolvedValue(null);
      mockTx.document.create.mockRejectedValue(new Error('DB write error'));

      await expect(
        service.upload(adminUser, sampleFile, {
          facilityId: 'fac-q1',
          docType: 'FIRE_PLAN',
          title: 'Hồ sơ lỗi DB',
          issuedDate: '2026-01-01T00:00:00.000Z',
        }),
      ).rejects.toThrow('DB write error');

      expect(mockStorageService.deleteFile).toHaveBeenCalledWith(
        'documents/temp-orphan.pdf',
      );
    });
  });

  describe('anti-IDOR scope on read, download & delete', () => {
    it('blocks scoped LEADER from reading documents of another district', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q1',
        district: 'Quận 1',
        ownerUserId: 'owner-1',
        assignedInspectorId: 'insp-q1',
      });

      await expect(
        service.findByFacility(leaderQ7, 'fac-q1', {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks OWNER from downloading a document belonging to another owner', async () => {
      mockPrisma.document.findUnique.mockResolvedValue({
        id: 'doc-1',
        facilityId: 'fac-other',
        docType: 'ACCEPTANCE',
        title: 'Biên bản nghiệm thu',
        docNumber: null,
        issuedDate: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: null,
        issuingAuthority: null,
        fileUrl: 'documents/doc-1.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        version: 1,
        uploadedBy: 'admin-1',
        createdAt: new Date(),
        facility: {
          id: 'fac-other',
          code: 'CS-2',
          name: 'Cơ sở khác',
          district: 'Quận 3',
          ownerUserId: 'owner-999',
          assignedInspectorId: null,
          deletedAt: null,
        },
      });

      await expect(service.getDownloadUrl(ownerUser, 'doc-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockStorageService.getPresignedUrl).not.toHaveBeenCalled();
    });

    it('issues presigned download URL and records DOWNLOAD_DOCUMENT audit log for authorized user', async () => {
      mockPrisma.document.findUnique.mockResolvedValue({
        id: 'doc-1',
        facilityId: 'fac-1',
        docType: 'ACCEPTANCE',
        title: 'Biên bản nghiệm thu PCCC',
        docNumber: '99/NT',
        issuedDate: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: null,
        issuingAuthority: 'PC07',
        fileUrl: 'documents/doc-1.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        version: 1,
        uploadedBy: 'admin-1',
        createdAt: new Date(),
        facility: {
          id: 'fac-1',
          code: 'CS-1',
          name: 'Cơ sở A',
          district: 'Quận 1',
          ownerUserId: 'owner-1',
          assignedInspectorId: 'insp-q1',
          deletedAt: null,
        },
      });

      const res = await service.getDownloadUrl(ownerUser, 'doc-1', '10.0.0.2');

      expect(res.downloadUrl).toBe('https://minio.local/presigned-doc');
      expect(res.presignedUrl).toBe('https://minio.local/presigned-doc');
      expect(res.expiresInSeconds).toBe(300);
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'DOWNLOAD_DOCUMENT',
          entity: 'DOCUMENT',
          entityId: 'doc-1',
          userId: 'owner-1',
          ipAddress: '10.0.0.2',
        }),
      );
    });

    it('deletes document DB row, removes storage object, and writes DELETE_DOCUMENT audit log', async () => {
      mockPrisma.document.findUnique.mockResolvedValue({
        id: 'doc-del',
        facilityId: 'fac-1',
        docType: 'FIRE_PLAN',
        title: 'PA cũ',
        docNumber: null,
        issuedDate: new Date('2026-01-01T00:00:00.000Z'),
        expiresAt: null,
        issuingAuthority: null,
        fileUrl: 'documents/old.pdf',
        mimeType: 'application/pdf',
        fileSize: 512,
        version: 1,
        uploadedBy: 'admin-1',
        createdAt: new Date(),
        facility: {
          id: 'fac-1',
          code: 'CS-1',
          name: 'Cơ sở A',
          district: 'Quận 1',
          ownerUserId: 'owner-1',
          assignedInspectorId: 'insp-q1',
          deletedAt: null,
        },
      });
      mockPrisma.document.delete.mockResolvedValue({ id: 'doc-del' });

      const res = await service.remove(inspectorQ1, 'doc-del', '127.0.0.1');

      expect(mockPrisma.document.delete).toHaveBeenCalledWith({
        where: { id: 'doc-del' },
      });
      expect(mockStorageService.deleteFile).toHaveBeenCalledWith('documents/old.pdf');
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'DELETE_DOCUMENT',
          entity: 'DOCUMENT',
          entityId: 'doc-del',
        }),
      );
      expect(res).toEqual({
        message: 'Đã xóa hồ sơ điện tử thành công',
        id: 'doc-del',
        facilityId: 'fac-1',
      });
    });

    it('throws NotFoundException when document belongs to soft-deleted facility', async () => {
      mockPrisma.document.findUnique.mockResolvedValue({
        id: 'doc-deleted-fac',
        facilityId: 'fac-deleted',
        fileUrl: 'documents/x.pdf',
        facility: {
          id: 'fac-deleted',
          district: 'Quận 1',
          ownerUserId: null,
          assignedInspectorId: null,
          deletedAt: new Date(),
        },
      });

      await expect(service.findOne(adminUser, 'doc-deleted-fac')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
