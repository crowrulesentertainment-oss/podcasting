-- Phase 0C: harden additional SECURITY DEFINER helpers in the private
-- schema. Their application relations and private helper calls are explicitly
-- schema-qualified, so a mutable public/private search path is unnecessary.
ALTER FUNCTION private.hub_record_page_view_impl(uuid, text)
  SET search_path = '';

ALTER FUNCTION private.tn_production_guard_super_admin_role()
  SET search_path = '';

ALTER FUNCTION private.tn_production_is_editor()
  SET search_path = '';

ALTER FUNCTION private.tn_production_is_super_admin()
  SET search_path = '';
