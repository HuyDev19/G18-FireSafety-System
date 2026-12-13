import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { QueryViolationsDto } from './dto/query-violations.dto';
import { UploadEvidenceDto } from './dto/upload-evidence.dto';
import { VerifyResolveDto } from './dto/verify-resolve.dto';
import { ViolationEvidenceService } from './violation-evidence.service';
import { EVIDENCE_MAX_BYTES } from './violation-rules';
import { ViolationResolveService } from './violation-resolve.service';
import { ViolationsService } from './violations.service';

@ApiTags('Violations (FR-07)')
@ApiBearerAuth('BearerAuth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('violations')
export class ViolationsController {
  constructor(
    private readonly violationsService: ViolationsService,
    private readonly evidenceService: ViolationEvidenceService,
    private readonly resolveService: ViolationResolveService,
  ) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Danh sách vi phạm (lọc, phân trang, theo phạm vi vai trò)' })
  @ApiResponse({ status: 200, description: 'Lấy danh sách vi phạm thành công' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không đủ quyền' })
  findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryViolationsDto,
  ) {
    return this.violationsService.findAll(currentUser, query);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Chi tiết vi phạm kèm ảnh minh chứng (Presigned URL 5 phút)' })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết vi phạm thành công' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Vi phạm ngoài phạm vi truy cập' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vi phạm' })
  findOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.violationsService.findOne(currentUser, id);
  }

  @Post(':id/evidences')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR, RoleCode.OWNER)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: EVIDENCE_MAX_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadEvidenceDto })
  @ApiOperation({ summary: 'Nộp ảnh minh chứng khắc phục (JPG/PNG, tối đa 10MB)' })
  @ApiResponse({ status: 201, description: 'Nộp ảnh minh chứng thành công' })
  @ApiResponse({ status: 400, description: 'Tệp không hợp lệ/vi phạm đã khắc phục' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không có quyền với vi phạm này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vi phạm' })
  uploadEvidence(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadEvidenceDto,
    @Ip() ipAddress: string,
  ) {
    return this.evidenceService.uploadEvidence(currentUser, id, file, dto, ipAddress);
  }

  @Post(':id/verify-resolve')
  @HttpCode(200)
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Nghiệm thu khắc phục vi phạm (APPROVED/REJECTED)' })
  @ApiResponse({ status: 200, description: 'Nghiệm thu thành công' })
  @ApiResponse({ status: 400, description: 'Thiếu reviewNote hoặc sai trạng thái' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không có quyền nghiệm thu' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy vi phạm' })
  verifyResolve(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VerifyResolveDto,
    @Ip() ipAddress: string,
  ) {
    return this.resolveService.verifyResolve(currentUser, id, dto, ipAddress);
  }
}
