import {
  Body,
  Controller,
  Get,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { QuerySchedulesDto } from './dto/query-schedules.dto';
import { UpdateScheduleStatusDto } from './dto/update-schedule-status.dto';
import { SchedulesService } from './schedules.service';

@ApiTags('Schedules (FR-05)')
@ApiBearerAuth('BearerAuth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Post()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER)
  @ApiOperation({
    summary: 'Tạo và phân công lịch kiểm tra PCCC',
    description:
      'Chỉ ADMIN và LEADER được tạo. Lịch PERIODIC phải báo trước tối thiểu 3 ngày làm việc và trả kèm gợi ý chu kỳ kiểm tra tiếp theo.',
  })
  @ApiResponse({ status: 201, description: 'Tạo lịch kiểm tra thành công' })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateScheduleDto,
    @Ip() ipAddress: string,
  ) {
    return this.schedulesService.create(currentUser, dto, ipAddress);
  }

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({
    summary: 'Lấy danh sách lịch kiểm tra PCCC',
    description:
      'Hỗ trợ lọc theo khoảng thời gian, trạng thái, cơ sở, cán bộ và tự động đồng bộ lịch quá hạn (OVERDUE). INSPECTOR chỉ xem lịch của mình.',
  })
  @ApiResponse({ status: 200, description: 'Lấy danh sách lịch kiểm tra thành công' })
  async findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QuerySchedulesDto,
  ) {
    return this.schedulesService.findAll(currentUser, query);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({
    summary: 'Xem chi tiết lịch kiểm tra PCCC',
    description: 'INSPECTOR chỉ được xem lịch kiểm tra phân công cho chính mình.',
  })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết lịch kiểm tra thành công' })
  async findOne(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.schedulesService.findOne(currentUser, id);
  }

  @Patch(':id/status')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({
    summary: 'Cập nhật trạng thái lịch kiểm tra PCCC',
    description:
      'Không cho phép đặt trực tiếp COMPLETED qua endpoint này. INSPECTOR chỉ được chuyển lịch của mình từ PLANNED sang IN_PROGRESS.',
  })
  @ApiResponse({ status: 200, description: 'Cập nhật trạng thái lịch kiểm tra thành công' })
  async updateStatus(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateScheduleStatusDto,
    @Ip() ipAddress: string,
  ) {
    return this.schedulesService.updateStatus(currentUser, id, dto, ipAddress);
  }
}
