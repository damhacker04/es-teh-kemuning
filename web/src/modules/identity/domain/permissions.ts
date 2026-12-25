// Izin yang dikirim ke browser dan yang ditegakkan API berasal dari aturan yang sama.
const ownerPermissions = [
  'session:manage',
  'dashboard:read',
  'store:read',
  'store:write',
  'orders:read',
  'orders:write',
  'payments:read',
  'payments:write',
  'reports:read',
  'expenses:read',
  'expenses:write',
] as const

export type Permission = (typeof ownerPermissions)[number]

export function permissionsFor(role: string): readonly Permission[] {
  return role === 'owner' ? ownerPermissions : []
}
