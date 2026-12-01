-- Phase 0C: harden SECURITY DEFINER functions that previously used the
-- mutable public schema in their execution search path. Application tables
-- and auth helpers referenced by these functions are schema-qualified.
ALTER FUNCTION public.tn_handle_new_user()
  SET search_path = '';

ALTER FUNCTION public.tn_is_staff()
  SET search_path = '';

ALTER FUNCTION public.tn_public_remote_host_count()
  SET search_path = '';
