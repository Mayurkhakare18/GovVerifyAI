/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Phase 11: Citizen Notification Center & Processing Service
 * Generates verified, evidence-backed, deduplicated scheme alerts,
 * evaluates citizen preferences & saved-scheme subscriptions, enforces
 * strict per-user authorization, and supports retry/idempotent cron processing.
 */

import { createHash, randomUUID } from 'crypto';
import { getServerSupabase, getSupabaseConfigStatus } from '../supabase';
import { validateAndClassifyUrl } from './officialSourceRegistry';
import { validateUrlForSsrf } from './urlVerification';
import { SchemeVerificationStatus } from './schemeDiscovery';

export type NotificationCategoryType =
  | 'NEW_SCHEME'
  | 'SCHEME_UPDATE'
  | 'ELIGIBILITY_CHANGE'
  | 'BENEFIT_CHANGE'
  | 'DEADLINE_UPDATE'
  | 'DOCUMENT_CHANGE'
  | 'GOVERNMENT_NOTIFICATION';

export interface NotificationPreferences {
  userId: string;
  enabled: boolean;
  newSchemeAlerts: boolean;
  schemeUpdateAlerts: boolean;
  eligibilityAlerts: boolean;
  benefitAlerts: boolean;
  deadlineAlerts: boolean;
  documentAlerts: boolean;
  preferredStates: string[];
  preferredCategories: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CitizenNotification {
  id: string;
  userId: string;
  schemeId?: string;
  schemeKey?: string;
  schemeName?: string;
  eventId: string;
  eventFingerprint: string;
  title: string;
  message: string;
  notificationType: NotificationCategoryType;
  sourceId?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  verificationStatus: 'VERIFIED' | 'OUTDATED';
  actionUrl: string;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
}

export interface NotificationEventRecord {
  id: string;
  schemeId?: string;
  schemeKey?: string;
  schemeName?: string;
  eventType: NotificationCategoryType;
  changeFingerprint: string;
  previousVersionId?: string;
  newVersionId?: string;
  sourceId?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  title: string;
  message: string;
  actionUrl: string;
  targetState?: string;
  targetCategory?: string;
  verificationStatus: SchemeVerificationStatus;
  processedAt?: string;
  createdAt: string;
}

export interface NotificationListFilters {
  filter?: 'all' | 'unread' | 'read' | 'new_schemes' | 'scheme_updates';
  category?: NotificationCategoryType | 'ALL';
  page?: number;
  limit?: number;
}

// ==============================================================================
// IN-MEMORY RUNTIME STORES (Test/Offline Fallback Synchronized with Supabase)
// ==============================================================================
const runtimeNotificationEvents: NotificationEventRecord[] = [];
const runtimeNotificationsById = new Map<string, CitizenNotification>();
const runtimePreferencesByUser = new Map<string, NotificationPreferences>();
const runtimeSavedSubsByUser = new Map<string, Set<string>>();

export function resetRuntimeNotificationStores(): void {
  runtimeNotificationEvents.length = 0;
  runtimeNotificationsById.clear();
  runtimePreferencesByUser.clear();
  runtimeSavedSubsByUser.clear();
}

export function registerRuntimeSavedSchemeSubscription(userId: string, schemeKey: string): void {
  let set = runtimeSavedSubsByUser.get(userId);
  if (!set) {
    set = new Set<string>();
    runtimeSavedSubsByUser.set(userId, set);
  }
  set.add(schemeKey);
}

export function unregisterRuntimeSavedSchemeSubscription(userId: string, schemeKey: string): void {
  const set = runtimeSavedSubsByUser.get(userId);
  if (set) {
    set.delete(schemeKey);
  }
}

// ==============================================================================
// GUARDRAILS & HELPERS
// ==============================================================================
export function isSubstantiveTextChange(previousText?: string, nextText?: string): boolean {
  const norm = (val?: string) =>
    (val || '')
      .toLowerCase()
      .replace(/[\s.,;:!?()[\]{}"'`-]+/g, ' ')
      .trim();
  const a = norm(previousText);
  const b = norm(nextText);
  return a !== b && (b.length > 0 || a.length > 0);
}

export function sanitizeNotificationActionUrl(rawUrl?: string, fallbackSchemeKey?: string): string {
  if (rawUrl && rawUrl.startsWith('/schemes/')) {
    return rawUrl;
  }
  if (rawUrl && rawUrl.startsWith('/notifications')) {
    return rawUrl;
  }
  if (fallbackSchemeKey) {
    return `/schemes/${encodeURIComponent(fallbackSchemeKey)}`;
  }
  return '/schemes';
}

export function buildNotificationChangeFingerprint(params: {
  schemeKey?: string;
  eventType: NotificationCategoryType;
  normalizedSummary: string;
  sourceUrl?: string;
}): string {
  const canonical = [
    (params.schemeKey || 'general').trim().toLowerCase(),
    params.eventType,
    params.normalizedSummary.trim().toLowerCase().replace(/\s+/g, ' '),
    (params.sourceUrl || '').trim().toLowerCase(),
  ].join('|');
  return createHash('sha256').update(canonical).digest('hex');
}

function defaultPreferencesForUser(userId: string): NotificationPreferences {
  const now = new Date().toISOString();
  return {
    userId,
    enabled: true,
    newSchemeAlerts: true,
    schemeUpdateAlerts: true,
    eligibilityAlerts: true,
    benefitAlerts: true,
    deadlineAlerts: true,
    documentAlerts: true,
    preferredStates: [],
    preferredCategories: [],
    createdAt: now,
    updatedAt: now,
  };
}

function isAlertTypeEnabled(prefs: NotificationPreferences, eventType: NotificationCategoryType): boolean {
  if (!prefs.enabled) return false;
  switch (eventType) {
    case 'NEW_SCHEME':
      return prefs.newSchemeAlerts;
    case 'SCHEME_UPDATE':
      return prefs.schemeUpdateAlerts;
    case 'ELIGIBILITY_CHANGE':
      return prefs.eligibilityAlerts;
    case 'BENEFIT_CHANGE':
      return prefs.benefitAlerts;
    case 'DEADLINE_UPDATE':
      return prefs.deadlineAlerts;
    case 'DOCUMENT_CHANGE':
      return prefs.documentAlerts;
    case 'GOVERNMENT_NOTIFICATION':
      return prefs.schemeUpdateAlerts || prefs.newSchemeAlerts;
    default:
      return false;
  }
}

export function doesCitizenQualifyForEvent(params: {
  event: NotificationEventRecord;
  prefs: NotificationPreferences;
  savedKeys: Set<string>;
}): boolean {
  const { event, prefs, savedKeys } = params;
  if (!isAlertTypeEnabled(prefs, event.eventType)) {
    return false;
  }

  // 1. Direct match via saved/bookmarked scheme
  if (event.schemeKey && savedKeys.has(event.schemeKey)) {
    return true;
  }
  if (event.schemeId && savedKeys.has(event.schemeId)) {
    return true;
  }

  // 2. Opted-in state or category preferences
  const hasStatePref = prefs.preferredStates.length > 0;
  const hasCatPref = prefs.preferredCategories.length > 0;

  if (hasStatePref || hasCatPref) {
    const stateMatch =
      hasStatePref &&
      Boolean(event.targetState) &&
      prefs.preferredStates.some((st) => {
        const ls = st.trim().toLowerCase();
        const ts = (event.targetState || '').trim().toLowerCase();
        return ls === ts || ls === 'all' || (ls === 'all india' && ts === 'all india');
      });

    const catMatch =
      hasCatPref &&
      Boolean(event.targetCategory) &&
      prefs.preferredCategories.some((cat) => {
        const lc = cat.trim().toLowerCase();
        const tc = (event.targetCategory || '').trim().toLowerCase();
        return tc.includes(lc) || lc.includes(tc);
      });

    if (stateMatch || catMatch) {
      return true;
    }
    return false;
  }

  // 3. No explicit narrowing preferences: send new verified schemes & government notices if toggled on
  return event.eventType === 'NEW_SCHEME' || event.eventType === 'GOVERNMENT_NOTIFICATION';
}

// ==============================================================================
// PREFERENCES CRUD (OWNER-ISOLATED)
// ==============================================================================
export async function getUserNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data, error } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (!error && data) {
        const mapped: NotificationPreferences = {
          userId: data.user_id,
          enabled: Boolean(data.enabled),
          newSchemeAlerts: Boolean(data.new_scheme_alerts),
          schemeUpdateAlerts: Boolean(data.scheme_update_alerts),
          eligibilityAlerts: Boolean(data.eligibility_alerts),
          benefitAlerts: Boolean(data.benefit_alerts),
          deadlineAlerts: Boolean(data.deadline_alerts),
          documentAlerts: Boolean(data.document_alerts),
          preferredStates: Array.isArray(data.preferred_states) ? data.preferred_states : [],
          preferredCategories: Array.isArray(data.preferred_categories) ? data.preferred_categories : [],
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        };
        runtimePreferencesByUser.set(userId, mapped);
        return mapped;
      }
    } catch {
      // Fallback to in-memory preferences
    }
  }

  const cached = runtimePreferencesByUser.get(userId);
  if (cached) return cached;
  const defaults = defaultPreferencesForUser(userId);
  runtimePreferencesByUser.set(userId, defaults);
  return defaults;
}

