import type { PlatformPermission } from "../contracts/platform";
export function hasStudioAccess(permissions: readonly PlatformPermission[]) {
  return permissions.some(permission=>
    permission==="content.manage"||permission==="horse.create"||permission==="horse.edit"||
    permission==="person.create"||permission==="person.edit"||permission==="person.verify"||
    permission==="quality.read"||permission==="audit.read"||
    permission==="claim.review"||permission==="change.review"||
    permission==="maintenance.run"||permission==="user.read"||permission==="user.manage"||permission==="role.manage"
  );
}
