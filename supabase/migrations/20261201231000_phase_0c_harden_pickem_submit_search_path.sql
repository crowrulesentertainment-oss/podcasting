-- Phase 0C: remove mutable public schema from the SECURITY DEFINER
-- execution search path. All application relations in this function are
-- explicitly schema-qualified; built-in functions resolve through pg_catalog.
ALTER FUNCTION public.tn_pickem_submit(text, text, jsonb, uuid)
  SET search_path = '';
