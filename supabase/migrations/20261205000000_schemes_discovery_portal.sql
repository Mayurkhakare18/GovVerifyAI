-- ==============================================================================
-- GOVVERIFY AI — GOVERNMENT SCHEMES DISCOVERY PORTAL MIGRATION
-- Migration: 20261205000000_schemes_discovery_portal.sql
-- Description:
--   Extends existing public.profiles and public.schemes tables (preserving Phase 2/5
--   structure & non-recursive RLS) and adds normalized tables for:
--   - public.scheme_categories
--   - public.scheme_sources
--   - public.scheme_versions
--   - public.scheme_discovery_jobs
--   - public.scheme_change_logs
--   - public.saved_schemes
-- ==============================================================================

-- 1. Extend public.profiles with role (citizen | admin), non-writable by client roles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'role'
  ) THEN
    ALTER TABLE public.profiles
      ADD COLUMN role TEXT NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen', 'admin'));
  END IF;
END $$;

REVOKE UPDATE (role) ON public.profiles FROM anon, authenticated;

-- 2. Extend public.schemes cleanly without breaking existing columns
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'external_id'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN external_id TEXT UNIQUE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'verification_status'
  ) THEN
    ALTER TABLE public.schemes
      ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'VERIFIED'
      CHECK (verification_status IN ('DISCOVERED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'OUTDATED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'beneficiary_type'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN beneficiary_type TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'is_featured'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN is_featured BOOLEAN NOT NULL DEFAULT false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'launch_date'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN launch_date TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'application_start_date'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN application_start_date TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'application_deadline'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN application_deadline TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'last_checked_at'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN last_checked_at TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schemes' AND column_name = 'illustration_key'
  ) THEN
    ALTER TABLE public.schemes ADD COLUMN illustration_key TEXT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_schemes_verification_status ON public.schemes(verification_status);
CREATE INDEX IF NOT EXISTS idx_schemes_is_featured ON public.schemes(is_featured) WHERE is_featured = true;
CREATE INDEX IF NOT EXISTS idx_schemes_beneficiary_type ON public.schemes(beneficiary_type) WHERE beneficiary_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_schemes_updated_at ON public.schemes(updated_at DESC);

-- Ensure public SELECT on public.schemes hides REJECTED rows from public/anon callers;
-- Admins and service_role inspect all statuses through authoritative backend APIs.
DROP POLICY IF EXISTS "Public schemes are viewable by all users" ON public.schemes;
CREATE POLICY "Public schemes are viewable by all users"
  ON public.schemes FOR SELECT
  USING (verification_status <> 'REJECTED');

-- 3. Scheme Categories Table
CREATE TABLE IF NOT EXISTS public.scheme_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon_name TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.scheme_categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.scheme_categories TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.scheme_categories FROM anon, authenticated;

DROP POLICY IF EXISTS "Scheme categories are publicly readable" ON public.scheme_categories;
CREATE POLICY "Scheme categories are publicly readable"
  ON public.scheme_categories FOR SELECT
  USING (true);

INSERT INTO public.scheme_categories (slug, name, description, icon_name, display_order) VALUES
  ('education-scholarships', 'Education & Scholarships', 'Post-matric, pre-matric, merit, hostel, and higher-education financial support.', 'GraduationCap', 1),
  ('agriculture-farmers', 'Agriculture & Farmers', 'Direct farmer income transfers, solar irrigation pumps, crop insurance, and loan waivers.', 'Sprout', 2),
  ('health-healthcare', 'Health & Healthcare', 'Cashless hospitalization, maternal care, and public health coverage.', 'HeartPulse', 3),
  ('women-empowerment', 'Women Empowerment', 'Direct monthly assistance, self-help groups, and entrepreneurship programs for women.', 'Users', 4),
  ('employment-skill-development', 'Employment & Skill Development', 'Apprenticeships, vocational training, artisan toolkits, and youth employment.', 'Briefcase', 5),
  ('housing-rural-development', 'Housing & Rural Development', 'Pucca housing subsidies, rural shelter grants, and infrastructure support.', 'Home', 6),
  ('business-entrepreneurship', 'Business & Entrepreneurship', 'Collateral-free micro-credit, MSME support, and street vendor capital loans.', 'Store', 7),
  ('financial-assistance', 'Financial Assistance', 'Direct Benefit Transfers (DBT), household energy subsidies, and contingency support.', 'Wallet', 8),
  ('social-welfare', 'Social Welfare', 'Support for vulnerable households, destitute citizens, and differently-abled citizens.', 'HandHeart', 9),
  ('pension-senior-citizens', 'Pension & Senior Citizens', 'Old-age social security pensions and retirement income protection.', 'ShieldCheck', 10)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon_name = EXCLUDED.icon_name,
  display_order = EXCLUDED.display_order;

-- 4. Scheme Sources Table (Authoritative Evidence Registry per Scheme)
CREATE TABLE IF NOT EXISTS public.scheme_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES public.schemes(id) ON DELETE CASCADE,
  source_title TEXT NOT NULL,
  source_url TEXT NOT NULL,
  domain TEXT NOT NULL,
  publishing_department TEXT,
  source_type TEXT NOT NULL DEFAULT 'OFFICIAL_PORTAL'
    CHECK (source_type IN ('OFFICIAL_PORTAL', 'GOVERNMENT_RESOLUTION', 'GAZETTE', 'PRESS_RELEASE', 'GUIDELINES')),
  publication_date TEXT,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  supporting_excerpt TEXT,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED_WORKING'
    CHECK (verification_status IN ('VERIFIED_WORKING', 'REDIRECTED_WORKING', 'BOT_PROTECTED', 'UNDER_REVIEW', 'UNAVAILABLE', 'SOFT_ERROR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scheme_id, source_url)
);

CREATE INDEX IF NOT EXISTS idx_scheme_sources_scheme_id ON public.scheme_sources(scheme_id);

ALTER TABLE public.scheme_sources ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.scheme_sources TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.scheme_sources FROM anon, authenticated;

DROP POLICY IF EXISTS "Scheme sources are publicly readable" ON public.scheme_sources;
CREATE POLICY "Scheme sources are publicly readable"
  ON public.scheme_sources FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.schemes s
      WHERE s.id = scheme_sources.scheme_id AND s.verification_status <> 'REJECTED'
    )
  );

