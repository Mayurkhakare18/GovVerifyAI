/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Router, Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';
import {
  getServerSupabase,
  getSupabaseConfigStatus,
  getPublicSupabaseCredentials,
  validateUserToken,
} from '../supabase';
import { getGeminiConfigStatus } from '../services/gemini';
import { getTavilyConfigStatus } from '../services/tavily';
import {
  discoverAuthoritativeSources,
  discoverAndPersistSourcesForRequest,
  DiscoveryProvider,
  getActiveDiscoveryProvider,
} from '../services/sourceDiscovery';
import {
  analyzeAndPersistVerdictForRequest,
  decomposeClaimIntoSubclaims,
  evaluateEvidenceForSubclaims,
  filterVerifiedEvidence,
} from '../services/verdictAnalysis';
import {
  getOrGenerateActionGuidance,
  evaluateEligibilityAnswers,
} from '../services/actionGuidance';
import multer from 'multer';
import {
  extractClaimsFromDocument,
  validateFileSignature,
  inspectPdfPageCount,
  MAX_FILE_SIZE_BYTES,
  MAX_PDF_PAGE_COUNT,
} from '../services/documentExtraction';
import { inspectAndExtractClaimsFromUrl } from '../services/urlVerification';
import { enqueueVerificationJob } from '../queue/jobQueue';
import { persistRequestTelemetry } from '../services/telemetry';
import {
  discoverSchemes,
  getSchemeByIdOrSlug,
  evaluateCitizenEligibility,
  getSchemeCategoriesWithCounts,
  getFeaturedSchemes,
  getLatestSchemes,
  listSchemesDirectory,
  getSchemeSourcesAndVersions,
  computePortalStats,
  getAllEnrichedSchemes,
} from '../services/schemeDiscovery';
import {
  checkUserIsAdmin,
  runScheduledSchemeMonitoring,
  getMonitoringStatusAndJobs,
  listAdminGovernanceSchemes,
  adminReviewOrUpdateScheme,
  listSavedSchemesForUser,
  saveSchemeForUser,
  unsaveSchemeForUser,
} from '../services/schemeMonitor';
import {
  deleteUserNotification,
  getUserNotificationPreferences,
  getUserUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  processPendingNotificationEvents,
  updateUserNotificationPreferences,
} from '../services/notificationService';
import {
  evaluatePersonalizedEligibility,
  sanitizeAndValidateProfile,
} from '../services/eligibilityEngine';
import {
  getApplicationRoadmap,
  getDocumentPreparationChecklist,
  getApplicationProcessNavigator,
  getApplicationStatusGuidance,
  answerApplicationAssistanceQuestion,
} from '../services/applicationGuidance';
import { processVoiceCitizenRequest, transcribeCitizenAudio } from '../services/voiceAssistant';

export const apiRouter = Router();

// In-memory upload middleware enforcing 10MB file limit
const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

function handleSingleFileUpload(fieldName: string) {
  const upload = uploadMiddleware.single(fieldName);
  return (req: Request, res: Response, next: NextFunction) => {
    upload(req, res, (err: any) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: 'FILE_TOO_LARGE',
            message: 'File size exceeds maximum allowable limit of 10 MB.',
          });
        }
        return res.status(400).json({
          error: 'FILE_UPLOAD_ERROR',
          message: err.message || 'Error parsing multipart file upload.',
        });
      }
      next();
    });
  };
}

// ==============================================================================
// In-Memory Rate Limiter (No external redis dependency required)
// ==============================================================================
interface RateLimitRecord {
  count: number;
  resetTime: number;
}
const rateLimitStore = new Map<string, RateLimitRecord>();

function rateLimiter(limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-client';
    const key = `${req.path}:${ip}`;
    const now = Date.now();

    const record = rateLimitStore.get(key);
    if (!record || now > record.resetTime) {
      rateLimitStore.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (record.count >= limit) {
      return res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please wait before submitting again.',
        retryAfterMs: record.resetTime - now,
      });
    }

    record.count += 1;
    next();
  };
}

// Clean up stale rate limits every 5 minutes
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitStore.entries()) {
    if (now > record.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) {
  cleanupTimer.unref();
}

// ==============================================================================
// Authentication Middleware
// ==============================================================================
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authorization header with Bearer token is required.',
      });
    }

    const user = await validateUserToken(authHeader);
    if (!user) {
      return res.status(401).json({
        error: 'INVALID_TOKEN',
        message: 'Provided session token is invalid, expired, or revoked.',
      });
    }

    // Attach user to request
    (req as any).user = user;
    next();
  } catch (err: any) {
    return res.status(503).json({
      error: 'AUTH_SERVICE_UNAVAILABLE',
      message: err.message || 'Authentication service is unavailable.',
    });
  }
}

// Optional Auth (for endpoints that can serve both guests and authenticated users)
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const user = await validateUserToken(authHeader);
      if (user) {
        (req as any).user = user;
      }
    }
  } catch {
    // Ignore error for optional auth
  }
  next();
}

// Strict Admin Role Guard (requires valid user session + profiles.role === 'admin' or ADMIN_EMAILS)
export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  let user = (req as any).user;
  if (!user) {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authorization header with Bearer token is required.',
      });
    }
    try {
      user = await validateUserToken(authHeader);
      if (!user) {
        return res.status(401).json({
          error: 'INVALID_TOKEN',
          message: 'Provided session token is invalid, expired, or revoked.',
        });
      }
      (req as any).user = user;
    } catch (err: any) {
      return res.status(503).json({
        error: 'AUTH_SERVICE_UNAVAILABLE',
        message: err.message || 'Authentication service is unavailable.',
      });
    }
  }

  const isAdmin = await checkUserIsAdmin(user.id, user.email);
  if (!isAdmin) {
    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'Administrator access is required to manage scheme governance.',
    });
  }

  next();
}

// UUID validation helper
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

// ==============================================================================
// 1. HEALTH CHECK: GET /api/health
// ==============================================================================
apiRouter.get('/health', async (_req: Request, res: Response) => {
  const status = getSupabaseConfigStatus();

  if (!status.isConfigured) {
    return res.status(200).json({
      status: 'unconfigured',
      database: 'unconfigured',
      version: 'phase-2',
      timestamp: new Date().toISOString(),
      details: {
        configured: false,
        message: status.message,
      },
    });
  }

  try {
    const supabase = getServerSupabase();
    // Perform a lightweight ping query
    const { error } = await supabase
      .from('verification_requests')
      .select('count', { count: 'exact', head: true });

    if (error) {
      return res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        version: 'phase-2',
        timestamp: new Date().toISOString(),
        error: error.message,
      });
    }

    const tavilyStatus = getTavilyConfigStatus();
    const geminiStatus = getGeminiConfigStatus();
    const activeProvider = getActiveDiscoveryProvider();

    return res.status(200).json({
      status: 'healthy',
      database: 'connected',
      version: 'phase-2',
      timestamp: new Date().toISOString(),
      engine: 'Supabase PostgreSQL',
      discovery: {
        tavilyConfigured: tavilyStatus.isConfigured,
        geminiConfigured: geminiStatus.isConfigured,
        activeProvider,
      },
    });
  } catch (err: any) {
    return res.status(503).json({
      status: 'degraded',
      database: 'error',
      version: 'phase-2',
      timestamp: new Date().toISOString(),
      error: err.message || 'Database connection error',
    });
  }
});

// ==============================================================================
// 1B. PUBLIC AUTH CONFIG: GET /api/v1/auth/config
// ==============================================================================
/**
 * Returns safe public Supabase client configuration for runtime browser hydration.
 * Strictly omits server-only credentials (SUPABASE_SECRET_KEY, service_role, DATABASE_URL).
 */
apiRouter.get('/v1/auth/config', (_req: Request, res: Response) => {
  const status = getSupabaseConfigStatus();
  const credentials = getPublicSupabaseCredentials();

  const isPublicConfigured = Boolean(
    status.hasUrl &&
    credentials.supabaseUrl &&
    credentials.publishableKey &&
    credentials.publishableKey.length > 10
  );

  let diagnostic: string | null = null;
  if (!isPublicConfigured) {
    if (!status.hasUrl && !credentials.publishableKey) {
      diagnostic = 'Both Supabase URL and Publishable/Anon key are unconfigured in server environment.';
    } else if (!status.hasUrl) {
      diagnostic = 'Supabase URL is unconfigured or invalid in server environment.';
    } else {
      diagnostic = 'Supabase Publishable/Anon key is unconfigured or invalid in server environment.';
    }
  }

  return res.status(200).json({
    isConfigured: isPublicConfigured,
    hasUrl: status.hasUrl,
    hasPublishableKey: Boolean(credentials.publishableKey && credentials.publishableKey.length > 10),
    supabaseUrl: status.hasUrl ? credentials.supabaseUrl : null,
    publishableKey: isPublicConfigured ? credentials.publishableKey : null,
    diagnostic,
  });
});

