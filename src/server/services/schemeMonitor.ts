/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Scheduled Government Scheme Monitoring & Governance Service
 * Handles official government portal discovery (6h high-priority & 24h standard),
 * SSRF-guarded domain verification, deduplication, version snapshot tracking,
 * change-log auditing, admin review governance, and citizen saved schemes.
 */

import { Type } from '@google/genai';
import { getServerSupabase, getSupabaseConfigStatus } from '../supabase';
import { getGeminiConfigStatus, generateContentWithFallback, GEMINI_FLASH_MODEL } from './gemini';
import { validateAndClassifyUrl } from './officialSourceRegistry';
import { validateSourceLink } from './linkVerification';
import { executeTavilySearch, getTavilyConfigStatus, TavilySearchResultItem } from './tavily';
import { validateUrlForSsrf } from './urlVerification';
import {
  GovernmentScheme,
  SchemeJurisdiction,
  SchemeSourceRecord,
  SchemeStatus,
  SchemeVerificationStatus,
  appendRuntimeVersionAndChangeLog,
  enrichSchemeRecord,
  getAllEnrichedSchemes,
  normalizePortalCategory,
  upsertRuntimeSchemeRecord,
} from './schemeDiscovery';
import {
  NotificationCategoryType,
  createAndProcessSchemeNotificationEvent,
  isSubstantiveTextChange,
  registerRuntimeSavedSchemeSubscription,
  unregisterRuntimeSavedSchemeSubscription,
} from './notificationService';

export type MonitoringFrequency = 'HIGH_6H' | 'STANDARD_24H';

export interface MonitoredSourceTarget {
  id: string;
  name: string;
  domain: string;
  query: string;
  frequency: MonitoringFrequency;
  jurisdiction: SchemeJurisdiction;
  state?: string;
}

export const MONITORED_OFFICIAL_SOURCES: MonitoredSourceTarget[] = [
  {
    id: 'src-myscheme-latest',
    name: 'MyScheme National Portal',
    domain: 'myscheme.gov.in',
    query: 'site:myscheme.gov.in new government scheme eligibility benefits apply',
    frequency: 'HIGH_6H',
    jurisdiction: 'CENTRAL',
  },
  {
    id: 'src-pib-schemes',
    name: 'Press Information Bureau (PIB)',
    domain: 'pib.gov.in',
    query: 'site:pib.gov.in Cabinet approves new yojana welfare scheme launch',
    frequency: 'HIGH_6H',
    jurisdiction: 'CENTRAL',
  },
  {
    id: 'src-maharashtra-portal',
    name: 'Government of Maharashtra Portal & GRs',
    domain: 'maharashtra.gov.in',
    query: 'site:maharashtra.gov.in GR yojana scheme eligibility Maharashtra government resolution',
    frequency: 'HIGH_6H',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
  },
  {
    id: 'src-india-gov',
    name: 'National Portal of India',
    domain: 'india.gov.in',
    query: 'site:india.gov.in central government scheme launch citizen benefit',
    frequency: 'HIGH_6H',
    jurisdiction: 'CENTRAL',
  },
  {
    id: 'src-mahadbt-portal',
    name: 'MahaDBT Portal',
    domain: 'mahadbt.maharashtra.gov.in',
    query: 'site:mahadbt.maharashtra.gov.in scholarship scheme guidelines application dates',
    frequency: 'STANDARD_24H',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
  },
  {
    id: 'src-central-ministries',
    name: 'Central Ministry Scheme Portals',
    domain: 'pmkisan.gov.in',
    query: 'site:gov.in PM Vishwakarma OR PM Surya Ghar OR PM-KISAN OR Ayushman guidelines update',
    frequency: 'STANDARD_24H',
    jurisdiction: 'CENTRAL',
  },
];

export interface DiscoveryJobRecord {
  id: string;
  sourceName: string;
  frequency: 'HIGH_6H' | 'STANDARD_24H' | 'MANUAL';
  triggeredBy: 'VERCEL_CRON' | 'ADMIN_MANUAL';
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt: string;
  completedAt?: string;
  sourcesScanned: number;
  schemesDiscovered: number;
  schemesUpdated: number;
  errorLog?: string;
}

export interface SchemeVersionRecord {
  id: string;
  schemeId: string;
  versionNumber: number;
  changeSummary: string;
  changedFields: string[];
  snapshot: Partial<GovernmentScheme>;
  capturedAt: string;
  capturedBy?: string;
}

export interface SchemeChangeLogRecord {
  id: string;
  schemeId: string;
  changeType: 'DISCOVERED' | 'UPDATED' | 'APPROVED' | 'REJECTED' | 'OUTDATED' | 'EDITED';
  summary: string;
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  actorUserId?: string;
  detectedAt: string;
}

// Runtime governance stores (synchronized with Supabase when configured, safe fallback in offline tests)
const runtimeDiscoveryJobs: DiscoveryJobRecord[] = [];
const runtimeVersionHistory = new Map<string, SchemeVersionRecord[]>();
const runtimeChangeLogs: SchemeChangeLogRecord[] = [];
const runtimeSavedSchemesByUser = new Map<string, Set<string>>();

export function resetRuntimeGovernanceStores(): void {
  runtimeDiscoveryJobs.length = 0;
  runtimeVersionHistory.clear();
  runtimeChangeLogs.length = 0;
  runtimeSavedSchemesByUser.clear();
}

