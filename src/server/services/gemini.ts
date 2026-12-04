/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import dotenv from 'dotenv';
dotenv.config();

import { GoogleGenAI } from '@google/genai';

/**
 * Redacts potential API credentials from error strings before logging.
 */
function redactGeminiSecrets(msg: string): string {
  return (msg || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza[REDACTED]')
    .replace(/tvly-[0-9A-Za-z_-]{6,}/g, 'tvly-[REDACTED]');
}

/**
 * Validates Gemini API configuration status without exposing secrets.
 */
export function getGeminiConfigStatus(): {
  isConfigured: boolean;
  message: string;
} {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    return {
      isConfigured: false,
      message: 'GEMINI_NOT_CONFIGURED: GEMINI_API_KEY environment variable is missing or empty.',
    };
  }

  return {
    isConfigured: true,
    message: 'Google Gemini API is configured.',
  };
}

let geminiClientInstance: GoogleGenAI | null = null;

/**
 * Returns a configured GoogleGenAI SDK client instance.
 */
export function getGeminiClient(): GoogleGenAI {
  const status = getGeminiConfigStatus();
  if (!status.isConfigured) {
    throw new Error(status.message);
  }

  if (!geminiClientInstance) {
    geminiClientInstance = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  return geminiClientInstance;
}

export const GEMINI_FLASH_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

export const GEMINI_FALLBACK_MODELS = [
  GEMINI_FLASH_MODEL,
  'gemini-3.8-flash',
  'gemini-2.5-flash',
].filter((m, i, arr) => arr.indexOf(m) === i);

/**
 * Resilient content generation with strict per-attempt timeout and automatic model fallback.
 * Prevents single slow/stalled model requests from exceeding Vercel serverless execution limits.
 */
export async function generateContentWithFallback(params: {
  model?: string;
  contents: any;
  config?: any;
  timeoutMs?: number;
}) {
  const gemini = getGeminiClient();
  const perAttemptTimeoutMs = params.timeoutMs || 8500;
  const modelsToTry = [
    params.model || GEMINI_FLASH_MODEL,
    'gemini-3.8-flash',
    'gemini-2.5-flash',
  ].filter((m, i, arr) => arr.indexOf(m) === i);

  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Gemini model ${model} timed out after ${perAttemptTimeoutMs}ms`)), perAttemptTimeoutMs)
      );

      const { timeoutMs: _t, ...sdkParams } = params;
      // Disable internal thinking tokens by default so Flash models respond in ~1s without timing out
      const mergedConfig = {
        ...(sdkParams.config || {}),
        thinkingConfig: sdkParams.config?.thinkingConfig || { thinkingBudget: 0 },
      };

      return await Promise.race([
        gemini.models.generateContent({
          ...sdkParams,
          config: mergedConfig,
          model,
        }),
        timeoutPromise,
      ]);
    } catch (err: any) {
      lastError = err;
      const errMsg = redactGeminiSecrets(String(err?.message || err));
      // If this model rejects thinkingBudget, retry immediately without thinkingConfig
      if (errMsg.toLowerCase().includes('thinking')) {
        try {
          const { timeoutMs: _t, ...sdkParams } = params;
          return await gemini.models.generateContent({
            ...sdkParams,
            model,
          });
        } catch {}
      }
      const isRetriable =
        err?.status === 429 ||
        err?.status === 503 ||
        err?.status === 404 ||
        errMsg.includes('429') ||
        errMsg.includes('503') ||
        errMsg.includes('404') ||
        errMsg.includes('not found') ||
        errMsg.includes('timed out') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('UNAVAILABLE') ||
        errMsg.includes('high demand') ||
        errMsg.includes('quota') ||
        errMsg.includes('overloaded');

      if (isRetriable) {
        console.warn(
          `[GovVerify AI] Gemini model ${model} unavailable/slow (${err?.status || 'notice'}). Trying next model...`
        );
        await new Promise((resolve) => setTimeout(resolve, 150));
        continue;
      }
      throw new Error(errMsg);
    }
  }

  throw new Error(redactGeminiSecrets(String(lastError?.message || lastError || 'Gemini generation failed')));
}
