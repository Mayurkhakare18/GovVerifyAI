-- ==============================================================================
-- GOVVERIFY AI — PHASE 11: CITIZEN NOTIFICATION CENTER MIGRATION
-- Migration: 20261205120000_citizen_notifications.sql
-- Description:
--   Reuses public.schemes, public.scheme_versions, public.scheme_sources,
--   public.saved_schemes, and auth.users(id). Introduces:
--   - public.notification_events (server/admin verified event & fingerprint store)
--   - public.notification_preferences (per-citizen opt-in alert controls)
--   - public.notifications (owner-isolated verified citizen alerts with dedup)
-- ==============================================================================

-- 1. Verified Scheme Notification Events (Server/Admin Audit & Deduplication Log)
CREATE TABLE IF NOT EXISTS public.notification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID REFERENCES public.schemes(id) ON DELETE SET NULL,
  scheme_key TEXT,
  scheme_name TEXT,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'NEW_SCHEME',
      'SCHEME_UPDATE',
      'ELIGIBILITY_CHANGE',
      'BENEFIT_CHANGE',
      'DEADLINE_UPDATE',
      'DOCUMENT_CHANGE',
      'GOVERNMENT_NOTIFICATION'
    )
  ),
  change_fingerprint TEXT NOT NULL UNIQUE,
  previous_version_id UUID REFERENCES public.scheme_versions(id) ON DELETE SET NULL,
  new_version_id UUID REFERENCES public.scheme_versions(id) ON DELETE SET NULL,
  source_id UUID REFERENCES public.scheme_sources(id) ON DELETE SET NULL,
  source_url TEXT,
  source_title TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT NOT NULL,
  target_state TEXT,
  target_category TEXT,
  verification_status TEXT NOT NULL CHECK (
    verification_status IN ('DISCOVERED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'OUTDATED')
  ),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_events_scheme_id ON public.notification_events(scheme_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_events_status ON public.notification_events(verification_status, processed_at);

-- Strict RLS: notification events are server-generated; citizens cannot insert/read unverified events directly
ALTER TABLE public.notification_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_events FROM anon, authenticated;

-- 2. Citizen Notification Preferences (Owner-Only RLS)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  new_scheme_alerts BOOLEAN NOT NULL DEFAULT true,
  scheme_update_alerts BOOLEAN NOT NULL DEFAULT true,
  eligibility_alerts BOOLEAN NOT NULL DEFAULT true,
  benefit_alerts BOOLEAN NOT NULL DEFAULT true,
  deadline_alerts BOOLEAN NOT NULL DEFAULT true,
  document_alerts BOOLEAN NOT NULL DEFAULT true,
  preferred_states TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  preferred_categories TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_preferences_user ON public.notification_preferences(user_id);

DROP TRIGGER IF EXISTS update_notification_preferences_modtime ON public.notification_preferences;
CREATE TRIGGER update_notification_preferences_modtime
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
REVOKE ALL ON public.notification_preferences FROM anon;

DROP POLICY IF EXISTS "Citizens can view own notification preferences" ON public.notification_preferences;
CREATE POLICY "Citizens can view own notification preferences"
  ON public.notification_preferences FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can insert own notification preferences" ON public.notification_preferences;
CREATE POLICY "Citizens can insert own notification preferences"
  ON public.notification_preferences FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can update own notification preferences" ON public.notification_preferences;
CREATE POLICY "Citizens can update own notification preferences"
  ON public.notification_preferences FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Citizen Notifications Inbox (Owner-Only RLS + Event Deduplication)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scheme_id UUID REFERENCES public.schemes(id) ON DELETE SET NULL,
  scheme_key TEXT,
  scheme_name TEXT,
  event_id UUID NOT NULL REFERENCES public.notification_events(id) ON DELETE CASCADE,
  event_fingerprint TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  notification_type TEXT NOT NULL CHECK (
    notification_type IN (
      'NEW_SCHEME',
      'SCHEME_UPDATE',
      'ELIGIBILITY_CHANGE',
      'BENEFIT_CHANGE',
      'DEADLINE_UPDATE',
      'DOCUMENT_CHANGE',
      'GOVERNMENT_NOTIFICATION'
    )
  ),
  source_id UUID REFERENCES public.scheme_sources(id) ON DELETE SET NULL,
  source_url TEXT,
  source_title TEXT,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED'
    CHECK (verification_status IN ('VERIFIED', 'OUTDATED')),
  action_url TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  UNIQUE (user_id, event_id),
  UNIQUE (user_id, event_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created
  ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_type_created
  ON public.notifications(user_id, notification_type, created_at DESC);

-- Citizens can read, mark-read (update), and delete ONLY their own notifications;
-- Inserting verified notifications is strictly restricted to authoritative backend service roles.
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
REVOKE INSERT ON public.notifications FROM anon, authenticated;
REVOKE ALL ON public.notifications FROM anon;

DROP POLICY IF EXISTS "Citizens can view own notifications" ON public.notifications;
CREATE POLICY "Citizens can view own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can update own notifications" ON public.notifications;
CREATE POLICY "Citizens can update own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Citizens can delete own notifications" ON public.notifications;
CREATE POLICY "Citizens can delete own notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
