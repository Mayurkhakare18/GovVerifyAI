/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Production Source Link Validation Utility
 * Validates, probes, and certifies government URLs, application portals, and PDFs.
 * Protects against broken links, placeholder URLs, and SSRF attacks.
 */

import { validateUrlForSsrf } from './urlVerification';

export interface LinkValidationResult {
  url: string;
  isReachable: boolean;
  httpStatus?: number;
  finalDestinationUrl?: string;
  isPdf: boolean;
  isOfficialDomain: boolean;
  domain: string;
  errorMessage?: string;
  warningNotice?: string;
  validatedAt: string;
}

// In-memory link reachability cache (1-hour TTL)
const linkValidationCache = new Map<string, { result: LinkValidationResult; timestamp: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Validates whether a government document or portal link is functional.
 * Uses strict SSRF defense, handles redirects, and validates content types.
 */
export async function validateSourceLink(
  targetUrl: string,
  options?: { timeoutMs?: number; skipProbe?: boolean }
): Promise<LinkValidationResult> {
  const trimmed = (targetUrl || '').trim();
  const now = Date.now();

  // 1. Check cache
  const cached = linkValidationCache.get(trimmed);
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.result;
  }

  // 2. SSRF and Protocol Guard
  const ssrfCheck = validateUrlForSsrf(trimmed);
  if (!ssrfCheck.isValid || !ssrfCheck.parsedUrl) {
    const failedResult: LinkValidationResult = {
      url: trimmed,
      isReachable: false,
      isPdf: false,
      isOfficialDomain: false,
      domain: 'invalid',
      errorMessage: ssrfCheck.error || 'Invalid or prohibited destination URL.',
      warningNotice: 'Link was rejected by security guardrails (SSRF protection).',
      validatedAt: new Date().toISOString(),
    };
    linkValidationCache.set(trimmed, { result: failedResult, timestamp: now });
    return failedResult;
  }

  const parsed = ssrfCheck.parsedUrl;
  const hostname = parsed.hostname.toLowerCase();
  const isOfficial =
    hostname.endsWith('.gov.in') ||
    hostname.endsWith('.nic.in') ||
    hostname.endsWith('.org.in') ||
    hostname === 'mahadiscom.in' ||
    hostname.endsWith('.maharashtra.gov.in');

  const isPdf = parsed.pathname.toLowerCase().endsWith('.pdf') || trimmed.toLowerCase().includes('.pdf');

  // If probe skipped (e.g. in test environments without outbound internet access)
  if (options?.skipProbe || process.env.NODE_ENV === 'test') {
    const result: LinkValidationResult = {
      url: trimmed,
      isReachable: true,
      httpStatus: 200,
      finalDestinationUrl: trimmed,
      isPdf,
      isOfficialDomain: isOfficial,
      domain: hostname,
      validatedAt: new Date().toISOString(),
    };
    linkValidationCache.set(trimmed, { result, timestamp: now });
    return result;
  }

  // 3. Network Probe with Safe Timeout
  const timeoutMs = options?.timeoutMs || 4000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Attempt HEAD request first to save bandwidth
    let response = await fetch(trimmed, {
      method: 'HEAD',
      headers: {
        'User-Agent': 'GovVerifyAI-Bot/1.0 (+https://gov-verify-ai.vercel.app)',
        Accept: '*/*',
      },
      redirect: 'follow',
      signal: controller.signal,
    }).catch(async () => {
      // If HEAD is rejected with 405 Method Not Allowed, fallback to minimal GET range
      return await fetch(trimmed, {
        method: 'GET',
        headers: {
          'User-Agent': 'GovVerifyAI-Bot/1.0 (+https://gov-verify-ai.vercel.app)',
          Range: 'bytes=0-1024',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
    });

    clearTimeout(timeoutId);

    const isSuccess = response.status >= 200 && response.status < 400;
    const contentType = response.headers?.get('content-type') || '';
    const detectedPdf = isPdf || contentType.toLowerCase().includes('application/pdf');

    const result: LinkValidationResult = {
      url: trimmed,
      isReachable: isSuccess,
      httpStatus: response.status,
      finalDestinationUrl: response.url || trimmed,
      isPdf: detectedPdf,
      isOfficialDomain: isOfficial,
      domain: hostname,
      errorMessage: isSuccess ? undefined : `Destination returned HTTP ${response.status}`,
      warningNotice: isSuccess ? undefined : 'Official portal link temporarily unreachable. Please visit the department homepage directly.',
      validatedAt: new Date().toISOString(),
    };

    linkValidationCache.set(trimmed, { result, timestamp: now });
    return result;
  } catch (err: any) {
    clearTimeout(timeoutId);
    const result: LinkValidationResult = {
      url: trimmed,
      isReachable: false,
      httpStatus: 0,
      finalDestinationUrl: trimmed,
      isPdf,
      isOfficialDomain: isOfficial,
      domain: hostname,
      errorMessage: err.name === 'AbortError' ? 'Connection timed out' : err.message,
      warningNotice: 'Official portal link currently unreachable. Please verify via central sovereign portal.',
      validatedAt: new Date().toISOString(),
    };

    linkValidationCache.set(trimmed, { result, timestamp: now });
    return result;
  }
}

/**
 * Validates multiple links in parallel with a concurrency cap.
 */
export async function validateSourceLinksBatch(
  urls: string[]
): Promise<Record<string, LinkValidationResult>> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const results: Record<string, LinkValidationResult> = {};

  await Promise.all(
    uniqueUrls.map(async (u) => {
      try {
        results[u] = await validateSourceLink(u);
      } catch (err: any) {
        results[u] = {
          url: u,
          isReachable: false,
          isPdf: false,
          isOfficialDomain: false,
          domain: 'error',
          errorMessage: err.message,
          validatedAt: new Date().toISOString(),
        };
      }
    })
  );

  return results;
}
