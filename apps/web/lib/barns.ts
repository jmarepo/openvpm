export const BARN_LIMITS = {
  name: 255,
  address: 1000,
  city: 128,
  state: 64,
  zip: 16,
  contactName: 255,
  contactPhone: 32,
  accessNotes: 2000,
  search: 100,
  addAtOnce: 100,
} as const;

export function canManageBarns(role?: string | null): boolean {
  return (
    role === "admin" ||
    role === "veterinarian" ||
    role === "technician" ||
    role === "front_desk"
  );
}