// ==============================================================================
// 2. AUTH IDENTITY: GET /api/v1/auth/me
// ==============================================================================
apiRouter.get('/v1/auth/me', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;

  try {
    const supabase = getServerSupabase();
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (error && error.code !== 'PGRST116') {
      // Ignore not found, but log other database errors
      return res.status(500).json({
        error: 'PROFILE_FETCH_FAILED',
        message: error.message,
      });
    }

    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    const resolvedRole = profile?.role === 'admin' || isAdmin ? 'admin' : 'citizen';

    return res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        emailConfirmedAt: user.email_confirmed_at,
        lastSignInAt: user.last_sign_in_at,
        role: resolvedRole,
      },
      profile: profile
        ? { ...profile, role: resolvedRole }
        : {
            id: user.id,
            display_name: user.user_metadata?.display_name || user.email?.split('@')[0],
            preferred_language: 'English',
            role: resolvedRole,
          },
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 2.1 AUTH CONFIRMATION: POST /api/v1/auth/confirm-email
// Confirms an unconfirmed user's email using admin privileges
// ==============================================================================
apiRouter.post('/v1/auth/confirm-email', rateLimiter(10, 60 * 1000), async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({
      error: 'INVALID_INPUT',
      message: 'A valid email address is required.',
    });
  }

  try {
    const supabase = getServerSupabase();
    // Search for user in Supabase Auth
    const { data, error } = await supabase.auth.admin.listUsers();
    if (error) {
      return res.status(500).json({
        error: 'ADMIN_AUTH_ERROR',
        message: error.message,
      });
    }

    const targetUser = data.users.find(
      (u) => u.email?.toLowerCase() === email.trim().toLowerCase()
    );

    if (!targetUser) {
      return res.status(404).json({
        error: 'USER_NOT_FOUND',
        message: `No registered account found with email: ${email.trim()}`,
      });
    }

    if (targetUser.email_confirmed_at) {
      return res.status(200).json({
        success: true,
        message: 'Email is already confirmed.',
        alreadyConfirmed: true,
      });
    }

    const { error: confirmError } = await supabase.auth.admin.updateUserById(targetUser.id, {
      email_confirm: true,
    });

    if (confirmError) {
      return res.status(500).json({
        error: 'CONFIRMATION_FAILED',
        message: confirmError.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Email confirmed successfully.',
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 3. GET PROFILE: GET /api/v1/profile
// ==============================================================================
apiRouter.get('/v1/profile', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;

  try {
    const supabase = getServerSupabase();
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (error && error.code !== 'PGRST116') {
      return res.status(500).json({
        error: 'DATABASE_ERROR',
        message: error.message,
      });
    }

    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    const resolvedRole = profile?.role === 'admin' || isAdmin ? 'admin' : 'citizen';

    return res.status(200).json({
      profile: profile
        ? { ...profile, role: resolvedRole }
        : {
            id: user.id,
            display_name: user.user_metadata?.display_name || user.email?.split('@')[0],
            preferred_language: 'English',
            role: resolvedRole,
          },
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 4. UPDATE PROFILE: PATCH /api/v1/profile
// ==============================================================================
apiRouter.patch('/v1/profile', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const { display_name, preferred_language } = req.body;

  // Validation
  const updates: Record<string, any> = {};

  if (display_name !== undefined) {
    if (typeof display_name !== 'string' || display_name.trim().length > 60) {
      return res.status(400).json({
        error: 'INVALID_INPUT',
        message: 'Display name must be a string under 60 characters.',
      });
    }
    updates.display_name = display_name.trim();
  }

  if (preferred_language !== undefined) {
    if (typeof preferred_language !== 'string' || preferred_language.trim().length > 30) {
      return res.status(400).json({
        error: 'INVALID_INPUT',
        message: 'Preferred language must be a valid language string under 30 characters.',
      });
    }
    updates.preferred_language = preferred_language.trim();
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({
      error: 'NO_CHANGES',
      message: 'No valid permitted fields provided for update (display_name, preferred_language).',
    });
  }

  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return res.status(500).json({
        error: 'PROFILE_UPDATE_FAILED',
        message: error.message,
      });
    }

    return res.status(200).json({
      profile: data,
      message: 'Profile updated successfully.',
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 5. SUBMIT VERIFICATION REQUEST: POST /api/v1/verify
// ==============================================================================
apiRouter.post(
  '/v1/verify',
  rateLimiter(20, 60 * 1000), // 20 requests per minute
  optionalAuth,
  async (req: Request, res: Response) => {
    const { claim, inputType = 'CLAIM', documentId, sourceUrl } = req.body;
    const user = (req as any).user;

    // Check configuration
    const configStatus = getSupabaseConfigStatus();
    if (!configStatus.isConfigured) {
      return res.status(503).json({
        error: 'DATABASE_UNCONFIGURED',
        message:
          'Supabase database is not configured. Please supply SUPABASE_URL and SUPABASE_SECRET_KEY in the environment to persist verification requests.',
      });
    }

    // Validation
    if (!claim || typeof claim !== 'string') {
      return res.status(400).json({
        error: 'INVALID_CLAIM',
        message: 'Claim text is required and must be a string.',
      });
    }

    const trimmedClaim = claim.trim();
    if (trimmedClaim.length < 10) {
      return res.status(400).json({
        error: 'CLAIM_TOO_SHORT',
        message: 'Claim must be at least 10 characters long with verifiable details.',
      });
    }

    if (trimmedClaim.length > 2500) {
      return res.status(400).json({
        error: 'CLAIM_TOO_LONG',
        message: 'Claim exceeds maximum allowable length of 2500 characters.',
      });
    }

    if (inputType !== 'CLAIM' && inputType !== 'DOCUMENT' && inputType !== 'URL') {
      return res.status(400).json({
        error: 'INVALID_INPUT_TYPE',
        message: "inputType must be 'CLAIM', 'DOCUMENT', or 'URL'.",
      });
    }

    try {
      const supabase = getServerSupabase();

      // Validate referenced document ownership if documentId is provided
      let validatedDocumentId: string | null = null;
      if (documentId) {
        if (typeof documentId !== 'string' || !isValidUuid(documentId)) {
          return res.status(400).json({
            error: 'INVALID_DOCUMENT_ID',
            message: 'The provided documentId is not a valid UUID.',
          });
        }

        const { data: docRecord, error: docError } = await supabase
          .from('documents')
          .select('id, user_id, guest_session_token')
          .eq('id', documentId)
          .single();

        if (docError || !docRecord) {
          return res.status(404).json({
            error: 'DOCUMENT_NOT_FOUND',
            message: 'Referenced document not found or has expired.',
          });
        }

        // Ownership authorization check
        if (docRecord.user_id) {
          if (!user || user.id !== docRecord.user_id) {
            return res.status(403).json({
              error: 'FORBIDDEN',
              message: 'You do not have permission to verify claims linked to this document.',
            });
          }
        } else if (docRecord.guest_session_token) {
          const providedGuestToken =
            (req.headers['x-guest-token'] as string) ||
            req.body.guestToken ||
            (req.query.token as string);

          if (!providedGuestToken || providedGuestToken !== docRecord.guest_session_token) {
            return res.status(403).json({
              error: 'FORBIDDEN',
              message: 'A matching guest authorization token is required to verify claims from this document.',
            });
          }
        }

        validatedDocumentId = docRecord.id;
      }

      // 1. Generate secure guest session token if request is unauthenticated
      const guestSessionToken = !user ? randomBytes(32).toString('hex') : null;

      // 2. Create verification request
      const insertPayload: any = {
        user_id: user ? user.id : null,
        guest_session_token: guestSessionToken,
        input_type: validatedDocumentId ? 'DOCUMENT' : inputType,
        original_claim: trimmedClaim,
        status: 'QUEUED',
      };
      if (validatedDocumentId) {
        insertPayload.document_id = validatedDocumentId;
      }

      const { data: requestRecord, error: requestError } = await supabase
        .from('verification_requests')
        .insert(insertPayload)
        .select()
        .single();

      if (requestError || !requestRecord) {
        return res.status(500).json({
          error: 'PERSISTENCE_FAILED',
          message: requestError ? requestError.message : 'Failed to create verification request.',
        });
      }

      // 3. Insert primary atomic claim record
      const { error: claimError } = await supabase.from('claims').insert({
        verification_request_id: requestRecord.id,
        claim_text: trimmedClaim,
        claim_type: 'FACTUAL_ASSERTION',
      });

      if (claimError) {
        console.error('Warning: Failed to create atomic claim row:', claimError.message);
      }

      // If discovery provider is configured and discovery / verdict is requested
      const activeProvider = getActiveDiscoveryProvider(req.body.provider);
      const isProviderConfigured =
        activeProvider === 'tavily'
          ? getTavilyConfigStatus().isConfigured
          : getGeminiConfigStatus().isConfigured;
      let verdictResult: any = null;

      const isTestMode = process.env.NODE_ENV === 'test' || process.env.ENABLE_TEST_VERDICT_MOCKS === 'true';
      const discoveryOptions: any = {
        provider: req.body.provider,
      };
      if (isTestMode && req.body.discoveryOptions) {
        Object.assign(discoveryOptions, req.body.discoveryOptions);
      }

      if (isProviderConfigured && req.body.syncDiscover === true) {
        try {
          const discoveryResult = await discoverAndPersistSourcesForRequest(
            requestRecord.id,
            discoveryOptions
          );
          const shouldRunVerdict =
            req.body.syncVerdict === true ||
            (req.body.syncVerdict !== false && req.body.autoVerdict !== false);

          if (
            (discoveryResult && discoveryResult.hasVerifiedEvidence && shouldRunVerdict) ||
            req.body.syncVerdict === true ||
            (shouldRunVerdict && discoveryResult?.groundingStatus === 'EMPTY_RESULTS')
          ) {
            verdictResult = await analyzeAndPersistVerdictForRequest(requestRecord.id);
          }
        } catch (discErr: any) {
          console.warn('[GovVerify AI] Synchronous discovery/verdict warning:', discErr.message);
        }
      } else if (req.body.skipDiscovery !== true) {
        if (isProviderConfigured) {
          // Durable asynchronous background processing via persistent queue
          await enqueueVerificationJob(requestRecord.id, 'FULL_VERIFICATION', {
            maxAttempts: 3,
          });

          // In test mode or when in-process execution is active,
          // execute discovery and verdict asynchronously so requests can complete without a separate worker process
          if (isTestMode) {
            (async () => {
              try {
                const discRes = await discoverAndPersistSourcesForRequest(
                  requestRecord.id,
                  discoveryOptions
                );
                if (
                  req.body.autoVerdict !== false &&
                  (discRes?.hasVerifiedEvidence || discRes?.groundingStatus === 'EMPTY_RESULTS')
                ) {
                  await analyzeAndPersistVerdictForRequest(requestRecord.id);
                }
              } catch (bgErr: any) {
                console.warn('[GovVerify AI] Background test execution notice:', bgErr.message);
              }
            })();
          }
        } else {
          // Record explicit telemetry when search provider is unconfigured
          await persistRequestTelemetry(requestRecord.id, {
            failureReason: 'PROVIDER_UNAVAILABLE',
            failureDetails: {
              provider: activeProvider,
              message: `${activeProvider} search integration is not configured.`,
            },
          });
        }
      }

      // Initial return status is strictly QUEUED unless synchronous verdict was requested and completed
      return res.status(201).json({
        id: requestRecord.id,
        guestToken: guestSessionToken,
        status: verdictResult ? 'COMPLETED' : 'QUEUED',
        inputType: requestRecord.input_type,
        documentId: requestRecord.document_id || null,
        originalClaim: requestRecord.original_claim,
        createdAt: requestRecord.created_at,
        isPersisted: true,
        verdict: verdictResult?.analysis?.verdict,
        confidence: verdictResult?.analysis?.confidence,
        summaryExplanation: verdictResult?.analysis?.summaryExplanation,
        reasonExplanation: verdictResult?.analysis?.reasonExplanation,
        subclaims: verdictResult?.analysis?.subclaims,
        citations: verdictResult?.analysis?.citations,
        message: verdictResult
          ? 'Verification completed with authoritative sovereign Indian sources.'
          : 'Verification request successfully queued in database. In Phase 3 Step 1, sovereign source discovery identifies official .gov.in portals while analytical verdicts remain pending Step 2.',
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'DATABASE_ERROR',
        message: err.message || 'Error communicating with Supabase database.',
      });
    }
  }
);

// ==============================================================================
// 6. GET VERIFICATION HISTORY: GET /api/v1/history
// ==============================================================================
apiRouter.get('/v1/history', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 10));
  const offset = (page - 1) * limit;

  try {
    const supabase = getServerSupabase();

    // Query requests with total count and optional filters
    let query = supabase
      .from('verification_requests')
      .select('*, claims(*), verification_results(*)', { count: 'exact' })
      .eq('user_id', user.id);

    const statusFilter = (req.query.status as string)?.trim().toUpperCase();
    if (statusFilter && statusFilter !== 'ALL') {
      query = query.eq('status', statusFilter);
    }

    const searchFilter = (req.query.search as string)?.trim();
    if (searchFilter) {
      query = query.ilike('original_claim', `%${searchFilter}%`);
    }

    const { data: requests, count, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      return res.status(500).json({
        error: 'HISTORY_FETCH_FAILED',
        message: error.message,
      });
    }

    const total = count || 0;
    const totalPages = Math.ceil(total / limit);

    return res.status(200).json({
      data: requests || [],
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 7. GET SPECIFIC VERIFICATION REQUEST: GET /api/v1/verify/:id
// ==============================================================================
apiRouter.get('/v1/verify/:id', optionalAuth, async (req: Request, res: Response) => {
  const { id } = req.params;
  const user = (req as any).user;

  if (!isValidUuid(id)) {
    return res.status(400).json({
      error: 'INVALID_ID',
      message: 'The requested verification request ID is not a valid UUID.',
    });
  }

  try {
    const supabase = getServerSupabase();

    const { data: requestRecord, error: requestError } = await supabase
      .from('verification_requests')
      .select('*, claims(*), evidence(*, sources(*)), verification_results(*)')
      .eq('id', id)
      .single();

    if (requestError || !requestRecord) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Verification request not found.',
      });
    }

    // Ownership Authorization Check:
    // Case 1: Authenticated user owned record
    if (requestRecord.user_id) {
      if (!user || user.id !== requestRecord.user_id) {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: 'You do not have permission to view this verification record.',
        });
      }
    } else {
      // Case 2: Guest / Unauthenticated submission
      // To prevent UUID enumeration or guessing attacks across guest submissions,
      // require the matching guest token passed via X-Guest-Token header or query param.
      const providedGuestToken =
        (req.headers['x-guest-token'] as string) || (req.query.token as string);

      if (
        requestRecord.guest_session_token &&
        (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token)
      ) {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message:
            'Access denied. A valid guest authorization token (X-Guest-Token header or token parameter) is required to view this submission.',
        });
      }
    }

    const vResult = Array.isArray(requestRecord.verification_results)
      ? requestRecord.verification_results[0]
      : requestRecord.verification_results;
    if (vResult && vResult.verdict) {
      const rawEvidence = requestRecord.evidence || [];
      const verifiedEvidence = filterVerifiedEvidence(rawEvidence);
      const claimText = requestRecord.original_claim || requestRecord.claims?.[0]?.claim_text || '';
      const subclaims = (requestRecord.claims || [])
        .filter((c: any) => c.claim_type === 'SUBCLAIM')
        .map((c: any) => c.claim_text);
      const evaluated = evaluateEvidenceForSubclaims(
        claimText,
        subclaims.length > 0 ? subclaims : [claimText],
        verifiedEvidence
      );
      (requestRecord as any).reasonExplanation = evaluated.reasonExplanation;
    }

    return res.status(200).json({
      data: requestRecord,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 8. DELETE VERIFICATION REQUEST: DELETE /api/v1/history/:id
// ==============================================================================
apiRouter.delete('/v1/history/:id', requireAuth, async (req: Request, res: Response) => {
  const { id } = req.params;
  const user = (req as any).user;

  if (!isValidUuid(id)) {
    return res.status(400).json({
      error: 'INVALID_ID',
      message: 'The requested ID is not a valid UUID.',
    });
  }

  try {
    const supabase = getServerSupabase();

    // 1. Verify existence and ownership
    const { data: existing, error: checkError } = await supabase
      .from('verification_requests')
      .select('id, user_id')
      .eq('id', id)
      .single();

    if (checkError || !existing) {
      return res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Verification request not found.',
      });
    }

    if (existing.user_id !== user.id) {
      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'You can only delete verification requests owned by your account.',
      });
    }

    // 2. Delete the record (foreign keys cascade to claims, evidence, results)
    const { error: deleteError } = await supabase
      .from('verification_requests')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (deleteError) {
      return res.status(500).json({
        error: 'DELETE_FAILED',
        message: deleteError.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Verification request and all associated records have been permanently deleted.',
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

// ==============================================================================
// 9. PHASE 3 STEP 1: GEMINI SOVEREIGN SOURCE DISCOVERY ENDPOINTS
// ==============================================================================

/**
 * POST /api/v1/sources/discover
 * Discovers authoritative Indian government sources (.gov.in, .nic.in, pib.gov.in)
 * for a claim statement using Google Gemini.
 */
apiRouter.post(
  '/v1/sources/discover',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { claim, claimText, verificationRequestId, provider } = req.body;
    const targetClaim = (claim || claimText || '').trim();
    const user = (req as any).user;

    const requestedProvider = provider as DiscoveryProvider | undefined;
    const activeProvider = getActiveDiscoveryProvider(requestedProvider);

    if (activeProvider === 'tavily') {
      const tavilyStatus = getTavilyConfigStatus();
      if (!tavilyStatus.isConfigured) {
        return res.status(503).json({
          error: 'TAVILY_UNCONFIGURED',
          message: 'Tavily Search API integration is not configured. TAVILY_API_KEY is required in the environment.',
        });
      }
    } else {
      const geminiStatus = getGeminiConfigStatus();
      if (!geminiStatus.isConfigured) {
        return res.status(503).json({
          error: 'GEMINI_UNCONFIGURED',
          message: 'Google Gemini integration is not configured. GEMINI_API_KEY is required in the environment.',
        });
      }
    }

    if (!targetClaim || targetClaim.length < 10) {
      return res.status(400).json({
        error: 'INVALID_CLAIM',
        message: 'Claim text is required and must be at least 10 characters long.',
      });
    }

    if (targetClaim.length > 2500) {
      return res.status(400).json({
        error: 'CLAIM_TOO_LONG',
        message: 'Claim exceeds maximum allowable length of 2500 characters.',
      });
    }

    try {
      // If a verificationRequestId is provided, verify authorization and persist discovered sources to DB
      if (verificationRequestId) {
        if (!isValidUuid(verificationRequestId)) {
          return res.status(400).json({
            error: 'INVALID_ID',
            message: 'verificationRequestId must be a valid UUID.',
          });
        }

        const supabase = getServerSupabase();
        const { data: requestRecord, error: reqError } = await supabase
          .from('verification_requests')
          .select('id, user_id, guest_session_token')
          .eq('id', verificationRequestId)
          .single();

        if (reqError || !requestRecord) {
          return res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Verification request not found.',
          });
        }

        // Ownership Check:
        if (requestRecord.user_id) {
          if (!user || user.id !== requestRecord.user_id) {
            return res.status(403).json({
              error: 'FORBIDDEN',
              message: 'You do not have permission to attach discovered sources to this request.',
            });
          }
        } else if (requestRecord.guest_session_token) {
          const providedGuestToken =
            (req.headers['x-guest-token'] as string) || (req.query.token as string);
          if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
            return res.status(403).json({
              error: 'FORBIDDEN',
              message: 'Valid guest authorization token required.',
            });
          }
        }

        const persistenceResult = await discoverAndPersistSourcesForRequest(verificationRequestId, {
          provider: requestedProvider,
        });
        return res.status(200).json({
          success: persistenceResult.hasVerifiedEvidence,
          requestId: verificationRequestId,
          status: persistenceResult.status,
          groundingStatus: persistenceResult.groundingStatus,
          groundingLimitation: persistenceResult.groundingLimitation,
          hasVerifiedEvidence: persistenceResult.hasVerifiedEvidence,
          provider: activeProvider,
          sourcesCount: persistenceResult.sourcesCount,
          sources: persistenceResult.sources,
          evidence: persistenceResult.evidence,
          candidateSources: persistenceResult.candidateSources,
          searchQueries: persistenceResult.searchQueries,
          message: persistenceResult.hasVerifiedEvidence
            ? 'Authoritative Indian government sources discovered and persisted to database.'
            : persistenceResult.groundingLimitation || 'No verified evidence retrieved.',
        });
      }

      // Ad-hoc standalone source discovery
      const discovery = await discoverAuthoritativeSources(targetClaim, {
        provider: requestedProvider,
      });
      return res.status(200).json({
        success: discovery.hasVerifiedEvidence,
        claim: discovery.claim,
        groundingStatus: discovery.groundingStatus,
        groundingLimitation: discovery.groundingLimitation,
        hasVerifiedEvidence: discovery.hasVerifiedEvidence,
        provider: discovery.provider || activeProvider,
        searchQueries: discovery.searchQueries,
        discoveryMethod: discovery.discoveryMethod,
        sourcesCount: discovery.sources.length,
        sources: discovery.sources,
        candidateSources: discovery.candidateSources,
        timestamp: discovery.timestamp,
        message: discovery.hasVerifiedEvidence
          ? 'Discovered authoritative sovereign Indian government sources.'
          : discovery.groundingLimitation || 'Live search grounding unavailable. Candidate portals are unverified.',
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Error during source discovery:', err);
      return res.status(500).json({
        error: 'SOURCE_DISCOVERY_FAILED',
        message: err.message || 'An error occurred during source discovery.',
      });
    }
  }
);

/**
 * POST /api/v1/verify/:id/discover
 * Triggers and awaits source discovery for a specific verification request ID.
 */
apiRouter.post(
  '/v1/verify/:id/discover',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { provider } = req.body;
    const user = (req as any).user;

    if (!isValidUuid(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested ID is not a valid UUID.',
      });
    }

    const requestedProvider = provider as DiscoveryProvider | undefined;
    const activeProvider = getActiveDiscoveryProvider(requestedProvider);

    if (activeProvider === 'tavily') {
      const tavilyStatus = getTavilyConfigStatus();
      if (!tavilyStatus.isConfigured) {
        return res.status(503).json({
          error: 'TAVILY_UNCONFIGURED',
          message: 'Tavily Search API integration is not configured. TAVILY_API_KEY is required.',
        });
      }
    } else {
      const geminiStatus = getGeminiConfigStatus();
      if (!geminiStatus.isConfigured) {
        return res.status(503).json({
          error: 'GEMINI_UNCONFIGURED',
          message: 'Google Gemini integration is not configured. GEMINI_API_KEY is required.',
        });
      }
    }

    try {
      const supabase = getServerSupabase();
      const { data: requestRecord, error: reqError } = await supabase
        .from('verification_requests')
        .select('id, user_id, guest_session_token')
        .eq('id', id)
        .single();

      if (reqError || !requestRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Verification request not found.',
        });
      }

      // Ownership authorization check
      if (requestRecord.user_id) {
        if (!user || user.id !== requestRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to trigger discovery for this request.',
          });
        }
      } else if (requestRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      const result = await discoverAndPersistSourcesForRequest(id, {
        provider: requestedProvider,
      });
      return res.status(200).json({
        success: result.hasVerifiedEvidence,
        requestId: id,
        status: result.status,
        groundingStatus: result.groundingStatus,
        groundingLimitation: result.groundingLimitation,
        hasVerifiedEvidence: result.hasVerifiedEvidence,
        provider: activeProvider,
        sourcesCount: result.sourcesCount,
        sources: result.sources,
        evidence: result.evidence,
        candidateSources: result.candidateSources,
        searchQueries: result.searchQueries,
        message: result.hasVerifiedEvidence
          ? 'Official Indian government sources discovered and evidence linked in database.'
          : result.groundingLimitation || 'Discovery could not obtain verified grounded evidence.',
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Error during request discovery:', err);
      return res.status(500).json({
        error: 'DISCOVERY_FAILED',
        message: err.message || 'Error discovering sources for request.',
      });
    }
  }
);

/**
 * GET /api/v1/sources
 * Retrieves authoritative sources indexed in public.sources.
 */
apiRouter.get('/v1/sources', optionalAuth, async (req: Request, res: Response) => {
  try {
    const config = getSupabaseConfigStatus();
    if (!config.isConfigured) {
      return res.status(503).json({
        error: 'DATABASE_UNCONFIGURED',
        message: config.message,
      });
    }

    const supabase = getServerSupabase();
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 50));
    const domain = ((req.query.domain as string) || '').trim();
    const search = ((req.query.search as string) || '').trim();

    let query = supabase
      .from('sources')
      .select('*, evidence(id, extracted_text, clause_reference, verification_request_id)')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (domain) {
      query = query.ilike('domain', `%${domain}%`);
    }

    if (search) {
      query = query.or(`title.ilike.%${search}%,domain.ilike.%${search}%,issuing_authority.ilike.%${search}%`);
    }

    const { data: sources, error } = await query;
    if (error) {
      return res.status(500).json({
        error: 'SOURCES_QUERY_FAILED',
        message: error.message,
      });
    }

    return res.status(200).json({
      sources: sources || [],
      count: sources?.length || 0,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SERVER_ERROR',
      message: err.message,
    });
  }
});

/**
 * POST /api/v1/verify/:id/verdict
 * Evaluates verified evidence and generates a structured verdict for the request.
 */
apiRouter.post(
  '/v1/verify/:id/verdict',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const user = (req as any).user;

    if (!isValidUuid(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested ID is not a valid UUID.',
      });
    }

    try {
      const supabase = getServerSupabase();
      const { data: requestRecord, error: reqError } = await supabase
        .from('verification_requests')
        .select('id, user_id, guest_session_token, status')
        .eq('id', id)
        .single();

      if (reqError || !requestRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Verification request not found.',
        });
      }

      // Ownership authorization check
      if (requestRecord.user_id) {
        if (!user || user.id !== requestRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to trigger verdict analysis for this request.',
          });
        }
      } else if (requestRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      // If requested or if no evidence exists yet and request is not already completed
      const activeProvider = getActiveDiscoveryProvider(req.body?.provider);
      const isProviderConfigured =
        activeProvider === 'tavily'
          ? getTavilyConfigStatus().isConfigured
          : getGeminiConfigStatus().isConfigured;

      if (
        (requestRecord.status !== 'COMPLETED' || req.body?.forceReanalyze === true) &&
        req.body?.autoDiscover !== false &&
        isProviderConfigured
      ) {
        const { data: evidenceList } = await supabase
          .from('evidence')
          .select('id')
          .eq('verification_request_id', id);

        if (!evidenceList || evidenceList.length === 0) {
          try {
            await discoverAndPersistSourcesForRequest(id, {
              provider: activeProvider,
            });
          } catch (discErr: any) {
            console.warn('[GovVerify AI] Auto-discovery warning before verdict:', discErr.message);
          }
        }
      }

      const isTestMode = process.env.NODE_ENV === 'test' || process.env.ENABLE_TEST_VERDICT_MOCKS === 'true';
      const verdictOptions: any = {
        forceReanalyze: req.body?.forceReanalyze,
      };
      if (isTestMode) {
        verdictOptions.mockSubclaims = req.body?.mockSubclaims;
        verdictOptions.forceModelFailure = req.body?.forceModelFailure;
        verdictOptions.simulatedModelOutput = req.body?.simulatedModelOutput;
      }

      const result = await analyzeAndPersistVerdictForRequest(id, verdictOptions);

      return res.status(200).json({
        success: true,
        requestId: id,
        status: result.status,
        verdict: result.analysis.verdict,
        confidence: result.analysis.confidence,
        summaryExplanation: result.analysis.summaryExplanation,
        reasonExplanation: result.analysis.reasonExplanation,
        subclaims: result.analysis.subclaims,
        citations: result.analysis.citations,
        evidenceCount: result.analysis.evidenceCount,
        verifiedSourcesCount: result.analysis.verifiedSourcesCount,
        limitation: result.analysis.limitation,
        completedAt: result.analysis.completedAt,
        persistedResult: result.persistedResult,
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Error during verdict generation:', err);
      return res.status(500).json({
        error: 'VERDICT_ANALYSIS_FAILED',
        message: err.message || 'An error occurred during verdict generation.',
      });
    }
  }
);

/**
 * GET /api/v1/verify/:id/action-guidance
 * Retrieves or generates "Verify & Take Action" guidance for a verification request.
 */
apiRouter.get(
  '/v1/verify/:id/action-guidance',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const user = (req as any).user;

    if (!isValidUuid(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested ID is not a valid UUID.',
      });
    }

    try {
      const supabase = getServerSupabase();
      const { data: requestRecord, error: reqError } = await supabase
        .from('verification_requests')
        .select('id, user_id, guest_session_token')
        .eq('id', id)
        .single();

      if (reqError || !requestRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Verification request not found.',
        });
      }

      // Ownership authorization check
      if (requestRecord.user_id) {
        if (!user || user.id !== requestRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to access action guidance for this request.',
          });
        }
      } else if (requestRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      const guidance = await getOrGenerateActionGuidance(id);
      return res.status(200).json({
        success: true,
        data: guidance,
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Action guidance error:', err);
      return res.status(500).json({
        error: 'ACTION_GUIDANCE_FAILED',
        message: err.message || 'Failed to generate action guidance.',
      });
    }
  }
);