export async function updateUserNotificationPreferences(
  userId: string,
  patch: Partial<{
    enabled: boolean;
    newSchemeAlerts: boolean;
    schemeUpdateAlerts: boolean;
    eligibilityAlerts: boolean;
    benefitAlerts: boolean;
    deadlineAlerts: boolean;
    documentAlerts: boolean;
    preferredStates: string[];
    preferredCategories: string[];
  }>
): Promise<NotificationPreferences> {
  const current = await getUserNotificationPreferences(userId);
  const now = new Date().toISOString();

  const cleanStates = Array.isArray(patch.preferredStates)
    ? Array.from(new Set(patch.preferredStates.map((s) => String(s).trim()).filter((s) => s.length > 0 && s.length <= 60))).slice(0, 20)
    : current.preferredStates;

  const cleanCategories = Array.isArray(patch.preferredCategories)
    ? Array.from(new Set(patch.preferredCategories.map((c) => String(c).trim()).filter((c) => c.length > 0 && c.length <= 80))).slice(0, 15)
    : current.preferredCategories;

  const updated: NotificationPreferences = {
    userId,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    newSchemeAlerts: typeof patch.newSchemeAlerts === 'boolean' ? patch.newSchemeAlerts : current.newSchemeAlerts,
    schemeUpdateAlerts:
      typeof patch.schemeUpdateAlerts === 'boolean' ? patch.schemeUpdateAlerts : current.schemeUpdateAlerts,
    eligibilityAlerts:
      typeof patch.eligibilityAlerts === 'boolean' ? patch.eligibilityAlerts : current.eligibilityAlerts,
    benefitAlerts: typeof patch.benefitAlerts === 'boolean' ? patch.benefitAlerts : current.benefitAlerts,
    deadlineAlerts: typeof patch.deadlineAlerts === 'boolean' ? patch.deadlineAlerts : current.deadlineAlerts,
    documentAlerts: typeof patch.documentAlerts === 'boolean' ? patch.documentAlerts : current.documentAlerts,
    preferredStates: cleanStates,
    preferredCategories: cleanCategories,
    createdAt: current.createdAt,
    updatedAt: now,
  };

  runtimePreferencesByUser.set(userId, updated);

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase.from('notification_preferences').upsert(
        {
          user_id: userId,
          enabled: updated.enabled,
          new_scheme_alerts: updated.newSchemeAlerts,
          scheme_update_alerts: updated.schemeUpdateAlerts,
          eligibility_alerts: updated.eligibilityAlerts,
          benefit_alerts: updated.benefitAlerts,
          deadline_alerts: updated.deadlineAlerts,
          document_alerts: updated.documentAlerts,
          preferred_states: updated.preferredStates,
          preferred_categories: updated.preferredCategories,
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
    } catch (err: any) {
      console.warn('[Notifications] Failed persisting notification preferences:', err?.message || err);
    }
  }

  return updated;
}