// ==============================================================================
// 1. DEDUPLICATION & DIFF ENGINE
// ==============================================================================
function normalizeUrlKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return `${parsed.hostname.replace(/^www\./, '').toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function slugifySchemeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function findExistingSchemeMatch(
  candidate: {
    externalId?: string;
    slug?: string;
    schemeName: string;
    officialUrl: string;
  },
  existingSchemes: GovernmentScheme[]
): GovernmentScheme | null {
  const normName = candidate.schemeName.trim().toLowerCase();
  const normSlug = (candidate.slug || slugifySchemeName(candidate.schemeName)).toLowerCase();
  const normUrl = normalizeUrlKey(candidate.officialUrl);

  for (const s of existingSchemes) {
    if (candidate.externalId && s.id === candidate.externalId) return s;
    if (s.slug.toLowerCase() === normSlug) return s;
    if (s.schemeName.trim().toLowerCase() === normName) return s;
    if (normalizeUrlKey(s.officialUrl) === normUrl && normName.length > 8) {
      // Exact official URL match paired with substantial token overlap
      const words = normName.split(/\s+/).filter((w) => w.length > 3);
      const existingLower = s.schemeName.toLowerCase();
      if (words.some((w) => existingLower.includes(w))) return s;
    }
  }
  return null;
}

export function diffSchemeSnapshot(
  existing: GovernmentScheme,
  incoming: Partial<GovernmentScheme>
): { changedFields: string[]; changeSummary: string } {
  const changedFields: string[] = [];

  if (incoming.benefits && incoming.benefits.trim() !== existing.benefits.trim()) {
    changedFields.push('benefits');
  }
  if (incoming.status && incoming.status !== existing.status) {
    changedFields.push('status');
  }
  if (incoming.applicationDeadline && incoming.applicationDeadline !== existing.applicationDeadline) {
    changedFields.push('applicationDeadline');
  }
  if (incoming.description && incoming.description.trim() !== existing.description.trim()) {
    changedFields.push('description');
  }
  if (
    incoming.eligibilityConditions &&
    JSON.stringify(incoming.eligibilityConditions) !== JSON.stringify(existing.eligibilityConditions)
  ) {
    changedFields.push('eligibilityConditions');
  }
  if (
    incoming.requiredDocuments &&
    JSON.stringify(incoming.requiredDocuments) !== JSON.stringify(existing.requiredDocuments)
  ) {
    changedFields.push('requiredDocuments');
  }

  const changeSummary =
    changedFields.length > 0
      ? `Updated fields detected from official source: ${changedFields.join(', ')}`
      : 'No substantive content differences detected.';

  return { changedFields, changeSummary };
}

// ==============================================================================
// 2. BOUNDED STRUCTURED EXTRACTION FROM OFFICIAL CONTENT
// ==============================================================================
async function extractStructuredSchemeCandidate(
  item: TavilySearchResultItem,
  target: MonitoredSourceTarget
): Promise<{
  schemeName: string;
  shortName?: string;
  administeringMinistry: string;
  jurisdiction: SchemeJurisdiction;
  state?: string;
  category: string;
  description: string;
  benefits: string;
  eligibilityConditions: string[];
  requiredDocuments: string[];
  launchDate?: string;
  applicationDeadline?: string;
  supportingExcerpt: string;
} | null> {
  const textBody = (item.raw_content || item.content || '').trim();
  const excerpt = textBody.slice(0, 320);

  if (textBody.length < 40 || !item.title || item.title.length < 6) {
    return null;
  }

  // Deterministic clean extraction when Gemini is unconfigured or offline
  if (!getGeminiConfigStatus().isConfigured) {
    const portalCat = normalizePortalCategory(undefined, `${item.title} ${excerpt}`);
    return {
      schemeName: item.title.replace(/\s+\|\s+.*$/, '').trim(),
      administeringMinistry: target.jurisdiction === 'STATE' ? `Government of ${target.state || 'State'}` : 'Government of India',
      jurisdiction: target.jurisdiction,
      state: target.state,
      category: portalCat.name,
      description: excerpt,
      benefits: excerpt,
      eligibilityConditions: ['Refer to linked official government notice for full statutory eligibility criteria.'],
      requiredDocuments: ['Aadhaar Card', 'Supporting eligibility documents per official portal'],
      launchDate: item.published_date || undefined,
      supportingExcerpt: excerpt,
    };
  }

  try {
    const response = await generateContentWithFallback({
      model: GEMINI_FLASH_MODEL,
      contents: `Extract structured government scheme metadata STRICTLY from this verified government excerpt.
Title: ${item.title}
URL: ${item.url}
Published: ${item.published_date || 'NOT_STATED'}
Content:
${textBody.slice(0, 3000)}