-- 5. Scheme Versions Table (Historical Snapshot Trail)
CREATE TABLE IF NOT EXISTS public.scheme_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES public.schemes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  snapshot JSONB NOT NULL,
  change_summary TEXT,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED',
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scheme_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_scheme_versions_scheme_id ON public.scheme_versions(scheme_id, version_number DESC);

ALTER TABLE public.scheme_versions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.scheme_versions TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.scheme_versions FROM anon, authenticated;

DROP POLICY IF EXISTS "Verified scheme versions are readable" ON public.scheme_versions;
CREATE POLICY "Verified scheme versions are readable"
  ON public.scheme_versions FOR SELECT
  USING (verification_status IN ('VERIFIED', 'OUTDATED'));

-- 6. Scheme Discovery Jobs Table (Scheduled Monitoring Telemetry - Server/Admin only)
CREATE TABLE IF NOT EXISTS public.scheme_discovery_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('HIGH', 'STANDARD')),
  trigger_type TEXT NOT NULL DEFAULT 'CRON' CHECK (trigger_type IN ('CRON', 'ADMIN_MANUAL')),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED')),
  discovered_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheme_discovery_jobs_created ON public.scheme_discovery_jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scheme_discovery_jobs_status ON public.scheme_discovery_jobs(status);

ALTER TABLE public.scheme_discovery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scheme_discovery_jobs FROM anon, authenticated;

-- 7. Scheme Change Audit Logs Table (Admin Review & Monitoring Audit Trail - Server/Admin only)
CREATE TABLE IF NOT EXISTS public.scheme_change_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES public.schemes(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('DISCOVERED', 'UPDATED', 'APPROVED', 'REJECTED', 'MARKED_OUTDATED', 'EDITED')),
  diff_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheme_change_logs_scheme_id ON public.scheme_change_logs(scheme_id, created_at DESC);

ALTER TABLE public.scheme_change_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scheme_change_logs FROM anon, authenticated;

-- 8. Saved Schemes Table (Authenticated Citizen Bookmarks with Owner-Only RLS)
CREATE TABLE IF NOT EXISTS public.saved_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheme_id UUID REFERENCES public.schemes(id) ON DELETE CASCADE,
  scheme_slug TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, scheme_slug)
);

CREATE INDEX IF NOT EXISTS idx_saved_schemes_user_id ON public.saved_schemes(user_id, created_at DESC);

ALTER TABLE public.saved_schemes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.saved_schemes TO authenticated;
REVOKE ALL ON public.saved_schemes FROM anon;

DROP POLICY IF EXISTS "Citizens can view own saved schemes" ON public.saved_schemes;
CREATE POLICY "Citizens can view own saved schemes"
  ON public.saved_schemes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can save schemes for themselves" ON public.saved_schemes;
CREATE POLICY "Citizens can save schemes for themselves"
  ON public.saved_schemes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can delete own saved schemes" ON public.saved_schemes;
CREATE POLICY "Citizens can delete own saved schemes"
  ON public.saved_schemes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