// ==============================================================================
// VERIFIED EVENT CREATION & IDEMPOTENT NOTIFICATION PROCESSING
// ==============================================================================
export interface EmitNotificationEventInput {
  schemeKey?: string;
  schemeName?: string;
  eventType: NotificationCategoryType;
  title: string;
  message: string;
  normalizedDiffSummary: string;
  sourceUrl?: string;
  sourceTitle?: string;
  targetState?: string;
  targetCategory?: string;
  verificationStatus: SchemeVerificationStatus;
  deadlineConfirmedBySource?: boolean;
  previousVersionId?: string;
  newVersionId?: string;
  sourceId?: string;
  targetUserIds?: string[]; // Optional explicit test override; production discovers subscribers from DB/saved lists
}

export async function createAndProcessSchemeNotificationEvent(input: EmitNotificationEventInput): Promise<{
  status: 'PROCESSED' | 'DEDUPLICATED' | 'SKIPPED_UNVERIFIED' | 'SKIPPED_INVALID_SOURCE' | 'SKIPPED_UNCONFIRMED_DEADLINE';
  event?: NotificationEventRecord;
  createdNotifications: number;
}> {
  // Rule 1: Only VERIFIED or verified-official OUTDATED events qualify; NEVER DISCOVERED / UNDER_REVIEW / REJECTED
  if (input.verificationStatus !== 'VERIFIED' && input.verificationStatus !== 'OUTDATED') {
    return { status: 'SKIPPED_UNVERIFIED', createdNotifications: 0 };
  }

  // Rule 2: Must have a valid sovereign source URL
  if (!input.sourceUrl) {
    return { status: 'SKIPPED_INVALID_SOURCE', createdNotifications: 0 };
  }
  const ssrf = validateUrlForSsrf(input.sourceUrl);
  const reg = validateAndClassifyUrl(input.sourceUrl);
  if (!ssrf.isValid || !reg.isOfficial) {
    return { status: 'SKIPPED_INVALID_SOURCE', createdNotifications: 0 };
  }

  // Rule 3: Never assert deadline change without confirmed official deadline evidence
  if (input.eventType === 'DEADLINE_UPDATE' && !input.deadlineConfirmedBySource) {
    return { status: 'SKIPPED_UNCONFIRMED_DEADLINE', createdNotifications: 0 };
  }

  const fingerprint = buildNotificationChangeFingerprint({
    schemeKey: input.schemeKey,
    eventType: input.eventType,
    normalizedSummary: input.normalizedDiffSummary || input.message,
    sourceUrl: input.sourceUrl,
  });

  // Deduplication check in runtime store & DB
  const existingRuntime = runtimeNotificationEvents.find((e) => e.changeFingerprint === fingerprint);
  if (existingRuntime) {
    return { status: 'DEDUPLICATED', event: existingRuntime, createdNotifications: 0 };
  }

  const supabaseConfigured = getSupabaseConfigStatus().isConfigured;
  if (supabaseConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data: existingDb } = await supabase
        .from('notification_events')
        .select('id, processed_at')
        .eq('change_fingerprint', fingerprint)
        .maybeSingle();

      if (existingDb) {
        return { status: 'DEDUPLICATED', createdNotifications: 0 };
      }
    } catch {
      // Proceed to check insert
    }
  }

  const now = new Date().toISOString();
  const actionUrl = sanitizeNotificationActionUrl(`/schemes/${input.schemeKey || ''}`, input.schemeKey);

  let eventRecord: NotificationEventRecord = {
    id: randomUUID(),
    schemeKey: input.schemeKey,
    schemeName: input.schemeName,
    eventType: input.eventType,
    changeFingerprint: fingerprint,
    previousVersionId: input.previousVersionId,
    newVersionId: input.newVersionId,
    sourceId: input.sourceId,
    sourceUrl: input.sourceUrl,
    sourceTitle: input.sourceTitle,
    title: input.title.trim().slice(0, 180),
    message: input.message.trim().slice(0, 420),
    actionUrl,
    targetState: input.targetState || 'All India',
    targetCategory: input.targetCategory,
    verificationStatus: input.verificationStatus,
    createdAt: now,
  };

  if (supabaseConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data: inserted, error } = await supabase
        .from('notification_events')
        .insert({
          scheme_key: eventRecord.schemeKey || null,
          scheme_name: eventRecord.schemeName || null,
          event_type: eventRecord.eventType,
          change_fingerprint: eventRecord.changeFingerprint,
          source_url: eventRecord.sourceUrl || null,
          source_title: eventRecord.sourceTitle || null,
          title: eventRecord.title,
          message: eventRecord.message,
          action_url: eventRecord.actionUrl,
          target_state: eventRecord.targetState || null,
          target_category: eventRecord.targetCategory || null,
          verification_status: eventRecord.verificationStatus,
        })
        .select('id, created_at')
        .single();

      if (error && (error.code === '23505' || error.message?.includes('duplicate'))) {
        return { status: 'DEDUPLICATED', createdNotifications: 0 };
      }
      if (!error && inserted?.id) {
        eventRecord = { ...eventRecord, id: inserted.id, createdAt: inserted.created_at || now };
      }
    } catch (err: any) {
      console.warn('[Notifications] Failed inserting event in Supabase:', err?.message || err);
    }
  }

  runtimeNotificationEvents.unshift(eventRecord);

  const delivered = await dispatchNotificationsForVerifiedEvent(eventRecord, input.targetUserIds);
  return {
    status: 'PROCESSED',
    event: eventRecord,
    createdNotifications: delivered,
  };
}

