/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Production Source Link Verification & SSRF Defense Service
 * Validates, resolves DNS, safely follows redirects, detects soft errors,
 * identifies PDF vs HTML, and certifies government portal/document URLs.
 */

import { validateUrlForSsrf, resolveAndValidateDns } from './urlVerification';
import { validateAndClassifyUrl } from './officialSourceRegistry';

export type LinkVerificationStatus =
  | 'VERIFIED_WORKING'
  | 'REDIRECTED_WORKING'
  | 'BOT_PROTECTED'
  | 'SOFT_ERROR'
  | 'UNAVAILABLE'
  | 'REJECTED_UNSAFE'
  | 'UNCHECKED';

export interface LinkValidationResult {
  url: string;
  originalUrl: string;
  isReachable: boolean;
  verificationStatus: LinkVerificationStatus;
  httpStatus?: number;
  finalDestinationUrl?: string;
  redirectChain: string[];
  contentType: 'PDF' | 'HTML' | 'OTHER';
  isPdf: boolean;
  isOfficialDomain: boolean;
  domain: string;
  extractedPageSnippet?: string;
  errorMessage?: string;
  warningNotice?: string;
  validatedAt: string;
}

const MAX_REDIRECT_HOPS = 4;
const MAX_PROBE_BODY_BYTES = 128 * 1024; // 128 KB bounded read ceiling

