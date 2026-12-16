import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import {
  assertFacilityAccess,
  buildFacilityScopeWhere,
} from '../../common/utils/facility-scope.util';
import { AuditService } from '../audit/audit.service';
import { mapDocument } from './document.mapper';
import {
  DOCUMENT_ALLOWED_MIME,
  DOCUMENT_EXPIRING_SOON_DAYS,
  DOCUMENT_FOLDER,
  DOCUMENT_MAX_BYTES,
  DOCUMENT_URL_TTL_SECONDS,
} from './document-rules';
import {
  QueryDocumentsDto,
  QueryFacilityDocumentsDto,
} from './dto/query-documents.dto';
import { UploadDocumentDto } from './dto/upload-document.dto';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const DOCUMENT_FACILITY_SELECT = {
  id: true,
  code: true,
  name: true,
  district: true,
  ownerUserId: true,
  assignedInspectorId: true,
  deletedAt: true,
} as const;

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
  ) {}

  async upload(
    currentUser: AuthenticatedUser,
    file: Express.Multer.File,
    dto: UploadDocumentDto,
    ipAddress?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng đính kèm tệp hồ sơ (PDF, JPG hoặc PNG)');
    }

    const issuedDate = new Date(dto.issuedDate);
    if (Number.isNaN(issuedDate.getTime())) {
      throw new BadRequestException('issuedDate không hợp lệ');
    }

    let expiresAt: Date | null = null;
    if (dto.expiresAt) {
      expiresAt = new Date(dto.expiresAt);
      if (Number.isNaN(expiresAt.getTime())) {
        throw new BadRequestException('expiresAt không hợp lệ');
      }
      if (expiresAt.getTime() < issuedDate.getTime()) {
        throw new BadRequestException('Ngày hết hiệu lực phải sau hoặc bằng ngày ban hành');
      }
    }

    const facility = await this.prisma.facility.findFirst({
      where: { id: dto.facilityId, deletedAt: null },
      select: {
        id: true,
        district: true,
        ownerUserId: true,
        assignedInspectorId: true,
      },
    });
    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }
    assertFacilityAccess(currentUser, facility);

    const normalizedTitle = dto.title.trim();
    const normalizedDocNumber = dto.docNumber?.trim() || null;
    const normalizedAuthority = dto.issuingAuthority?.trim() || null;

    const stored = await this.storageService.uploadFile(file, {
      folder: DOCUMENT_FOLDER,
      allowedMimeTypes: DOCUMENT_ALLOWED_MIME,
      maxSizeBytes: DOCUMENT_MAX_BYTES,
    });

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const latest = await tx.document.findFirst({
          where: {
            facilityId: dto.facilityId,
            docType: dto.docType,
            docNumber: normalizedDocNumber,
          },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;

        return tx.document.create({
          data: {
            facilityId: dto.facilityId,
            docType: dto.docType,
            title: normalizedTitle,
            docNumber: normalizedDocNumber,
            issuedDate,
            expiresAt,
            issuingAuthority: normalizedAuthority,
            fileUrl: stored.key,
            mimeType: stored.mimeType,
            fileSize: stored.fileSize,
            version: nextVersion,
            uploadedBy: currentUser.id,
          },
          include: {
            facility: {
              select: {
                id: true,
                code: true,
                name: true,
                district: true,
              },
            },
          },
        });
      });
    } catch (error) {
      await this.storageService.deleteFile(stored.key).catch(() => {
        this.logger.warn(`Không xóa được tệp tạm ${stored.key} sau khi lưu hồ sơ thất bại`);
      });
      throw error;
    }

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPLOAD_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: created.id,
      afterData: {
        facilityId: created.facilityId,
        docType: created.docType,
        title: created.title,
        docNumber: created.docNumber,
        version: created.version,
        mimeType: created.mimeType,
        fileSize: created.fileSize,
      },
      ipAddress,
    });

    return mapDocument(this.storageService, created);
  }

  async findByFacility(
    currentUser: AuthenticatedUser,
    facilityId: string,
    query: QueryFacilityDocumentsDto,
  ) {
    const facility = await this.prisma.facility.findFirst({
      where: { id: facilityId, deletedAt: null },
      select: {
        id: true,
        district: true,
        ownerUserId: true,
        assignedInspectorId: true,
      },
    });
    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }
    assertFacilityAccess(currentUser, facility);

    const where = this.buildDocumentWhere(
      { facilityId, facility: { deletedAt: null } },
      query,
    );
    return this.executePaginatedQuery(where, query.page ?? 1, query.limit ?? 20);
  }

  async findAll(currentUser: AuthenticatedUser, query: QueryDocumentsDto) {
    const facilityScope = buildFacilityScopeWhere(currentUser);
    const baseWhere: Prisma.DocumentWhereInput = {
      ...(query.facilityId ? { facilityId: query.facilityId } : {}),
      facility: {
        ...facilityScope,
        deletedAt: null,
      },
    };
    const where = this.buildDocumentWhere(baseWhere, query);
    return this.executePaginatedQuery(where, query.page ?? 1, query.limit ?? 20);
  }

  async findOne(currentUser: AuthenticatedUser, id: string) {
    const doc = await this.findDocumentWithAccessOrThrow(currentUser, id);
    return mapDocument(this.storageService, doc);
  }

  async getDownloadUrl(
    currentUser: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ) {
    const doc = await this.findDocumentWithAccessOrThrow(currentUser, id);
    const presignedUrl = await this.storageService.getPresignedUrl(
      doc.fileUrl,
      DOCUMENT_URL_TTL_SECONDS,
    );

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'DOWNLOAD_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: doc.id,
      afterData: {
        facilityId: doc.facilityId,
        docType: doc.docType,
        title: doc.title,
        version: doc.version,
      },
      ipAddress,
    });

    return {
      id: doc.id,
      facilityId: doc.facilityId,
      docType: doc.docType,
      title: doc.title,
      docNumber: doc.docNumber,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      version: doc.version,
      downloadUrl: presignedUrl,
      presignedUrl,
      expiresInSeconds: DOCUMENT_URL_TTL_SECONDS,
    };
  }

  async remove(
    currentUser: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ) {
    const doc = await this.findDocumentWithAccessOrThrow(currentUser, id);

    await this.prisma.document.delete({ where: { id } });

    await this.storageService.deleteFile(doc.fileUrl).catch((error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Không xóa được tệp trên storage (${doc.fileUrl}): ${msg}`);
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'DELETE_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: id,
      beforeData: {
        facilityId: doc.facilityId,
        docType: doc.docType,
        title: doc.title,
        docNumber: doc.docNumber,
        version: doc.version,
      },
      ipAddress,
    });

    return {
      message: 'Đã xóa hồ sơ điện tử thành công',
      id,
      facilityId: doc.facilityId,
    };
  }

  private async findDocumentWithAccessOrThrow(
    currentUser: AuthenticatedUser,
    id: string,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        facility: {
          select: DOCUMENT_FACILITY_SELECT,
        },
      },
    });

    if (!doc || doc.facility.deletedAt !== null) {
      throw new NotFoundException('Không tìm thấy hồ sơ điện tử');
    }

    assertFacilityAccess(currentUser, doc.facility);
    return doc;
  }

  private buildDocumentWhere(
    baseWhere: Prisma.DocumentWhereInput,
    query: QueryFacilityDocumentsDto,
  ): Prisma.DocumentWhereInput {
    const conditions: Prisma.DocumentWhereInput[] = [baseWhere];

    if (query.docType) {
      conditions.push({ docType: query.docType });
    }

    if (query.search?.trim()) {
      const s = query.search.trim();
      conditions.push({
        OR: [
          { title: { contains: s, mode: 'insensitive' } },
          { docNumber: { contains: s, mode: 'insensitive' } },
          { issuingAuthority: { contains: s, mode: 'insensitive' } },
        ],
      });
    }

    const now = new Date();
    const soonThreshold = new Date(
      now.getTime() + DOCUMENT_EXPIRING_SOON_DAYS * MS_PER_DAY,
    );

    if (query.expiryStatus === 'NO_EXPIRY') {
      conditions.push({ expiresAt: null });
    } else if (query.expiryStatus === 'EXPIRED') {
      conditions.push({ expiresAt: { lt: now } });
    } else if (query.expiryStatus === 'EXPIRING_SOON') {
      conditions.push({ expiresAt: { gte: now, lte: soonThreshold } });
    } else if (query.expiryStatus === 'VALID') {
      conditions.push({ expiresAt: { gt: soonThreshold } });
    }

    if (query.expiringWithinDays !== undefined) {
      const horizon = new Date(now.getTime() + query.expiringWithinDays * MS_PER_DAY);
      if (query.includeExpired === false) {
        conditions.push({ expiresAt: { gte: now, lte: horizon } });
      } else {
        conditions.push({ expiresAt: { not: null, lte: horizon } });
      }
    }

    return conditions.length === 1 ? conditions[0] : { AND: conditions };
  }

  private async executePaginatedQuery(
    where: Prisma.DocumentWhereInput,
    page: number,
    limit: number,
  ) {
    const skip = (page - 1) * limit;
    const now = new Date();

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
        include: {
          facility: {
            select: {
              id: true,
              code: true,
              name: true,
              district: true,
            },
          },
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    const data = await Promise.all(
      rows.map((doc) => mapDocument(this.storageService, doc, now)),
    );

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
