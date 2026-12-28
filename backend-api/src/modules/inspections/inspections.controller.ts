import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { QueryInspectionsDto } from './dto/query-inspections.dto';
import { SaveInspectionDraftDto } from './dto/save-inspection-draft.dto';
import { ApproveInspectionDto } from './dto/approve-inspection.dto';
import { InspectionsService } from './inspections.service';
import { InspectionsListService } from './inspections-list.service';
import { InspectionDraftService } from './inspection-draft.service';
import { InspectionSubmitService } from './inspection-submit.service';
import { InspectionApprovalService } from './inspection-approval.service';

const VIEW_INSPECTION_DESCRIPTION =
  'ADMIN: tất cả; LEADER: trong địa bàn; INSPECTOR: biên bản của mình, ' +
  'hoặc biên bản SUBMITTED/APPROVED của đồng nghiệp tại cơ sở trong phạm vi ' +
  '(địa bàn hoặc được phân công); OWNER: chỉ biên bản APPROVED của cơ sở mình.';

@ApiTags('Inspections (FR-06)')
@ApiBearerAuth('BearerAuth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('inspections')
export class InspectionsController {
  constructor(
    private readonly inspectionsService: InspectionsService,
    private readonly listService: InspectionsListService,
    private readonly draftService: InspectionDraftService,
    private readonly submitService: InspectionSubmitService,
    private readonly approvalService: InspectionApprovalService,
  ) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Danh sách biên bản kiểm tra theo cơ sở',
    description:
      'ADMIN: toàn quyền; LEADER: cơ sở trong địa bàn; INSPECTOR: cơ sở trong địa bàn hoặc ' +
      'được phân công, thấy biên bản của mình và biên bản SUBMITTED/APPROVED của đồng nghiệp ' +
      '(ẩn bản nháp DRAFT của người khác); OWNER: chỉ cơ sở của mình và chỉ biên bản APPROVED.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lấy danh sách biên bản kiểm tra thành công',
  })
  async findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryInspectionsDto,
  ) {
    return this.listService.findByFacility(currentUser, query);
  }

  @Get('criteria')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Danh sách tiêu chí kiểm tra đang hoạt động' })
  @ApiResponse({ status: 200, description: 'Lấy danh sách tiêu chí thành công' })
  async getCriteria() {
    return this.inspectionsService.getCriteria();
  }

  @Get('by-schedule/:scheduleId')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Xem biên bản theo ID lịch kiểm tra',
    description: VIEW_INSPECTION_DESCRIPTION,
  })
  @ApiResponse({ status: 200, description: 'Lấy biên bản theo lịch thành công' })
  async getBySchedule(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
  ) {
    return this.inspectionsService.getInspectionBySchedule(currentUser, scheduleId);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Xem chi tiết biên bản kiểm tra',
    description: VIEW_INSPECTION_DESCRIPTION,
  })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết biên bản thành công' })
  async getOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.inspectionsService.getInspection(currentUser, id);
  }

  @Patch(':scheduleId/draft')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Lưu nháp biên bản kiểm tra PC03' })
  @ApiResponse({ status: 200, description: 'Lưu nháp biên bản thành công' })
  async saveDraft(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
    @Body() dto: SaveInspectionDraftDto,
    @Ip() ipAddress: string,
  ) {
    return this.draftService.saveDraft(currentUser, scheduleId, dto, ipAddress);
  }

  @Post(':scheduleId/submit')
  @HttpCode(200)
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Nộp biên bản kiểm tra để chờ duyệt' })
  @ApiResponse({ status: 200, description: 'Nộp biên bản thành công' })
  async submit(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
    @Ip() ipAddress: string,
  ) {
    return this.submitService.submit(currentUser, scheduleId, ipAddress);
  }

  @Patch(':id/approve')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER)
  @ApiOperation({ summary: 'Phê duyệt / từ chối biên bản kiểm tra' })
  @ApiResponse({ status: 200, description: 'Phê duyệt biên bản thành công' })
  async approve(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveInspectionDto,
    @Ip() ipAddress: string,
  ) {
    return this.approvalService.approve(currentUser, id, dto, ipAddress);
  }
}
