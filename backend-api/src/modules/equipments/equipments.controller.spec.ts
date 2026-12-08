import { BadRequestException, ExecutionContext, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleCode } from '@prisma/client';
import { of } from 'rxjs';
import { lastValueFrom } from 'rxjs';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { CreateEquipmentDto } from './dto/create-equipment.dto';
import { QueryEquipmentsDto } from './dto/query-equipments.dto';
import { UpdateEquipmentDto } from './dto/update-equipment.dto';
import { EquipmentsController, FacilityEquipmentsController } from './equipments.controller';
import { EquipmentsService } from './equipments.service';

describe('Equipments Controller, ValidationPipe & RolesGuard (FR-04)', () => {
  let facilityEquipmentsController: FacilityEquipmentsController;
  let equipmentsController: EquipmentsController;
  let rolesGuard: RolesGuard;
  let reflector: Reflector;
  const validationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  const facilityId = '11111111-1111-4111-8111-111111111111';
  const equipmentId = '22222222-2222-4222-8222-222222222222';

  const inspectorUser: AuthenticatedUser = {
    id: 'inspector-1',
    email: 'canbo@pccc.gov.vn',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    fullName: 'Cán bộ Q1',
  };

  const mockEquipmentsService = {
    findAll: jest.fn().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    findByFacility: jest.fn().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    getComplianceByFacility: jest.fn().mockResolvedValue({ isCompliant: true, overallStatus: 'COMPLIANT' }),
    findById: jest.fn().mockResolvedValue({ id: equipmentId }),
    create: jest.fn().mockResolvedValue({ id: equipmentId }),
    update: jest.fn().mockResolvedValue({ id: equipmentId }),
    remove: jest.fn().mockResolvedValue({ id: equipmentId, message: 'Đã xóa' }),
  };

  beforeEach(async () => {
    reflector = new Reflector();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FacilityEquipmentsController, EquipmentsController],
      providers: [
        { provide: Reflector, useValue: reflector },
        RolesGuard,
        { provide: EquipmentsService, useValue: mockEquipmentsService },
      ],
    }).compile();

    facilityEquipmentsController = module.get(FacilityEquipmentsController);
    equipmentsController = module.get(EquipmentsController);
    rolesGuard = module.get(RolesGuard);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('ValidationPipe behavior (matching main.ts)', () => {
    it('should transform query params (?expiringWithinDays=30&includeExpired=false&expiredOnly=true) cleanly', async () => {
      const transformed = (await validationPipe.transform(
        { expiringWithinDays: '30', includeExpired: 'false', expiredOnly: 'true' },
        { type: 'query', metatype: QueryEquipmentsDto },
      )) as QueryEquipmentsDto;

      expect(transformed.expiringWithinDays).toBe(30);
      expect(transformed.includeExpired).toBe(false);
      expect(transformed.expiredOnly).toBe(true);
    });

    it('should NOT inject quantity or condition defaults on partial UpdateEquipmentDto', async () => {
      const transformed = (await validationPipe.transform(
        { locationNote: 'Tầng 2' },
        { type: 'body', metatype: UpdateEquipmentDto },
      )) as UpdateEquipmentDto;

      expect(transformed).toEqual({ locationNote: 'Tầng 2' });
      expect(transformed.quantity).toBeUndefined();
      expect(transformed.condition).toBeUndefined();
    });

    it('should reject blank whitespace fields on CreateEquipmentDto', async () => {
      await expect(
        validationPipe.transform(
          {
            facilityId,
            categoryCode: '   ',
            name: 'Bình bột',
            locationNote: 'Tầng 1',
            expiresAt: '2027-01-01T00:00:00.000Z',
          },
          { type: 'body', metatype: CreateEquipmentDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('RolesGuard RBAC matrix', () => {
    const createMockCtx = (
      controllerClass: Function,
      handler: Function,
      role: RoleCode,
    ): ExecutionContext =>
      ({
        getClass: () => controllerClass,
        getHandler: () => handler,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'u1', role } }),
        }),
      }) as unknown as ExecutionContext;

    it('should allow ADMIN, LEADER, INSPECTOR, OWNER to read facility equipments & compliance', () => {
      for (const role of [RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER]) {
        expect(
          rolesGuard.canActivate(
            createMockCtx(
              FacilityEquipmentsController,
              FacilityEquipmentsController.prototype.findByFacility,
              role,
            ),
          ),
        ).toBe(true);
        expect(
          rolesGuard.canActivate(
            createMockCtx(
              FacilityEquipmentsController,
              FacilityEquipmentsController.prototype.getCompliance,
              role,
            ),
          ),
        ).toBe(true);
      }
    });

    it('should allow only ADMIN & INSPECTOR and forbid LEADER & OWNER on write endpoints', () => {
      const writeTargets: Array<[Function, Function]> = [
        [FacilityEquipmentsController, FacilityEquipmentsController.prototype.createForFacility],
        [EquipmentsController, EquipmentsController.prototype.create],
        [EquipmentsController, EquipmentsController.prototype.update],
        [EquipmentsController, EquipmentsController.prototype.remove],
      ];

      for (const [ctrl, handler] of writeTargets) {
        expect(rolesGuard.canActivate(createMockCtx(ctrl, handler, RoleCode.ADMIN))).toBe(true);
        expect(rolesGuard.canActivate(createMockCtx(ctrl, handler, RoleCode.INSPECTOR))).toBe(true);
        expect(() =>
          rolesGuard.canActivate(createMockCtx(ctrl, handler, RoleCode.LEADER)),
        ).toThrow();
        expect(() =>
          rolesGuard.canActivate(createMockCtx(ctrl, handler, RoleCode.OWNER)),
        ).toThrow();
      }
    });
  });

  describe('Controller delegation & TransformInterceptor envelope', () => {
    it('should delegate nested facility equipment routes and wrap standard envelope', async () => {
      const interceptor = new TransformInterceptor();
      const raw = await facilityEquipmentsController.findByFacility(inspectorUser, facilityId, {
        expiringWithinDays: 30,
      });

      const enveloped = await lastValueFrom(
        interceptor.intercept({} as ExecutionContext, { handle: () => of(raw) }),
      );

      expect(mockEquipmentsService.findByFacility).toHaveBeenCalledWith(
        inspectorUser,
        facilityId,
        { expiringWithinDays: 30 },
      );
      expect(enveloped).toEqual({
        success: true,
        message: 'Thao tác thành công',
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });

      await facilityEquipmentsController.createForFacility(
        inspectorUser,
        facilityId,
        {
          categoryCode: 'EXTINGUISHER',
          name: 'Bình MFZ4',
          locationNote: 'Tầng 1',
          expiresAt: '2027-01-01T00:00:00.000Z',
        },
        '127.0.0.1',
      );
      expect(mockEquipmentsService.create).toHaveBeenCalledWith(
        inspectorUser,
        expect.objectContaining({ facilityId, categoryCode: 'EXTINGUISHER' }),
        '127.0.0.1',
      );
    });
  });
});