async function gatherCandidateUsersAndSubscriptions(explicitUserIds?: string[]): Promise<{
  userIds: string[];
  prefsByUser: Map<string, NotificationPreferences>;
  savedByUser: Map<string, Set<string>>;
}> {
  const userSet = new Set<string>(explicitUserIds || []);
  const prefsByUser = new Map<string, NotificationPreferences>();
  const savedByUser = new Map<string, Set<string>>();

  for (const [uid, prefs] of runtimePreferencesByUser.entries()) {
    userSet.add(uid);
    prefsByUser.set(uid, prefs);
  }
  for (const [uid, set] of runtimeSavedSubsByUser.entries()) {
    userSet.add(uid);
    savedByUser.set(uid, new Set(set));
  }

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const [prefRes, savedRes, profileRes] = await Promise.all([
        supabase.from('notification_preferences').select('*'),
        supabase.from('saved_schemes').select('user_id, scheme_slug, scheme_id'),
        supabase.from('profiles').select('id'),
      ]);

      if (!profileRes.error && Array.isArray(profileRes.data)) {
        for (const p of profileRes.data) {
          if (p.id) userSet.add(p.id);
        }
      }

      if (!prefRes.error && Array.isArray(prefRes.data)) {
        for (const d of prefRes.data) {
          userSet.add(d.user_id);
          prefsByUser.set(d.user_id, {
            userId: d.user_id,
            enabled: Boolean(d.enabled),
            newSchemeAlerts: Boolean(d.new_scheme_alerts),
            schemeUpdateAlerts: Boolean(d.scheme_update_alerts),
            eligibilityAlerts: Boolean(d.eligibility_alerts),
            benefitAlerts: Boolean(d.benefit_alerts),
            deadlineAlerts: Boolean(d.deadline_alerts),
            documentAlerts: Boolean(d.document_alerts),
            preferredStates: Array.isArray(d.preferred_states) ? d.preferred_states : [],
            preferredCategories: Array.isArray(d.preferred_categories) ? d.preferred_categories : [],
            createdAt: d.created_at,
            updatedAt: d.updated_at,
          });
        }
      }

      if (!savedRes.error && Array.isArray(savedRes.data)) {
        for (const row of savedRes.data) {
          if (!row.user_id) continue;
          userSet.add(row.user_id);
          let set = savedByUser.get(row.user_id);
          if (!set) {
            set = new Set<string>();
            savedByUser.set(row.user_id, set);
          }
          if (row.scheme_slug) set.add(row.scheme_slug);
          if (row.scheme_id) set.add(row.scheme_id);
        }
      }
    } catch (err: any) {
      console.warn('[Notifications] Error gathering citizen subscriptions:', err?.message || err);
    }
  }

  return { userIds: Array.from(userSet), prefsByUser, savedByUser };
}