/**
 * POST /api/v1/verify/:id/action-guidance
 * Generates or regenerates "Verify & Take Action" guidance for a verification request.
 */
apiRouter.post(
  '/v1/verify/:id/action-guidance',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const user = (req as any).user;

    if (!isValidUuid(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested ID is not a valid UUID.',
      });
    }

    try {
      const supabase = getServerSupabase();
      const { data: requestRecord, error: reqError } = await supabase
        .from('verification_requests')
        .select('id, user_id, guest_session_token')
        .eq('id', id)
        .single();

      if (reqError || !requestRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Verification request not found.',
        });
      }

      // Ownership authorization check
      if (requestRecord.user_id) {
        if (!user || user.id !== requestRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to access action guidance for this request.',
          });
        }
      } else if (requestRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      const guidance = await getOrGenerateActionGuidance(id);
      return res.status(200).json({
        success: true,
        data: guidance,
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Action guidance generation error:', err);
      return res.status(500).json({
        error: 'ACTION_GUIDANCE_FAILED',
        message: err.message || 'Failed to generate action guidance.',
      });
    }
  }
);

/**
 * POST /api/v1/verify/:id/action-guidance/evaluate-eligibility
 * Evaluates citizen eligibility questionnaire answers against documented criteria
 * without persisting private personal identification details.
 */