// In-memory link reachability cache (15-minute TTL)
const linkValidationCache = new Map<string, { result: LinkValidationResult; timestamp: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

export function clearLinkValidationCache(): void {
  linkValidationCache.clear();
}

/**
 * Safely reads up to maxBytes from a fetch Response body stream.
 */
async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) break;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      totalBytes += slice.byteLength;
      if (totalBytes >= maxBytes) break;
    }
  } catch {
    // Ignore stream interruption after partial read
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

/**
 * Checks whether an HTTP 200 HTML response is actually a soft error / error page.
 */
function detectSoftErrorInHtml(html: string): string | null {
  const lower = html.toLowerCase();
  if (lower.includes("server error in '/' application") || lower.includes('runtime error')) {
    return 'Portal returned an internal application runtime error page.';
  }
  if (
    /<title[^>]*>[^<]*(404|not found|page not found|error|unavailable)[^<]*<\/title>/i.test(html) ||
    lower.includes('the resource cannot be found') ||
    lower.includes('requested url was not found')
  ) {
    return 'Destination page reports resource not found (Soft 404).';
  }
  return null;
}

/**
 * Normalizes a URL for deduplication while keeping functional query parameters.
 */
export function normalizeSourceUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  try {
    const u = new URL(trimmed);
    const trackingParams = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'fbclid', 'gclid', 'mc_cid', 'mc_eid',
    ];
    for (const p of trackingParams) {
      u.searchParams.delete(p);
    }
    const cleanPath = u.pathname === '/' ? '/' : u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.port ? ':' + u.port : ''}${cleanPath}${u.search}`;
  } catch {
    return trimmed;
  }
}

/**
 * Validates whether a government document or portal link is safe and genuinely reachable.
 * Enforces SSRF protection, DNS resolution checks, manual redirect revalidation,
 * HTTP status recording, PDF vs HTML identification, and bounded response sizing.
 */
export async function validateSourceLink(
  targetUrl: string,
  options?: {
    timeoutMs?: number;
    skipProbe?: boolean;
    mockProbeResult?: Partial<LinkValidationResult>;
  }
): Promise<LinkValidationResult> {
  const trimmed = normalizeSourceUrl(targetUrl);
  const now = Date.now();

  if (options?.mockProbeResult) {
    const parsed = validateUrlForSsrf(trimmed);
    const host = parsed.parsedUrl?.hostname?.toLowerCase() || 'mock';
    return {
      url: trimmed,
      originalUrl: trimmed,
      isReachable: false,
      verificationStatus: 'UNAVAILABLE',
      redirectChain: [trimmed],
      contentType: 'HTML',
      isPdf: false,
      isOfficialDomain: host.endsWith('.gov.in') || host.endsWith('.nic.in'),
      domain: host,
      validatedAt: new Date().toISOString(),
      ...options.mockProbeResult,
    };
  }

  // 1. Check cache
  if (!options?.skipProbe) {
    const cached = linkValidationCache.get(trimmed);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) {
      return cached.result;
    }
  }

  // 2. Synchronous SSRF and Protocol Guard
  const ssrfCheck = validateUrlForSsrf(trimmed);
  if (!ssrfCheck.isValid || !ssrfCheck.parsedUrl) {
    const failedResult: LinkValidationResult = {
      url: trimmed,
      originalUrl: trimmed,
      isReachable: false,
      verificationStatus: 'REJECTED_UNSAFE',
      redirectChain: [],
      contentType: 'OTHER',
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
  const registryInfo = validateAndClassifyUrl(trimmed);
  const isOfficial = registryInfo.isOfficial;
  const pathIsPdf = parsed.pathname.toLowerCase().endsWith('.pdf') || trimmed.toLowerCase().includes('.pdf');

  // If probe explicitly skipped (e.g., offline unit test)
  if (options?.skipProbe) {
    return {
      url: trimmed,
      originalUrl: trimmed,
      isReachable: true,
      verificationStatus: 'UNCHECKED',
      httpStatus: undefined,
      finalDestinationUrl: trimmed,
      redirectChain: [trimmed],
      contentType: pathIsPdf ? 'PDF' : 'HTML',
      isPdf: pathIsPdf,
      isOfficialDomain: isOfficial,
      domain: hostname,
      warningNotice: 'Live destination reachability was not probed in offline test mode.',
      validatedAt: new Date().toISOString(),
    };
  }

  // 3. Manual Redirect & DNS Rebinding Safe Probe Loop
  const timeoutMs = options?.timeoutMs || 4500;
  let currentUrl = trimmed;
  const redirectChain: string[] = [currentUrl];

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const hopSsrf = validateUrlForSsrf(currentUrl);
      if (!hopSsrf.isValid || !hopSsrf.parsedUrl) {
        const resUnsafe: LinkValidationResult = {
          url: trimmed,
          originalUrl: trimmed,
          isReachable: false,
          verificationStatus: 'REJECTED_UNSAFE',
          finalDestinationUrl: currentUrl,
          redirectChain,
          contentType: 'OTHER',
          isPdf: false,
          isOfficialDomain: isOfficial,
          domain: hostname,
          errorMessage: hopSsrf.error || 'Redirect destination failed SSRF check.',
          warningNotice: 'Redirect target was blocked by SSRF guardrails.',
          validatedAt: new Date().toISOString(),
        };
        linkValidationCache.set(trimmed, { result: resUnsafe, timestamp: now });
        return resUnsafe;
      }

      const dnsCheck = await resolveAndValidateDns(hopSsrf.parsedUrl.hostname);
      if (!dnsCheck.isSafe) {
        const isDnsBlockedSsrf = dnsCheck.error?.includes('SSRF') || dnsCheck.error?.includes('prohibited');
        const resDnsFail: LinkValidationResult = {
          url: trimmed,
          originalUrl: trimmed,
          isReachable: false,
          verificationStatus: isDnsBlockedSsrf ? 'REJECTED_UNSAFE' : 'UNAVAILABLE',
          httpStatus: 0,
          finalDestinationUrl: currentUrl,
          redirectChain,
          contentType: pathIsPdf ? 'PDF' : 'HTML',
          isPdf: pathIsPdf,
          isOfficialDomain: isOfficial,
          domain: hostname,
          errorMessage: dnsCheck.error || 'Domain could not be resolved.',
          warningNotice: isDnsBlockedSsrf
            ? 'Destination blocked due to private IP resolution (DNS rebinding/SSRF defense).'
            : 'Official portal domain could not be resolved at check time.',
          validatedAt: new Date().toISOString(),
        };
        linkValidationCache.set(trimmed, { result: resDnsFail, timestamp: now });
        return resDnsFail;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetch(currentUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; GovVerifyAI-Verifier/1.0; +https://gov-verify-ai.vercel.app)',
            Accept: 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8',
          },
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      // Handle redirects manually and revalidate next hop
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return {
            url: trimmed,
            originalUrl: trimmed,
            isReachable: false,
            verificationStatus: 'UNAVAILABLE',
            httpStatus: response.status,
            finalDestinationUrl: currentUrl,
            redirectChain,
            contentType: 'OTHER',
            isPdf: pathIsPdf,
            isOfficialDomain: isOfficial,
            domain: hostname,
            errorMessage: `Redirect HTTP ${response.status} missing Location header.`,
            warningNotice: 'Source link returned an incomplete redirect.',
            validatedAt: new Date().toISOString(),
          };
        }
        if (hop === MAX_REDIRECT_HOPS) {
          return {
            url: trimmed,
            originalUrl: trimmed,
            isReachable: false,
            verificationStatus: 'UNAVAILABLE',
            httpStatus: response.status,
            finalDestinationUrl: currentUrl,
            redirectChain,
            contentType: 'OTHER',
            isPdf: pathIsPdf,
            isOfficialDomain: isOfficial,
            domain: hostname,
            errorMessage: `Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}).`,
            warningNotice: 'Source link redirected too many times and could not be verified.',
            validatedAt: new Date().toISOString(),
          };
        }
        currentUrl = new URL(location, currentUrl).toString();
        redirectChain.push(currentUrl);
        continue;
      }

      const finalReg = validateAndClassifyUrl(currentUrl);
      const rawContentType = (response.headers?.get('content-type') || '').toLowerCase();
      const detectedPdf = pathIsPdf || rawContentType.includes('application/pdf');
      const contentType: 'PDF' | 'HTML' | 'OTHER' = detectedPdf
        ? 'PDF'
        : rawContentType.includes('text/html') || rawContentType.includes('xhtml')
        ? 'HTML'
        : 'OTHER';

      if (response.status === 403 || response.status === 401) {
        // Note: Some sovereign Indian government portals use WAFs that block non-browser probes with 403
        const botResult: LinkValidationResult = {
          url: trimmed,
          originalUrl: trimmed,
          isReachable: false,
          verificationStatus: 'BOT_PROTECTED',
          httpStatus: response.status,
          finalDestinationUrl: currentUrl,
          redirectChain,
          contentType,
          isPdf: detectedPdf,
          isOfficialDomain: isOfficial && finalReg.isOfficial,
          domain: finalReg.hostname || hostname,
          errorMessage: `Portal returned HTTP ${response.status} to automated verification probe.`,
          warningNotice: 'Portal blocked automated link checking (HTTP 403). Open directly in your browser to confirm availability.',
          validatedAt: new Date().toISOString(),
        };
        linkValidationCache.set(trimmed, { result: botResult, timestamp: now });
        return botResult;
      }

      if (response.status < 200 || response.status >= 400) {
        const failResult: LinkValidationResult = {
          url: trimmed,
          originalUrl: trimmed,
          isReachable: false,
          verificationStatus: 'UNAVAILABLE',
          httpStatus: response.status,
          finalDestinationUrl: currentUrl,
          redirectChain,
          contentType,
          isPdf: detectedPdf,
          isOfficialDomain: isOfficial && finalReg.isOfficial,
          domain: finalReg.hostname || hostname,
          errorMessage: `Destination returned HTTP ${response.status}.`,
          warningNotice: `Official link returned HTTP ${response.status} and is currently unavailable.`,
          validatedAt: new Date().toISOString(),
        };
        linkValidationCache.set(trimmed, { result: failResult, timestamp: now });
        return failResult;
      }

      // Bounded body inspection for soft-404 / ASP.NET error detection & clean preview
      let softError: string | null = null;
      let extractedPageSnippet: string | undefined = undefined;
      if (contentType === 'HTML') {
        const bodyText = await readBoundedText(response, MAX_PROBE_BODY_BYTES);
        softError = detectSoftErrorInHtml(bodyText);
        if (!softError && bodyText.length > 0) {
          const stripped = bodyText
            .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
            .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (stripped.length >= 60) {
            extractedPageSnippet = stripped.slice(0, 600);
          }
        }
      }

      if (softError) {
        const softResult: LinkValidationResult = {
          url: trimmed,
          originalUrl: trimmed,
          isReachable: false,
          verificationStatus: 'SOFT_ERROR',
          httpStatus: response.status,
          finalDestinationUrl: currentUrl,
          redirectChain,
          contentType,
          isPdf: detectedPdf,
          isOfficialDomain: isOfficial && finalReg.isOfficial,
          domain: finalReg.hostname || hostname,
          errorMessage: softError,
          warningNotice: 'The target URL loaded an error page instead of scheme information.',
          validatedAt: new Date().toISOString(),
        };
        linkValidationCache.set(trimmed, { result: softResult, timestamp: now });
        return softResult;
      }

      const redirected = redirectChain.length > 1;
      const okResult: LinkValidationResult = {
        url: trimmed,
        originalUrl: trimmed,
        isReachable: true,
        verificationStatus: redirected ? 'REDIRECTED_WORKING' : 'VERIFIED_WORKING',
        httpStatus: response.status,
        finalDestinationUrl: currentUrl,
        redirectChain,
        contentType,
        isPdf: detectedPdf,
        isOfficialDomain: isOfficial && finalReg.isOfficial,
        domain: finalReg.hostname || hostname,
        extractedPageSnippet,
        warningNotice: redirected && !finalReg.isOfficial
          ? 'Link redirected outside official government domains.'
          : undefined,
        validatedAt: new Date().toISOString(),
      };
      linkValidationCache.set(trimmed, { result: okResult, timestamp: now });
      return okResult;
    }

    throw new Error('Redirect resolution did not complete.');
  } catch (err: any) {
    const causeMsg = err?.cause?.message || err?.message || 'Connection failed';
    const result: LinkValidationResult = {
      url: trimmed,
      originalUrl: trimmed,
      isReachable: false,
      verificationStatus: 'UNAVAILABLE',
      httpStatus: 0,
      finalDestinationUrl: currentUrl,
      redirectChain,
      contentType: pathIsPdf ? 'PDF' : 'HTML',
      isPdf: pathIsPdf,
      isOfficialDomain: isOfficial,
      domain: hostname,
      errorMessage: err?.name === 'AbortError' ? 'Connection timed out' : causeMsg,
      warningNotice: 'Source link could not be verified as reachable right now.',
      validatedAt: new Date().toISOString(),
    };

    linkValidationCache.set(trimmed, { result, timestamp: now });
    return result;
  }
}

/**
 * Validates multiple links in parallel.
 */
export async function validateSourceLinksBatch(
  urls: string[],
  options?: { timeoutMs?: number; skipProbe?: boolean }
): Promise<Record<string, LinkValidationResult>> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const results: Record<string, LinkValidationResult> = {};

  await Promise.all(
    uniqueUrls.map(async (u) => {
      try {
        results[u] = await validateSourceLink(u, options);
      } catch (err: any) {
        results[u] = {
          url: u,
          originalUrl: u,
          isReachable: false,
          verificationStatus: 'UNAVAILABLE',
          redirectChain: [u],
          contentType: 'OTHER',
          isPdf: false,
          isOfficialDomain: false,
          domain: 'error',
          errorMessage: err.message,
          warningNotice: 'Source check failed.',
          validatedAt: new Date().toISOString(),
        };
      }
    })
  );

  return results;
}