export async function dispatchNotificationsForVerifiedEvent(
  event: NotificationEventRecord,
  explicitUserIds?: string[]
): Promise<number> {
  if (event.verificationStatus !== 'VERIFIED' && event.verificationStatus !== 'OUTDATED') {
    return 0;
  }

  const { userIds, prefsByUser, savedByUser } = await gatherCandidateUsersAndSubscriptions(explicitUserIds);
  const now = new Date().toISOString();
  const rowsToInsert: CitizenNotification[] = [];

  for (const uid of userIds) {
    const prefs = prefsByUser.get(uid) || defaultPreferencesForUser(uid);
    const savedKeys = savedByUser.get(uid) || new Set<string>();

    if (!doesCitizenQualifyForEvent({ event, prefs, savedKeys })) {
      continue;
    }

    // In-memory deduplication check by (userId, eventFingerprint)
    let alreadyExists = false;
    for (const existing of runtimeNotificationsById.values()) {
      if (existing.userId === uid && existing.eventFingerprint === event.changeFingerprint) {
        alreadyExists = true;
        break;
      }
    }
    if (alreadyExists) continue;

    const notif: CitizenNotification = {
      id: randomUUID(),
      userId: uid,
      schemeKey: event.schemeKey,
      schemeName: event.schemeName,
      eventId: event.id,
      eventFingerprint: event.changeFingerprint,
      title: event.title,
      message: event.message,
      notificationType: event.eventType,
      sourceId: event.sourceId,
      sourceUrl: event.sourceUrl,
      sourceTitle: event.sourceTitle,
      verificationStatus: event.verificationStatus === 'OUTDATED' ? 'OUTDATED' : 'VERIFIED',
      actionUrl: event.actionUrl,
      isRead: false,
      createdAt: now,
    };

    runtimeNotificationsById.set(notif.id, notif);
    rowsToInsert.push(notif);
  }

  if (rowsToInsert.length > 0 && getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase.from('notifications').upsert(
        rowsToInsert.map((n) => ({
          id: n.id,
          user_id: n.userId,
          scheme_key: n.schemeKey || null,
          scheme_name: n.schemeName || null,
          event_id: n.eventId,
          event_fingerprint: n.eventFingerprint,
          title: n.title,
          message: n.message,
          notification_type: n.notificationType,
          source_url: n.sourceUrl || null,
          source_title: n.sourceTitle || null,
          verification_status: n.verificationStatus,
          action_url: n.actionUrl,
          is_read: false,
        })),
        { onConflict: 'user_id,event_fingerprint', ignoreDuplicates: true }
      );
    } catch (err: any) {
      console.warn('[Notifications] Supabase batch insert warning:', err?.message || err);
    }
  }

  event.processedAt = now;
  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase.from('notification_events').update({ processed_at: now }).eq('id', event.id);
    } catch {
      // Non-fatal
    }
  }

  return rowsToInsert.length;
}

