// The admin role has every permission; these are granted one by one to other staff.
export const permissions = ['services', 'bookings', 'schedules'] as const

export type Permission = typeof permissions[number]

export function isPermission(value: unknown): value is Permission {
  return permissions.includes(value as Permission)
}
