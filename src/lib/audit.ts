import { supabase } from "@/integrations/supabase/client";

export type AuditAction =
  | "user_invited"
  | "user_removed"
  | "password_set"
  | "role_granted"
  | "role_revoked"
  | "permission_changed"
  | "permissions_reset"
  | "order_date_corrected"
  | "rates_auto_updated"
  | "rates_auto_failed";

export interface AuditEntry {
  action: AuditAction;
  target_user_id?: string | null;
  target_email?: string | null;
  details?: Record<string, unknown>;
}

/** Records an action in the audit log. Never throws — logging must not break the action. */
export async function logAudit(entry: AuditEntry) {
  try {
    await supabase.rpc("log_audit_event", {
      _action: entry.action,
      _target_user_id: entry.target_user_id ?? null,
      _target_email: entry.target_email ?? null,
      _details: (entry.details ?? {}) as never,
    });
  } catch {
    /* ignore */
  }
}

export const AUDIT_LABELS: Record<string, string> = {
  order_edited: "Order details edited",
  order_item_edited: "Order item edited",
  order_advance_edited: "Order advance changed",
  order_advance_removed: "Order advance removed",
  order_deleted: "Order deleted",
  cash_entry_recorded: "Cash book entry",
  cash_entry_cancelled: "Cash book entry cancelled",
  user_invited: "User invited",
  user_removed: "User removed",
  password_set: "Password set",
  role_granted: "Role granted",
  role_revoked: "Role revoked",
  permission_changed: "Permission changed",
  permissions_reset: "Permissions reset to defaults",
  order_date_corrected: "Order date corrected",
  rates_auto_updated: "Rates filled automatically",
  rates_auto_failed: "Automatic rate update failed",
  shop_reset: "Shop data reset",
  shop_reset_denied: "Shop reset refused (wrong password)",
};
