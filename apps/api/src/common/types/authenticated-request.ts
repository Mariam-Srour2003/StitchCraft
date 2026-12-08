import type { Request } from 'express';

import type { UserRole } from '@hobbygrid/types';

export interface RequestUser {
  id: string;
  email: string;
  /** Set by RolesGuard once it has looked the role up; absent elsewhere. */
  role?: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user: RequestUser;
}
