import {
  Body,
  Controller,
  Get,
  Ip,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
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
import { CreateIncidentDto } from './dto/create-incident.dto';
import { QueryIncidentsDto } from './dto/query-incidents.dto';
import { IncidentsService } from './incidents.service';

@ApiTags('Incidents (FR-07)')
@ApiBearerAuth('BearerAuth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Danh sách sự cố cháy nổ theo phạm vi địa bàn' })
  @ApiResponse({ status: 200, description: 'Lấy danh sách sự cố thành công' })
  @ApiResponse({ status: 400, description: 'Tham số không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không đủ quyền' })
  findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryIncidentsDto,
  ) {
    return this.incidentsService.findAll(currentUser, query);
  }

  @Post()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({
    summary: 'Ghi nhận sự cố mới (chỉ FIRE kích hoạt tính lại rủi ro)',
  })
  @ApiResponse({ status: 201, description: 'Ghi nhận sự cố thành công' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Cơ sở ngoài địa bàn phụ trách' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy cơ sở' })
  create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateIncidentDto,
    @Ip() ipAddress: string,
  ) {
    return this.incidentsService.create(currentUser, dto, ipAddress);
  }
}
