/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Tavily Search API Source Discovery Provider
 * Integrates Tavily Search with targeted query generation, scheme-isolated caching,
 * post-retrieval relevance scoring, publication freshness detection, and live link verification.
 */

import dotenv from 'dotenv';
dotenv.config();

import {
  DiscoveredSource,
  DiscoveryResult,
  GroundingStatus,
} from './sourceDiscovery';
import {
  validateAndClassifyUrl,
  getOfficialSearchDomains,
} from './officialSourceRegistry';
import { discoverPibFactCheck } from './pibFactCheck';
import {
  SchemeIdentity,
  validatePostRetrievalIdentity,
} from './schemeIdentityResolver';
import {
  normalizeSourceUrl,
  validateSourceLinksBatch,
} from './linkVerification';

export interface TavilySearchResultItem {
  title: string;
  url: string;
  content: string; // Search snippet
  raw_content?: string; // Full extracted page content when include_raw_content=true
  score?: number;
  published_date?: string;
}

export interface TavilySearchApiResponse {
  query: string;
  answer?: string;
  results: TavilySearchResultItem[];
  response_time?: number;
}

export interface TavilyDiscoveryOptions {
  mockResults?: TavilySearchResultItem[];
  mockError?: { status: number; message: string };
  timeoutMs?: number;
  skipLiveLinkProbe?: boolean;
  bypassCache?: boolean;
  schemeIdentity?: Partial<SchemeIdentity>;
}

export class TavilySearchError extends Error {
  public statusCode?: number;
  public isRateLimit: boolean;
  public isTimeout: boolean;

  constructor(message: string, statusCode?: number, isRateLimit: boolean = false, isTimeout: boolean = false) {
    super(message);
    this.name = 'TavilySearchError';
    this.statusCode = statusCode;
    this.isRateLimit = isRateLimit || statusCode === 429;
    this.isTimeout = isTimeout || statusCode === 504;
  }
}

/**
 * Validates Tavily API configuration status without exposing secrets.
 */
export function getTavilyConfigStatus(): {
  isConfigured: boolean;
  message: string;
} {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    return {
      isConfigured: false,
      message: 'TAVILY_NOT_CONFIGURED: TAVILY_API_KEY environment variable is missing or empty.',
    };
  }

  return {
    isConfigured: true,
    message: 'Tavily Search API is configured.',
  };
}

/**
 * Redacts any API keys before logging or surfacing errors.
 */
function redactSecrets(text: unknown): string {
  const str = typeof text === 'string' ? text : JSON.stringify(text || '');
  return str
    .replace(/tvly-[a-zA-Z0-9_-]{6,}/g, 'tvly-[REDACTED]')
    .replace(/AIza[a-zA-Z0-9_-]{12,}/g, 'AIza[REDACTED]');
}

// ==============================================================================
// SCHEME-ISOLATED SOURCE CACHE (10-minute TTL)
// Keyed strictly by resolved schemeId, state, infoType, and normalized query.
// Never shared across schemes.
// ==============================================================================
const TAVILY_CACHE_TTL_MS = 10 * 60 * 1000;
const schemeSourceCache = new Map<string, { result: DiscoveryResult; cachedAt: number }>();

export function clearTavilyDiscoveryCache(): void {
  schemeSourceCache.clear();
}

function buildSchemeScopedCacheKey(query: string, identity?: Partial<SchemeIdentity>): string {
  const schemeId = (identity?.canonicalId || 'generic').toLowerCase();
  const state = (identity?.state || 'all').toLowerCase();
  const infoType = (identity?.requestedInformationType || 'GENERAL_DISCOVERY').toLowerCase();
  const normQ = query.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
  return `${schemeId}|${state}|${infoType}|${normQ}`;
}

/**
 * Generates targeted official search queries based on scheme identity and requested info.
 */