apiRouter.post(
  '/v1/verify/:id/action-guidance/evaluate-eligibility',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { answers } = req.body;
    const user = (req as any).user;

    if (!isValidUuid(id)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested ID is not a valid UUID.',
      });
    }

    try {
      const supabase = getServerSupabase();
      const { data: requestRecord, error: reqError } = await supabase
        .from('verification_requests')
        .select('id, user_id, guest_session_token')
        .eq('id', id)
        .single();

      if (reqError || !requestRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Verification request not found.',
        });
      }

      // Ownership authorization check
      if (requestRecord.user_id) {
        if (!user || user.id !== requestRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to evaluate eligibility for this record.',
          });
        }
      } else if (requestRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== requestRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      const guidance = await getOrGenerateActionGuidance(id);
      const evaluation = evaluateEligibilityAnswers(
        guidance.eligibilityCriteria || [],
        answers || {}
      );

      return res.status(200).json({
        success: true,
        evaluation,
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Eligibility evaluation error:', err);
      return res.status(500).json({
        error: 'EVALUATION_FAILED',
        message: err.message || 'Failed to evaluate eligibility criteria.',
      });
    }
  }
);

// ==============================================================================
// 12. DOCUMENT EXTRACTION & LIFECYCLE ENDPOINTS
// ==============================================================================

