import {
  Body,
  Controller,
  Delete,
  Get,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateEquipmentDto, CreateFacilityEquipmentDto } from './dto/create-equipment.dto';
import { QueryEquipmentsDto, QueryFacilityEquipmentsDto } from './dto/query-equipments.dto';
import { UpdateEquipmentDto } from './dto/update-equipment.dto';
import { EquipmentsService } from './equipments.service';

@ApiTags('Equipments & Compliance (FR-04)')
@ApiBearerAuth('BearerAuth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('facilities/:facilityId/equipments')
export class FacilityEquipmentsController {
  constructor(private readonly equipmentsService: EquipmentsService) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Danh sách thiết bị PCCC theo cơ sở',
    description:
      'Tự động đánh dấu EXPIRING_SOON (<= 30 ngày) và EXPIRED. Hỗ trợ lọc ?expiringWithinDays=30 và kiểm soát phạm vi chống IDOR.',
  })
  @ApiResponse({ status: 200, description: 'Lấy danh sách thiết bị theo cơ sở thành công' })
  async findByFacility(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('facilityId', new ParseUUIDPipe()) facilityId: string,
    @Query() query: QueryFacilityEquipmentsDto,
  ) {
    return this.equipmentsService.findByFacility(currentUser, facilityId, query);
  }

  @Get('compliance')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Đối chiếu danh mục thiết bị bắt buộc theo loại hình cơ sở (FR-04)',
    description:
      'So sánh số lượng thiết bị còn hạn và đang hoạt động tốt với định mức requiredEquipments của FacilityType.',
  })
  @ApiResponse({ status: 200, description: 'Đối chiếu thiết bị bắt buộc thành công' })
  async getCompliance(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('facilityId', new ParseUUIDPipe()) facilityId: string,
  ) {
    return this.equipmentsService.getComplianceByFacility(currentUser, facilityId);
  }

  @Post()
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Thêm mới thiết bị PCCC cho cơ sở và cập nhật điểm rủi ro FR-03' })
  @ApiResponse({ status: 201, description: 'Thêm thiết bị PCCC thành công' })
  async createForFacility(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('facilityId', new ParseUUIDPipe()) facilityId: string,
    @Body() dto: CreateFacilityEquipmentDto,
    @Ip() ipAddress: string,
  ) {
    return this.equipmentsService.create(
      currentUser,
      { ...dto, facilityId },
      ipAddress,
    );
  }
}

@ApiTags('Equipments & Compliance (FR-04)')
@ApiBearerAuth('BearerAuth')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('equipments')
export class EquipmentsController {
  constructor(private readonly equipmentsService: EquipmentsService) {}

  @Get()
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({
    summary: 'Danh sách thiết bị PCCC toàn hệ thống (theo phạm vi vai trò)',
    description: 'Hỗ trợ lọc ?expiringWithinDays=30, expiryStatus, categoryCode, condition, district.',
  })
  @ApiResponse({ status: 200, description: 'Lấy danh sách thiết bị PCCC thành công' })
  async findAll(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() query: QueryEquipmentsDto,
  ) {
    return this.equipmentsService.findAll(currentUser, query);
  }

  @Get(':id')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER)
  @ApiOperation({ summary: 'Xem chi tiết thiết bị PCCC (chống IDOR)' })
  @ApiResponse({ status: 200, description: 'Lấy chi tiết thiết bị PCCC thành công' })
  async findById(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.equipmentsService.findById(currentUser, id);
  }

  @Post()
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Thêm mới thiết bị PCCC và tự động cập nhật điểm rủi ro FR-03' })
  @ApiResponse({ status: 201, description: 'Thêm thiết bị PCCC thành công' })
  async create(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreateEquipmentDto,
    @Ip() ipAddress: string,
  ) {
    return this.equipmentsService.create(currentUser, dto, ipAddress);
  }

  @Patch(':id')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Cập nhật thiết bị PCCC và đồng bộ điểm rủi ro FR-03' })
  @ApiResponse({ status: 200, description: 'Cập nhật thiết bị PCCC thành công' })
  async update(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEquipmentDto,
    @Ip() ipAddress: string,
  ) {
    return this.equipmentsService.update(currentUser, id, dto, ipAddress);
  }

  @Delete(':id')
  @Roles(RoleCode.ADMIN, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Xóa thiết bị PCCC và đồng bộ điểm rủi ro FR-03' })
  @ApiResponse({ status: 200, description: 'Xóa thiết bị PCCC thành công' })
  async remove(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Ip() ipAddress: string,
  ) {
    return this.equipmentsService.remove(currentUser, id, ipAddress);
  }
}