/**
 * Re-processes any pending verified notification_events (called cleanly by Vercel Cron).
 */
export async function processPendingNotificationEvents(): Promise<{
  eventsScanned: number;
  notificationsDelivered: number;
}> {
  let eventsScanned = 0;
  let notificationsDelivered = 0;

  // Scan runtime unprocessed verified events
  for (const ev of runtimeNotificationEvents) {
    if (!ev.processedAt && (ev.verificationStatus === 'VERIFIED' || ev.verificationStatus === 'OUTDATED')) {
      eventsScanned += 1;
      notificationsDelivered += await dispatchNotificationsForVerifiedEvent(ev);
    }
  }

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data: pendingEvents } = await supabase
        .from('notification_events')
        .select('*')
        .is('processed_at', null)
        .in('verification_status', ['VERIFIED', 'OUTDATED'])
        .limit(20);

      if (Array.isArray(pendingEvents)) {
        for (const r of pendingEvents) {
          eventsScanned += 1;
          const mapped: NotificationEventRecord = {
            id: r.id,
            schemeId: r.scheme_id || undefined,
            schemeKey: r.scheme_key || undefined,
            schemeName: r.scheme_name || undefined,
            eventType: r.event_type,
            changeFingerprint: r.change_fingerprint,
            sourceUrl: r.source_url || undefined,
            sourceTitle: r.source_title || undefined,
            title: r.title,
            message: r.message,
            actionUrl: r.action_url,
            targetState: r.target_state || undefined,
            targetCategory: r.target_category || undefined,
            verificationStatus: r.verification_status,
            createdAt: r.created_at,
          };
          notificationsDelivered += await dispatchNotificationsForVerifiedEvent(mapped);
        }
      }
    } catch (err: any) {
      console.warn('[Notifications] Pending event processing error:', err?.message || err);
    }
  }

  return { eventsScanned, notificationsDelivered };
}