export function generateTargetedSchemeQueries(
  claimText: string,
  schemeIdentity?: Partial<SchemeIdentity>
): string[] {
  const trimmed = claimText.trim();
  if (!schemeIdentity || schemeIdentity.canonicalId === 'sch-unknown') {
    return [trimmed];
  }
  if (!schemeIdentity.isRecognizedScheme && !schemeIdentity.canonicalId?.startsWith('sch-dyn-')) {
    return [trimmed];
  }

  const name = schemeIdentity.commonName || schemeIdentity.schemeName || '';
  const state = schemeIdentity.state ? ` ${schemeIdentity.state}` : '';
  const infoType = schemeIdentity.requestedInformationType || 'GENERAL_DISCOVERY';
  const queries: string[] = [];

  if (schemeIdentity.canonicalId === 'sch-mahadbt-scholarship') {
    if (infoType === 'ELIGIBILITY') {
      queries.push('MahaDBT official scholarship eligibility Maharashtra mahadbt.maharashtra.gov.in');
      queries.push('MahaDBT official government resolution post matric scholarship income domicile');
    } else if (infoType === 'APPLICATION_PROCESS' || infoType === 'DOCUMENTS') {
      queries.push('MahaDBT official application process required documents scholarship Maharashtra');
      queries.push('MahaDBT scholarship college student registration portal mahadbt2.maharashtra.gov.in');
    } else {
      queries.push('MahaDBT official scholarship eligibility Maharashtra mahadbt.maharashtra.gov.in');
      queries.push('MahaDBT official application process required documents scheme guidelines');
    }
    return queries;
  }

  switch (infoType) {
    case 'ELIGIBILITY':
      queries.push(`${name}${state} government scheme eligibility criteria official`);
      break;
    case 'DOCUMENTS':
      queries.push(`${name}${state} required documents checklist official portal`);
      break;
    case 'APPLICATION_PROCESS':
      queries.push(`${name}${state} official application process online portal`);
      break;
    case 'BENEFITS':
      queries.push(`${name}${state} official benefit amount guidelines`);
      break;
    default:
      queries.push(`${name}${state} official government scheme eligibility documents apply`);
      break;
  }

  if (schemeIdentity.officialDomains && schemeIdentity.officialDomains.length > 0 && !schemeIdentity.canonicalId?.startsWith('sch-dyn-')) {
    queries.push(`${name}${state} site:${schemeIdentity.officialDomains[0]}`);
  } else {
    const wVariant = name.replace(/([a-z])v([aeiou])/gi, '$1w$2');
    if (wVariant.toLowerCase() !== name.toLowerCase()) {
      queries.push(`${wVariant}${state} government scheme eligibility`);
    } else if (/[\u0900-\u097F]/.test(trimmed) && name && name !== trimmed) {
      queries.push(`${name} yojana`);
    }
  }

  return Array.from(new Set(queries)).slice(0, 2);
}

/**
 * Executes a search query via Tavily Search API with domain prioritization and timeout bounds.
 */
export async function executeTavilySearch(
  query: string,
  options?: TavilyDiscoveryOptions
): Promise<TavilySearchApiResponse> {
  const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (!isProduction && options?.mockError) {
    const error: any = new Error(options.mockError.message);
    error.status = options.mockError.status;
    throw error;
  }

  if (!isProduction && options?.mockResults) {
    return {
      query,
      results: options.mockResults,
    };
  }

  const status = getTavilyConfigStatus();
  if (!status.isConfigured) {
    const error: any = new Error(status.message);
    error.status = 503;
    throw error;
  }

  const apiKey = process.env.TAVILY_API_KEY!.trim();
  const timeoutMs = options?.timeoutMs || 8500;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  // Domain prioritization: place resolved scheme's official domains first
  const baseDomains = getOfficialSearchDomains();
  const priorityDomains = options?.schemeIdentity?.officialDomains || [];
  const includeDomains = Array.from(new Set([...priorityDomains, ...baseDomains]));

  try {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'advanced',
        include_domains: includeDomains,
        include_raw_content: true,
        max_results: 6,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errText = await response.text();
      let parsedMessage = errText;
      try {
        const jsonErr = JSON.parse(errText);
        parsedMessage = jsonErr.detail || jsonErr.message || errText;
      } catch {}

      const cleanMsg = redactSecrets(parsedMessage);
      const isRate = response.status === 429;
      const error = new TavilySearchError(
        `Tavily API responded with HTTP ${response.status}: ${cleanMsg}`,
        response.status,
        isRate
      );
      (error as any).status = response.status;
      throw error;
    }

    let data: TavilySearchApiResponse = await response.json();

    // Broadened site:gov.in fallback if official include_domains yielded 0 results (also timeout-guarded!)
    if ((!data.results || data.results.length === 0) && !options?.mockResults) {
      const fbController = new AbortController();
      const fbTimer = setTimeout(() => fbController.abort(), 6000);
      try {
        const fallbackRes = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: apiKey,
            query: `${query} site:gov.in OR site:nic.in`,
            search_depth: 'basic',
            include_raw_content: true,
            max_results: 6,
          }),
          signal: fbController.signal,
        });
        clearTimeout(fbTimer);
        if (fallbackRes.ok) {
          const fallbackData = await fallbackRes.json();
          if (fallbackData.results && fallbackData.results.length > 0) {
            data = fallbackData;
          }
        }
      } catch {
        clearTimeout(fbTimer);
      }
    }

    return data;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      const timeoutError = new TavilySearchError(
        `Tavily API request timed out after ${timeoutMs}ms.`,
        504,
        false,
        true
      );
      (timeoutError as any).status = 504;
      throw timeoutError;
    }
    throw err;
  }
}

