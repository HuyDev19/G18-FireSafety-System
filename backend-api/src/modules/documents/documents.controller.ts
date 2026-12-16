import {
  Body,
  Controller,
  Delete,
  Get,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { DOCUMENT_MAX_BYTES } from './document-rules';
import { DocumentsService } from './documents.service';
import {
  QueryDocumentsDto,
  QueryFacilityDocumentsDto,
} from './dto/query-documents.dto';
import { UploadDocumentDto } from './dto/upload-document.dto';

@ApiTags('Electronic Documents (FR-08)')
@ApiBearerAuth('BearerAuth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('facilities/:facilityId/documents')
export class FacilityDocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Danh sách hồ sơ điện tử theo cơ sở (FR-08)',
    description:
      'Trả về danh sách hồ sơ kèm Presigned URL (hiệu lực 5 phút) và trạng thái hết hạn. Kiểm soát phạm vi chống IDOR.',
  })
  @ApiResponse({ status: 200, description: 'Lấy danh sách hồ sơ theo cơ sở thành công' })
  @ApiResponse({ status: 403, description: 'Không có quyền truy cập cơ sở này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy cơ sở' })
  findByFacility(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('facilityId', new ParseUUIDPipe()) facilityId: string,
    @Query() query: QueryFacilityDocumentsDto,
  ) {
    return this.documentsService.findByFacility(currentUser, facilityId, query);
  }
}

@ApiTags('Electronic Documents (FR-08)')
@ApiBearerAuth('BearerAuth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: DOCUMENT_MAX_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadDocumentDto })
  @ApiOperation({
    summary: 'Upload hồ sơ điện tử pháp lý PCCC (PDF/JPG/PNG <= 10MB)',
    description:
      'Kiểm tra magic bytes, lưu vào MinIO/local storage bucket pccc-documents (PRIVATE), tự động tăng version nếu cùng loại & số hiệu, ghi AuditLog.',
  })
  @ApiResponse({ status: 201, description: 'Tải lên hồ sơ điện tử thành công' })
  @ApiResponse({ status: 400, description: 'Tệp hoặc thông tin hồ sơ không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Không có quyền thao tác với cơ sở này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy cơ sở' })
  upload(
    @CurrentUser() currentUser: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadDocumentDto,
    @Ip() ipAddress: string,
  ) {
    return this.documentsService.upload(currentUser, file, dto, ipAddress);
  }

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Danh sách hồ sơ điện tử toàn hệ thống (theo phạm vi vai trò)',
    description: 'Hỗ trợ lọc theo facilityId, docType, expiryStatus, expiringWithinDays.',
  })
  @ApiResponse({ status: 200, description: 'Lấy danh sách hồ sơ thành công' })
  findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryDocumentsDto,
  ) {
    return this.documentsService.findAll(currentUser, query);
  }

  @Get(':id/download')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Cấp Presigned URL tải xuống hồ sơ điện tử (hiệu lực 5 phút & ghi AuditLog)',
  })
  @ApiResponse({ status: 200, description: 'Cấp liên kết tải xuống thành công' })
  @ApiResponse({ status: 403, description: 'Không có quyền truy cập hồ sơ này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy hồ sơ' })
  download(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ipAddress: string,
  ) {
    return this.documentsService.getDownloadUrl(currentUser, id, ipAddress);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Xem chi tiết hồ sơ điện tử (kèm Presigned URL 5 phút)' })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết hồ sơ thành công' })
  @ApiResponse({ status: 403, description: 'Không có quyền truy cập hồ sơ này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy hồ sơ' })
  findOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.documentsService.findOne(currentUser, id);
  }

  @Delete(':id')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Xóa hồ sơ điện tử (kiểm soát phạm vi & ghi AuditLog)' })
  @ApiResponse({ status: 200, description: 'Xóa hồ sơ thành công' })
  @ApiResponse({ status: 403, description: 'Không có quyền xóa hồ sơ này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy hồ sơ' })
  remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ipAddress: string,
  ) {
    return this.documentsService.remove(currentUser, id, ipAddress);
  }
}