CRITICAL RULES:
- Return ONLY facts explicitly stated in Content/Title.
- If launchDate or applicationDeadline is NOT explicitly stated, leave it empty string "". Never invent dates.
- Keep description and benefits concise and citizen-friendly.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isGovernmentScheme: { type: Type.BOOLEAN },
            schemeName: { type: Type.STRING },
            shortName: { type: Type.STRING },
            administeringMinistry: { type: Type.STRING },
            category: { type: Type.STRING },
            description: { type: Type.STRING },
            benefits: { type: Type.STRING },
            eligibilityConditions: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredDocuments: { type: Type.ARRAY, items: { type: Type.STRING } },
            launchDate: { type: Type.STRING },
            applicationDeadline: { type: Type.STRING },
          },
          required: ['isGovernmentScheme', 'schemeName', 'administeringMinistry', 'description', 'benefits'],
        },
        temperature: 0.1,
      },
      timeoutMs: 6500,
    });

    const parsed = JSON.parse(response.text || '{}');
    if (!parsed.isGovernmentScheme || !parsed.schemeName) return null;

    const portalCat = normalizePortalCategory(parsed.category, parsed.schemeName);
    return {
      schemeName: parsed.schemeName.trim(),
      shortName: parsed.shortName?.trim() || undefined,
      administeringMinistry: parsed.administeringMinistry.trim(),
      jurisdiction: target.jurisdiction,
      state: target.state,
      category: portalCat.name,
      description: parsed.description.trim(),
      benefits: parsed.benefits.trim(),
      eligibilityConditions:
        Array.isArray(parsed.eligibilityConditions) && parsed.eligibilityConditions.length > 0
          ? parsed.eligibilityConditions
          : ['Refer to linked official government notice for detailed eligibility criteria.'],
      requiredDocuments:
        Array.isArray(parsed.requiredDocuments) && parsed.requiredDocuments.length > 0
          ? parsed.requiredDocuments
          : ['Identity proof and applicable official documents as required on the portal'],
      launchDate: parsed.launchDate && parsed.launchDate.length >= 4 ? parsed.launchDate : item.published_date || undefined,
      applicationDeadline:
        parsed.applicationDeadline && parsed.applicationDeadline.length >= 4 ? parsed.applicationDeadline : undefined,
      supportingExcerpt: excerpt,
    };
  } catch {
    const portalCat = normalizePortalCategory(undefined, `${item.title} ${excerpt}`);
    return {
      schemeName: item.title.replace(/\s+\|\s+.*$/, '').trim(),
      administeringMinistry: target.jurisdiction === 'STATE' ? `Government of ${target.state || 'State'}` : 'Government of India',
      jurisdiction: target.jurisdiction,
      state: target.state,
      category: portalCat.name,
      description: excerpt,
      benefits: excerpt,
      eligibilityConditions: ['Refer to linked official government notice for full statutory eligibility criteria.'],
      requiredDocuments: ['Aadhaar Card', 'Supporting eligibility documents per official portal'],
      launchDate: item.published_date || undefined,
      supportingExcerpt: excerpt,
    };
  }
}

// ==============================================================================
// 3. PERSISTENCE HELPERS (SUPABASE + IN-MEMORY SAFE FALLBACK)
// ==============================================================================
async function persistSchemeToDb(scheme: GovernmentScheme, sources: SchemeSourceRecord[]): Promise<void> {
  upsertRuntimeSchemeRecord({ ...scheme, sources });

  if (!getSupabaseConfigStatus().isConfigured) return;
  try {
    const supabase = getServerSupabase();
    await supabase.from('schemes').upsert(
      {
        id: scheme.id,
        scheme_name: scheme.schemeName,
        short_name: scheme.shortName || null,
        slug: scheme.slug,
        administering_ministry: scheme.administeringMinistry,
        department: scheme.department || null,
        jurisdiction: scheme.jurisdiction,
        state: scheme.state || null,
        category: scheme.portalCategoryName || scheme.category,
        beneficiary_type: scheme.beneficiaryType || null,
        verification_status: scheme.verificationStatus || 'DISCOVERED',
        is_featured: Boolean(scheme.isFeatured),
        launch_date: scheme.launchDate || null,
        application_start_date: scheme.applicationStartDate || null,
        application_deadline: scheme.applicationDeadline || null,
        last_checked_at: scheme.lastCheckedAt || new Date().toISOString(),
        illustration_key: scheme.illustrationKey || scheme.portalCategorySlug || null,
        description: scheme.description,
        benefits: scheme.benefits,
        eligibility_conditions: scheme.eligibilityConditions,
        required_documents: scheme.requiredDocuments,
        application_procedure: scheme.applicationProcedure,
        official_url: scheme.officialUrl,
        source_citations: scheme.sourceCitations,
        status: scheme.status,
        last_verified_date: scheme.lastVerifiedDate,
      },
      { onConflict: 'id' }
    );

    if (sources.length > 0) {
      await supabase.from('scheme_sources').upsert(
        sources.map((src) => ({
          id: src.id,
          scheme_id: scheme.id,
          title: src.title,
          url: src.url,
          publishing_department: src.publishingDepartment,
          source_type: src.sourceType,
          publication_date: src.publicationDate || null,
          retrieved_at: src.retrievedAt,
          last_verified_at: src.lastVerifiedAt || null,
          supporting_excerpt: src.supportingExcerpt,
          verification_status: src.verificationStatus,
        })),
        { onConflict: 'id' }
      );
    }
  } catch (err: any) {
    console.warn('[SchemeMonitor] Failed persisting scheme to Supabase:', err?.message || err);
  }
}

