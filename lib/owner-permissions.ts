import { Permission, Role } from "node-appwrite";

/** Row-level access for a student's own data. Tables must have rowSecurity=true and no table-wide grants. */
export function ownerOnlyPermissions(ownerId: string): string[] {
  return [
    Permission.read(Role.user(ownerId)),
    Permission.update(Role.user(ownerId)),
    Permission.delete(Role.user(ownerId))
  ];
}
