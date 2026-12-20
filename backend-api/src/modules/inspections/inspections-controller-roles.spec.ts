import { Reflector } from '@nestjs/core';
import { RoleCode } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { InspectionsController } from './inspections.controller';

describe('InspectionsController @Roles metadata', () => {
  const reflector = new Reflector();

  it('PATCH /inspections/:id/approve: chỉ ADMIN và LEADER (cấm INSPECTOR, OWNER)', () => {
    const roles = reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.approve);
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER]);
    expect(roles).not.toContain(RoleCode.INSPECTOR);
    expect(roles).not.toContain(RoleCode.OWNER);
  });

  it('PATCH /inspections/:scheduleId/draft: chỉ ADMIN và INSPECTOR (cấm OWNER, LEADER)', () => {
    const roles = reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.saveDraft);
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.INSPECTOR]);
    expect(roles).not.toContain(RoleCode.OWNER);
    expect(roles).not.toContain(RoleCode.LEADER);
  });

  it('POST /inspections/:scheduleId/submit: chỉ ADMIN và INSPECTOR (cấm OWNER, LEADER)', () => {
    const roles = reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.submit);
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.INSPECTOR]);
    expect(roles).not.toContain(RoleCode.OWNER);
    expect(roles).not.toContain(RoleCode.LEADER);
  });

  it('GET /inspections/criteria: ADMIN, LEADER, INSPECTOR (không có OWNER)', () => {
    const roles = reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.getCriteria);
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR]);
    expect(roles).not.toContain(RoleCode.OWNER);
  });

  it('GET by-schedule và GET :id: ADMIN, LEADER, INSPECTOR, OWNER', () => {
    const expected = [RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER];
    expect(
      reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.getBySchedule),
    ).toEqual(expected);
    expect(reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.getOne)).toEqual(
      expected,
    );
  });
});
