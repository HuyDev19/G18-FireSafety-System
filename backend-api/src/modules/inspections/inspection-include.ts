export const INSPECTION_INCLUDE = {
  facility: {
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      district: true,
      riskScore: true,
      riskLevel: true,
      facilityTypeId: true,
      ownerUserId: true,
    },
  },
  schedule: {
    select: {
      id: true,
      plannedDate: true,
      status: true,
      inspectionType: true,
    },
  },
  inspector: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
  items: {
    include: {
      criteria: {
        select: {
          id: true,
          groupName: true,
          content: true,
          weight: true,
          isMandatory: true,
        },
      },
    },
  },
  violations: {
    select: {
      id: true,
      description: true,
      severity: true,
      legalBasis: true,
      deadline: true,
      status: true,
      evidenceImageUrls: true,
    },
  },
} as const;