/**
 * POST /api/v1/documents/extract
 * Ingests an uploaded image (PNG, JPEG, WebP) or PDF (<= 10MB, <= 5 pages)
 * into memory, validates file signatures, redacts sensitive personal data,
 * and extracts atomic testable factual claims using Gemini Flash multimodal capabilities.
 */
apiRouter.post(
  '/v1/documents/extract',
  rateLimiter(10, 60 * 1000), // 10 uploads per minute per IP
  handleSingleFileUpload('file'),
  optionalAuth,
  async (req: Request, res: Response) => {
    const file = req.file;
    const user = (req as any).user;

    if (!file || !file.buffer || file.buffer.length === 0) {
      return res.status(400).json({
        error: 'NO_FILE_PROVIDED',
        message: 'A file must be provided in the "file" field of the multipart form.',
      });
    }

    if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
      return res.status(413).json({
        error: 'FILE_TOO_LARGE',
        message: 'File size exceeds maximum allowable limit of 10 MB.',
      });
    }

    // 1. Validate file signature against declared MIME type
    const safeExt = file.originalname && file.originalname.includes('.')
      ? file.originalname.slice(file.originalname.lastIndexOf('.')).toLowerCase()
      : '(none)';
    console.log('[GovVerify Doc Route] Document extraction request received:', {
      extension: safeExt,
      declaredMime: file.mimetype || '(none)',
      fileSizeBytes: file.buffer.length,
    });

    const sigCheck = validateFileSignature(file.buffer, file.mimetype, file.originalname);
    if (!sigCheck.isValid) {
      return res.status(400).json({
        error: 'INVALID_FILE_SIGNATURE',
        message: sigCheck.error || 'Invalid or unsupported file format.',
      });
    }

    // 2. Validate PDF page count
    let detectedPageCount = 1;
    if (sigCheck.detectedMime === 'application/pdf') {
      const pageCheck = inspectPdfPageCount(file.buffer);
      if (!pageCheck.isWithinLimit) {
        return res.status(400).json({
          error: 'PAGE_LIMIT_EXCEEDED',
          message: pageCheck.error || `PDF exceeds maximum allowed page count of ${MAX_PDF_PAGE_COUNT} pages.`,
        });
      }
      detectedPageCount = pageCheck.pageCount;
    }

    // 3. Establish guest session token if unauthenticated
    let guestSessionToken: string | null = null;
    if (!user) {
      const providedGuestToken = req.headers['x-guest-token'] as string;
      guestSessionToken =
        providedGuestToken && providedGuestToken.length >= 32
          ? providedGuestToken
          : randomBytes(32).toString('hex');
    }

    try {
      // 4. Extract text and candidate claims using Gemini Flash
      let extractionOptions: any = undefined;
      if (req.body?.options) {
        try {
          extractionOptions =
            typeof req.body.options === 'string'
              ? JSON.parse(req.body.options)
              : req.body.options;
        } catch {
          // ignore
        }
      }

      const extractionResult = await extractClaimsFromDocument(
        file.buffer,
        sigCheck.detectedMime!,
        file.originalname || 'document',
        extractionOptions
      );

      // Dereference buffer immediately to avoid memory retention
      (file as any).buffer = null;

      // 5. Persist document metadata in Supabase (if configured)
      const configStatus = getSupabaseConfigStatus();
      let documentId: string = randomBytes(16).toString('hex'); // Fallback if DB offline
      let expiresAt: string = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      if (configStatus.isConfigured) {
        const supabase = getServerSupabase();
        const { data: docRecord, error: docError } = await supabase
          .from('documents')
          .insert({
            user_id: user ? user.id : null,
            guest_session_token: guestSessionToken,
            file_name: extractionResult.fileName,
            file_type: extractionResult.mimeType,
            file_size_bytes: extractionResult.fileSizeBytes,
            sha256_hash: extractionResult.sha256Hash,
            extracted_text: extractionResult.extractedTextPreview,
            status: extractionResult.status,
            page_count: extractionResult.pageCount || detectedPageCount,
            expires_at: expiresAt,
          })
          .select()
          .single();

        if (docError || !docRecord) {
          console.warn('[GovVerify AI] Document metadata persistence warning:', docError?.message);
        } else {
          documentId = docRecord.id;
          expiresAt = docRecord.expires_at || expiresAt;
        }
      }

      return res.status(201).json({
        documentId,
        status: extractionResult.status,
        fileName: extractionResult.fileName,
        fileType: extractionResult.mimeType,
        fileSizeBytes: extractionResult.fileSizeBytes,
        pageCount: extractionResult.pageCount || detectedPageCount,
        sha256Hash: extractionResult.sha256Hash,
        extractedTextPreview: extractionResult.extractedTextPreview,
        candidateClaims: extractionResult.candidateClaims,
        warnings: extractionResult.warnings,
        guestToken: guestSessionToken,
        expiresAt,
        message:
          extractionResult.status === 'SUCCESS'
            ? 'Document processed successfully. Review and select factual claims before verifying.'
            : extractionResult.status === 'UNREADABLE_DOCUMENT'
            ? 'The document could not be read clearly. Please upload a clearer copy or enter the claim manually.'
            : 'No verifiable factual policy claims were identified in this document.',
      });
    } catch (err: any) {
      if (file) (file as any).buffer = null;

      const statusCode = err.status || 500;
      const errorCode =
        statusCode === 429
          ? 'PROVIDER_QUOTA_EXHAUSTED'
          : statusCode === 504
          ? 'EXTRACTION_TIMEOUT'
          : statusCode === 400
          ? 'BAD_REQUEST'
          : 'EXTRACTION_FAILED';

      return res.status(statusCode).json({
        error: errorCode,
        message: err.message || 'An error occurred during document extraction.',
      });
    }
  }
);

/**
 * GET /api/v1/documents/:documentId
 * Retrieves sanitized document metadata and redacted extraction preview (protected by ownership).
 */
apiRouter.get(
  '/v1/documents/:documentId',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { documentId } = req.params;
    const user = (req as any).user;

    if (!isValidUuid(documentId)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested document ID is not a valid UUID.',
      });
    }

    const configStatus = getSupabaseConfigStatus();
    if (!configStatus.isConfigured) {
      return res.status(503).json({
        error: 'DATABASE_UNCONFIGURED',
        message: 'Database is not configured.',
      });
    }

    try {
      const supabase = getServerSupabase();
      const { data: docRecord, error: fetchError } = await supabase
        .from('documents')
        .select('*')
        .eq('id', documentId)
        .single();

      if (fetchError || !docRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Document record not found.',
        });
      }

      // Ownership authorization check
      if (docRecord.user_id) {
        if (!user || user.id !== docRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to view this document.',
          });
        }
      } else if (docRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== docRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'Valid guest authorization token required.',
          });
        }
      }

      // Omit private guest session token from output
      const { guest_session_token, ...safeDoc } = docRecord;
      return res.status(200).json({ data: safeDoc });
    } catch (err: any) {
      return res.status(500).json({
        error: 'SERVER_ERROR',
        message: err.message,
      });
    }
  }
);

/**
 * DELETE /api/v1/documents/:documentId
 * Securely deletes document metadata and extracted text upon citizen request.
 * Verification requests linked to this document retain their verified audit trail
 * with document reference set to unlinked (ON DELETE SET NULL).
 */
apiRouter.delete(
  '/v1/documents/:documentId',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { documentId } = req.params;
    const user = (req as any).user;

    if (!isValidUuid(documentId)) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'The requested document ID is not a valid UUID.',
      });
    }

    const configStatus = getSupabaseConfigStatus();
    if (!configStatus.isConfigured) {
      return res.status(503).json({
        error: 'DATABASE_UNCONFIGURED',
        message: 'Database is not configured to perform document deletions.',
      });
    }

    try {
      const supabase = getServerSupabase();

      // 1. Fetch document to verify ownership
      const { data: docRecord, error: fetchError } = await supabase
        .from('documents')
        .select('id, user_id, guest_session_token')
        .eq('id', documentId)
        .single();

      if (fetchError || !docRecord) {
        return res.status(404).json({
          error: 'NOT_FOUND',
          message: 'Document record not found or already deleted.',
        });
      }

      // 2. Ownership authorization check
      if (docRecord.user_id) {
        if (!user || user.id !== docRecord.user_id) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'You do not have permission to delete this document.',
          });
        }
      } else if (docRecord.guest_session_token) {
        const providedGuestToken =
          (req.headers['x-guest-token'] as string) || (req.query.token as string);
        if (!providedGuestToken || providedGuestToken !== docRecord.guest_session_token) {
          return res.status(403).json({
            error: 'FORBIDDEN',
            message: 'A matching guest authorization token is required to delete this document.',
          });
        }
      }

      // 3. Delete the document record
      const { error: deleteError } = await supabase
        .from('documents')
        .delete()
        .eq('id', documentId);

      if (deleteError) {
        return res.status(500).json({
          error: 'DELETE_FAILED',
          message: deleteError.message,
        });
      }

      return res.status(200).json({
        success: true,
        message:
          'Document metadata and extracted text have been permanently deleted. Any verification requests previously created from this document retain their verified audit history with document linkage unlinked.',
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'SERVER_ERROR',
        message: err.message,
      });
    }
  }
);

// ==============================================================================
// PHASE 4: URL & SUSPICIOUS WEBSITE VERIFICATION API ROUTE
// ==============================================================================

/**
 * POST /api/v1/urls/extract
 * Securely inspects a submitted URL for domain impersonation, unauthorized fee collection,
 * and extracts atomic claims while enforcing strict SSRF defenses.
 */
apiRouter.post(
  '/v1/urls/extract',
  rateLimiter(20, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { url, options } = req.body;

    if (!url || typeof url !== 'string' || url.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_URL',
        message: 'A valid URL string is required.',
      });
    }

    const trimmedUrl = url.trim();
    if (trimmedUrl.length > 2000) {
      return res.status(400).json({
        error: 'URL_TOO_LONG',
        message: 'URL cannot exceed 2000 characters.',
      });
    }

    try {
      const result = await inspectAndExtractClaimsFromUrl(trimmedUrl, options);
      return res.status(200).json({
        success: true,
        result,
      });
    } catch (err: any) {
      const msg = err.message || 'URL inspection failed';
      const isSsrf =
        msg.includes('SSRF') ||
        msg.includes('private network') ||
        msg.includes('RFC 1918') ||
        msg.includes('localhost') ||
        msg.includes('loopback') ||
        msg.includes('metadata');

      return res.status(400).json({
        error: isSsrf ? 'SSRF_SECURITY_VIOLATION' : 'URL_INSPECTION_FAILED',
        message: msg,
      });
    }
  }
);

