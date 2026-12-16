import { RoleCode } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  DocumentsController,
  FacilityDocumentsController,
} from './documents.controller';

describe('DocumentsController RBAC metadata', () => {
  it('restricts upload and delete strictly to ADMIN and INSPECTOR', () => {
    const uploadRoles = Reflect.getMetadata(
      ROLES_KEY,
      DocumentsController.prototype.upload,
    ) as RoleCode[];
    const deleteRoles = Reflect.getMetadata(
      ROLES_KEY,
      DocumentsController.prototype.remove,
    ) as RoleCode[];

    expect(uploadRoles).toEqual([RoleCode.ADMIN, RoleCode.INSPECTOR]);
    expect(deleteRoles).toEqual([RoleCode.ADMIN, RoleCode.INSPECTOR]);
  });

  it('allows ADMIN, LEADER, INSPECTOR, and OWNER to list/view/download within scope', () => {
    const expected = [
      RoleCode.ADMIN,
      RoleCode.LEADER,
      RoleCode.INSPECTOR,
      RoleCode.OWNER,
    ];

    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        FacilityDocumentsController.prototype.findByFacility,
      ),
    ).toEqual(expected);
    expect(
      Reflect.getMetadata(ROLES_KEY, DocumentsController.prototype.findAll),
    ).toEqual(expected);
    expect(
      Reflect.getMetadata(ROLES_KEY, DocumentsController.prototype.download),
    ).toEqual(expected);
    expect(
      Reflect.getMetadata(ROLES_KEY, DocumentsController.prototype.findOne),
    ).toEqual(expected);
  });
});
