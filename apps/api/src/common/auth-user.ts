import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '../generated/prisma/client';

export interface AuthUser {
  sub: string;
  tid: string | null;
  oid: string | null;
  role: Role;
  name: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

export const IS_PUBLIC = 'isPublic';
/** Endpoint tanpa login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const MENU_KEY = 'navMenu';
/** Endpoint hanya untuk pengguna yang boleh membuka salah satu menu ini (fitur aktif + izin peran). */
export const Menu = (...ids: string[]) => SetMetadata(MENU_KEY, ids);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Peran karyawan yang masuk dengan PIN di perangkat outlet. */
export const STAFF_DB_ROLES = ['CASHIER', 'KITCHEN', 'MANAGER', 'WAITER', 'WAREHOUSE'] as const;
export type StaffDbRole = (typeof STAFF_DB_ROLES)[number];