// ==============================================================================
// PHASE 5: SMART GOVERNMENT SCHEME DISCOVERY & DIRECTORY API ROUTES
// ==============================================================================

/**
 * POST /api/v1/schemes/discover
 * Natural-language scheme discovery using Gemini intent extraction,
 * sovereign government repository prioritization, and anonymous caching.
 */
apiRouter.post(
  '/v1/schemes/discover',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { query = '', category, jurisdiction, state, status, limit, offset } = req.body;

    if (query && typeof query !== 'string') {
      return res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'Search query must be a string.',
      });
    }

    if (query && query.trim().length > 500) {
      return res.status(400).json({
        error: 'QUERY_TOO_LONG',
        message: 'Search query cannot exceed 500 characters.',
      });
    }

    try {
      const result = await discoverSchemes({
        query: (query || '').trim(),
        category,
        jurisdiction,
        state,
        status,
        limit,
        offset,
      });

      return res.status(200).json({
        success: true,
        query: result.query,
        parsedIntent: result.parsedIntent,
        totalFound: result.totalFound,
        schemes: result.schemes,
        similarSchemes: result.similarSchemes,
        sourceHierarchyNotice: result.sourceHierarchyNotice,
        cached: result.cached,
      });
    } catch (err: any) {
      console.error('[GovVerify AI] Scheme discovery error:', err);
      return res.status(500).json({
        error: 'DISCOVERY_FAILED',
        message: err.message || 'Error occurred while discovering government schemes.',
      });
    }
  }
);

/**
 * GET /api/v1/schemes/categories
 * Returns the 10 standardized scheme discovery categories with real DB/catalogue counts.
 */
apiRouter.get('/v1/schemes/categories', optionalAuth, async (_req: Request, res: Response) => {
  try {
    const categories = await getSchemeCategoriesWithCounts();
    return res.status(200).json({
      success: true,
      categories,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'CATEGORIES_FAILED',
      message: err.message || 'Error retrieving scheme categories.',
    });
  }
});

/**
 * GET /api/v1/schemes/featured
 * Returns highlighted verified schemes for poster spotlight cards.
 */
apiRouter.get('/v1/schemes/featured', optionalAuth, async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 6;
    const result = await getFeaturedSchemes(Number.isNaN(limit) ? 6 : limit);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'FEATURED_FAILED',
      message: err.message || 'Error retrieving featured schemes.',
    });
  }
});

/**
 * GET /api/v1/schemes/latest
 * Returns newly launched or recently updated schemes sorted by latest / updated / alphabetical.
 */
apiRouter.get('/v1/schemes/latest', optionalAuth, async (req: Request, res: Response) => {
  try {
    const sortRaw = String(req.query.sortBy || 'latest');
    const sortBy =
      sortRaw === 'updated' || sortRaw === 'alphabetical' ? sortRaw : 'latest';
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 6;
    const result = await getLatestSchemes({
      sortBy,
      limit: Number.isNaN(limit) ? 6 : limit,
    });
    return res.status(200).json({
      success: true,
      sortBy,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'LATEST_FAILED',
      message: err.message || 'Error retrieving latest schemes.',
    });
  }
});

/**
 * GET /api/v1/schemes/search
 * Full searchable, filterable & paginated Government Schemes Directory.
 */
apiRouter.get('/v1/schemes/search', optionalAuth, async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 12;
    const offset = req.query.offset ? parseInt(String(req.query.offset), 10) : 0;
    const page = req.query.page ? parseInt(String(req.query.page), 10) : undefined;
    const resolvedLimit = Number.isNaN(limit) ? 12 : Math.max(1, Math.min(50, limit));
    const resolvedOffset =
      page && !Number.isNaN(page) && page >= 1
        ? (page - 1) * resolvedLimit
        : Number.isNaN(offset)
        ? 0
        : Math.max(0, offset);

    const sortRaw = String(req.query.sortBy || '');
    const sortBy =
      sortRaw === 'latest' || sortRaw === 'updated' || sortRaw === 'alphabetical' || sortRaw === 'relevance'
        ? sortRaw
        : undefined;

    const result = await listSchemesDirectory({
      query: ((req.query.q || req.query.search || '') as string).trim(),
      government: (req.query.government as any) || (req.query.jurisdiction as any) || 'ALL',
      state: (req.query.state as string) || 'ALL',
      category: (req.query.category as string) || 'ALL',
      beneficiaryType: (req.query.beneficiaryType as string) || 'ALL',
      status: (req.query.status as any) || 'ALL',
      recentlyUpdated: req.query.recentlyUpdated === 'true' || req.query.recentlyUpdated === '1',
      sortBy,
      limit: resolvedLimit,
      offset: resolvedOffset,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'DIRECTORY_SEARCH_FAILED',
      message: err.message || 'Error searching government schemes directory.',
    });
  }
});

/**
 * GET /api/v1/schemes/saved
 * Returns authenticated user's saved/bookmarked schemes (owner-isolated).
 */
apiRouter.get('/v1/schemes/saved', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await listSavedSchemesForUser(user.id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'SAVED_SCHEMES_FAILED',
      message: err.message || 'Error retrieving saved schemes.',
    });
  }
});

/**
 * GET /api/v1/schemes
 * Filtered & paginated directory of government schemes.
 */
apiRouter.get(
  '/v1/schemes',
  optionalAuth,
  async (req: Request, res: Response) => {
    const query = ((req.query.search || req.query.q || '') as string).trim();
    const category = (req.query.category as string) || undefined;
    const jurisdiction = (req.query.jurisdiction as any) || undefined;
    const state = (req.query.state as string) || undefined;
    const status = (req.query.status as any) || undefined;

    try {
      const hasDirectoryParams =
        req.query.limit !== undefined ||
        req.query.offset !== undefined ||
        req.query.page !== undefined ||
        req.query.sortBy !== undefined ||
        req.query.recentlyUpdated !== undefined ||
        req.query.beneficiaryType !== undefined ||
        req.query.government !== undefined;

      if (hasDirectoryParams) {
        const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 12;
        const page = req.query.page ? parseInt(String(req.query.page), 10) : undefined;
        const offset = req.query.offset ? parseInt(String(req.query.offset), 10) : 0;
        const resolvedLimit = Number.isNaN(limit) ? 12 : Math.max(1, Math.min(50, limit));
        const resolvedOffset =
          page && !Number.isNaN(page) && page >= 1
            ? (page - 1) * resolvedLimit
            : Number.isNaN(offset)
            ? 0
            : Math.max(0, offset);

        const dir = await listSchemesDirectory({
          query,
          government: (req.query.government as any) || jurisdiction || 'ALL',
          state: state || 'ALL',
          category: category || 'ALL',
          beneficiaryType: (req.query.beneficiaryType as string) || 'ALL',
          status: status || 'ALL',
          recentlyUpdated: req.query.recentlyUpdated === 'true',
          sortBy: (req.query.sortBy as any) || undefined,
          limit: resolvedLimit,
          offset: resolvedOffset,
        });

        return res.status(200).json({
          success: true,
          ...dir,
          sourceHierarchyNotice:
            'Information is extracted directly from sovereign central and state portals (.gov.in / .nic.in). Secondary aggregators are strictly excluded.',
        });
      }

      const result = await discoverSchemes({
        query,
        category,
        jurisdiction,
        state,
        status,
      });

      const allEnriched = await getAllEnrichedSchemes();
      const stats = computePortalStats(allEnriched);

      return res.status(200).json({
        success: true,
        schemes: result.schemes,
        total: result.totalFound,
        similarSchemes: result.similarSchemes,
        parsedIntent: result.parsedIntent,
        sourceHierarchyNotice: result.sourceHierarchyNotice,
        stats,
        lastCheckedAt: stats.lastCheckedAt,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'QUERY_FAILED',
        message: err.message || 'Error retrieving government schemes.',
      });
    }
  }
);

/**
 * GET /api/v1/schemes/:id/sources
 * Returns full verified source citations, version snapshots, and change history for a scheme.
 */
apiRouter.get(
  '/v1/schemes/:id/sources',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    try {
      const data = await getSchemeSourcesAndVersions(id);
      if (!data.scheme) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'The requested government scheme was not found.',
        });
      }

      return res.status(200).json({
        success: true,
        schemeId: data.scheme.id,
        verificationStatus: data.scheme.verificationStatus,
        lastCheckedAt: data.scheme.lastCheckedAt,
        sources: data.sources,
        versions: data.versions,
        changeLogs: data.changeLogs,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'SOURCES_FETCH_FAILED',
        message: err.message || 'Error retrieving scheme source evidence.',
      });
    }
  }
);

/**
 * POST /api/v1/schemes/:id/save & DELETE /api/v1/schemes/:id/save
 * Save or unsave a scheme in the authenticated citizen's account.
 */
apiRouter.post('/v1/schemes/:id/save', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const { id } = req.params;
  const scheme = await getSchemeByIdOrSlug(id);
  if (!scheme) {
    return res.status(404).json({
      error: 'SCHEME_NOT_FOUND',
      message: 'Cannot save an unknown or rejected scheme.',
    });
  }
  const savedIds = await saveSchemeForUser(user.id, scheme.id);
  return res.status(200).json({ success: true, schemeId: scheme.id, savedIds });
});

apiRouter.delete('/v1/schemes/:id/save', requireAuth, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const { id } = req.params;
  const scheme = await getSchemeByIdOrSlug(id);
  const targetId = scheme ? scheme.id : id;
  const savedIds = await unsaveSchemeForUser(user.id, targetId);
  return res.status(200).json({ success: true, schemeId: targetId, savedIds });
});

/**
 * GET /api/v1/schemes/:id
 * Retrieves full scheme details including official eligibility checklist,
 * required documents, and application roadmap.
 */