// ==============================================================================
// CITIZEN INBOX QUERIES & MUTATIONS (STRICT OWNER ISOLATION)
// ==============================================================================
function mapDbNotification(row: any): CitizenNotification {
  return {
    id: row.id,
    userId: row.user_id,
    schemeId: row.scheme_id || undefined,
    schemeKey: row.scheme_key || undefined,
    schemeName: row.scheme_name || undefined,
    eventId: row.event_id,
    eventFingerprint: row.event_fingerprint,
    title: row.title,
    message: row.message,
    notificationType: row.notification_type,
    sourceId: row.source_id || undefined,
    sourceUrl: row.source_url || undefined,
    sourceTitle: row.source_title || undefined,
    verificationStatus: row.verification_status || 'VERIFIED',
    actionUrl: row.action_url || '/schemes',
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
    readAt: row.read_at || undefined,
  };
}

export async function listUserNotifications(
  userId: string,
  filters: NotificationListFilters = {}
): Promise<{
  notifications: CitizenNotification[];
  total: number;
  unreadCount: number;
  page: number;
  totalPages: number;
  limit: number;
}> {
  const limit = Math.max(1, Math.min(50, filters.limit || 12));
  const page = Math.max(1, filters.page || 1);

  let allForUser: CitizenNotification[] = [];

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (!error && Array.isArray(data)) {
        allForUser = data.map(mapDbNotification);
      }
    } catch (err: any) {
      console.warn('[Notifications] Failed fetching DB notifications:', err?.message || err);
    }
  }

  // Merge runtime notifications for this specific userId (if DB offline or newly created in-process)
  const seenIds = new Set(allForUser.map((n) => n.id));
  for (const n of runtimeNotificationsById.values()) {
    if (n.userId === userId && !seenIds.has(n.id)) {
      allForUser.push(n);
    }
  }

  allForUser.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const unreadCount = allForUser.filter((n) => !n.isRead).length;

  const filtered = allForUser.filter((n) => {
    if (filters.filter === 'unread' && n.isRead) return false;
    if (filters.filter === 'read' && !n.isRead) return false;
    if (filters.filter === 'new_schemes' && n.notificationType !== 'NEW_SCHEME') return false;
    if (filters.filter === 'scheme_updates' && n.notificationType === 'NEW_SCHEME') return false;
    if (filters.category && filters.category !== 'ALL' && n.notificationType !== filters.category) return false;
    return true;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    notifications: paged,
    total,
    unreadCount,
    page: safePage,
    totalPages,
    limit,
  };
}