/**
 * Strict Scheme Relevance Guardrail:
 * Validates that candidate page content belongs to the EXACT requested scheme.
 */
export function validateSourceRelevance(
  source: { title: string; url: string; extractedText?: string; content?: string },
  schemeIdentity?: Partial<SchemeIdentity>
): { isRelevant: boolean; relevanceScore: number; rejectionReason?: string } {
  return validatePostRetrievalIdentity(
    {
      title: source.title,
      url: source.url,
      extractedText: source.extractedText || source.content || '',
    },
    schemeIdentity
  );
}

/**
 * Extracts publication date or academic-year freshness metadata from retrieved source.
 */
function extractFreshnessMetadata(
  item: TavilySearchResultItem,
  content: string
): { publicationDate?: string; freshnessNote?: string; isOutdated: boolean } {
  if (item.published_date) {
    const yearMatch = item.published_date.match(/\b(20\d{2})\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : 2025;
    return {
      publicationDate: item.published_date,
      freshnessNote: year < 2023 ? `Older notice (${item.published_date}); check portal for latest updates.` : undefined,
      isOutdated: year < 2023,
    };
  }

  const ayMatch = `${item.title} ${content}`.match(/\b(?:A\.?Y\.?|Academic Year)\s*(20\d{2})\s*[-–]\s*(\d{2,4})\b/i);
  if (ayMatch) {
    const startYear = parseInt(ayMatch[1], 10);
    return {
      publicationDate: `AY ${ayMatch[1]}-${ayMatch[2]}`,
      freshnessNote:
        startYear < 2024
          ? `Document references Academic Year ${ayMatch[1]}-${ayMatch[2]}; verify current academic year rules on official portal.`
          : undefined,
      isOutdated: startYear < 2023,
    };
  }

  return { isOutdated: false };
}

/**
 * Extracts the most relevant excerpt from raw verified page content.
 * Guarantees that search snippets alone are never accepted as verified evidence.
 */
export function extractGroundedExcerpt(
  claimText: string,
  rawContent: string,
  _fallbackSnippet?: string,
  schemeIdentity?: Partial<SchemeIdentity>
): string | null {
  if (!rawContent || typeof rawContent !== 'string' || rawContent.trim().length < 80) {
    return null;
  }

  const clean = rawContent.replace(/\s+/g, ' ').trim();
  const aliasesJoined = (schemeIdentity?.aliases || []).join(' ');
  const contextText = `${claimText} ${schemeIdentity?.commonName || ''} ${schemeIdentity?.schemeName || ''} ${aliasesJoined} ${schemeIdentity?.state || ''}`.toLowerCase();

  const stopWords = new Set([
    'what', 'this', 'that', 'from', 'with', 'about', 'government', 'will', 'have', 'been', 'were', 'also', 'under', 'into',
    'tell', 'give', 'please', 'explain', 'details', 'info', 'information',
    'आहे', 'होते', 'यांचे', 'साठी', 'काय', 'आहेत', 'कसे', 'आणि', 'किंवा', 'मला', 'बद्दल', 'माहिती', 'हवी', 'सांगा',
    'योजना', 'scheme', 'yojana', 'मुझे', 'बताइए', 'कैसे', 'लिए',
  ]);
  const keywords = contextText
    .split(/[^a-zA-Z0-9\u0900-\u097F]/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const sentences = clean.split(/(?<=[.?!।])\s+/);
  let bestSentence = '';
  let maxMatches = 0;

  for (let idx = 0; idx < sentences.length; idx++) {
    const sentence = sentences[idx];
    if (sentence.length < 30 || sentence.length > 600) continue;
    const lowerSent = sentence.toLowerCase();
    let matches = 0;
    for (const kw of keywords) {
      if (lowerSent.includes(kw)) matches++;
    }
    if (matches > maxMatches) {
      maxMatches = matches;
      let combined = sentence;
      if (idx + 1 < sentences.length && sentences[idx + 1].length >= 30 && combined.length + sentences[idx + 1].length < 450) {
        combined += ' ' + sentences[idx + 1];
      }
      bestSentence = combined;
    }
  }

  if (bestSentence && maxMatches >= 1) {
    return bestSentence.trim();
  }

  // If sentence splitter didn't match (e.g., bullet lists on portal), take clean lead slice if keyword exists in clean text
  if (keywords.some((kw) => clean.toLowerCase().includes(kw))) {
    return clean.slice(0, 380).trim();
  }

  return null;
}

/**
 * Discovers authoritative Indian government sources using Tavily Search API
 * with targeted queries, post-retrieval scheme verification, and live URL reachability checks.
 */
export async function discoverSourcesWithTavily(
  claimText: string,
  options?: TavilyDiscoveryOptions
): Promise<DiscoveryResult> {
  const trimmed = claimText.trim();
  let groundingStatus: GroundingStatus = 'EMPTY_RESULTS';
  let groundingLimitation: string | undefined = undefined;
  const nowIso = new Date().toISOString();

  // Check scheme-isolated cache unless mocks or bypass requested
  const isTestMode =
    Boolean(options?.mockResults) ||
    Boolean(options?.mockError) ||
    process.env.NODE_ENV === 'test';
  const cacheKey = buildSchemeScopedCacheKey(trimmed, options?.schemeIdentity);
  if (!isTestMode && !options?.bypassCache) {
    const cached = schemeSourceCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < TAVILY_CACHE_TTL_MS) {
      return {
        ...cached.result,
        cached: true,
      };
    }
  }

  const targetedQueries = generateTargetedSchemeQueries(trimmed, options?.schemeIdentity);
  const searchQueries = [...targetedQueries];

  try {
    // Execute targeted queries in parallel
    const responses = await Promise.all(
      targetedQueries.map((q) => executeTavilySearch(q, options))
    );

    const results: TavilySearchResultItem[] = [];
    for (const resp of responses) {
      if (Array.isArray(resp.results)) {
        results.push(...resp.results);
      }
    }

    if (results.length === 0) {
      return {
        claim: trimmed,
        groundingStatus: 'EMPTY_RESULTS',
        groundingLimitation: 'Tavily Search API returned 0 results for official Indian government queries.',
        searchQueries,
        sources: [],
        candidateSources: [],
        discoveryMethod: 'LIVE_SEARCH_GROUNDED',
        hasVerifiedEvidence: false,
        timestamp: nowIso,
        retrievedAt: nowIso,
        cached: false,
      };
    }

    const verifiedSources: DiscoveredSource[] = [];
    const candidateSources: DiscoveredSource[] = [];
    const technicalLimitations: string[] = [];
    const seenUrls = new Set<string>();

    // Deduplicate normalized URLs upfront
    const dedupedItems: Array<{ item: TavilySearchResultItem; normalizedUrl: string }> = [];
    for (const item of results) {
      if (!item.url) continue;
      const normalizedUrl = normalizeSourceUrl(item.url);
      if (seenUrls.has(normalizedUrl)) continue;
      seenUrls.add(normalizedUrl);
      dedupedItems.push({ item, normalizedUrl });
    }

    // Search published PIB Fact Check releases for claim queries (skip when query is clearly a scheme info query to preserve latency)
    const shouldCheckPib =
      !options?.mockResults &&
      (!options?.schemeIdentity?.isRecognizedScheme || options.schemeIdentity.requestedInformationType === 'GENERAL_DISCOVERY');

    if (shouldCheckPib) {
      try {
        const pibCheck = await discoverPibFactCheck(trimmed, { ...options, timeoutMs: 4500 });
        if (pibCheck.hasOfficialFactCheck && pibCheck.factCheckUrl && !seenUrls.has(normalizeSourceUrl(pibCheck.factCheckUrl))) {
          const pibNorm = normalizeSourceUrl(pibCheck.factCheckUrl);
          seenUrls.add(pibNorm);
          verifiedSources.push({
            title: pibCheck.headline || 'PIB Fact Check Official Finding',
            url: pibNorm,
            originalUrl: pibCheck.factCheckUrl,
            finalUrl: pibCheck.factCheckUrl,
            domain: 'factcheck.pib.gov.in',
            issuingAuthority: pibCheck.officialAuthority,
            sourceType: 'GROUNDED_SEARCH',
            officialClassification: 'OFFICIAL_FACT_CHECK',
            authorityRationale: pibCheck.disclaimer,
            provenance: 'GROUNDED_SEARCH',
            isVerified: true,
            extractedText: pibCheck.officialSummary || pibCheck.headline || '',
            publicationDate: pibCheck.publishedDate,
            relationship: pibCheck.officialFinding === 'FAKE' ? 'REFUTES' : 'OFFICIAL_CONFIRMATION',
            tier: 1,
            relevanceScore: 95,
            clauseReference: 'PIB_FACT_CHECK_ARCHIVE',
            linkStatus: 'VERIFIED_WORKING',
            contentType: 'HTML',
          });
        }
      } catch (pibErr: any) {
        technicalLimitations.push(`PIB Fact Check search notice: ${redactSecrets(pibErr?.message || String(pibErr))}`);
      }
    }

    // Filter candidate items and run real link verification in parallel for top official candidates
    const officialCandidateUrlsToProbe: string[] = [];
    const preValidated = dedupedItems.map(({ item, normalizedUrl }) => {
      const validation = validateAndClassifyUrl(normalizedUrl);
      if (validation.isValid && validation.isOfficial && !options?.mockResults && !options?.skipLiveLinkProbe && process.env.NODE_ENV !== 'test') {
        officialCandidateUrlsToProbe.push(validation.safeUrl || normalizedUrl);
      }
      return { item, normalizedUrl, validation };
    });

    const linkChecks =
      officialCandidateUrlsToProbe.length > 0
        ? await validateSourceLinksBatch(officialCandidateUrlsToProbe.slice(0, 6), { timeoutMs: 3500 })
        : {};

    for (const { item, normalizedUrl, validation } of preValidated) {
      // Phase B: Safe URL & SSRF Validation
      if (!validation.isValid) {
        technicalLimitations.push(
          `Discarded unsafe candidate URL ${normalizedUrl}: ${validation.rejectionReason || 'Invalid URL'}`
        );
        continue;
      }

      const safeUrl = validation.safeUrl || normalizedUrl;

      // Guardrail 1: Check Domain Trustworthiness
      if (!validation.isOfficial) {
        candidateSources.push({
          title: item.title || `Secondary Source - ${validation.hostname || normalizedUrl}`,
          url: safeUrl,
          originalUrl: item.url,
          domain: validation.hostname || 'external',
          issuingAuthority: 'External / Non-Sovereign Domain',
          sourceType: 'UNVERIFIED_CANDIDATE',
          provenance: 'UNVERIFIED_CANDIDATE',
          isVerified: false,
          relationship: 'UNVERIFIED_CANDIDATE',
          tier: 4,
          officialClassification: 'UNTRUSTED_OR_SECONDARY',
          linkStatus: 'UNCHECKED',
        });
        continue;
      }

      // Check live URL verification result if probed
      const linkResult = linkChecks[safeUrl];
      if (linkResult) {
        if (
          linkResult.verificationStatus === 'REJECTED_UNSAFE' ||
          linkResult.verificationStatus === 'UNAVAILABLE' ||
          linkResult.verificationStatus === 'SOFT_ERROR'
        ) {
          technicalLimitations.push(
            `Unavailable or broken source (${linkResult.httpStatus || 'ERR'}): ${safeUrl} — ${linkResult.errorMessage || linkResult.warningNotice}`
          );
          candidateSources.push({
            title: item.title || `Unavailable Portal - ${validation.hostname}`,
            url: safeUrl,
            originalUrl: item.url,
            finalUrl: linkResult.finalDestinationUrl,
            domain: validation.hostname || 'gov.in',
            issuingAuthority: validation.issuingAuthority || 'Government of India',
            sourceType: 'UNVERIFIED_CANDIDATE',
            provenance: 'UNVERIFIED_CANDIDATE',
            isVerified: false,
            relationship: 'UNVERIFIED_CANDIDATE',
            tier: validation.tier,
            officialClassification: validation.classification,
            linkStatus: linkResult.verificationStatus,
            httpStatus: linkResult.httpStatus,
            contentType: linkResult.contentType,
            linkWarning: linkResult.warningNotice,
            linkCheckedAt: linkResult.validatedAt,
          });
          continue;
        }
      }

      // Guardrail 2: Validate Actual Retrieved Content (raw_content from Tavily OR bounded extracted snippet from live 200 HTML probe; never snippet alone!)
      const rawTextToExtract =
        item.raw_content && item.raw_content.trim().length >= 80
          ? item.raw_content
          : linkResult?.isReachable && linkResult.extractedPageSnippet
          ? linkResult.extractedPageSnippet
          : '';

      const groundedExcerpt = extractGroundedExcerpt(trimmed, rawTextToExtract, item.content, options?.schemeIdentity);

      if (!groundedExcerpt) {
        technicalLimitations.push(`Page content unretrieved or no factual passage matched for ${safeUrl}`);
        candidateSources.push({
          title: item.title || `Candidate Portal - ${validation.hostname}`,
          url: linkResult?.finalDestinationUrl || safeUrl,
          originalUrl: item.url,
          finalUrl: linkResult?.finalDestinationUrl || safeUrl,
          domain: validation.hostname || 'gov.in',
          issuingAuthority: validation.issuingAuthority || 'Government of India',
          sourceType: 'UNVERIFIED_CANDIDATE',
          provenance: 'UNVERIFIED_CANDIDATE',
          isVerified: false,
          relationship: 'UNVERIFIED_CANDIDATE',
          tier: validation.tier,
          officialClassification: validation.classification,
          authorityRationale: validation.authorityRationale,
          linkStatus: linkResult?.verificationStatus || 'UNCHECKED',
          httpStatus: linkResult?.httpStatus,
          contentType: linkResult?.contentType || (safeUrl.toLowerCase().includes('.pdf') ? 'PDF' : 'HTML'),
          linkWarning: linkResult?.warningNotice,
          linkCheckedAt: linkResult?.validatedAt,
        });
        continue;
      }

      // Guardrail 2.5: Post-Retrieval Scheme Relevance & Identity Filter
      let relevanceScore = 70;
      if (options?.schemeIdentity) {
        const relevance = validateSourceRelevance(
          { title: item.title, url: linkResult?.finalDestinationUrl || safeUrl, extractedText: `${groundedExcerpt} ${rawTextToExtract.slice(0, 1200)}` },
          options.schemeIdentity
        );
        if (!relevance.isRelevant) {
          technicalLimitations.push(`Discarded unrelated candidate source (${safeUrl}): ${relevance.rejectionReason}`);
          continue;
        }
        relevanceScore = relevance.relevanceScore;
      }

      const freshness = extractFreshnessMetadata(item, rawTextToExtract);
      const isPdf = linkResult?.isPdf ?? safeUrl.toLowerCase().includes('.pdf');

      verifiedSources.push({
        title: item.title || `Official Sovereign Source - ${validation.hostname}`,
        url: linkResult?.finalDestinationUrl || safeUrl,
        originalUrl: item.url,
        finalUrl: linkResult?.finalDestinationUrl || safeUrl,
        domain: validation.hostname || 'gov.in',
        issuingAuthority: validation.issuingAuthority || 'Government of India',
        sourceType: 'GROUNDED_SEARCH',
        provenance: 'GROUNDED_SEARCH',
        isVerified: true,
        extractedText: groundedExcerpt,
        publicationDate: freshness.publicationDate,
        freshnessNote: freshness.freshnessNote,
        isOutdated: freshness.isOutdated,
        relationship: 'MENTIONS',
        tier: validation.tier,
        relevanceScore,
        clauseReference: 'TAVILY_SEARCH_GROUNDING',
        officialClassification: validation.classification,
        authorityRationale: validation.authorityRationale,
        linkStatus: linkResult?.verificationStatus || 'UNCHECKED',
        httpStatus: linkResult?.httpStatus,
        contentType: linkResult?.contentType || (isPdf ? 'PDF' : 'HTML'),
        linkWarning: linkResult?.warningNotice,
        linkCheckedAt: linkResult?.validatedAt,
      });
    }

    // Sort verified sources by: live reachable working first, relevanceScore desc, freshness, tier asc
    verifiedSources.sort((a, b) => {
      const reachA = a.linkStatus === 'VERIFIED_WORKING' || a.linkStatus === 'REDIRECTED_WORKING' ? 1 : 0;
      const reachB = b.linkStatus === 'VERIFIED_WORKING' || b.linkStatus === 'REDIRECTED_WORKING' ? 1 : 0;
      if (reachB !== reachA) return reachB - reachA;
      if ((b.relevanceScore || 0) !== (a.relevanceScore || 0)) return (b.relevanceScore || 0) - (a.relevanceScore || 0);
      if (Boolean(a.isOutdated) !== Boolean(b.isOutdated)) return a.isOutdated ? 1 : -1;
      return a.tier - b.tier;
    });
    candidateSources.sort((a, b) => a.tier - b.tier);

    const finalResult: DiscoveryResult =
      verifiedSources.length > 0
        ? {
            claim: trimmed,
            groundingStatus: 'SUCCESS',
            searchQueries,
            sources: verifiedSources,
            candidateSources,
            discoveryMethod: 'LIVE_SEARCH_GROUNDED',
            hasVerifiedEvidence: true,
            timestamp: nowIso,
            retrievedAt: nowIso,
            cached: false,
            technicalLimitations: technicalLimitations.length > 0 ? technicalLimitations : undefined,
          }
        : {
            claim: trimmed,
            groundingStatus: 'EMPTY_RESULTS',
            groundingLimitation:
              'Tavily search retrieved candidate links, but none satisfied sovereign Indian government domain, scheme relevance, and live verification requirements.',
            searchQueries,
            sources: [],
            candidateSources,
            discoveryMethod: 'UNVERIFIED_CANDIDATE_SEARCH',
            hasVerifiedEvidence: false,
            timestamp: nowIso,
            retrievedAt: nowIso,
            cached: false,
            technicalLimitations: technicalLimitations.length > 0 ? technicalLimitations : undefined,
          };

    if (!isTestMode && finalResult.hasVerifiedEvidence) {
      schemeSourceCache.set(cacheKey, { result: finalResult, cachedAt: Date.now() });
    }

    return finalResult;
  } catch (err: any) {
    const errStatus = err?.status || (String(err?.message || '').includes('429') ? 429 : 500);
    const errMsg = redactSecrets(err?.message || String(err));

    if (errStatus === 429 || errMsg.includes('429') || errMsg.includes('quota') || errMsg.includes('rate limit')) {
      groundingStatus = 'QUOTA_EXHAUSTED';
      groundingLimitation = 'Tavily Search API rate limit or quota exceeded (HTTP 429).';
    } else if (errStatus === 401 || errStatus === 403 || errMsg.includes('unauthorized') || errMsg.includes('api_key')) {
      groundingStatus = 'AUTHENTICATION_ERROR';
      groundingLimitation = `Tavily Search API authentication failed: ${errMsg}`;
    } else {
      groundingStatus = 'SERVICE_ERROR';
      groundingLimitation = `Tavily Search API service error: ${errMsg}`;
    }

    console.warn(`[GovVerify AI] Tavily discovery notice [${groundingStatus}]: ${groundingLimitation}`);

    return {
      claim: trimmed,
      groundingStatus,
      groundingLimitation,
      searchQueries,
      sources: [],
      candidateSources: [],
      discoveryMethod: 'UNVERIFIED_CANDIDATE_SEARCH',
      hasVerifiedEvidence: false,
      timestamp: nowIso,
      retrievedAt: nowIso,
      cached: false,
    };
  }
}
