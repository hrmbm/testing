-- HR&GA Workspace Migration v12
-- Fixes /apply Stage 1 submission RLS policy violations on both storage.objects
-- (bucket candidate-stage1-cv) and public.candidate_stage1_applications,
-- and provides a SECURITY DEFINER public submission RPC fallback.

BEGIN;

-- 1. Ensure private Stage 1 CV bucket exists and accepts public (/apply) uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('candidate-stage1-cv', 'candidate-stage1-cv', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS candidate_stage1_cv_public_insert ON storage.objects;
DROP POLICY IF EXISTS "public uploads stage1 cv" ON storage.objects;
DROP POLICY IF EXISTS "Allow public upload stage1 cv" ON storage.objects;
CREATE POLICY candidate_stage1_cv_public_insert
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'candidate-stage1-cv');

DROP POLICY IF EXISTS candidate_stage1_cv_admin_select ON storage.objects;
DROP POLICY IF EXISTS "portal admin views stage1 cv" ON storage.objects;
CREATE POLICY candidate_stage1_cv_admin_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'candidate-stage1-cv' AND public.is_portal_admin());

-- 2. Ensure schema & table privileges and public INSERT RLS policy on candidate_stage1_applications
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT INSERT ON public.candidate_stage1_applications TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.candidate_stage1_applications TO authenticated;

ALTER TABLE IF EXISTS public.candidate_stage1_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS candidate_stage1_public_insert ON public.candidate_stage1_applications;
DROP POLICY IF EXISTS "public inserts stage1" ON public.candidate_stage1_applications;
DROP POLICY IF EXISTS "Allow public insert stage1" ON public.candidate_stage1_applications;
DROP POLICY IF EXISTS "anon inserts stage1" ON public.candidate_stage1_applications;

CREATE POLICY candidate_stage1_public_insert
  ON public.candidate_stage1_applications
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- 3. SECURITY DEFINER RPC fallback for /apply Stage 1 submissions
CREATE OR REPLACE FUNCTION public.submit_stage1_application_public(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_position text := btrim(coalesce(p_payload ->> 'position', ''));
  v_full_name text := btrim(coalesce(p_payload ->> 'full_name', ''));
  v_city text := btrim(coalesce(p_payload ->> 'city', ''));
  v_district text := btrim(coalesce(p_payload ->> 'district', ''));
  v_whatsapp text := btrim(coalesce(p_payload ->> 'whatsapp', ''));
  v_experience jsonb := coalesce(p_payload -> 'experience_details', '{}'::jsonb);
  v_cv_path text := btrim(coalesce(p_payload ->> 'cv_path', ''));
  v_cv_filename text := btrim(coalesce(p_payload ->> 'cv_filename', ''));
  v_source text := btrim(coalesce(p_payload ->> 'source', ''));
  v_recommendation text := btrim(coalesce(p_payload ->> 'recommendation', 'Pending'));
  v_has_source boolean := false;
  v_has_rec boolean := false;
BEGIN
  IF v_position = '' OR v_full_name = '' THEN
    RAISE EXCEPTION 'Posisi dan nama lengkap wajib diisi.';
  END IF;

  IF v_recommendation NOT IN (
    'Pending', 'Recommended', 'Not Recommended',
    'Belum Ditentukan', 'Direkomendasikan', 'Tidak Direkomendasikan'
  ) THEN
    v_recommendation := 'Pending';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'candidate_stage1_applications' AND column_name = 'source'
  ) INTO v_has_source;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'candidate_stage1_applications' AND column_name = 'recommendation'
  ) INTO v_has_rec;

  IF v_has_source AND v_has_rec THEN
    INSERT INTO public.candidate_stage1_applications (
      position, full_name, city, district, whatsapp, experience_details, cv_path, cv_filename, status, source, recommendation
    )
    VALUES (
      v_position, v_full_name, v_city, v_district, v_whatsapp, v_experience, v_cv_path, v_cv_filename, 'received', v_source, v_recommendation
    )
    RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.candidate_stage1_applications (
      position, full_name, city, district, whatsapp, experience_details, cv_path, cv_filename, status
    )
    VALUES (
      v_position, v_full_name, v_city, v_district, v_whatsapp, v_experience, v_cv_path, v_cv_filename, 'received'
    )
    RETURNING id INTO v_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_stage1_application_public(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_stage1_application_public(jsonb) TO anon, authenticated;

COMMIT;
