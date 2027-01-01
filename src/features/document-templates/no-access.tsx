import { Alert } from "@/components/ui/alert";

/** Instead of the cards or an editor, for somebody without `tenant:read`. */
export function NoAccess() {
  return (
    <Alert tone="info" title="No access to laboratory settings">
      You do not have permission to view document templates. An administrator can grant it.
    </Alert>
  );
}