apiRouter.get(
  '/v1/schemes/:id',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    try {
      const scheme = await getSchemeByIdOrSlug(id);
      if (!scheme) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'The requested government scheme was not found in the verified catalogue.',
        });
      }

      return res.status(200).json({
        success: true,
        scheme,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'FETCH_FAILED',
        message: err.message || 'Error fetching scheme details.',
      });
    }
  }
);

/**
 * POST /api/v1/schemes/match-eligibility
 * Evaluates citizen eligibility against official criteria without false guarantees.
 */
apiRouter.post(
  '/v1/schemes/match-eligibility',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { schemeId, citizenDetails } = req.body;

    if (!schemeId || typeof schemeId !== 'string') {
      return res.status(400).json({
        error: 'INVALID_SCHEME_ID',
        message: 'schemeId is required.',
      });
    }

    if (!citizenDetails || typeof citizenDetails !== 'object') {
      return res.status(400).json({
        error: 'INVALID_DETAILS',
        message: 'citizenDetails object is required.',
      });
    }

    try {
      const scheme = await getSchemeByIdOrSlug(schemeId);
      if (!scheme) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'Target government scheme not found.',
        });
      }

      const evaluation = evaluateCitizenEligibility(scheme, citizenDetails);
      return res.status(200).json({
        success: true,
        evaluation,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'EVALUATION_FAILED',
        message: err.message || 'Error evaluating scheme eligibility.',
      });
    }
  }
);

// ==============================================================================
// PHASE 6: PERSONALIZED ELIGIBILITY ASSESSMENT ENGINE API ROUTES
// ==============================================================================

/**
 * POST /api/v1/schemes/evaluate-eligibility
 * Phase 6: Granular condition-by-condition eligibility assessment,
 * document readiness analysis, and privacy-first safeguards.
 */
apiRouter.post(
  '/v1/schemes/evaluate-eligibility',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { schemeId, citizenProfile, language } = req.body;

    if (!schemeId || typeof schemeId !== 'string' || schemeId.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_SCHEME_ID',
        message: 'A valid schemeId is required.',
      });
    }

    if (!citizenProfile || typeof citizenProfile !== 'object' || Array.isArray(citizenProfile)) {
      return res.status(400).json({
        error: 'INVALID_PROFILE',
        message: 'A valid citizenProfile object is required.',
      });
    }

    // Enforce payload length guard (max 20KB to prevent memory exhaustion)
    if (JSON.stringify(req.body).length > 20480) {
      return res.status(413).json({
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Assessment request exceeds permissible size limit.',
      });
    }

    try {
      const scheme = await getSchemeByIdOrSlug(schemeId);
      if (!scheme) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'The requested government scheme was not found.',
        });
      }

      const lang = language === 'hi' || language === 'mr' ? language : 'en';
      const assessment = await evaluatePersonalizedEligibility(scheme, citizenProfile, lang);

      return res.status(200).json({
        success: true,
        assessment,
      });
    } catch (err: any) {
      if (
        err.message &&
        (err.message.includes('SENSITIVE_IDENTIFIER_PROHIBITED') ||
          err.message.includes('Privacy violation'))
      ) {
        return res.status(400).json({
          error: 'PRIVACY_SAFEGUARD_VIOLATION',
          message: err.message,
        });
      }

      console.error('[GovVerify AI] Eligibility assessment error:', err);
      return res.status(500).json({
        error: 'ASSESSMENT_FAILED',
        message: err.message || 'Error occurred during personalized eligibility assessment.',
      });
    }
  }
);

// ==============================================================================
// PHASE 7: APPLICATION ASSISTANCE & GUIDANCE ENGINE API ROUTES
// ==============================================================================

/**
 * GET /api/v1/schemes/:id/application-guidance
 * Retrieves official structured application roadmap with start/end dates,
 * submission authorities, verified portal URLs, and verification milestones.
 */
apiRouter.get(
  '/v1/schemes/:id/application-guidance',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    try {
      const langParam = req.query.language || req.query.lang;
      const language = langParam === 'hi' || langParam === 'mr' ? langParam : 'en';
      const roadmap = await getApplicationRoadmap(id, language);
      if (!roadmap) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'Application guidance roadmap not found for the requested scheme.',
        });
      }

      return res.status(200).json({
        success: true,
        roadmap,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'ROADMAP_FAILED',
        message: err.message || 'Error retrieving application guidance roadmap.',
      });
    }
  }
);

/**
 * GET /api/v1/schemes/:id/document-checklist
 * Retrieves document preparation checklist with official issuing authorities,
 * format/validity requirements, and completion progress.
 */
apiRouter.get(
  '/v1/schemes/:id/document-checklist',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    try {
      let readyIds: string[] = [];
      if (req.query.ready) {
        if (Array.isArray(req.query.ready)) {
          readyIds = req.query.ready.map(String);
        } else if (typeof req.query.ready === 'string') {
          readyIds = req.query.ready.split(',').map((s) => s.trim()).filter(Boolean);
        }
      }

      const langParam = req.query.language || req.query.lang;
      const language = langParam === 'hi' || langParam === 'mr' ? langParam : 'en';
      const checklist = await getDocumentPreparationChecklist(id, readyIds, language);
      if (!checklist) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'Document preparation checklist not found for the requested scheme.',
        });
      }

      return res.status(200).json({
        success: true,
        checklist,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'CHECKLIST_FAILED',
        message: err.message || 'Error retrieving document preparation checklist.',
      });
    }
  }
);

/**
 * POST /api/v1/schemes/:id/application-assistance
 * Interactive AI application assistant answering citizen questions strictly
 * grounded in official sovereign guidelines. Rejects PII and prompt injection.
 */
apiRouter.post(
  '/v1/schemes/:id/application-assistance',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const query = req.body.query || req.body.question;
    const language = req.body.language || req.body.lang;

    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_QUERY',
        message: 'A non-empty question or query string is required.',
      });
    }

    if (query.trim().length > 1000) {
      return res.status(400).json({
        error: 'QUERY_TOO_LONG',
        message: 'Application question cannot exceed 1000 characters.',
      });
    }

    try {
      const assistanceResult = await answerApplicationAssistanceQuestion(id, query.trim(), language);
      return res.status(200).json({
        success: true,
        ...assistanceResult,
      });
    } catch (err: any) {
      if (
        err.message &&
        (err.message.includes('SENSITIVE_IDENTIFIER_PROHIBITED') ||
          err.message.includes('Privacy violation'))
      ) {
        return res.status(400).json({
          error: 'PRIVACY_SAFEGUARD_VIOLATION',
          message: err.message,
        });
      }

      return res.status(500).json({
        error: 'ASSISTANCE_FAILED',
        message: err.message || 'Error occurred while processing application assistance question.',
      });
    }
  }
);

/**
 * GET /api/v1/schemes/:id/status-guidance
 * Provides status explanation, tracking methods, and official recourse pathways.
 */
apiRouter.get(
  '/v1/schemes/:id/status-guidance',
  optionalAuth,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const status = (req.query.status as any) || 'NOT_STARTED';

    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ID',
        message: 'Scheme identifier is required.',
      });
    }

    try {
      const langParam = req.query.language || req.query.lang;
      const language = langParam === 'hi' || langParam === 'mr' ? langParam : 'en';
      const guidance = await getApplicationStatusGuidance(id, status, language);
      if (!guidance) {
        return res.status(404).json({
          error: 'SCHEME_NOT_FOUND',
          message: 'Status guidance not found for the requested scheme.',
        });
      }

      return res.status(200).json({
        success: true,
        guidance,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'STATUS_GUIDANCE_FAILED',
        message: err.message || 'Error retrieving application status guidance.',
      });
    }
  }
);

// ==============================================================================
// PHASE 9: MULTILINGUAL VOICE CITIZEN ASSISTANT API ROUTE
// ==============================================================================

/**
 * POST /api/v1/voice/chat
 * Multi-turn conversational voice interaction orchestrator.
 * Connects speech transcription to scheme discovery, progressive eligibility assessment,
 * application guidance roadmaps, and factual claim verification.
 */
apiRouter.post(
  '/v1/voice/chat',
  rateLimiter(30, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    const { message, language = 'en', sessionState, conversationHistory, options } = req.body;

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_MESSAGE',
        message: 'A non-empty user message is required.',
      });
    }

    if (message.trim().length > 2000) {
      return res.status(400).json({
        error: 'MESSAGE_TOO_LONG',
        message: 'Voice transcription exceeds maximum limit of 2000 characters.',
      });
    }

    const validatedLang = language === 'hi' || language === 'mr' ? language : 'en';

    try {
      const response = await processVoiceCitizenRequest({
        message: message.trim(),
        language: validatedLang,
        sessionState,
        conversationHistory,
        options,
      });

      return res.status(200).json({
        success: true,
        response,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'VOICE_ASSISTANT_FAILED',
        message: err.message || 'Error processing voice assistant request.',
      });
    }
  }
);

/**
 * POST /api/v1/voice/transcribe
 * Direct fast multimodal speech-to-text transcription via Gemini.
 * Takes recorded citizen audio base64 and converts to text in English, Hindi, or Marathi.
 */
apiRouter.post(
  '/v1/voice/transcribe',
  rateLimiter(60, 60 * 1000),
  optionalAuth,
  async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', language = 'en' } = req.body;

      if (!audioBase64 || typeof audioBase64 !== 'string' || audioBase64.trim().length === 0) {
        return res.status(400).json({
          error: 'INVALID_AUDIO_PAYLOAD',
          message: 'audioBase64 string is required.',
        });
      }

      const validatedLang = language === 'hi' || language === 'mr' ? language : 'en';

      const result = await transcribeCitizenAudio({
        audioBase64,
        mimeType,
        language: validatedLang,
      });

      return res.status(200).json({
        success: true,
        transcript: result.transcript,
        language: result.language,
        confidence: result.confidence,
      });
    } catch (err: any) {
      console.error('[API /v1/voice/transcribe] Audio transcription error:', err);
      return res.status(500).json({
        error: 'TRANSCRIPTION_FAILED',
        message: err.message || 'Failed to transcribe audio.',
      });
    }
  }
);

// ==============================================================================
// SCHEDULED SCHEME MONITORING CRON & ADMIN GOVERNANCE ENDPOINTS
// ==============================================================================

/**
 * GET/POST /api/v1/cron/schemes-monitor
 * Triggered by Vercel Cron scheduler (Authorization: Bearer <CRON_SECRET>).
 */
