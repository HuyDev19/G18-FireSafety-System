import {
  Body,
  Controller,
  Delete,
  Get,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  Res,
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
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateFacilityDto } from './dto/create-facility.dto';
import { ImportExcelQueryDto } from './dto/import-excel.dto';
import { OverrideRiskDto } from './dto/override-risk.dto';
import { QueryFacilitiesDto } from './dto/query-facilities.dto';
import { UpdateFacilityDto } from './dto/update-facility.dto';
import {
  FacilitiesExcelService,
  MAX_EXCEL_FILE_SIZE_BYTES,
} from './facilities-excel.service';
import { FacilitiesService } from './facilities.service';
import { RiskService } from './risk.service';

@ApiTags('Facilities & Risk Engine (FR-02, FR-03)')
@ApiBearerAuth('BearerAuth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('facilities')
export class FacilitiesController {
  constructor(
    private readonly facilitiesService: FacilitiesService,
    private readonly facilitiesExcelService: FacilitiesExcelService,
    private readonly riskService: RiskService,
  ) {}

  @Get('types')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Danh sách loại hình cơ sở PCCC (FacilityType)' })
  async findTypes() {
    return this.facilitiesService.findTypes();
  }

  @Get('map-markers')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Lấy danh sách marker tối thiểu cho Bản đồ số PCCC (FR-09)' })
  async getMapMarkers(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryFacilitiesDto,
  ) {
    return this.facilitiesService.getMapMarkers(currentUser, query);
  }

  @Get('import-template')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({
    summary: 'Tải file Excel mẫu (.xlsx) phục vụ nhập cơ sở PCCC hàng loạt (FR-13)',
  })
  @ApiResponse({ status: 200, description: 'Trả về tệp .xlsx mẫu kèm danh mục loại hình' })
  async downloadImportTemplate(@Res() res: Response) {
    const buffer = await this.facilitiesExcelService.generateImportTemplate();
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="mau-nhap-co-so-pccc.xlsx"',
      'Content-Length': buffer.length,
    });
    res.send(buffer);
  }

  @Post('import-excel')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_EXCEL_FILE_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Tệp Excel (.xlsx, tối đa 5MB)',
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Upload & nhập hàng loạt cơ sở PCCC từ Excel (hỗ trợ ?dryRun=true để xem trước)',
  })
  @ApiResponse({ status: 201, description: 'Kiểm tra hoặc nhập danh sách cơ sở thành công' })
  async importExcel(
    @CurrentUser() currentUser: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Query() query: ImportExcelQueryDto,
    @Ip() ipAddress: string,
  ) {
    return this.facilitiesExcelService.importFromExcel(currentUser, file, {
      dryRun: query.dryRun,
      ipAddress,
    });
  }

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Danh sách cơ sở phân trang & lọc đa tiêu chí (áp dụng phạm vi vai trò)' })
  async findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryFacilitiesDto,
  ) {
    return this.facilitiesService.findAll(currentUser, query);
  }

  @Post()
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Tạo mới cơ sở PCCC và tự động chấm điểm rủi ro FR-03' })
  @ApiResponse({ status: 201, description: 'Tạo cơ sở thành công' })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateFacilityDto,
    @Ip() ipAddress: string,
  ) {
    return this.facilitiesService.create(currentUser, dto, ipAddress);
  }

  @Get(':facilityId/risk-history')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Lấy lịch sử biến động điểm rủi ro phục vụ vẽ biểu đồ Trend Chart' })
  @ApiResponse({ status: 200, description: 'Lấy dữ liệu lịch sử rủi ro thành công' })
  async getRiskHistory(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('facilityId') facilityId: string,
  ) {
    return this.riskService.getRiskScoreHistories(facilityId, currentUser);
  }

  @Post(':id/override-risk')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER)
  @ApiOperation({ summary: 'Ghi đè điểm / mức độ rủi ro thủ công kèm lý do & AuditLog' })
  async overrideRisk(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: OverrideRiskDto,
    @Ip() ipAddress: string,
  ) {
    return this.facilitiesService.overrideRisk(currentUser, id, dto, ipAddress);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Xem chi tiết hồ sơ cơ sở PCCC (kiểm soát phạm vi chống IDOR)' })
  async findById(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.facilitiesService.findById(currentUser, id);
  }

  @Patch(':id')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Cập nhật cơ sở PCCC và tính lại điểm rủi ro FR-03 khi thay đổi quy mô/loại hình' })
  async update(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateFacilityDto,
    @Ip() ipAddress: string,
  ) {
    return this.facilitiesService.update(currentUser, id, dto, ipAddress);
  }

  @Delete(':id')
  @Roles(RoleCode.ADMIN)
  @ApiOperation({ summary: 'Xóa mềm cơ sở PCCC (deletedAt)' })
  async remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id') id: string,
    @Ip() ipAddress: string,
  ) {
    return this.facilitiesService.remove(currentUser, id, ipAddress);
  }
}
