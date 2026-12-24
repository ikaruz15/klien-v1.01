import type { UserRole } from '../types/hrga';

export function isDeveloper(role: UserRole): boolean {
  return role === 'developer';
}

export function isAdminOrDev(role: UserRole): boolean {
  return role === 'admin' || role === 'developer';
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'developer') return 'Developer / Maintenance';
  if (role === 'admin') return 'Admin / Manajer HRGA';
  return 'Staf Lapangan / GA';
}

export function getRoleShortLabel(role: UserRole): string {
  if (role === 'developer') return 'DEVELOPER';
  if (role === 'admin') return 'Admin HRGA';
  return 'Staf Lapangan';
}
