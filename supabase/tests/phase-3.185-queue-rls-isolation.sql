-- Disposable PostgreSQL RLS contract test. Never run against a production database.
\set ON_ERROR_STOP on
BEGIN;

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;

CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.queue_operations (
  operation_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','claimed','uncertain','acknowledged','conflict','blocked','discarded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.queue_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY queue_owner_select ON public.queue_operations
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

INSERT INTO public.queue_operations(operation_id,user_id,status) VALUES
 ('40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000001','queued'),
 ('40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000002','uncertain');

REVOKE ALL ON public.queue_operations FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.queue_operations TO authenticated;

-- User A sees only A's row.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
DO $$
BEGIN
 IF (SELECT count(*) FROM public.queue_operations) <> 1 THEN
   RAISE EXCEPTION 'RLS isolation failed for account A';
 END IF;
 IF EXISTS (SELECT 1 FROM public.queue_operations WHERE operation_id='40000000-0000-4000-8000-000000000012') THEN
   RAISE EXCEPTION 'account A can see account B record';
 END IF;
 BEGIN
   INSERT INTO public.queue_operations(operation_id,user_id,status)
   VALUES ('40000000-0000-4000-8000-000000000013','40000000-0000-4000-8000-000000000001','queued');
   RAISE EXCEPTION 'authenticated insert unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   NULL;
 END;
 BEGIN
   UPDATE public.queue_operations SET status='discarded';
   RAISE EXCEPTION 'authenticated update unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   NULL;
 END;
 BEGIN
   DELETE FROM public.queue_operations;
   RAISE EXCEPTION 'authenticated delete unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   NULL;
 END;
END $$;

-- Switch identity in the same connection; user B sees only B's row.
SELECT set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
DO $$
BEGIN
 IF (SELECT count(*) FROM public.queue_operations) <> 1 THEN
   RAISE EXCEPTION 'RLS isolation failed for account B';
 END IF;
 IF EXISTS (SELECT 1 FROM public.queue_operations WHERE operation_id='40000000-0000-4000-8000-000000000011') THEN
   RAISE EXCEPTION 'account B can see account A record';
 END IF;
END $$;
RESET ROLE;

-- Anonymous role receives no table privileges.
SET ROLE anon;
DO $$
BEGIN
 BEGIN
   PERFORM count(*) FROM public.queue_operations;
   RAISE EXCEPTION 'anonymous SELECT unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN
   NULL;
 END;
END $$;
RESET ROLE;

ROLLBACK;
\echo 'PASS Phase 3.185 disposable PostgreSQL RLS isolation contract'
