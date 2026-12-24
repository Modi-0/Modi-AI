import { Permission, Role } from "node-appwrite";

/** Row-level access for a student's own profile and workspace data. */
export function ownerOnlyPermissions(ownerId: string): string[] {
  return [
    Permission.read(Role.user(ownerId)),
    Permission.update(Role.user(ownerId)),
    Permission.delete(Role.user(ownerId))
  ];
}

/**
 * Student-visible, server-write-only records such as subject_progress and
 * published exam result rows. Never add update/create/delete client permissions.
 */
export function readOnlyOwnerPermissions(ownerId: string): string[] {
  return [Permission.read(Role.user(ownerId))];
}
