-- Phase 0C: harden the authenticated Tacoma Nights review endpoint.
-- Its table and helper references are schema-qualified; pg_catalog built-ins
-- remain available with an empty search_path.
ALTER FUNCTION public.tn_production_review_request(uuid, text, text)
  SET search_path = '';
