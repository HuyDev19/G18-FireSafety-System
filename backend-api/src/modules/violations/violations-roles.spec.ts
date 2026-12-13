import { Reflector } from '@nestjs/core';
import { RoleCode } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { IncidentsController } from './incidents.controller';
import { ViolationsController } from './violations.controller';

describe('ViolationsController & IncidentsController @Roles metadata', () => {
  const reflector = new Reflector();

  it('GET /violations và GET /violations/:id: ADMIN, LEADER, INSPECTOR, OWNER', () => {
    const expected = [RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER];
    expect(reflector.get<RoleCode[]>(ROLES_KEY, ViolationsController.prototype.findAll)).toEqual(
      expected,
    );
    expect(reflector.get<RoleCode[]>(ROLES_KEY, ViolationsController.prototype.findOne)).toEqual(
      expected,
    );
  });

  it('POST /violations/:id/evidences: ADMIN, INSPECTOR, OWNER (không có LEADER)', () => {
    const roles = reflector.get<RoleCode[]>(
      ROLES_KEY,
      ViolationsController.prototype.uploadEvidence,
    );
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.INSPECTOR, RoleCode.OWNER]);
    expect(roles).not.toContain(RoleCode.LEADER);
  });

  it('POST /violations/:id/verify-resolve: ADMIN, LEADER, INSPECTOR (không có OWNER)', () => {
    const roles = reflector.get<RoleCode[]>(
      ROLES_KEY,
      ViolationsController.prototype.verifyResolve,
    );
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR]);
    expect(roles).not.toContain(RoleCode.OWNER);
  });

  it('GET/POST /incidents: ADMIN, LEADER, INSPECTOR (không có OWNER)', () => {
    const expected = [RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR];
    const getRoles = reflector.get<RoleCode[]>(ROLES_KEY, IncidentsController.prototype.findAll);
    const postRoles = reflector.get<RoleCode[]>(ROLES_KEY, IncidentsController.prototype.create);
    expect(getRoles).toEqual(expected);
    expect(postRoles).toEqual(expected);
    expect(getRoles).not.toContain(RoleCode.OWNER);
    expect(postRoles).not.toContain(RoleCode.OWNER);
  });
});