async function recordVersionAndChangeLog(params: {
  scheme: GovernmentScheme;
  changeType: SchemeChangeLogRecord['changeType'];
  changeSummary: string;
  changedFields: string[];
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  actorUserId?: string;
}): Promise<void> {
  const existingVersions = runtimeVersionHistory.get(params.scheme.id) || [];
  const nextVersionNumber = (existingVersions[0]?.versionNumber || 0) + 1;

  const versionRow: SchemeVersionRecord = {
    id: `ver-${params.scheme.id}-${nextVersionNumber}-${Date.now()}`,
    schemeId: params.scheme.id,
    versionNumber: nextVersionNumber,
    changeSummary: params.changeSummary,
    changedFields: params.changedFields,
    snapshot: {
      schemeName: params.scheme.schemeName,
      benefits: params.scheme.benefits,
      status: params.scheme.status,
      verificationStatus: params.scheme.verificationStatus,
      eligibilityConditions: params.scheme.eligibilityConditions,
      requiredDocuments: params.scheme.requiredDocuments,
      applicationDeadline: params.scheme.applicationDeadline,
      officialUrl: params.scheme.officialUrl,
    },
    capturedAt: new Date().toISOString(),
    capturedBy: params.actorUserId || 'scheme-monitor',
  };
  runtimeVersionHistory.set(params.scheme.id, [versionRow, ...existingVersions]);

  const changeLogRow: SchemeChangeLogRecord = {
    id: `chg-${params.scheme.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    schemeId: params.scheme.id,
    changeType: params.changeType,
    summary: params.changeSummary,
    previousValues: params.previousValues,
    newValues: params.newValues,
    actorUserId: params.actorUserId,
    detectedAt: new Date().toISOString(),
  };
  runtimeChangeLogs.unshift(changeLogRow);
  appendRuntimeVersionAndChangeLog({
    schemeId: params.scheme.id,
    version: {
      id: versionRow.id,
      versionNumber: versionRow.versionNumber,
      changeSummary: versionRow.changeSummary,
      changedFields: versionRow.changedFields,
      capturedAt: versionRow.capturedAt,
    },
    changeLog: {
      id: changeLogRow.id,
      changeType: changeLogRow.changeType,
      summary: changeLogRow.summary,
      detectedAt: changeLogRow.detectedAt,
    },
  });

  if (!getSupabaseConfigStatus().isConfigured) return;
  try {
    const supabase = getServerSupabase();
    await Promise.all([
      supabase.from('scheme_versions').insert({
        scheme_id: params.scheme.id,
        version_number: nextVersionNumber,
        snapshot_json: versionRow.snapshot,
        changed_fields: params.changedFields,
        change_summary: params.changeSummary,
        captured_by: params.actorUserId || null,
      }),
      supabase.from('scheme_change_logs').insert({
        scheme_id: params.scheme.id,
        change_type: params.changeType,
        summary: params.changeSummary,
        previous_values: params.previousValues || null,
        new_values: params.newValues || null,
        actor_user_id: params.actorUserId || null,
      }),
    ]);
  } catch (err: any) {
    console.warn('[SchemeMonitor] Failed recording version/change log:', err?.message || err);
  }
}

// ==============================================================================
// 4. SCHEDULED DISCOVERY & UPDATE MONITORING WORKER
// Triggered by Vercel Cron (/api/v1/cron/schemes-monitor) or Admin Trigger
// ==============================================================================
export async function runScheduledSchemeMonitoring(options?: {
  frequency?: MonitoringFrequency | 'ALL';
  triggeredBy?: 'VERCEL_CRON' | 'ADMIN_MANUAL';
  actorUserId?: string;
  skipLiveProbe?: boolean;
  mockCandidates?: Array<{
    targetId?: string;
    item: TavilySearchResultItem;
  }>;
}): Promise<DiscoveryJobRecord> {
  const startedAt = new Date().toISOString();
  const freqLabel = options?.frequency && options.frequency !== 'ALL' ? options.frequency : 'HIGH_6H';
  const job: DiscoveryJobRecord = {
    id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sourceName:
      options?.frequency && options.frequency !== 'ALL'
        ? `Official Sources (${options.frequency})`
        : 'All Official Monitored Sources',
    frequency: options?.triggeredBy === 'ADMIN_MANUAL' ? 'MANUAL' : freqLabel,
    triggeredBy: options?.triggeredBy || 'VERCEL_CRON',
    status: 'RUNNING',
    startedAt,
    sourcesScanned: 0,
    schemesDiscovered: 0,
    schemesUpdated: 0,
  };

  runtimeDiscoveryJobs.unshift(job);

  let dbJobId: string | null = null;
  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data } = await supabase
        .from('scheme_discovery_jobs')
        .insert({
          source_name: job.sourceName,
          frequency: job.frequency,
          triggered_by: job.triggeredBy,
          status: 'RUNNING',
          started_at: startedAt,
        })
        .select('id')
        .single();
      if (data?.id) dbJobId = data.id;
    } catch {
      // Proceed even if logging insert fails
    }
  }

  try {
    const existingSchemes = await getAllEnrichedSchemes({ includeRejected: true, includeNonVerified: true });
    const targets = MONITORED_OFFICIAL_SOURCES.filter((t) =>
      !options?.frequency || options.frequency === 'ALL' ? true : t.frequency === options.frequency
    );

    const candidatePairs: Array<{ target: MonitoredSourceTarget; item: TavilySearchResultItem }> = [];

    if (options?.mockCandidates && options.mockCandidates.length > 0) {
      for (const mc of options.mockCandidates) {
        const matchedTarget = targets.find((t) => t.id === mc.targetId) || targets[0] || MONITORED_OFFICIAL_SOURCES[0];
        candidatePairs.push({ target: matchedTarget, item: mc.item });
      }
      job.sourcesScanned = targets.length;
    } else if (getTavilyConfigStatus().isConfigured) {
      for (const target of targets) {
        job.sourcesScanned += 1;
        try {
          const searchResp = await executeTavilySearch(target.query, { timeoutMs: 6500 });
          for (const resItem of searchResp.results || []) {
            candidatePairs.push({ target, item: resItem });
          }
        } catch (err: any) {
          console.warn(`[SchemeMonitor] Source query warning (${target.domain}):`, err?.message || err);
        }
      }
    } else {
      job.sourcesScanned = targets.length;
      job.errorLog = 'Tavily API key is not configured; scanned canonical baseline registry freshness only.';
    }

    const nowIso = new Date().toISOString();

    for (const { target, item } of candidatePairs) {
      // Strict SSRF + Sovereign Official Domain Guardrail BEFORE ingestion
      const ssrf = validateUrlForSsrf(item.url);
      const reg = validateAndClassifyUrl(item.url);
      if (!ssrf.isValid || !reg.isOfficial) {
        continue; // Strictly reject non-.gov.in / private / unsafe URLs
      }

      if (!options?.skipLiveProbe) {
        const probe = await validateSourceLink(item.url, { timeoutMs: 4000 });
        if (probe.verificationStatus === 'REJECTED_UNSAFE' || probe.verificationStatus === 'UNAVAILABLE' || probe.verificationStatus === 'SOFT_ERROR') {
          continue;
        }
      }

      const extracted = await extractStructuredSchemeCandidate(item, target);
      if (!extracted) continue;

      const existing = findExistingSchemeMatch(
        { schemeName: extracted.schemeName, officialUrl: item.url },
        existingSchemes
      );

      if (!existing) {
        // Brand-new discovered scheme: NEVER auto-publish as VERIFIED!
        const newId = `sch-mon-${slugifySchemeName(extracted.schemeName).slice(0, 40)}-${Date.now().toString(36)}`;
        const portalCat = normalizePortalCategory(extracted.category, extracted.schemeName);
        const newSource: SchemeSourceRecord = {
          id: `${newId}-src-1`,
          schemeId: newId,
          title: item.title,
          url: item.url,
          publishingDepartment: reg.issuingAuthority || extracted.administeringMinistry,
          sourceType: item.url.includes('pib.gov.in') ? 'PRESS_RELEASE' : 'OFFICIAL_PORTAL',
          publicationDate: extracted.launchDate,
          retrievedAt: nowIso,
          supportingExcerpt: extracted.supportingExcerpt,
          verificationStatus: 'DISCOVERED',
        };

        const newScheme = enrichSchemeRecord({
          id: newId,
          schemeName: extracted.schemeName,
          shortName: extracted.shortName,
          slug: slugifySchemeName(extracted.schemeName),
          administeringMinistry: extracted.administeringMinistry,
          jurisdiction: extracted.jurisdiction,
          state: extracted.state,
          category: portalCat.name,
          portalCategorySlug: portalCat.slug,
          portalCategoryName: portalCat.name,
          verificationStatus: 'DISCOVERED', // Strict non-auto-publish guardrail
          isFeatured: false,
          launchDate: extracted.launchDate,
          applicationDeadline: extracted.applicationDeadline,
          lastCheckedAt: nowIso,
          description: extracted.description,
          benefits: extracted.benefits,
          eligibilityConditions: extracted.eligibilityConditions,
          requiredDocuments: extracted.requiredDocuments,
          applicationProcedure: {
            mode: 'ONLINE',
            steps: ['Review the official notice and apply through the authorized government portal link below.'],
            officialPortalUrl: item.url,
          },
          officialUrl: item.url,
          sourceCitations: [
            {
              title: item.title,
              url: item.url,
              domain: reg.hostname || target.domain,
              issuingAuthority: reg.issuingAuthority || extracted.administeringMinistry,
            },
          ],
          sources: [newSource],
          status: 'ACTIVE',
          lastVerifiedDate: nowIso,
        });

        await persistSchemeToDb(newScheme, [newSource]);
        existingSchemes.push(newScheme);
        await recordVersionAndChangeLog({
          scheme: newScheme,
          changeType: 'DISCOVERED',
          changeSummary: `Discovered candidate scheme from ${target.domain}; pending admin verification.`,
          changedFields: ['initialDiscovery'],
          newValues: { verificationStatus: 'DISCOVERED', officialUrl: item.url },
          actorUserId: options?.actorUserId,
        });
        job.schemesDiscovered += 1;
      } else {
        // Existing scheme: check for diffs and create version snapshot if changed
        const diff = diffSchemeSnapshot(existing, {
          benefits: extracted.benefits,
          eligibilityConditions: extracted.eligibilityConditions,
          applicationDeadline: extracted.applicationDeadline,
        });

        const updatedScheme = enrichSchemeRecord({
          ...existing,
          lastCheckedAt: nowIso,
          applicationDeadline: extracted.applicationDeadline || existing.applicationDeadline,
          benefits: diff.changedFields.includes('benefits') ? extracted.benefits : existing.benefits,
          verificationStatus:
            diff.changedFields.length > 0 && existing.verificationStatus === 'VERIFIED'
              ? 'UNDER_REVIEW'
              : existing.verificationStatus,
        });

        if (diff.changedFields.length > 0) {
          await persistSchemeToDb(updatedScheme, existing.sources || []);
          await recordVersionAndChangeLog({
            scheme: updatedScheme,
            changeType: 'UPDATED',
            changeSummary: diff.changeSummary,
            changedFields: diff.changedFields,
            previousValues: { benefits: existing.benefits, applicationDeadline: existing.applicationDeadline },
            newValues: { benefits: updatedScheme.benefits, applicationDeadline: updatedScheme.applicationDeadline },
            actorUserId: options?.actorUserId,
          });
          job.schemesUpdated += 1;
        }
      }
    }

    job.status = 'COMPLETED';
    job.completedAt = new Date().toISOString();
  } catch (err: any) {
    job.status = 'FAILED';
    job.completedAt = new Date().toISOString();
    job.errorLog = err?.message || 'Unexpected error during monitoring execution.';
  }

  if (dbJobId && getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase
        .from('scheme_discovery_jobs')
        .update({
          status: job.status,
          completed_at: job.completedAt || new Date().toISOString(),
          sources_scanned: job.sourcesScanned,
          schemes_discovered: job.schemesDiscovered,
          schemes_updated: job.schemesUpdated,
          error_log: job.errorLog || null,
        })
        .eq('id', dbJobId);
    } catch {
      // Safe non-fatal logging
    }
  }

  return job;
}

// ==============================================================================
// 5. ADMIN GOVERNANCE, ROLE ENFORCEMENT & CITIZEN SAVED SCHEMES
// ==============================================================================
export async function checkUserIsAdmin(userId?: string | null, email?: string | null): Promise<boolean> {
  if (!userId) return false;

  const adminAllowlist = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (email && adminAllowlist.includes(email.trim().toLowerCase())) {
    return true;
  }

  if (!getSupabaseConfigStatus().isConfigured) {
    return false;
  }

  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data?.role === 'admin') {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export async function getMonitoringStatusAndJobs(limit = 20): Promise<{
  monitoredSources: MonitoredSourceTarget[];
  jobs: DiscoveryJobRecord[];
  recentChanges: SchemeChangeLogRecord[];
}> {
  let dbJobs: DiscoveryJobRecord[] = [];
  let dbChanges: SchemeChangeLogRecord[] = [];

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const [jobsRes, chgRes] = await Promise.all([
        supabase.from('scheme_discovery_jobs').select('*').order('started_at', { ascending: false }).limit(limit),
        supabase.from('scheme_change_logs').select('*').order('detected_at', { ascending: false }).limit(limit),
      ]);

      if (!jobsRes.error && Array.isArray(jobsRes.data)) {
        dbJobs = jobsRes.data.map((j: any) => ({
          id: j.id,
          sourceName: j.source_name,
          frequency: j.frequency,
          triggeredBy: j.triggered_by,
          status: j.status,
          startedAt: j.started_at,
          completedAt: j.completed_at || undefined,
          sourcesScanned: j.sources_scanned || 0,
          schemesDiscovered: j.schemes_discovered || 0,
          schemesUpdated: j.schemes_updated || 0,
          errorLog: j.error_log || undefined,
        }));
      }

      if (!chgRes.error && Array.isArray(chgRes.data)) {
        dbChanges = chgRes.data.map((c: any) => ({
          id: c.id,
          schemeId: c.scheme_id,
          changeType: c.change_type,
          summary: c.summary,
          previousValues: c.previous_values || undefined,
          newValues: c.new_values || undefined,
          actorUserId: c.actor_user_id || undefined,
          detectedAt: c.detected_at,
        }));
      }
    } catch {
      // Fallback safely to runtime logs
    }
  }

  const jobs = [...runtimeDiscoveryJobs, ...dbJobs]
    .filter((j, idx, arr) => arr.findIndex((x) => x.id === j.id) === idx)
    .slice(0, limit);

  const recentChanges = [...runtimeChangeLogs, ...dbChanges]
    .filter((c, idx, arr) => arr.findIndex((x) => x.id === c.id) === idx)
    .slice(0, limit);

  return {
    monitoredSources: MONITORED_OFFICIAL_SOURCES,
    jobs,
    recentChanges,
  };
}

export async function listAdminGovernanceSchemes(filter?: {
  verificationStatus?: SchemeVerificationStatus | 'ALL';
}): Promise<GovernmentScheme[]> {
  const all = await getAllEnrichedSchemes({ includeRejected: true, includeNonVerified: true });
  const filtered =
    filter?.verificationStatus && filter.verificationStatus !== 'ALL'
      ? all.filter((s) => s.verificationStatus === filter.verificationStatus)
      : all;

  // Put pending DISCOVERED / UNDER_REVIEW first for admin triage
  const priority: Record<SchemeVerificationStatus, number> = {
    DISCOVERED: 0,
    UNDER_REVIEW: 1,
    OUTDATED: 2,
    VERIFIED: 3,
    REJECTED: 4,
  };
  return filtered.sort((a, b) => {
    const pa = priority[a.verificationStatus || 'VERIFIED'] ?? 3;
    const pb = priority[b.verificationStatus || 'VERIFIED'] ?? 3;
    if (pa !== pb) return pa - pb;
    return Date.parse(b.lastCheckedAt || b.lastVerifiedDate) - Date.parse(a.lastCheckedAt || a.lastVerifiedDate);
  });
}

export async function adminReviewOrUpdateScheme(params: {
  schemeId: string;
  actorUserId: string;
  action: 'APPROVE' | 'REJECT' | 'MARK_OUTDATED' | 'MARK_UNDER_REVIEW' | 'EDIT';
  reason?: string;
  patch?: {
    schemeName?: string;
    benefits?: string;
    description?: string;
    status?: SchemeStatus;
    isFeatured?: boolean;
    launchDate?: string;
    applicationStartDate?: string;
    applicationDeadline?: string;
    eligibilityConditions?: string[];
    requiredDocuments?: string[];
  };
}): Promise<{ scheme: GovernmentScheme; versionRecorded: boolean } | null> {
  const all = await getAllEnrichedSchemes({ includeRejected: true, includeNonVerified: true });
  const existing = all.find((s) => s.id === params.schemeId || s.slug === params.schemeId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  let nextVerificationStatus: SchemeVerificationStatus = existing.verificationStatus || 'VERIFIED';
  let nextLifecycleStatus: SchemeStatus = existing.status;
  let changeType: SchemeChangeLogRecord['changeType'] = 'EDITED';

  if (params.action === 'APPROVE') {
    nextVerificationStatus = 'VERIFIED';
    if (nextLifecycleStatus === 'UNKNOWN') nextLifecycleStatus = 'ACTIVE';
    changeType = 'APPROVED';
  } else if (params.action === 'REJECT') {
    nextVerificationStatus = 'REJECTED';
    changeType = 'REJECTED';
  } else if (params.action === 'MARK_OUTDATED') {
    nextVerificationStatus = 'OUTDATED';
    nextLifecycleStatus = 'CLOSED';
    changeType = 'OUTDATED';
  } else if (params.action === 'MARK_UNDER_REVIEW') {
    nextVerificationStatus = 'UNDER_REVIEW';
    changeType = 'EDITED';
  }

  const patch = params.patch || {};
  const updated = enrichSchemeRecord({
    ...existing,
    schemeName: patch.schemeName?.trim() || existing.schemeName,
    benefits: patch.benefits?.trim() || existing.benefits,
    description: patch.description?.trim() || existing.description,
    status: patch.status || nextLifecycleStatus,
    isFeatured: patch.isFeatured !== undefined ? patch.isFeatured : existing.isFeatured,
    launchDate: patch.launchDate !== undefined ? patch.launchDate || undefined : existing.launchDate,
    applicationStartDate:
      patch.applicationStartDate !== undefined ? patch.applicationStartDate || undefined : existing.applicationStartDate,
    applicationDeadline:
      patch.applicationDeadline !== undefined ? patch.applicationDeadline || undefined : existing.applicationDeadline,
    eligibilityConditions: patch.eligibilityConditions || existing.eligibilityConditions,
    requiredDocuments: patch.requiredDocuments || existing.requiredDocuments,
    verificationStatus: nextVerificationStatus,
    lastVerifiedDate: params.action === 'APPROVE' ? nowIso : existing.lastVerifiedDate,
    lastCheckedAt: nowIso,
  });

  const updatedSources = (updated.sources || []).map((src) => ({
    ...src,
    verificationStatus: nextVerificationStatus,
    lastVerifiedAt: params.action === 'APPROVE' ? nowIso : src.lastVerifiedAt,
  }));

  await persistSchemeToDb(updated, updatedSources);

  const summaryPrefix = params.reason ? `${params.action}: ${params.reason}` : `Admin action ${params.action}`;
  await recordVersionAndChangeLog({
    scheme: updated,
    changeType,
    changeSummary: summaryPrefix,
    changedFields: [
      'verificationStatus',
      ...Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined),
    ],
    previousValues: {
      verificationStatus: existing.verificationStatus,
      status: existing.status,
      benefits: existing.benefits,
    },
    newValues: {
      verificationStatus: updated.verificationStatus,
      status: updated.status,
      benefits: updated.benefits,
    },
    actorUserId: params.actorUserId,
  });

  // Trigger evidence-backed citizen notifications ONLY when verified / official-outdated
  const isNewVerifiedScheme =
    params.action === 'APPROVE' && existing.verificationStatus === 'DISCOVERED';
  const isVerifiedUpdate =
    (params.action === 'APPROVE' && existing.verificationStatus === 'UNDER_REVIEW') ||
    (params.action === 'EDIT' && updated.verificationStatus === 'VERIFIED') ||
    (params.action === 'MARK_OUTDATED' && existing.verificationStatus === 'VERIFIED');

  if (isNewVerifiedScheme) {
    await createAndProcessSchemeNotificationEvent({
      schemeKey: updated.id,
      schemeName: updated.schemeName,
      eventType: 'NEW_SCHEME',
      title: `New Verified Scheme: ${updated.schemeName}`,
      message: `${updated.schemeName} (${updated.administeringMinistry}) has been verified and added to the official directory. ${updated.benefits}`.slice(0, 380),
      normalizedDiffSummary: `new:${updated.id}:${updated.benefits}`,
      sourceUrl: updated.officialUrl,
      sourceTitle: updated.sourceCitations[0]?.title || updated.schemeName,
      targetState: updated.state || 'All India',
      targetCategory: updated.portalCategorySlug || updated.category,
      verificationStatus: updated.verificationStatus || 'VERIFIED',
    });
  } else if (isVerifiedUpdate) {
    const benefitsChanged = isSubstantiveTextChange(existing.benefits, updated.benefits);
    const deadlineChanged = isSubstantiveTextChange(
      existing.applicationDeadline,
      updated.applicationDeadline
    );
    const eligibilityChanged = isSubstantiveTextChange(
      existing.eligibilityConditions.join(' | '),
      updated.eligibilityConditions.join(' | ')
    );
    const docsChanged = isSubstantiveTextChange(
      existing.requiredDocuments.join(' | '),
      updated.requiredDocuments.join(' | ')
    );
    const statusChanged = existing.status !== updated.status;

    if (
      benefitsChanged ||
      deadlineChanged ||
      eligibilityChanged ||
      docsChanged ||
      statusChanged ||
      params.action === 'MARK_OUTDATED'
    ) {
      let eventType: NotificationCategoryType = 'SCHEME_UPDATE';
      let title = `Verified Scheme Update: ${updated.schemeName}`;
      let detailMsg = updated.benefits;

      if (deadlineChanged) {
        eventType = 'DEADLINE_UPDATE';
        title = `Deadline Update: ${updated.schemeName}`;
        detailMsg = `Verified application deadline updated to ${updated.applicationDeadline}.`;
      } else if (benefitsChanged) {
        eventType = 'BENEFIT_CHANGE';
        title = `Benefit Update: ${updated.schemeName}`;
        detailMsg = `Updated benefits: ${updated.benefits}`;
      } else if (eligibilityChanged) {
        eventType = 'ELIGIBILITY_CHANGE';
        title = `Eligibility Update: ${updated.schemeName}`;
        detailMsg = 'Official eligibility criteria for this scheme have been updated.';
      } else if (docsChanged) {
        eventType = 'DOCUMENT_CHANGE';
        title = `Document Requirement Update: ${updated.schemeName}`;
        detailMsg = 'Required citizen application documents for this scheme have been updated.';
      } else if (params.action === 'MARK_OUTDATED' || statusChanged) {
        eventType = 'GOVERNMENT_NOTIFICATION';
        title = `Official Status Notice: ${updated.schemeName}`;
        detailMsg =
          params.action === 'MARK_OUTDATED'
            ? `${updated.schemeName} has been marked outdated/closed based on official records.`
            : `${updated.schemeName} operational status updated to ${updated.status}.`;
      }

      await createAndProcessSchemeNotificationEvent({
        schemeKey: updated.id,
        schemeName: updated.schemeName,
        eventType,
        title,
        message: detailMsg.slice(0, 380),
        normalizedDiffSummary: `${eventType}:${updated.id}:${updated.benefits}:${updated.applicationDeadline || ''}:${updated.status}`,
        sourceUrl: updated.officialUrl,
        sourceTitle: updated.sourceCitations[0]?.title || updated.schemeName,
        targetState: updated.state || 'All India',
        targetCategory: updated.portalCategorySlug || updated.category,
        verificationStatus: updated.verificationStatus || 'VERIFIED',
        deadlineConfirmedBySource: deadlineChanged,
      });
    }
  }

  return { scheme: updated, versionRecorded: true };
}

export async function listSavedSchemesForUser(userId: string): Promise<{
  savedIds: string[];
  schemes: GovernmentScheme[];
}> {
  const savedSet = new Set<string>(runtimeSavedSchemesByUser.get(userId) || []);

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data, error } = await supabase
        .from('saved_schemes')
        .select('scheme_slug, scheme_id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const key = row.scheme_slug || row.scheme_id;
          if (key) {
            savedSet.add(key);
            registerRuntimeSavedSchemeSubscription(userId, key);
          }
        }
      }
    } catch (err: any) {
      console.warn('[SavedSchemes] Failed listing saved schemes:', err?.message || err);
    }
  }

  const all = await getAllEnrichedSchemes();
  const savedIds = Array.from(savedSet);
  const schemes = all.filter((s) => savedSet.has(s.id) || savedSet.has(s.slug));
  return { savedIds, schemes };
}

export async function saveSchemeForUser(userId: string, schemeId: string): Promise<string[]> {
  let set = runtimeSavedSchemesByUser.get(userId);
  if (!set) {
    set = new Set<string>();
    runtimeSavedSchemesByUser.set(userId, set);
  }
  set.add(schemeId);
  registerRuntimeSavedSchemeSubscription(userId, schemeId);

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase.from('saved_schemes').upsert(
        {
          user_id: userId,
          scheme_slug: schemeId,
        },
        { onConflict: 'user_id,scheme_slug' }
      );
    } catch (err: any) {
      console.warn('[SavedSchemes] Failed saving scheme:', err?.message || err);
    }
  }

  return Array.from(set);
}

export async function unsaveSchemeForUser(userId: string, schemeId: string): Promise<string[]> {
  const set = runtimeSavedSchemesByUser.get(userId);
  if (set) {
    set.delete(schemeId);
  }
  unregisterRuntimeSavedSchemeSubscription(userId, schemeId);

  if (getSupabaseConfigStatus().isConfigured) {
    try {
      const supabase = getServerSupabase();
      await supabase
        .from('saved_schemes')
        .delete()
        .eq('user_id', userId)
        .eq('scheme_slug', schemeId);
    } catch (err: any) {
      console.warn('[SavedSchemes] Failed unsaving scheme:', err?.message || err);
    }
  }

  return Array.from(set || []);
}
