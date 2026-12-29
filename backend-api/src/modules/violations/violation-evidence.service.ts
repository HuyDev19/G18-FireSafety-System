import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { UploadEvidenceDto } from './dto/upload-evidence.dto';
import { mapEvidence } from './violation-evidence.mapper';
import {
  EVIDENCE_ACCESS_LEVEL,
  EVIDENCE_FOLDER,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MIME,
} from './violation-rules';
import { assertViolationAccess } from './violation-scope';

@Injectable()
export class ViolationEvidenceService {
  private readonly logger = new Logger(ViolationEvidenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly auditService: AuditService,
  ) {}

  async uploadEvidence(
    currentUser: AuthenticatedUser,
    id: string,
    file: Express.Multer.File,
    dto: UploadEvidenceDto,
    ipAddress?: string,
  ) {
    if (currentUser.role === RoleCode.LEADER) {
      throw new ForbiddenException(
        'Lãnh đạo không được nộp ảnh minh chứng khắc phục',
      );
    }
    const violation = await this.prisma.violation.findUnique({
      where: { id },
      include: {
        facility: {
          select: {
            id: true,
            district: true,
            ownerUserId: true,
            assignedInspectorId: true,
            deletedAt: true,
          },
        },
      },
    });
    if (!violation) {
      throw new NotFoundException('Không tìm thấy vi phạm');
    }
    assertViolationAccess(currentUser, violation.facility);
    if (violation.status === 'RESOLVED') {
      throw new BadRequestException(
        'Vi phạm đã được khắc phục, không thể nộp thêm ảnh',
      );
    }

    const stored = await this.storage.uploadFile(file, {
      folder: EVIDENCE_FOLDER,
      allowedMimeTypes: EVIDENCE_MIME,
      maxSizeBytes: EVIDENCE_MAX_BYTES,
    });

    let result;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const latest = await tx.violation.findUnique({
          where: { id },
          select: { status: true },
        });
        if (!latest) {
          throw new NotFoundException('Không tìm thấy vi phạm');
        }
        if (latest.status === 'RESOLVED') {
          throw new BadRequestException(
            'Vi phạm đã được khắc phục, không thể nộp thêm ảnh',
          );
        }
        const evidence = await tx.violationEvidence.create({
          data: {
            violationId: id,
            fileUrl: stored.key,
            fileName: stored.fileName,
            fileSize: stored.fileSize,
            mimeType: stored.mimeType,
            uploadedById: currentUser.id,
            uploadedByRole: currentUser.role,
            accessLevel: EVIDENCE_ACCESS_LEVEL,
            note: dto.note?.trim() || null,
          },
          include: { uploadedBy: { select: { id: true, fullName: true } } },
        });
        await tx.violation.updateMany({
          where: { id, status: { in: ['OPEN', 'OVERDUE'] } },
          data: { status: 'FIXING' },
        });
        const updated = await tx.violation.findUniqueOrThrow({
          where: { id },
          select: { id: true, status: true },
        });
        return { evidence, status: updated.status };
      });
    } catch (error) {
      await this.storage.deleteFile(stored.key).catch(() => {
        this.logger.warn('Không xóa được tệp tạm sau khi lưu minh chứng thất bại');
      });
      throw error;
    }

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPLOAD_VIOLATION_EVIDENCE',
      entity: 'VIOLATION',
      entityId: id,
      beforeData: { status: violation.status },
      afterData: {
        status: result.status,
        evidenceId: result.evidence.id,
        fileName: stored.fileName,
        accessLevel: EVIDENCE_ACCESS_LEVEL,
      },
      ipAddress,
    });

    return {
      evidence: await mapEvidence(this.storage, result.evidence),
      violationStatus: result.status,
    };
  }
}
