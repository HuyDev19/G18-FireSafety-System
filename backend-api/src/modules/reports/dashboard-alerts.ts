import type { Prisma } from '@prisma/client';

export async function expiringEquipmentGroups(
  db: Prisma.TransactionClient, facility: Prisma.FacilityWhereInput, now: Date, expiryLimit: Date,
) {
  const expiresAt = { gte: now, lte: expiryLimit };
  const groups = await db.equipment.groupBy({
    by: ['facilityId'], where: { facility, expiresAt }, _min: { expiresAt: true }, _count: { _all: true },
    orderBy: [{ _min: { expiresAt: 'asc' } }, { facilityId: 'asc' }], take: 5,
  });
  if (!groups.length) return [];
  const sites = await db.facility.findMany({
    where: { ...facility, id: { in: groups.map(group => group.facilityId) } },
    select: { id: true, name: true, district: true, equipments: {
      where: { expiresAt }, orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }], take: 3, select: { name: true },
    } },
  });
  const byId = new Map(sites.map(site => [site.id, site]));
  return groups.map(group => {
    const site = byId.get(group.facilityId);
    return {
      facilityId: site.id, facilityName: site.name, district: site.district,
      equipmentCount: group._count._all, earliestExpiresAt: group._min.expiresAt.toISOString(),
      sampleNames: site.equipments.map(item => item.name),
    };
  });
}
