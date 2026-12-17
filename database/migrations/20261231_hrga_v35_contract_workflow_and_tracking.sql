-- Phase 42 (v35): Contract Workflow (Drafted / Posted) & Manual Document Tracking
-- Preserves public.contract_history for existing Contract Cancellation & audit compatibility.
-- Enforces Root Admin-only unposting via both RLS/trigger guard and SECURITY DEFINER RPC.

CREATE TABLE IF NOT EXISTS public.contract_workflow_records (
  queue_key text PRIMARY KEY,
  workflow_status text NOT NULL DEFAULT 'drafted'
    CHECK (workflow_status IN ('drafted', 'posted')),
  source_type text NOT NULL DEFAULT 'final_interview',
  employee_id uuid NULL REFERENCES public.employees(id) ON DELETE SET NULL,
  applicant_id uuid NULL REFERENCES public.applicants(id) ON DELETE SET NULL,
  interview_id uuid NULL REFERENCES public.candidate_interviews(id) ON DELETE SET NULL,
  history_id text NULL,
  full_name text NOT NULL DEFAULT '',
  employee_nik text NOT NULL DEFAULT '',
  position text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  doc_sequence text NOT NULL DEFAULT '',
  contract_number text NOT NULL DEFAULT '',
  contract_start_date date NULL,
  contract_end_date date NULL,
  duration_months integer NOT NULL DEFAULT 12,
  pkwt_type text NOT NULL DEFAULT 'pkwt',
  salary_tier text NOT NULL DEFAULT 'umk_or_above',
  salary numeric NULL,
  draft_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  draft_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  record_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  doc_status jsonb NOT NULL DEFAULT '{"printed":false,"signed_employee":false,"signed_hrd":false,"archived":false}'::jsonb,
  drafted_at timestamptz NULL,
  drafted_by text NOT NULL DEFAULT '',
  posted_at timestamptz NULL,
  posted_by text NOT NULL DEFAULT '',
  unposted_at timestamptz NULL,
  unposted_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contract_workflow_status_posted
  ON public.contract_workflow_records (workflow_status, posted_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_contract_workflow_employee
  ON public.contract_workflow_records (employee_id)
  WHERE employee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_contract_workflow_interview
  ON public.contract_workflow_records (interview_id)
  WHERE interview_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_contract_workflow_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_client_role boolean := current_user IN ('anon', 'authenticated');
  v_raw_doc jsonb := COALESCE(NEW.doc_status, '{}'::jsonb);
BEGIN
  IF jsonb_typeof(v_raw_doc) <> 'object' THEN
    v_raw_doc := '{}'::jsonb;
  END IF;

  NEW.doc_status := jsonb_build_object(
    'printed', COALESCE((v_raw_doc->>'printed')::boolean, false),
    'signed_employee', COALESCE((v_raw_doc->>'signed_employee')::boolean, false),
    'signed_hrd', COALESCE((v_raw_doc->>'signed_hrd')::boolean, false),
    'archived', COALESCE((v_raw_doc->>'archived')::boolean, false)
  );
  NEW.updated_at := now();

  IF TG_OP = 'UPDATE' AND OLD.workflow_status = 'posted' THEN
    IF NEW.workflow_status <> 'posted' THEN
      IF v_is_client_role AND NOT public.is_root_admin() THEN
        RAISE EXCEPTION 'Only Root Admin can unpost a posted contract.' USING ERRCODE = '42501';
      END IF;
    ELSIF v_is_client_role AND NOT public.is_root_admin() THEN
      IF NEW.doc_sequence IS DISTINCT FROM OLD.doc_sequence
        OR NEW.contract_number IS DISTINCT FROM OLD.contract_number
        OR NEW.contract_start_date IS DISTINCT FROM OLD.contract_start_date
        OR NEW.contract_end_date IS DISTINCT FROM OLD.contract_end_date
        OR NEW.duration_months IS DISTINCT FROM OLD.duration_months
        OR NEW.pkwt_type IS DISTINCT FROM OLD.pkwt_type
        OR NEW.salary_tier IS DISTINCT FROM OLD.salary_tier
        OR NEW.salary IS DISTINCT FROM OLD.salary
        OR NEW.draft_config IS DISTINCT FROM OLD.draft_config
        OR NEW.draft_payload IS DISTINCT FROM OLD.draft_payload
        OR NEW.history_id IS DISTINCT FROM OLD.history_id
        OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
        OR NEW.full_name IS DISTINCT FROM OLD.full_name
        OR NEW.employee_nik IS DISTINCT FROM OLD.employee_nik
        OR NEW.position IS DISTINCT FROM OLD.position
        OR NEW.department IS DISTINCT FROM OLD.department THEN
        RAISE EXCEPTION 'Posted contract cannot be edited before Root Admin unposts it.' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_contract_workflow_record ON public.contract_workflow_records;
CREATE TRIGGER trg_guard_contract_workflow_record
  BEFORE INSERT OR UPDATE ON public.contract_workflow_records
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_contract_workflow_record();

ALTER TABLE public.contract_workflow_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contract_workflow_admin_select ON public.contract_workflow_records;
CREATE POLICY contract_workflow_admin_select
  ON public.contract_workflow_records
  FOR SELECT
  TO authenticated
  USING (public.is_portal_admin());

DROP POLICY IF EXISTS contract_workflow_admin_insert ON public.contract_workflow_records;
CREATE POLICY contract_workflow_admin_insert
  ON public.contract_workflow_records
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS contract_workflow_admin_update ON public.contract_workflow_records;
CREATE POLICY contract_workflow_admin_update
  ON public.contract_workflow_records
  FOR UPDATE
  TO authenticated
  USING (public.is_portal_admin())
  WITH CHECK (public.is_portal_admin());

DROP POLICY IF EXISTS contract_workflow_root_delete ON public.contract_workflow_records;
CREATE POLICY contract_workflow_root_delete
  ON public.contract_workflow_records
  FOR DELETE
  TO authenticated
  USING (public.is_root_admin() AND workflow_status = 'drafted');

REVOKE ALL ON public.contract_workflow_records FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contract_workflow_records TO authenticated;

CREATE OR REPLACE FUNCTION public.unpost_contract_workflow_rpc(p_queue_key text)
RETURNS public.contract_workflow_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.contract_workflow_records;
  v_actor text := '';
BEGIN
  IF NOT public.is_root_admin() THEN
    RAISE EXCEPTION 'Only Root Admin can unpost a posted contract.' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(NULLIF(TRIM(display_name), ''), username, 'Administrator')
    INTO v_actor
    FROM public.admin_login_credentials
   WHERE auth_user_id = auth.uid()
   LIMIT 1;

  UPDATE public.contract_workflow_records
     SET workflow_status = 'drafted',
         unposted_at = now(),
         unposted_by = COALESCE(NULLIF(v_actor, ''), 'Administrator'),
         updated_at = now()
   WHERE queue_key = p_queue_key
     AND workflow_status = 'posted'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Posted contract workflow record not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.unpost_contract_workflow_rpc(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unpost_contract_workflow_rpc(text) TO authenticated;

-- Idempotent backfill of existing applied PKWT rows from contract_history as Posted.
INSERT INTO public.contract_workflow_records (
  queue_key,
  workflow_status,
  source_type,
  employee_id,
  applicant_id,
  interview_id,
  history_id,
  full_name,
  employee_nik,
  position,
  department,
  doc_sequence,
  contract_number,
  contract_start_date,
  contract_end_date,
  duration_months,
  salary,
  doc_status,
  drafted_at,
  drafted_by,
  posted_at,
  posted_by
)
SELECT DISTINCT ON (q.queue_key)
  q.queue_key,
  'posted',
  q.source_type,
  q.employee_id,
  q.applicant_id,
  q.interview_id,
  q.id,
  q.full_name,
  q.employee_nik,
  q.position,
  q.department,
  q.doc_sequence,
  q.contract_number,
  q.contract_start_date,
  q.contract_end_date,
  q.duration_months,
  q.salary,
  jsonb_build_object('printed', true, 'signed_employee', false, 'signed_hrd', false, 'archived', false),
  q.ts,
  q.actor,
  q.ts,
  q.actor
FROM (
  SELECT
    ch.id,
    CASE
      WHEN ch.interview_id IS NOT NULL THEN 'intv:' || ch.interview_id::text
      ELSE 'hist:' || ch.id
    END AS queue_key,
    CASE
      WHEN ch.interview_id IS NOT NULL THEN 'final_interview'
      ELSE 'expiring_contract'
    END AS source_type,
    ch.employee_id,
    ch.applicant_id,
    ch.interview_id,
    COALESCE(ch.full_name, '') AS full_name,
    COALESCE(ch.employee_nik, '') AS employee_nik,
    COALESCE(ch.position, '') AS position,
    COALESCE(ch.department, '') AS department,
    COALESCE(ch.doc_sequence, '') AS doc_sequence,
    COALESCE(ch.contract_number, '') AS contract_number,
    ch.contract_start_date,
    ch.contract_end_date,
    COALESCE(ch.duration_months, 12) AS duration_months,
    ch.salary,
    COALESCE(ch.applied_at, ch.created_at, now()) AS ts,
    COALESCE(NULLIF(TRIM(ch.applied_by_name), ''), 'HR Admin') AS actor
  FROM public.contract_history ch
  WHERE ch.status = 'applied'
) q
ORDER BY q.queue_key, q.ts DESC
ON CONFLICT (queue_key) DO NOTHING;