async function handleCronSchemesMonitor(req: Request, res: Response) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  const authHeader = (req.headers.authorization || '').trim();
  const headerSecret = (req.headers['x-cron-secret'] as string | undefined)?.trim();

  if (expectedSecret) {
    const valid = authHeader === `Bearer ${expectedSecret}` || headerSecret === expectedSecret;
    if (!valid) {
      return res.status(401).json({
        error: 'UNAUTHORIZED_CRON',
        message: 'Invalid or missing cron authorization secret.',
      });
    }
  } else {
    // Require authenticated admin if CRON_SECRET is not configured
    const user = authHeader ? await validateUserToken(authHeader) : null;
    const isAdmin = user ? await checkUserIsAdmin(user.id, user.email) : false;
    if (!isAdmin) {
      return res.status(401).json({
        error: 'UNAUTHORIZED_CRON',
        message: 'CRON_SECRET or administrator authorization is required.',
      });
    }
  }

  const freqRaw = String(req.query.frequency || req.body?.frequency || 'HIGH_6H');
  const frequency =
    freqRaw === 'STANDARD_24H' ? 'STANDARD_24H' : freqRaw === 'ALL' ? 'ALL' : 'HIGH_6H';

  try {
    const job = await runScheduledSchemeMonitoring({
      frequency,
      triggeredBy: 'VERCEL_CRON',
    });
    const notificationsResult = await processPendingNotificationEvents();
    return res.status(200).json({
      success: true,
      job,
      notificationsResult,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'CRON_MONITOR_FAILED',
      message: err.message || 'Scheduled scheme monitoring failed.',
    });
  }
}

apiRouter.get('/v1/cron/schemes-monitor', handleCronSchemesMonitor);
apiRouter.post('/v1/cron/schemes-monitor', handleCronSchemesMonitor);

/**
 * GET /api/v1/admin/schemes
 * Admin governance listing of all schemes across DISCOVERED / UNDER_REVIEW / VERIFIED / OUTDATED / REJECTED.
 */
apiRouter.get('/v1/admin/schemes', requireAdmin, async (req: Request, res: Response) => {
  try {
    const verificationStatus = (req.query.verificationStatus as any) || 'ALL';
    const schemes = await listAdminGovernanceSchemes({ verificationStatus });
    return res.status(200).json({
      success: true,
      schemes,
      total: schemes.length,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'ADMIN_FETCH_FAILED',
      message: err.message || 'Failed fetching admin scheme queue.',
    });
  }
});

/**
 * PATCH /api/v1/admin/schemes/:id
 * Admin review action: APPROVE, REJECT, MARK_OUTDATED, MARK_UNDER_REVIEW, or EDIT with audit snapshot.
 */
apiRouter.patch('/v1/admin/schemes/:id', requireAdmin, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const { id } = req.params;
  const { action, reason, patch } = req.body || {};

  const allowedActions = ['APPROVE', 'REJECT', 'MARK_OUTDATED', 'MARK_UNDER_REVIEW', 'EDIT'];
  if (!action || !allowedActions.includes(action)) {
    return res.status(400).json({
      error: 'INVALID_ADMIN_ACTION',
      message: `action must be one of: ${allowedActions.join(', ')}`,
    });
  }

  try {
    const result = await adminReviewOrUpdateScheme({
      schemeId: id,
      actorUserId: user.id,
      action,
      reason: typeof reason === 'string' ? reason : undefined,
      patch: patch && typeof patch === 'object' ? patch : undefined,
    });

    if (!result) {
      return res.status(404).json({
        error: 'SCHEME_NOT_FOUND',
        message: 'Scheme not found for admin review.',
      });
    }

    return res.status(200).json({
      success: true,
      scheme: result.scheme,
      versionRecorded: result.versionRecorded,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'ADMIN_UPDATE_FAILED',
      message: err.message || 'Failed updating scheme governance status.',
    });
  }
});

/**
 * POST /api/v1/admin/schemes/monitor/run
 * Admin manual trigger for official source discovery & freshness scan.
 */
apiRouter.post('/v1/admin/schemes/monitor/run', requireAdmin, async (req: Request, res: Response) => {
  const user = (req as any).user;
  const freqRaw = String(req.body?.frequency || 'ALL');
  const frequency =
    freqRaw === 'HIGH_6H' || freqRaw === 'STANDARD_24H' ? freqRaw : 'ALL';

  try {
    const job = await runScheduledSchemeMonitoring({
      frequency,
      triggeredBy: 'ADMIN_MANUAL',
      actorUserId: user.id,
    });
    return res.status(200).json({ success: true, job });
  } catch (err: any) {
    return res.status(500).json({
      error: 'MONITOR_RUN_FAILED',
      message: err.message || 'Manual monitoring run failed.',
    });
  }
});

/**
 * GET /api/v1/admin/schemes/monitor/jobs
 * Returns monitoring sources configuration, job logs, and recent change logs.
 */
apiRouter.get('/v1/admin/schemes/monitor/jobs', requireAdmin, async (_req: Request, res: Response) => {
  try {
    const report = await getMonitoringStatusAndJobs(30);
    return res.status(200).json({
      success: true,
      ...report,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: 'MONITOR_JOBS_FAILED',
      message: err.message || 'Failed retrieving monitoring jobs.',
    });
  }
});

// ==============================================================================
// PHASE 11: CITIZEN NOTIFICATION CENTER & PREFERENCES API (AUTH REQUIRED)
// Static routes registered BEFORE :id parameter routes
// ==============================================================================

/**
 * GET /api/v1/notifications
 * Paginated, filterable notifications for the authenticated citizen.
 */
apiRouter.get(
  '/v1/notifications',
  requireAuth,
  rateLimiter(60, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    const rawFilter = String(req.query.filter || 'all');
    const filter = ['all', 'unread', 'read', 'new_schemes', 'scheme_updates'].includes(rawFilter)
      ? (rawFilter as any)
      : 'all';
    const category = (req.query.category as any) || 'ALL';
    const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 12;

    try {
      const result = await listUserNotifications(user.id, {
        filter,
        category,
        page: Number.isNaN(page) ? 1 : page,
        limit: Number.isNaN(limit) ? 12 : limit,
      });

      return res.status(200).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'NOTIFICATIONS_FETCH_FAILED',
        message: err.message || 'Failed retrieving citizen notifications.',
      });
    }
  }
);

/**
 * GET /api/v1/notifications/unread-count
 * Fast badge counter for the navbar notification bell.
 */
apiRouter.get(
  '/v1/notifications/unread-count',
  requireAuth,
  rateLimiter(120, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    try {
      const unreadCount = await getUserUnreadNotificationCount(user.id);
      return res.status(200).json({
        success: true,
        unreadCount,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'UNREAD_COUNT_FAILED',
        message: err.message || 'Failed checking unread notifications.',
      });
    }
  }
);

/**
 * PATCH /api/v1/notifications/read-all
 * Marks all unread notifications belonging to the authenticated citizen as read.
 */
apiRouter.patch(
  '/v1/notifications/read-all',
  requireAuth,
  rateLimiter(30, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    try {
      const result = await markAllNotificationsAsRead(user.id);
      return res.status(200).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'MARK_ALL_READ_FAILED',
        message: err.message || 'Failed marking notifications as read.',
      });
    }
  }
);

/**
 * PATCH /api/v1/notifications/:id/read
 * Marks a single notification owned by the authenticated citizen as read.
 */
apiRouter.patch(
  '/v1/notifications/:id/read',
  requireAuth,
  rateLimiter(60, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_NOTIFICATION_ID',
        message: 'Notification ID is required.',
      });
    }

    try {
      const result = await markNotificationAsRead(user.id, id);
      if (result.status === 'FORBIDDEN') {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: 'You are not authorized to modify this notification.',
        });
      }
      if (result.status === 'NOT_FOUND') {
        return res.status(404).json({
          error: 'NOTIFICATION_NOT_FOUND',
          message: 'Notification not found.',
        });
      }

      return res.status(200).json({
        success: true,
        notification: result.notification,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'MARK_READ_FAILED',
        message: err.message || 'Failed updating notification read status.',
      });
    }
  }
);

/**
 * DELETE /api/v1/notifications/:id
 * Deletes a single notification owned by the authenticated citizen.
 */
apiRouter.delete(
  '/v1/notifications/:id',
  requireAuth,
  rateLimiter(60, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    const { id } = req.params;
    if (!id || id.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_NOTIFICATION_ID',
        message: 'Notification ID is required.',
      });
    }

    try {
      const result = await deleteUserNotification(user.id, id);
      if (result.status === 'FORBIDDEN') {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: 'You are not authorized to delete this notification.',
        });
      }
      if (result.status === 'NOT_FOUND') {
        return res.status(404).json({
          error: 'NOTIFICATION_NOT_FOUND',
          message: 'Notification not found.',
        });
      }

      return res.status(200).json({
        success: true,
        deletedId: id,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'DELETE_NOTIFICATION_FAILED',
        message: err.message || 'Failed deleting notification.',
      });
    }
  }
);

/**
 * GET /api/v1/notification-preferences
 * Returns notification preferences for the authenticated citizen.
 */
apiRouter.get(
  '/v1/notification-preferences',
  requireAuth,
  rateLimiter(60, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    try {
      const preferences = await getUserNotificationPreferences(user.id);
      return res.status(200).json({
        success: true,
        preferences,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'PREFERENCES_FETCH_FAILED',
        message: err.message || 'Failed retrieving notification preferences.',
      });
    }
  }
);

/**
 * PUT /api/v1/notification-preferences
 * Validates & saves notification preferences for the authenticated citizen.
 */
apiRouter.put(
  '/v1/notification-preferences',
  requireAuth,
  rateLimiter(30, 60 * 1000),
  async (req: Request, res: Response) => {
    const user = (req as any).user;
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({
        error: 'INVALID_PREFERENCES_PAYLOAD',
        message: 'Preferences payload object is required.',
      });
    }

    try {
      const preferences = await updateUserNotificationPreferences(user.id, body);
      return res.status(200).json({
        success: true,
        preferences,
      });
    } catch (err: any) {
      return res.status(500).json({
        error: 'PREFERENCES_UPDATE_FAILED',
        message: err.message || 'Failed updating notification preferences.',
      });
    }
  }
);




