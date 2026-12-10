import type { Bead3dSpec } from './bead-3d';

export interface Project {
  id: string;
  userId: string;
  name: string;
  patternIds: string[];
  sourceImageRef?: string;
  /** Set when the project is a 3D fuse-bead build made from a template (read from its pieces). */
  bead3d?: Bead3dSpec;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}