export async function getUserUnreadNotificationCount(userId: string): Promise<number> {
  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false);

      if (!error && typeof count === 'number') {
        return count;
      }
    } catch {
      // Fallback to in-memory count
    }
  }

  let unread = 0;
  for (const n of runtimeNotificationsById.values()) {
    if (n.userId === userId && !n.isRead) unread += 1;
  }
  return unread;
}

export async function markNotificationAsRead(
  userId: string,
  notificationId: string
): Promise<{ status: 'UPDATED' | 'NOT_FOUND' | 'FORBIDDEN'; notification?: CitizenNotification }> {
  const runtimeMatch = runtimeNotificationsById.get(notificationId);
  if (runtimeMatch && runtimeMatch.userId !== userId) {
    return { status: 'FORBIDDEN' };
  }

  const now = new Date().toISOString();
  if (runtimeMatch) {
    runtimeMatch.isRead = true;
    runtimeMatch.readAt = now;
  }

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data: existing } = await supabase
        .from('notifications')
        .select('id, user_id')
        .eq('id', notificationId)
        .maybeSingle();

      if (existing) {
        if (existing.user_id !== userId) {
          return { status: 'FORBIDDEN' };
        }
        const { data: updated } = await supabase
          .from('notifications')
          .update({ is_read: true, read_at: now })
          .eq('id', notificationId)
          .eq('user_id', userId)
          .select('*')
          .single();

        if (updated) {
          const mapped = mapDbNotification(updated);
          runtimeNotificationsById.set(mapped.id, mapped);
          return { status: 'UPDATED', notification: mapped };
        }
      }
    } catch (err: any) {
      console.warn('[Notifications] Mark read DB notice:', err?.message || err);
    }
  }

  if (runtimeMatch) {
    return { status: 'UPDATED', notification: runtimeMatch };
  }
  return { status: 'NOT_FOUND' };
}

export async function markAllNotificationsAsRead(userId: string): Promise<{ updatedCount: number }> {
  const now = new Date().toISOString();
  let updatedCount = 0;

  for (const n of runtimeNotificationsById.values()) {
    if (n.userId === userId && !n.isRead) {
      n.isRead = true;
      n.readAt = now;
      updatedCount += 1;
    }
  }

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: now })
        .eq('user_id', userId)
        .eq('is_read', false)
        .select('id');

      if (Array.isArray(data) && data.length > updatedCount) {
        updatedCount = data.length;
      }
    } catch (err: any) {
      console.warn('[Notifications] Mark all read DB notice:', err?.message || err);
    }
  }

  return { updatedCount };
}

export async function deleteUserNotification(
  userId: string,
  notificationId: string
): Promise<{ status: 'DELETED' | 'NOT_FOUND' | 'FORBIDDEN' }> {
  const runtimeMatch = runtimeNotificationsById.get(notificationId);
  if (runtimeMatch && runtimeMatch.userId !== userId) {
    return { status: 'FORBIDDEN' };
  }

  let deletedLocally = false;
  if (runtimeMatch) {
    runtimeNotificationsById.delete(notificationId);
    deletedLocally = true;
  }

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data: existing } = await supabase
        .from('notifications')
        .select('id, user_id')
        .eq('id', notificationId)
        .maybeSingle();

      if (existing) {
        if (existing.user_id !== userId) {
          return { status: 'FORBIDDEN' };
        }
        await supabase
          .from('notifications')
          .delete()
          .eq('id', notificationId)
          .eq('user_id', userId);
        return { status: 'DELETED' };
      }
    } catch (err: any) {
      console.warn('[Notifications] Delete notification DB notice:', err?.message || err);
    }
  }

  return deletedLocally ? { status: 'DELETED' } : { status: 'NOT_FOUND' };
}
