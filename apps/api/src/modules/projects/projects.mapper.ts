import type { Pattern as PrismaPattern, Project as PrismaProject } from '@prisma/client';

import { bead3dSpecOf } from '@hobbygrid/color';
import type { Project } from '@hobbygrid/types';

type ProjectWithPatterns = PrismaProject & { patterns: PrismaPattern[] };

export function toProjectDto(project: ProjectWithPatterns): Project {
  const bead3d = bead3dSpecOf(project.patterns);
  return {
    id: project.id,
    userId: project.userId,
    name: project.name,
    patternIds: project.patterns.map((p) => p.id),
    sourceImageRef: project.sourceImageRef ?? undefined,
    ...(bead3d && { bead3d }),
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}
