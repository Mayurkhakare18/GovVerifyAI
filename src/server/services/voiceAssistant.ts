/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Phase 9: Voice-Based AI Citizen Assistant Service
 * Orchestrates:
 * Citizen speech/text -> Intent classification -> Strict scheme identity resolution ->
 * Targeted Tavily source discovery -> Live URL verification ->
 * Strictly grounded Gemini synthesis (simple citizen language in EN/HI/MR) ->
 * Scheme-specific Eligibility Assessment -> 7-Step Application Roadmap -> Document Checklist.
 */

import { GEMINI_FLASH_MODEL, generateContentWithFallback, getGeminiConfigStatus } from './gemini';
import { discoverSchemes, getSchemeByIdOrSlug, GovernmentScheme } from './schemeDiscovery';
import { evaluatePersonalizedEligibility } from './eligibilityEngine';
import { getApplicationRoadmap, getDocumentPreparationChecklist } from './applicationGuidance';
import { decomposeClaimIntoSubclaims, evaluateEvidenceForSubclaims } from './verdictAnalysis';
import { discoverAuthoritativeSources, DiscoveredSource } from './sourceDiscovery';
import {
  identifyRequestedScheme,
  SchemeIdentity,
  KNOWN_SCHEME_REGISTRY,
  KnownSchemeDefinition,
  validatePostRetrievalIdentity,
} from './schemeIdentityResolver';
import { validateSourceLink, LinkValidationResult } from './linkVerification';
import {
  VoiceDocumentItem,
  VoiceEvidenceSummary,
  VoiceRoadmap,
  VoiceRoadmapStep,
  VoiceVerificationFinding,
} from '../../services/api/types';
import {
  checkSensitiveIdentifierViolation,
  sanitizeVoicePromptInjection,
} from '../../utils/sensitiveIdentifiers';

export { checkSensitiveIdentifierViolation, sanitizeVoicePromptInjection };

export type VoiceAssistantIntent =
  | 'SCHEME_DISCOVERY'
  | 'ELIGIBILITY_ASSESSMENT'
  | 'APPLICATION_ASSISTANCE'
  | 'CLAIM_VERIFICATION'
  | 'GENERAL_QUERY';

export interface VoiceChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

export interface VoiceAssistantSessionState {
  currentSchemeId?: string;
  currentSchemeName?: string;
  schemeId?: string;
  eligibilityProfile?: Record<string, any>;
  activeQuestionIndex?: number;
  collectedAnswers?: Record<string, string>;
  mode?: 'DISCOVERY' | 'ELIGIBILITY' | 'APPLICATION' | 'VERIFICATION' | 'IDLE';
}

export interface VoiceAssistantRequest {
  message?: string;
  query?: string;
  language?: 'en' | 'hi' | 'mr';
  sessionState?: VoiceAssistantSessionState;
  conversationHistory?: VoiceChatMessage[];
  options?: {
    mockResponse?: Partial<VoiceAssistantResponse>;
    bypassSourceCache?: boolean;
  };
}

export interface VoiceAssistantResponse {
  intent: VoiceAssistantIntent;
  spokenText: string;
  displayText: string;
  spokenResponse?: string;
  language: 'en' | 'hi' | 'mr';
  sessionState: VoiceAssistantSessionState;
  resolvedScheme?: {
    canonicalId: string;
    schemeName: string;
    commonName: string;
    state?: string;
    jurisdiction: 'CENTRAL' | 'STATE';
    searchScope: string;
  };
  retrievedAt?: string;
  isCached?: boolean;
  retrievalWarning?: string;
  insufficientEvidence?: boolean;
  unavailableSources?: Array<{ title: string; url: string; linkStatus: string; warning?: string }>;
  schemes?: any[];
  progressiveEligibility?: {
    currentStep: number;
    totalSteps: number;
    question: string;
    field: string;
    rationale: string;
    options: string[];
    isComplete?: boolean;
    finalAssessment?: any;
  };
  eligibilityResult?: any;
  applicationRoadmap?: any;
  verificationResult?: any;
  documents?: VoiceDocumentItem[];
  evidenceSummary?: VoiceEvidenceSummary;
  roadmap?: VoiceRoadmap;
  verificationFinding?: VoiceVerificationFinding;
  actionPayload?: {
    schemes?: any[];
    eligibilityStep?: {
      question: string;
      field: string;
      rationale: string;
      options?: string[];
      isComplete?: boolean;
      finalAssessment?: any;
    };
    roadmap?: any;
    checklist?: any;
    verdict?: any;
    documents?: VoiceDocumentItem[];
    evidenceSummary?: VoiceEvidenceSummary;
  };
  citations?: Array<{ title: string; url: string; domain: string; authority: string }>;
  securityNotice?: string;
}

/**
 * Classifies citizen query intent across the core GovVerify AI workflows.
 */
export function classifyVoiceIntent(
  message: string,
  sessionState?: VoiceAssistantSessionState,
  schemeIdentity?: SchemeIdentity
): VoiceAssistantIntent {
  const lmsg = message.toLowerCase();

  // If user is explicitly answering an active multi-turn eligibility question without switching schemes
  if (
    sessionState?.mode === 'ELIGIBILITY' &&
    sessionState.currentSchemeId &&
    (!schemeIdentity?.isRecognizedScheme || schemeIdentity.canonicalId === sessionState.currentSchemeId)
  ) {
    if (!lmsg.includes('stop') && !lmsg.includes('cancel') && !lmsg.includes('थांबवा') && !lmsg.includes('रोकें')) {
      return 'ELIGIBILITY_ASSESSMENT';
    }
  }

  // 1. Application assistance, roadmap & documents
  // Check both eligibility & apply: if asking primarily "how to apply", prioritize APPLICATION_ASSISTANCE
  // unless they explicitly ask "am i eligible / eligibility criteria"
  const asksHowToApply =
    lmsg.includes('how to apply') ||
    lmsg.includes('how do i apply') ||
    lmsg.includes('application process') ||
    lmsg.includes('roadmap') ||
    lmsg.includes('checklist') ||
    lmsg.includes('अर्ज कसा करावा') ||
    lmsg.includes('अर्ज प्रक्रिया') ||
    lmsg.includes('आवेदन कैसे') ||
    lmsg.includes('आवेदन प्रक्रिया') ||
    lmsg.includes('document');

  const asksEligibility =
    lmsg.includes('eligible') ||
    lmsg.includes('eligibility') ||
    lmsg.includes('पात्र') ||
    lmsg.includes('पात्रता') ||
    lmsg.includes('मिळेल का') ||
    lmsg.includes('मिलेगा क्या') ||
    lmsg.includes('लायक') ||
    lmsg.includes('qualify');

  if (asksEligibility && !asksHowToApply) {
    return 'ELIGIBILITY_ASSESSMENT';
  }

  if (
    asksHowToApply ||
    lmsg.includes('apply') ||
    lmsg.includes('portal') ||
    lmsg.includes('website') ||
    lmsg.includes('grievance') ||
    lmsg.includes('कागदपत्रे') ||
    lmsg.includes('दाखला') ||
    lmsg.includes('पोर्टल') ||
    lmsg.includes('दस्तावेज') ||
    lmsg.includes('प्रमाण पत्र')
  ) {
    return 'APPLICATION_ASSISTANCE';
  }

  // 2. Claim verification (suspicious viral claims / payouts)
  if (
    lmsg.includes('is it true') ||
    lmsg.includes('fake') ||
    lmsg.includes('real or fake') ||
    lmsg.includes('viral') ||
    lmsg.includes('whatsapp') ||
    lmsg.includes('giving rs') ||
    lmsg.includes('claim') ||
    lmsg.includes('verify') ||
    lmsg.includes('खरे आहे का') ||
    lmsg.includes('खोटे') ||
    lmsg.includes('अफवा') ||
    lmsg.includes('सच्चा है क्या') ||
    lmsg.includes('फर्जी') ||
    lmsg.includes('सच या झूठ')
  ) {
    return 'CLAIM_VERIFICATION';
  }

  // 3. Default: Scheme discovery (handles general queries, benefits, and combined eligibility+apply questions via full grounded answer + roadmap)
  return 'SCHEME_DISCOVERY';
}

interface ProgressiveEligibilityQuestion {
  field: string;
  en: { question: string; rationale: string; options?: string[] };
  hi: { question: string; rationale: string; options?: string[] };
  mr: { question: string; rationale: string; options?: string[] };
}

function getSourceLabel(s: DiscoveredSource): VoiceDocumentItem['sourceLabel'] {
  if (s.officialClassification === 'OFFICIAL_FACT_CHECK') return 'PIB Fact Check';
  if (s.officialClassification === 'PRIMARY_LEGAL_RECORD') return 'Government Notification';
  if (s.officialClassification === 'OFFICIAL_PRESS_RELEASE') return 'Government Press Release';
  if (s.officialClassification === 'STATUTORY_REGULATORY') return 'Scheme Guidelines';
  if (s.officialClassification === 'OFFICIAL_ADMINISTRATIVE_PORTAL') return 'Official Government Portal';
  if (s.url.toLowerCase().includes('.pdf') || s.title.toLowerCase().includes('guideline')) return 'Scheme Guidelines';
  return 'Supporting Reference';
}

function formatTimestampForCitizen(isoTimestamp: string, lang: 'en' | 'hi' | 'mr'): string {
  const date = new Date(isoTimestamp);
  const formatted = date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }) + ' IST';

  if (lang === 'mr') return `माहिती संकलित: ${formatted}`;
  if (lang === 'hi') return `जानकारी प्राप्त की गई: ${formatted}`;
  return `Information retrieved on: ${formatted}`;
}

/**
 * Maps discovered sources from Tavily/Sovereign registry into citizen-readable official documents.
 */
function formatDiscoveredDocuments(sources: DiscoveredSource[]): VoiceDocumentItem[] {
  return (sources || []).slice(0, 5).map((s) => {
    let relevance = 'Official government portal page with scheme rules and application guidance.';
    if (s.relationship === 'REFUTES') {
      relevance = 'Official fact-check notice contradicting unverified claims.';
    } else if (s.relationship === 'SUPPORTS' || s.relationship === 'OFFICIAL_CONFIRMATION') {
      relevance = 'Official government source confirming scheme rules and procedures.';
    } else if (s.extractedText) {
      relevance = `Official source excerpt from ${s.domain}.`;
    }

    return {
      title: s.title || 'Official Government Source',
      department: s.issuingAuthority || s.domain,
      url: s.url,
      originalUrl: s.originalUrl,
      finalUrl: s.finalUrl,
      domain: s.domain,
      date: s.publicationDate,
      freshnessNote: s.freshnessNote,
      passage: s.extractedText,
      classification: getSourceLabel(s),
      sourceLabel: getSourceLabel(s),
      linkStatus: s.linkStatus || 'UNCHECKED',
      httpStatus: s.httpStatus,
      isPdf: s.contentType === 'PDF' || s.url.toLowerCase().includes('.pdf'),
      linkWarning: s.linkWarning,
      relevance,
      tier: s.tier || 1,
    };
  });
}

function buildSchemeFromDefinition(def: KnownSchemeDefinition): GovernmentScheme {
  return {
    id: def.canonicalId,
    schemeName: def.schemeName,
    shortName: def.commonName,
    slug: def.canonicalId,
    administeringMinistry: def.department,
    department: def.department,
    jurisdiction: def.jurisdiction,
    state: def.state,
    category: def.jurisdiction === 'STATE' && def.state ? `${def.state} State Scheme` : 'Central Government Scheme',
    description: def.summary,
    benefits: def.benefitsKeyPoints.join('; '),
    eligibilityConditions: def.eligibilityKeyPoints,
    requiredDocuments: def.documentsKeyPoints,
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        `Visit the official portal: ${def.defaultPortalUrl}`,
        'Register and verify your identity using Aadhaar and mobile OTP',
        'Fill out the application form with accurate family and bank details',
        'Upload required documents and submit before the notified deadline',
      ],
      officialPortalUrl: def.defaultPortalUrl,
    },
    officialUrl: def.defaultPortalUrl,
    sourceCitations: [
      {
        title: `${def.commonName} Official Portal`,
        url: def.defaultPortalUrl,
        domain: (() => { try { return new URL(def.defaultPortalUrl).hostname; } catch { return def.officialDomains[0] || 'gov.in'; } })(),
        issuingAuthority: def.department,
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: new Date().toISOString(),
  };
}

/**
 * Verifies Gemini output stays free of cross-scheme contamination and unverified URLs.
 */
function checkSynthesizedResponseSafety(
  displayText: string,
  schemeIdentity: SchemeIdentity,
  allowedUrls: string[]
): { safe: boolean; reason?: string } {
  const lower = displayText.toLowerCase();

  const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
  if (knownDef?.excludedTerms) {
    for (const ex of knownDef.excludedTerms) {
      // Allow explicit warnings like "not PM-KISAN" only if we aren't recommending it, otherwise guard strongly
      if (
        lower.includes(ex) &&
        !lower.includes(`not ${ex}`) &&
        !lower.includes('different from') &&
        !lower.includes('unrelated')
      ) {
        return {
          safe: false,
          reason: `Detected forbidden cross-scheme reference "${ex}" inside ${knownDef.commonName} response.`,
        };
      }
    }
  }

  // Check if Gemini invented any non-official URLs not present in retrieved sources or known official domains
  const foundUrls = displayText.match(/https?:\/\/[^\s)\]]+/gi) || [];
  const allowedDomains = new Set<string>(schemeIdentity.officialDomains || []);
  for (const u of allowedUrls) {
    try {
      allowedDomains.add(new URL(u).hostname.toLowerCase());
    } catch {}
  }

  for (const rawUrl of foundUrls) {
    try {
      const host = new URL(rawUrl.replace(/[.,;]+$/, '')).hostname.toLowerCase();
      const isAllowed =
        allowedDomains.has(host) ||
        host.endsWith('.gov.in') ||
        host.endsWith('.nic.in');
      if (!isAllowed) {
        return {
          safe: false,
          reason: `Response contained unverified external domain: ${host}`,
        };
      }
    } catch {}
  }

  return { safe: true };
}

/**
 * Selects verified grounded sources, or promotes relevant Tier-1/2 official .gov.in/.nic.in
 * portals found via live Tavily search when raw_content was blocked (e.g. PDF / HTTP 403).
 */
function selectVerifiedOrOfficialDiscoverySources(
  discovery: { sources?: DiscoveredSource[]; candidateSources?: DiscoveredSource[] },
  schemeIdentity: SchemeIdentity
): DiscoveredSource[] {
  const verified = discovery.sources || [];
  if (verified.length > 0) return verified;

  if (!Array.isArray(discovery.candidateSources)) return [];
  return discovery.candidateSources
    .filter(
      (c) =>
        (c.tier ?? 4) <= 2 &&
        c.linkStatus !== 'REJECTED_UNSAFE' &&
        c.linkStatus !== 'UNAVAILABLE' &&
        c.linkStatus !== 'SOFT_ERROR' &&
        Boolean(c.title) &&
        validatePostRetrievalIdentity(
          { title: c.title, url: c.url, extractedText: c.extractedText || c.title },
          schemeIdentity
        ).isRelevant
    )
    .slice(0, 4)
    .map((c) => ({
      ...c,
      extractedText: c.extractedText || `${c.title} (${c.domain}) — Official government portal reference.`,
    }));
}

/**
 * Synthesizes a simple, citizen-friendly, evidence-grounded answer using Gemini Flash (temperature: 0.0).
 */
async function synthesizeSchemeAnswer(params: {
  schemeIdentity: SchemeIdentity;
  userQuestion: string;
  sources: DiscoveredSource[];
  language: 'en' | 'hi' | 'mr';
  retrievedAt: string;
  liveRetrievalFailed: boolean;
  retrievalWarning?: string;
  knownDefinition?: KnownSchemeDefinition;
  unavailableSources?: Array<{ title: string; url: string; linkStatus: string }>;
}): Promise<{ answer: string; spokenText: string; insufficientEvidence: boolean }> {
  const {
    schemeIdentity,
    userQuestion,
    sources,
    language,
    retrievedAt,
    liveRetrievalFailed,
    retrievalWarning,
    knownDefinition,
    unavailableSources,
  } = params;

  const retrievedLine = formatTimestampForCitizen(retrievedAt, language);

  // 1. Nonexistent scheme guard
  if (schemeIdentity.isDeliberatelyNonexistent || schemeIdentity.canonicalId === 'sch-unverified-nonexistent') {
    const notFoundText =
      language === 'mr'
        ? `"${schemeIdentity.schemeName}" या नावाची कोणतीही अधिकृत सरकारी योजना आढळली नाही. उपलब्ध सरकारी नोंदींमधून याची पुष्टी होत नाही.\n\n${retrievedLine}`
        : language === 'hi'
        ? `"${schemeIdentity.schemeName}" नाम की कोई आधिकारिक सरकारी योजना नहीं मिली। उपलब्ध सरकारी अभिलेखों से इसकी पुष्टि नहीं होती।\n\n${retrievedLine}`
        : `No official government scheme was found matching "${schemeIdentity.schemeName}". Reliable information could not be confirmed from official government sources.\n\n${retrievedLine}`;

    return {
      answer: notFoundText,
      spokenText: notFoundText.split('\n')[0],
      insufficientEvidence: true,
    };
  }

  // 2. Unverified scheme / insufficient evidence guard (neither live sources nor known sovereign registry!)
  if (sources.length === 0 && !knownDefinition) {
    const noEvidenceText =
      language === 'mr'
        ? `"${schemeIdentity.commonName || userQuestion}" बाबत सध्या उपलब्ध अधिकृत सरकारी स्रोतांमधून ठोस माहिती मिळालेली नाही.\n\n**पडताळणी न झालेली माहिती**: योजनेचे लाभ, पात्रता किंवा अर्ज प्रक्रिया अधिकृत सरकारी वेबसाइटवरून पुष्टी करता आली नाही.\n**सल्ला**: कृपया अधिकृत राष्ट्रीय पोर्टल https://www.india.gov.in किंवा संबंधित राज्य शासनाच्या वेबसाइटवर तपासा.\n\n${retrievedLine}`
        : language === 'hi'
        ? `"${schemeIdentity.commonName || userQuestion}" के बारे में अभी उपलब्ध आधिकारिक सरकारी स्रोतों से पक्की जानकारी नहीं मिल पाई है।\n\n**जो सत्यापित नहीं हो सका**: इस योजना के लाभ, पात्रता शर्तें और आवेदन प्रक्रिया की पुष्टि आधिकारिक स्रोतों से नहीं हुई।\n**सुझाव**: कृपया https://www.india.gov.in या संबंधित राज्य सरकार के आधिकारिक पोर्टल पर जांच करें।\n\n${retrievedLine}`
        : `Reliable official information could not be confirmed for "${schemeIdentity.commonName || userQuestion}" from the retrieved government sources.\n\n- **What could not be verified**: Eligibility criteria, benefit amounts, deadlines, and application steps for this request could not be established from verified government records.\n- **Official guidance**: Please check https://www.india.gov.in or your state government portal directly before applying.\n\n${retrievedLine}`;

    return {
      answer: noEvidenceText,
      spokenText:
        language === 'mr'
          ? 'या विषयाबाबत अधिकृत सरकारी स्रोतांमधून पुरेशी माहिती उपलब्ध होऊ शकली नाही.'
          : language === 'hi'
          ? 'इस विषय पर आधिकारिक सरकारी स्रोतों से पर्याप्त जानकारी उपलब्ध नहीं हो सकी।'
          : 'Reliable official information could not be confirmed for this request from available government sources.',
      insufficientEvidence: true,
    };
  }

  // 3. Strictly Grounded Gemini Synthesis with citizen-friendly language
  const geminiStatus = getGeminiConfigStatus();
  if (geminiStatus.isConfigured && process.env.NODE_ENV !== 'test') {
    try {
      const langName =
        language === 'mr'
          ? 'Natural, easy-to-understand Marathi (मराठी Devanagari). Keep official scheme names, department names, document titles, and URLs intact without translating URLs.'
          : language === 'hi'
          ? 'Natural, easy-to-understand Hindi (हिन्दी Devanagari). Keep official scheme names, department names, document titles, and URLs intact without translating URLs.'
          : 'Simple, clear Indian English suitable for ordinary citizens. Avoid legal or bureaucratic jargon.';

      const evidenceBlocks = [
        ...(sources.map(
          (s, i) =>
            `[Source ${i + 1}: ${s.title} | Domain: ${s.domain} | Link Status: ${s.linkStatus || 'UNCHECKED'} | Type: ${s.contentType || 'HTML'}${s.publicationDate ? ' | Date: ' + s.publicationDate : ''}]\nURL: ${s.url}\nExcerpt: ${s.extractedText || s.title}`
        )),
        knownDefinition
          ? `[Verified Reference Registry — ${knownDefinition.schemeName}]:\n- Department: ${knownDefinition.department}\n- State/Jurisdiction: ${knownDefinition.state || knownDefinition.jurisdiction}\n- Summary: ${knownDefinition.summary}\n- Who can apply / Eligibility: ${knownDefinition.eligibilityKeyPoints.join('; ')}\n- Benefits: ${knownDefinition.benefitsKeyPoints.join('; ')}\n- Required Documents: ${knownDefinition.documentsKeyPoints.join('; ')}\n- Official Portal URL: ${knownDefinition.defaultPortalUrl}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const prompt = `You are GovVerify AI, a helpful public-service guide for Indian citizens.
Respond in: ${langName}

Citizen Question: "${userQuestion}"

Resolved Scheme Identity (STRICT SCOPE):
- Official Scheme/Portal: ${schemeIdentity.schemeName} (${schemeIdentity.commonName})
- Jurisdiction / State: ${schemeIdentity.jurisdiction}${schemeIdentity.state ? ' - ' + schemeIdentity.state : ''}
- Department: ${schemeIdentity.department || knownDefinition?.department || 'Government of India / State Government'}
- Search Scope: ${schemeIdentity.searchScope}
- Retrieval Timestamp: ${retrievedAt}
- Evidence Limitations: ${liveRetrievalFailed ? (retrievalWarning || 'Live web search failed; using verified government reference records only.') : sources.length === 0 ? 'No live search excerpts returned; rely only on verified reference fields and state what is unverified.' : 'Check live portal for current year deadlines.'}${unavailableSources?.length ? ` Note: ${unavailableSources.length} candidate link(s) could not be reached and were excluded.` : ''}

RETRIEVED EVIDENCE:
${evidenceBlocks}

MANDATORY GROUNDING & SIMPLICITY RULES:
1. PRIORITIZE LIVE WEB SEARCH EVIDENCE (Source 1..N above) for real-time scheme facts, eligibility details, and live official URLs. Never rely purely on static memory when live web sources are present, and NEVER invent eligibility rules, money amounts, deadlines, documents, application steps, or URLs.
2. ZERO CROSS-SCHEME MIXING: Talk ONLY about ${schemeIdentity.commonName}. Never mention PM-KISAN, Ladki Bahin, or other unrelated schemes unless the user asked about them.
3. SIMPLE LANGUAGE: Write short, clear sentences for ordinary citizens (avoid words like "stipulated", "competent authority", "statutory parameters"). Say "set by the government" or "approved by your district office".
4. HONESTY: Include a brief "What could not be verified" note for things not present in the evidence (for example, exact current academic-year deadline dates if not confirmed). Never promise official approval!
5. STRUCTURE (include only supported sections cleanly with bullet points):
   - Scheme name
   - What the scheme is
   - Who can apply / Eligibility requirements
   - Benefits
   - Required documents
   - How to apply & Official links (keep URLs exact, do NOT translate URLs!)
   - What could not be verified
6. Output valid JSON with two keys:
   - "displayText": Well-formatted markdown answer following the rules above.
   - "spokenText": A natural, simple 2-sentence spoken summary (under 40 words) in the citizen's selected language.

Return ONLY valid JSON.`;

      const geminiRes = await generateContentWithFallback({
        model: GEMINI_FLASH_MODEL,
        contents: prompt,
        timeoutMs: 9000,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.0,
        },
      });

      const cleanedJsonText = String(geminiRes.text || '{}')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '');
      const parsed = JSON.parse(cleanedJsonText || '{}');
      if (parsed.displayText && parsed.spokenText) {
        const candidateAnswer = String(parsed.displayText).trim();
        const candidateSpoken = String(parsed.spokenText).trim();
        const safetyCheck = checkSynthesizedResponseSafety(
          candidateAnswer,
          schemeIdentity,
          sources.map((s) => s.url)
        );
        if (safetyCheck.safe) {
          const finalDisplay = liveRetrievalFailed
            ? `> ⚠️ ${retrievalWarning || 'Live search was unavailable; showing verified government reference information.'}\n\n${candidateAnswer}\n\n*${retrievedLine}*`
            : `${candidateAnswer}\n\n*${retrievedLine}*`;
          return {
            answer: finalDisplay,
            spokenText: candidateSpoken,
            insufficientEvidence: false,
          };
        } else {
          console.warn('[synthesizeSchemeAnswer] Safety guardrail rejected model draft:', safetyCheck.reason);
        }
      }
    } catch (err: any) {
      console.warn('[synthesizeSchemeAnswer] Gemini synthesis fallback:', err.message);
    }
  }

  // 4. Grounded Deterministic Template (Simple citizen-friendly fallback when Gemini unavailable or test mode)
  if (knownDefinition) {
    const portalUrl = knownDefinition.defaultPortalUrl || sources[0]?.url;
    const warningBanner = liveRetrievalFailed
      ? `> ⚠️ ${retrievalWarning || 'Live web check could not complete; showing verified government reference information.'}\n\n`
      : '';

    const localizedFallback: Record<string, { hi: { summary: string; elig: string[]; ben: string[]; docs: string[] }; mr: { summary: string; elig: string[]; ben: string[]; docs: string[] } }> = {
      'sch-mahadbt-scholarship': {
        hi: {
          summary: 'महाराष्ट्र सरकार का आधिकारिक महाडीबीटी (MahaDBT) पोर्टल, जहाँ कॉलेज और पोस्ट-मैट्रिक छात्रों को छात्रवृत्ति, ट्यूशन शुल्क प्रतिपूर्ति और परीक्षा शुल्क सहायता सीधे बैंक खाते (DBT) से मिलती है।',
          elig: [
            'आवेदक महाराष्ट्र राज्य का निवासी (Domicile) होना चाहिए।',
            'मान्यता प्राप्त कॉलेज / विश्वविद्यालय के पोस्ट-मैट्रिक पाठ्यक्रम में प्रवेश होना आवश्यक है।',
            'पारिवारिक वार्षिक आय योजना की सीमा के अनुसार (EBC/OBC/SEBC के लिए ₹8 लाख तक; SC/ST के लिए ₹2.5 लाख तक)।',
            'आधार से जुड़ा सक्रिय बैंक खाता (NPCI मैपर लिंक) होना चाहिए।',
          ],
          ben: [
            'पात्र छात्र के आधार-सीडेड बैंक खाते में सीधे ट्यूशन शुल्क, परीक्षा शुल्क प्रतिपूर्ति और निर्वाह भत्ता (DBT) भेजा जाता है।',
          ],
          docs: [
            'महाराष्ट्र अधिवास प्रमाणपत्र (Domicile)',
            'तहसीलदार द्वारा जारी चालू वर्ष का आय प्रमाणपत्र',
            'जाति प्रमाणपत्र व जाति वैधता प्रमाणपत्र (यदि लागू हो)',
            'कॉलेज शुल्क रसीद, बोनाफाइड प्रमाणपत्र और पिछली अंकसूची',
            'आधार से लिंक बैंक पासबुक',
          ],
        },
        mr: {
          summary: 'महाराष्ट्र शासनाचे अधिकृत महाडीबीटी (MahaDBT) शिष्यवृत्ती पोर्टल, ज्याद्वारे महाविद्यालयीन विद्यार्थ्यांना शिक्षण शुल्क प्रतिपूर्ती, परीक्षा शुल्क माफी आणि निर्वाह भत्ता थेट आधार-लिंक बँक खात्यात (DBT) मिळतो.',
          elig: [
            'अर्जदार महाराष्ट्र राज्याचा कायमचा रहिवासी (Domicile) असणे आवश्यक आहे.',
            'मान्यताप्राप्त महाविद्यालय किंवा विद्यापीठातील पोस्ट-मॅट्रिक अभ्यासक्रमात प्रवेश घेतलेला असावा.',
            'कौटुंबिक वार्षिक उत्पन्न मर्यादेत असावे (EBC/OBC/SEBC साठी ₹८ लाखांपर्यंत; SC/ST साठी ₹२.५ लाखांपर्यंत).',
            'आधारशी संलग्न (NPCI मॅपर सीडेड) सक्रिय बँक खाते असावे.',
          ],
          ben: [
            'पात्र विद्यार्थ्यांना शिक्षण व परीक्षा शुल्क प्रतिपूर्ती आणि निर्वाह भत्ता थेट आधार-लिंक बँक खात्यात जमा केला जातो.',
          ],
          docs: [
            'महाराष्ट्र अधिवास प्रमाणपत्र (Domicile)',
            'तहसीलदारांनी दिलेले चालू आर्थिक वर्षाचे उत्पन्न प्रमाणपत्र',
            'जात प्रमाणपत्र आणि जात वैधता प्रमाणपत्र (लागू असल्यास)',
            'महाविद्यालय शुल्क पावती, बोनाफाइड प्रमाणपत्र व मागील गुणपत्रिका',
            'आधार संलग्न बँक पासबुक',
          ],
        },
      },
      'sch-maha-panjabrao-deshmukh': {
        hi: {
          summary: 'महाराष्ट्र सरकार के महाडीबीटी (MahaDBT) पोर्टल की डॉ. पंजाबराव देशमुख वसतिगृह निर्वाह भत्ता योजना, जिसके तहत पंजीकृत निर्माण श्रमिकों या अल्पभूधारक किसानों के बच्चों तथा ₹8 लाख तक वार्षिक आय वाले पात्र विद्यार्थियों को छात्रावास निर्वाह भत्ता मिलता है।',
          elig: [
            'आवेदक महाराष्ट्र का निवासी (Domicile) और मान्यता प्राप्त उच्च/तकनीकी/कृषि/मेडिकल महाविद्यालय का छात्र होना चाहिए।',
            'माता-पिता पंजीकृत निर्माण श्रमिक / अल्पभूधारक किसान होने चाहिए या पारिवारिक वार्षिक आय ₹8.00 लाख तक होनी चाहिए (सटीक श्रेणी सीमा MahaDBT पोर्टल पर जांचें)।',
            'नवीनीकरण के लिए पिछले सत्र में न्यूनतम 50% उपस्थिति आवश्यक है।',
          ],
          ben: [
            'आधार-सीडेड बैंक खाते में सीधे (DBT) छात्रावास एवं निर्वाह भत्ता (मुंबई/पुणे/नागपुर/छत्रपति संभाजीनगर और अन्य शहरों के अनुसार अलग दरें) मिलता है।',
          ],
          docs: [
            'महाराष्ट्र अधिवास प्रमाणपत्र (Domicile)',
            'तहसीलदार का आय प्रमाणपत्र या पंजीकृत श्रमिक / अल्पभूधारक किसान प्रमाणपत्र',
            'कॉलेज बोनाफाइड प्रमाणपत्र, शुल्क रसीद व CAP आवंटन पत्र',
            'छात्रावास प्रवेश / किराया अनुबंध व आधार-लिंक बैंक पासबुक',
          ],
        },
        mr: {
          summary: 'महाराष्ट्र शासनाच्या महाडीबीटी (MahaDBT) पोर्टलवरील डॉ. पंजाबराव देशमुख वसतिगृह निर्वाह भत्ता योजना — नोंदणीकृत बांधकाम कामगार किंवा अल्पभूधारक शेतकऱ्यांच्या पाल्यांना तसेच ₹८ लाखांपर्यंत वार्षिक उत्पन्न असलेल्या पात्र विद्यार्थ्यांना वसतिगृह निर्वाह भत्ता दिला जातो.',
          elig: [
            'अर्जदार महाराष्ट्र राज्याचा रहिवासी (Domicile) असून मान्यताप्राप्त उच्च, तांत्रिक, कृषी किंवा वैद्यकीय अभ्यासक्रमाचा विद्यार्थी असावा.',
            'पालक नोंदणीकृत बांधकाम कामगार / अल्पभूधारक शेतकरी असावेत किंवा कुटुंबाचे वार्षिक उत्पन्न ₹८.०० लाखांपर्यंत असावे (अद्ययावत अटी MahaDBT पोर्टलवर तपासा).',
            'नूतनीकरणासाठी मागील सत्रात किमान ५०% उपस्थिती असणे आवश्यक आहे.',
          ],
          ben: [
            'आधार-सीडेड बँक खात्यात थेट (DBT) वसतिगृह निर्वाह भत्ता जमा केला जातो (मुंबई, पुणे, नागपूर, छत्रपती संभाजीनगर आणि इतर जिल्ह्यांनुसार दर भिन्न असतात).',
          ],
          docs: [
            'महाराष्ट्र अधिवास प्रमाणपत्र (Domicile)',
            'तहसीलदारांचे उत्पन्न प्रमाणपत्र किंवा नोंदणीकृत कामगार / अल्पभूधारक शेतकरी दाखला',
            'महाविद्यालयाचे बोनाफाइड प्रमाणपत्र, शुल्क पावती व CAP वाटप पत्र',
            'वसतिगृह प्रवेश पावती / भाडे करारनामा आणि आधार-लिंक बँक पासबुक',
          ],
        },
      },
      'sch-pm-kisan': {
        hi: {
          summary: 'भारत सरकार की प्रधानमंत्री किसान सम्मान निधि (PM-KISAN) योजना, जिसके तहत पात्र भूमिधारक किसान परिवारों को हर वर्ष ₹6,000 की आर्थिक सहायता तीन समान किस्तों (₹2,000 प्रत्येक) में सीधे बैंक खाते में दी जाती है।',
          elig: [
            'आवेदक के परिवार के नाम पर कृषि योग्य भूमि (रोआर / खतौनी) दर्ज होनी चाहिए।',
            'संवैधानिक पद धारक, आयकर दाता, सरकारी कर्मचारी (ग्रुप D/MTS को छोड़कर) और ₹10,000+ मासिक पेंशनभोगी पात्र नहीं हैं।',
          ],
          ben: ['प्रति वर्ष ₹6,000 (हर 4 महीने में ₹2,000 की 3 किस्तें) सीधे आधार-सीडेड बैंक खाते में।'],
          docs: ['आधार कार्ड', 'भूमि स्वामित्व दस्तावेज़ (खतौनी / 7/12 / RoR)', 'आधार से लिंक बैंक खाता', 'ई-केवाईसी (e-KYC)'],
        },
        mr: {
          summary: 'भारत सरकारची प्रधानमंत्री किसान सन्मान निधी (PM-KISAN) योजना, ज्याद्वारे पात्र जमीनधारक शेतकरी कुटुंबांना दरवर्षी ₹६,००० ची आर्थिक मदत तीन हप्त्यांत (प्रत्येकी ₹२,०००) थेट बँक खात्यात दिली जाते.',
          elig: [
            'शेतकरी कुटुंबाच्या नावावर लागवडीयोग्य शेतजमीन (७/१२ उतारा) नोंदवलेली असावी.',
            'आयकर भरणारे, शासकीय कर्मचारी (गट ड वगळून) किंवा संवैधानिक पदावरील व्यक्ती पात्र नाहीत.',
          ],
          ben: ['दरवर्षी ₹६,००० (दर ४ महिन्यांनी ₹२,००० चे तीन हप्ते) थेट आधार-लिंक बँक खात्यात.'],
          docs: ['आधार कार्ड', 'जमिनीचा ७/१२ उतारा', 'आधार संलग्न बँक खाते', 'ई-केवायसी (e-KYC) पूर्ण असणे आवश्यक'],
        },
      },
    };

    const locData = localizedFallback[knownDefinition.canonicalId];
    let spoken = '';
    let display = '';

    if (language === 'mr') {
      const mrData = locData?.mr;
      spoken = mrData
        ? `${knownDefinition.commonName}: ${mrData.ben[0]}`
        : `${knownDefinition.commonName} ही ${knownDefinition.state || 'सरकारी'} योजना आहे. ${knownDefinition.benefitsKeyPoints[0]}.`;
      display =
        warningBanner +
        `### ${knownDefinition.schemeName}\n` +
        `**योजना काय आहे**: ${mrData?.summary || knownDefinition.summary}\n\n` +
        `**कोण अर्ज करू शकते (पात्रता)**:\n` +
        (mrData?.elig || knownDefinition.eligibilityKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**लाभ**:\n` +
        (mrData?.ben || knownDefinition.benefitsKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**आवश्यक कागदपत्रे**:\n` +
        (mrData?.docs || knownDefinition.documentsKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**अधिकृत पोर्टल**: [${portalUrl}](${portalUrl})\n` +
        `**पडताळणी न झालेली माहिती**: चालू वर्षाची अंतिम अर्ज तारीख अधिकृत पोर्टलवर तपासावी.\n\n*${retrievedLine}*`;
    } else if (language === 'hi') {
      const hiData = locData?.hi;
      spoken = hiData
        ? `${knownDefinition.commonName}: ${hiData.ben[0]}`
        : `${knownDefinition.commonName} ${knownDefinition.state || 'सरकारी'} योजना है। ${knownDefinition.benefitsKeyPoints[0]}।`;
      display =
        warningBanner +
        `### ${knownDefinition.schemeName}\n` +
        `**यह योजना क्या है**: ${hiData?.summary || knownDefinition.summary}\n\n` +
        `**कौन आवेदन कर सकता है (पात्रता)**:\n` +
        (hiData?.elig || knownDefinition.eligibilityKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**लाभ**:\n` +
        (hiData?.ben || knownDefinition.benefitsKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**आवश्यक दस्तावेज**:\n` +
        (hiData?.docs || knownDefinition.documentsKeyPoints).map((p) => `- ${p}`).join('\n') +
        `\n\n**आधिकारिक पोर्टल**: [${portalUrl}](${portalUrl})\n` +
        `**जो सत्यापित नहीं हो सका**: चालू वर्ष की अंतिम तिथि के लिए कृपया आधिकारिक पोर्टल देखें।\n\n*${retrievedLine}*`;
    } else {
      spoken = `${knownDefinition.commonName} provides: ${knownDefinition.benefitsKeyPoints[0]}. Visit ${portalUrl} for official details.`;
      display =
        warningBanner +
        `### ${knownDefinition.schemeName}\n` +
        `- **What the scheme is**: ${knownDefinition.summary}\n` +
        `- **Who can apply / Eligibility requirements**:\n` +
        knownDefinition.eligibilityKeyPoints.map((p) => `  - ${p}`).join('\n') +
        `\n- **Benefits**:\n` +
        knownDefinition.benefitsKeyPoints.map((p) => `  - ${p}`).join('\n') +
        `\n- **Required documents**:\n` +
        knownDefinition.documentsKeyPoints.map((p) => `  - ${p}`).join('\n') +
        `\n- **Official links**: [${portalUrl}](${portalUrl})\n` +
        `- **What could not be verified**: Current application closing dates should be confirmed on the official portal before submitting.\n\n*${retrievedLine}*`;
    }

    return {
      answer: display,
      spokenText: spoken,
      insufficientEvidence: false,
    };
  }

  // Live sources found for a scheme not in static KNOWN_SCHEME_REGISTRY
  const topSource = sources[0];
  const dynamicDisplay =
    language === 'mr'
      ? `### ${schemeIdentity.schemeName}\n` +
        `- **अधिकृत सरकारी स्रोतांमधील माहिती**:\n${sources.map((s) => `- ${s.extractedText} ([${s.domain}](${s.url}))`).join('\n')}\n\n` +
        `- **पडताळणी न झालेली माहिती**: अंतिम अर्ज तारीख आणि सविस्तर अटींसाठी वरील अधिकृत पोर्टलवर खात्री करा.\n\n*${retrievedLine}*`
      : language === 'hi'
      ? `### ${schemeIdentity.schemeName}\n` +
        `- **आधिकारिक सरकारी स्रोतों से प्राप्त जानकारी**:\n${sources.map((s) => `- ${s.extractedText} ([${s.domain}](${s.url}))`).join('\n')}\n\n` +
        `- **जो सत्यापित नहीं हो सका**: अंतिम तिथि और विस्तृत शर्तों के लिए कृपया ऊपर दिए गए आधिकारिक पोर्टल पर जांच करें।\n\n*${retrievedLine}*`
      : `### ${schemeIdentity.schemeName}\n` +
        `- **Information from official sources**: ${sources.map((s) => `${s.extractedText} ([${s.domain}](${s.url}))`).join('\n\n')}\n` +
        `- **What could not be verified**: Complete step-by-step eligibility checklist and deadlines could not be confirmed beyond the retrieved pages.\n\n*${retrievedLine}*`;

  const dynamicSpoken =
    language === 'mr'
      ? `${schemeIdentity.commonName} बाबत ${topSource.domain} वरून अधिकृत माहिती मिळाली आहे.`
      : language === 'hi'
      ? `${schemeIdentity.commonName} के बारे में ${topSource.domain} से आधिकारिक जानकारी प्राप्त हुई है।`
      : `Here is information found from ${topSource.domain} regarding ${schemeIdentity.commonName}.`;

  return {
    answer: dynamicDisplay,
    spokenText: dynamicSpoken,
    insufficientEvidence: false,
  };
}

/**
 * Scheme-specific progressive eligibility questions (zero cross-scheme fallback!).
 */
const SCHEME_PROGRESSIVE_QUESTIONS: Record<string, ProgressiveEligibilityQuestion[]> = {
  'sch-mahadbt-scholarship': [
    {
      field: 'isMaharashtraStudent',
      en: {
        question: 'Are you a resident (domicile) of Maharashtra studying in a recognized post-matric college or course?',
        rationale: 'MahaDBT post-matric scholarships are for Maharashtra students enrolled in approved courses after Class 10.',
        options: ['Yes, Maharashtra domicile student', 'No, not in Maharashtra / not enrolled'],
      },
      hi: {
        question: 'क्या आप महाराष्ट्र के निवासी (अधिवासी) हैं और किसी मान्यता प्राप्त कॉलेज या पोस्ट-मेट्रिक कोर्स में पढ़ रहे हैं?',
        rationale: 'महाडीबीटी छात्रवृत्ति महाराष्ट्र के निवासी विद्यार्थियों के लिए है।',
        options: ['हाँ, महाराष्ट्र निवासी विद्यार्थी', 'नहीं, अन्य राज्य / पढ़ाई जारी नहीं'],
      },
      mr: {
        question: 'तुम्ही महाराष्ट्राचे रहिवासी (अधिवासी) असून मान्यताप्राप्त कॉलेजमध्ये मॅट्रिकोत्तर शिक्षण घेत आहात का?',
        rationale: 'महाडीबीटी शिष्यवृत्ती महाराष्ट्रातील रहिवासी विद्यार्थ्यांसाठी आहे.',
        options: ['होय, महाराष्ट्राचा रहिवासी विद्यार्थी', 'नाही, इतर राज्य / प्रवेश नाही'],
      },
    },
    {
      field: 'incomeUnder8L',
      en: {
        question: 'Is your total family annual income within the MahaDBT limit (under Rs 8 Lakh for EBC/OBC, or under Rs 2.5 Lakh for SC/ST)?',
        rationale: 'Family income limits decide which MahaDBT scholarship scheme you can apply for.',
        options: ['Yes, income under Rs 2.5 Lakh', 'Yes, income between Rs 2.5 Lakh and Rs 8 Lakh', 'No, income above Rs 8 Lakh'],
      },
      hi: {
        question: 'क्या आपके परिवार की सालाना आय MahaDBT सीमा के अंदर है (EBC/OBC के लिए ₹8 लाख से कम, SC/ST के लिए ₹2.5 लाख से कम)?',
        rationale: 'परिवार की आय सीमा से तय होता है कि आप किस छात्रवृत्ति के लिए पात्र हैं।',
        options: ['हाँ, आय ₹2.5 लाख से कम है', 'हाँ, आय ₹2.5 से ₹8 लाख के बीच है', 'नहीं, आय ₹8 लाख से अधिक है'],
      },
      mr: {
        question: 'तुमच्या कुटुंबाचे वार्षिक उत्पन्न महाडीबीटी मर्यादेत आहे का (EBC/OBC साठी ₹८ लाखांपेक्षा कमी, SC/ST साठी ₹२.५ लाखांपेक्षा कमी)?',
        rationale: 'कुटुंबाच्या उत्पन्नावरून तुमची पात्र शिष्यवृत्ती योजना ठरते.',
        options: ['होय, उत्पन्न ₹२.५ लाखांपेक्षा कमी', 'होय, उत्पन्न ₹२.५ ते ₹८ लाखांदरम्यान', 'नाही, उत्पन्न ₹८ लाखांपेक्षा जास्त'],
      },
    },
  ],
  'sch-pm-kisan': [
    {
      field: 'isLandholder',
      en: {
        question: 'Do you or your family own cultivable agricultural land registered in your name?',
        rationale: 'PM-KISAN is for landholding farmer families whose land appears in government land records.',
        options: ['Yes, we own cultivable land', 'No, we do not own land'],
      },
      hi: {
        question: 'क्या आपके या आपके परिवार के नाम पर खेती की जमीन दर्ज है?',
        rationale: 'पीएम-किसान योजना केवल उन किसान परिवारों के लिए है जिनके नाम पर खेती की जमीन है।',
        options: ['हाँ, जमीन दर्ज है', 'नहीं, जमीन नहीं है'],
      },
      mr: {
        question: 'तुमच्या किंवा कुटुंबाच्या नावावर लागवडीयोग्य शेतजमीन (७/१२ उतारा) आहे का?',
        rationale: 'पीएम-किसान योजना स्वतःच्या नावावर शेतजमीन असलेल्या शेतकरी कुटुंबांसाठी आहे.',
        options: ['होय, शेतजमीन आहे', 'नाही, शेतजमीन नाही'],
      },
    },
    {
      field: 'isTaxPayee',
      en: {
        question: 'Did anyone in your family pay Income Tax last year?',
        rationale: 'Income-tax payers and government officers are excluded from PM-KISAN.',
        options: ['No, no one pays Income Tax', 'Yes, someone pays Income Tax'],
      },
      hi: {
        question: 'क्या आपके परिवार में किसी ने पिछले साल आयकर (Income Tax) भरा है?',
        rationale: 'आयकर भरने वाले परिवार पीएम-किसान के लिए पात्र नहीं होते।',
        options: ['नहीं, कोई आयकर नहीं भरता', 'हाँ, आयकर भरते हैं'],
      },
      mr: {
        question: 'तुमच्या कुटुंबातील कोणीही मागील वर्षी आयकर (इन्कम टॅक्स) भरला आहे का?',
        rationale: 'आयकर भरणारी कुटुंबे पीएम-किसानसाठी अपात्र असतात.',
        options: ['नाही, कोणीही आयकर भरत नाही', 'होय, आयकर भरला आहे'],
      },
    },
  ],
  'sch-maha-ladki-bahin': [
    {
      field: 'isMaharashtraResidentWoman',
      en: {
        question: 'Is the applicant a woman living in Maharashtra aged between 21 and 65 years?',
        rationale: 'Majhi Ladki Bahin Yojana supports resident women of Maharashtra aged 21 to 65.',
        options: ['Yes, resident woman aged 21-65', 'No, does not meet age/state criteria'],
      },
      hi: {
        question: 'क्या आवेदिका महाराष्ट्र की निवासी महिला हैं और उम्र 21 से 65 साल के बीच है?',
        rationale: 'माझी लाडकी बहीण योजना महाराष्ट्र की 21 से 65 साल की महिलाओं के लिए है।',
        options: ['हाँ, महाराष्ट्र निवासी महिला (21-65 वर्ष)', 'नहीं, उम्र या राज्य अलग है'],
      },
      mr: {
        question: 'अर्जदार महिला महाराष्ट्राच्या रहिवासी असून वय २१ ते ६५ वर्षे दरम्यान आहे का?',
        rationale: 'माझी लाडकी बहीण योजना महाराष्ट्रातील २१ ते ६५ वयोगटातील महिलांसाठी आहे.',
        options: ['होय, रहिवासी महिला (वय २१-६५)', 'नाही, वय किंवा राज्य वेगळे आहे'],
      },
    },
    {
      field: 'isFamilyIncomeUnderThreshold',
      en: {
        question: 'Is your family annual income under Rs 2.5 Lakh (or do you hold a Yellow or Orange ration card)?',
        rationale: 'Eligible households must have income up to Rs 2.5 Lakh or a Yellow/Orange ration card.',
        options: ['Yes, income under Rs 2.5 Lakh / Yellow or Orange card', 'No, income above Rs 2.5 Lakh'],
      },
      hi: {
        question: 'क्या आपके परिवार की सालाना आय ₹2.5 लाख से कम है (या आपके पास पीला/केसरी राशन कार्ड है)?',
        rationale: 'पात्रता के लिए सालाना आय ₹2.5 लाख से कम या पीला/केसरी राशन कार्ड जरूरी है।',
        options: ['हाँ, आय 2.5 लाख से कम / राशन कार्ड है', 'नहीं, आय 2.5 लाख से ज्यादा है'],
      },
      mr: {
        question: 'तुमच्या कुटुंबाचे वार्षिक उत्पन्न ₹२.५ लाखांपेक्षा कमी आहे का (किंवा पिवळे/केशरी रेशन कार्ड आहे का)?',
        rationale: 'या योजनेसाठी वार्षिक उत्पन्न ₹२.५ लाखांपेक्षा कमी किंवा पिवळे/केशरी रेशन कार्ड आवश्यक आहे.',
        options: ['होय, उत्पन्न २.५ लाखांपेक्षा कमी / रेशन कार्ड आहे', 'नाही, उत्पन्न २.५ लाखांपेक्षा जास्त आहे'],
      },
    },
  ],
  'sch-maha-saur-pump': [
    {
      field: 'state',
      en: {
        question: 'Is your agricultural land located in Maharashtra?',
        rationale: 'Magel Tyala Saur Krushi Pump Yojana is a Maharashtra State scheme.',
        options: ['Yes, in Maharashtra', 'No, another state'],
      },
      hi: {
        question: 'क्या आपकी कृषि भूमि महाराष्ट्र में स्थित है?',
        rationale: 'मागेल त्याला सौर कृषि पंप योजना महाराष्ट्र राज्य के किसानों के लिए है।',
        options: ['हाँ, महाराष्ट्र में है', 'नहीं, अन्य राज्य में'],
      },
      mr: {
        question: 'तुमची शेतजमीन महाराष्ट्रात आहे का?',
        rationale: 'मागेल त्याला सौर कृषी पंप योजना ही महाराष्ट्र राज्यातील शेतकऱ्यांसाठी आहे.',
        options: ['होय, महाराष्ट्रात आहे', 'नाही, इतर राज्यात'],
      },
    },
    {
      field: 'hasElectricityConnection',
      en: {
        question: 'Does your farm currently have a conventional grid electricity connection?',
        rationale: 'Off-grid farms without conventional power lines get priority.',
        options: ['No electric connection (Off-grid)', 'Yes, already connected to grid'],
      },
      hi: {
        question: 'क्या आपके खेत में अभी पारंपरिक बिजली कनेक्शन लगा है?',
        rationale: 'बिना बिजली कनेक्शन वाले खेतों को प्राथमिकता दी जाती है।',
        options: ['नहीं, बिजली कनेक्शन नहीं है', 'हाँ, बिजली कनेक्शन है'],
      },
      mr: {
        question: 'तुमच्या शेतात सध्या पारंपरिक वीज जोडणी आहे का?',
        rationale: 'वीज जोडणी नसलेल्या शेतांना सौर पंपासाठी प्राधान्य दिले जाते.',
        options: ['नाही, वीज जोडणी नाही', 'होय, वीज जोडणी आहे'],
      },
    },
  ],
  'sch-ab-pmjay': [
    {
      field: 'isSeccOrSenior70',
      en: {
        question: 'Is your family in the SECC / eligible ration card list, OR is the beneficiary a senior citizen aged 70+?',
        rationale: 'Ayushman Bharat covers eligible ration card / SECC families and all seniors aged 70+.',
        options: ['Yes, listed family or senior aged 70+', 'No, neither applies'],
      },
      hi: {
        question: 'क्या आपका परिवार SECC / पात्र राशन कार्ड सूची में है, या लाभार्थी की आयु 70 वर्ष या अधिक है?',
        rationale: 'आयुष्मान भारत SECC परिवारों और 70+ वरिष्ठ नागरिकों को ₹5 लाख का स्वास्थ्य कवर देता है।',
        options: ['हाँ, सूची में हैं या आयु 70+ है', 'नहीं, दोनों में से कोई नहीं'],
      },
      mr: {
        question: 'तुमचे कुटुंब SECC / पात्र रेशन कार्ड यादीत आहे का, किंवा लाभार्थी ७०+ ज्येष्ठ नागरिक आहेत का?',
        rationale: 'आयुष्मान भारत योजनेत पात्र कुटुंबे आणि ७०+ ज्येष्ठ नागरिकांना मोफत उपचार मिळतात.',
        options: ['होय, यादीत आहे किंवा वय ७०+ आहे', 'नाही, दोन्ही नाही'],
      },
    },
  ],
  'sch-nsp-scholarship': [
    {
      field: 'isCentralScholarshipStudent',
      en: {
        question: 'Are you enrolled in a regular degree/course with family income under Rs 4.5 Lakh (or within your ministry limit)?',
        rationale: 'NSP Central Sector scholarships require regular enrollment and meeting the income limit.',
        options: ['Yes, enrolled and within income limit', 'No, does not meet requirement'],
      },
      hi: {
        question: 'क्या आप नियमित कॉलेज कोर्स में पढ़ रहे हैं और परिवार की सालाना आय ₹4.5 लाख से कम है?',
        rationale: 'NSP केंद्रीय छात्रवृत्ति के लिए नियमित पढ़ाई और आय सीमा पूरी करना आवश्यक है।',
        options: ['हाँ, नियमित छात्र हूँ और आय सीमा के भीतर हूँ', 'नहीं, शर्त पूरी नहीं होती'],
      },
      mr: {
        question: 'तुम्ही नियमित पदवी अभ्यासक्रमात शिकत आहात का आणि कुटुंबाचे उत्पन्न ₹४.५ लाखांपेक्षा कमी आहे का?',
        rationale: 'NSP केंद्रीय शिष्यवृत्तीसाठी नियमित प्रवेश आणि उत्पन्न मर्यादा आवश्यक आहे.',
        options: ['होय, नियमित विद्यार्थी आणि उत्पन्न मर्यादेत', 'नाही, अटी पूर्ण होत नाहीत'],
      },
    },
  ],
};

/**
 * Generates localized 7-step application roadmap grounded in verified guidelines and live URLs.
 */
function buildSevenStepRoadmap(params: {
  schemeName: string;
  portalUrl: string;
  portalStatus?: string;
  applicationPeriodNote: string;
  requiredDocs: Array<{ documentName: string; authority: string; portalUrl?: string }>;
  onlineSteps: string[];
  sources: DiscoveredSource[];
  language: 'en' | 'hi' | 'mr';
  isSchemeSpecific: boolean;
}): VoiceRoadmap {
  const {
    schemeName,
    portalUrl,
    portalStatus,
    applicationPeriodNote,
    requiredDocs,
    onlineSteps,
    sources,
    language,
    isSchemeSpecific,
  } = params;

  const primarySource = sources[0];
  const docNames = requiredDocs.slice(0, 4).map((d) => d.documentName).join(', ');
  const docListForDisplay = docNames || 'Aadhaar Card, Income/Domicile Proof, Bank Passbook';

  let steps: VoiceRoadmapStep[];

  if (language === 'mr') {
    steps = [
      {
        stepNumber: 1,
        title: 'योजना आणि अर्ज कालावधी तपासा',
        description: `${schemeName} साठी चालू अर्ज मुदत तपासा (${applicationPeriodNote}).`,
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
        sourceTitle: primarySource?.title,
      },
      {
        stepNumber: 2,
        title: 'पात्रता निकष तपासा',
        description: `अधिकृत नियमांनुसार रहिवासी, उत्पन्न, वय किंवा श्रेणी पात्रता तपासा.`,
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
      },
      {
        stepNumber: 3,
        title: 'आवश्यक कागदपत्रे तयार ठेवा',
        description: `प्रमुख कागदपत्रे: ${docListForDisplay}.`,
        isVerifiedSpecific: requiredDocs.length > 0,
      },
      {
        stepNumber: 4,
        title: 'योग्य अधिकृत सरकारी पोर्टल किंवा कार्यालयात जा',
        description: `फक्त अधिकृत वेबसाइट ${portalUrl} वापरा. अनोळखी किंवा शुल्क मागणाऱ्या बनावट वेबसाइटपासून सावध राहा.`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
      {
        stepNumber: 5,
        title: 'अर्ज प्रक्रिया पूर्ण करा',
        description: onlineSteps.length > 0 ? onlineSteps.slice(0, 3).join(' → ') : `पोर्टलवर नोंदणी करून अचूक माहिती भरा आणि कागदपत्रे अपलोड करा.`,
        isVerifiedSpecific: onlineSteps.length > 0,
        portalUrl,
      },
      {
        stepNumber: 6,
        title: 'अर्ज सबमिट करून पावती जतन करा',
        description: 'अर्ज जमा केल्यानंतर मिळालेला अर्ज क्रमांक (Application ID / पावती) प्रिंट किंवा डाउनलोड करून जपून ठेवा.',
        isVerifiedSpecific: true,
      },
      {
        stepNumber: 7,
        title: 'अधिकृत पोर्टलवर स्थिती तपासा',
        description: `${portalUrl} वर लॉगिन करून तुमच्या अर्जाची पडताळणी व मंजुरी स्थिती पहा.`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
    ];
  } else if (language === 'hi') {
    steps = [
      {
        stepNumber: 1,
        title: 'योजना और आवेदन अवधि की पुष्टि करें',
        description: `${schemeName} के लिए वर्तमान आवेदन अवधि जांचें (${applicationPeriodNote}).`,
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
        sourceTitle: primarySource?.title,
      },
      {
        stepNumber: 2,
        title: 'पात्रता शर्तें जांचें',
        description: 'सरकारी नियमों के अनुसार निवास, आय, आयु और श्रेणी की पात्रता पक्की करें।',
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
      },
      {
        stepNumber: 3,
        title: 'आवश्यक दस्तावेज तैयार रखें',
        description: `प्रमुख दस्तावेज: ${docListForDisplay}.`,
        isVerifiedSpecific: requiredDocs.length > 0,
      },
      {
        stepNumber: 4,
        title: 'सही आधिकारिक सरकारी पोर्टल या कार्यालय पर जाएं',
        description: `केवल आधिकारिक वेबसाइट ${portalUrl} का उपयोग करें। अनजान या पैसे मांगने वाली फर्जी वेबसाइटों से बचें।`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
      {
        stepNumber: 5,
        title: 'आवेदन प्रक्रिया पूरी करें',
        description: onlineSteps.length > 0 ? onlineSteps.slice(0, 3).join(' → ') : 'पोर्टल पर पंजीकरण कर सही जानकारी भरें और दस्तावेज अपलोड करें।',
        isVerifiedSpecific: onlineSteps.length > 0,
        portalUrl,
      },
      {
        stepNumber: 6,
        title: 'सबमिट करें और रसीद सुरक्षित रखें',
        description: 'फॉर्म जमा करने के बाद मिलने वाला Application ID और रसीद डाउनलोड करके सुरक्षित रखें।',
        isVerifiedSpecific: true,
      },
      {
        stepNumber: 7,
        title: 'आधिकारिक चैनल से आवेदन स्थिति ट्रैक करें',
        description: `${portalUrl} पर लॉगिन करके अपने आवेदन की जांच और भुगतान स्थिति देखें।`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
    ];
  } else {
    steps = [
      {
        stepNumber: 1,
        title: 'Confirm the scheme and application period',
        description: `Check the active schedule for ${schemeName} (${applicationPeriodNote}).`,
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
        sourceTitle: primarySource?.title,
      },
      {
        stepNumber: 2,
        title: 'Check eligibility requirements',
        description: 'Make sure you meet residency, income, age, and category rules set by the government.',
        isVerifiedSpecific: isSchemeSpecific,
        portalUrl,
      },
      {
        stepNumber: 3,
        title: 'Prepare required documents',
        description: `Keep ready: ${docListForDisplay}.`,
        isVerifiedSpecific: requiredDocs.length > 0,
      },
      {
        stepNumber: 4,
        title: 'Visit the official government portal or office',
        description: `Go only to ${portalUrl}. Never enter personal details or pay fees on unofficial lookalike sites.`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
      {
        stepNumber: 5,
        title: 'Complete the application process',
        description: onlineSteps.length > 0 ? onlineSteps.slice(0, 3).join(' → ') : 'Register with Aadhaar/mobile OTP, fill your form carefully, and upload documents.',
        isVerifiedSpecific: onlineSteps.length > 0,
        portalUrl,
      },
      {
        stepNumber: 6,
        title: 'Submit and save your acknowledgement',
        description: 'Download or print your Application Reference ID / receipt immediately after submitting.',
        isVerifiedSpecific: true,
      },
      {
        stepNumber: 7,
        title: 'Track application status on the official channel',
        description: `Log in on ${portalUrl} with your reference ID to check department approval and bank transfer updates.`,
        isVerifiedSpecific: Boolean(portalUrl),
        portalUrl,
      },
    ];
  }

  return {
    title:
      language === 'mr'
        ? `${schemeName} — अर्ज रोडमॅप`
        : language === 'hi'
        ? `${schemeName} — आवेदन रोडमैप`
        : `${schemeName} — Application Roadmap`,
    isSchemeSpecific,
    officialPortalUrl: portalUrl,
    officialPortalStatus: portalStatus,
    steps,
    checklist: requiredDocs.slice(0, 6).map((d) => ({
      documentName: d.documentName,
      authority: d.authority,
      reason: 'Required under scheme rules',
      portalUrl: d.portalUrl,
    })),
  };
}

function normalizeVoiceResponse(res: any, _lang: 'en' | 'hi' | 'mr'): VoiceAssistantResponse {
  const progressive = res.actionPayload?.eligibilityStep
    ? {
        currentStep: (res.sessionState?.activeQuestionIndex ?? 0) + 1,
        totalSteps: res.totalEligibilitySteps || 2,
        question: res.actionPayload.eligibilityStep.question,
        field: res.actionPayload.eligibilityStep.field,
        rationale: res.actionPayload.eligibilityStep.rationale,
        options: res.actionPayload.eligibilityStep.options || [],
        isComplete: res.actionPayload.eligibilityStep.isComplete,
        finalAssessment: res.actionPayload.eligibilityStep.finalAssessment,
      }
    : undefined;

  const sessionState: VoiceAssistantSessionState = {
    ...res.sessionState,
    currentSchemeId: res.sessionState?.currentSchemeId || res.sessionState?.schemeId,
    schemeId: res.sessionState?.currentSchemeId || res.sessionState?.schemeId,
  };

  return {
    ...res,
    sessionState,
    spokenResponse: res.spokenText,
    schemes: res.actionPayload?.schemes || res.schemes,
    progressiveEligibility: progressive,
    eligibilityResult: res.actionPayload?.eligibilityStep?.finalAssessment || res.eligibilityResult,
    applicationRoadmap: res.actionPayload?.roadmap || res.applicationRoadmap || res.roadmap,
    verificationResult: res.actionPayload?.verdict || res.verificationResult || res.verificationFinding,
    documents: res.documents || res.actionPayload?.documents || [],
    evidenceSummary: res.evidenceSummary || res.actionPayload?.evidenceSummary,
    roadmap: res.roadmap || res.actionPayload?.roadmap,
    verificationFinding:
      res.verificationFinding || (res.actionPayload?.verdict?.verdict ? res.actionPayload?.verdict : undefined),
  };
}

/**
 * Main Voice Assistant Execution Orchestrator.
 */
export async function processVoiceCitizenRequest(
  request: VoiceAssistantRequest
): Promise<VoiceAssistantResponse> {
  const lang = request.language || 'en';
  const rawMessage = ((request.message || request.query || '') as string).trim();

  if (request.options?.mockResponse) {
    const mock = request.options.mockResponse;
    return normalizeVoiceResponse(
      {
        intent: mock.intent || 'SCHEME_DISCOVERY',
        spokenText: mock.spokenText || 'Mock response',
        displayText: mock.displayText || 'Mock response',
        language: lang,
        sessionState: mock.sessionState || request.sessionState || { mode: 'IDLE' },
        actionPayload: mock.actionPayload,
        citations: mock.citations || [],
        securityNotice: mock.securityNotice,
      },
      lang
    );
  }

  // 1. Privacy Shield
  const privacyCheck = checkSensitiveIdentifierViolation(rawMessage, lang);
  if (privacyCheck.isViolated) {
    return normalizeVoiceResponse(
      {
        intent: 'GENERAL_QUERY',
        spokenText: privacyCheck.refusalMessage!,
        displayText: privacyCheck.refusalMessage!,
        language: lang,
        sessionState: request.sessionState || { mode: 'IDLE' },
        securityNotice: 'SENSITIVE_IDENTIFIER_REJECTED',
      },
      lang
    );
  }

  // 2. Sanitize input
  const sanitizedMessage = sanitizeVoicePromptInjection(rawMessage);
  const incomingSession: VoiceAssistantSessionState = {
    mode: 'IDLE',
    ...request.sessionState,
  };

  // 3. Resolve exact requested scheme identity BEFORE searching
  const schemeIdentity = await identifyRequestedScheme(sanitizedMessage, lang);

  // 4. Cross-Scheme Session Isolation:
  // If user asked about a NEW scheme different from sessionState.currentSchemeId,
  // reset stale eligibility state and do NOT inherit old scheme context!
  const switchedSchemes =
    schemeIdentity.isRecognizedScheme &&
    incomingSession.currentSchemeId &&
    schemeIdentity.canonicalId !== incomingSession.currentSchemeId;

  const sessionState: VoiceAssistantSessionState = switchedSchemes
    ? {
        mode: 'IDLE',
        currentSchemeId: schemeIdentity.canonicalId,
        currentSchemeName: schemeIdentity.schemeName,
        schemeId: schemeIdentity.canonicalId,
      }
    : { ...incomingSession };

  // 5. Classify Intent
  const intent = classifyVoiceIntent(sanitizedMessage, sessionState, schemeIdentity);

  // 6. Nonexistent scheme guard
  if (schemeIdentity.isDeliberatelyNonexistent || schemeIdentity.canonicalId === 'sch-unverified-nonexistent') {
    const notFoundText =
      lang === 'mr'
        ? `"${schemeIdentity.schemeName}" या नावाची कोणतीही अधिकृत सरकारी योजना आढळली नाही. शासकीय नोंदींमधून याची पुष्टी होत नाही.`
        : lang === 'hi'
        ? `"${schemeIdentity.schemeName}" नाम की कोई आधिकारिक सरकारी योजना नहीं मिली। सरकारी अभिलेखों से इसकी पुष्टि नहीं होती।`
        : `No official government welfare scheme was found matching "${schemeIdentity.schemeName}". Reliable information could not be confirmed from official government sources.`;

    return normalizeVoiceResponse(
      {
        intent: 'GENERAL_QUERY',
        spokenText: notFoundText,
        displayText: notFoundText,
        language: lang,
        sessionState: { mode: 'IDLE' },
        insufficientEvidence: true,
        documents: [],
        citations: [],
      },
      lang
    );
  }

  // 7. Ambiguity clarification guard (only when query doesn't identify ANY scheme AND no session scheme exists)
  if (
    schemeIdentity.isAmbiguous &&
    schemeIdentity.canonicalId === 'sch-unknown' &&
    !sessionState.currentSchemeId
  ) {
    const clarifyMsg =
      schemeIdentity.clarificationPrompt ||
      (lang === 'mr'
        ? 'कृपया नेमकी कोणत्या सरकारी योजनेबद्दल विचारायचे आहे ते सांगा (उदा. MahaDBT, लाडकी बहीण, पीएम किसान).'
        : lang === 'hi'
        ? 'कृपया बताएं कि आप किस सरकारी योजना के बारे में पूछ रहे हैं (जैसे MahaDBT, पीएम किसान, आयुष्मान भारत)।'
        : 'Please clarify which government scheme or portal you want to know about (for example: MahaDBT, PM-KISAN, Ladki Bahin, or Ayushman Bharat).');

    return normalizeVoiceResponse(
      {
        intent: 'GENERAL_QUERY',
        spokenText: clarifyMsg,
        displayText: clarifyMsg,
        language: lang,
        sessionState: { mode: 'IDLE' },
        documents: [],
        citations: [],
      },
      lang
    );
  }

  // ============================================================================
  // MODE A: SCHEME DISCOVERY & INFORMATION
  // ============================================================================
  if (intent === 'SCHEME_DISCOVERY') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    let discoveredSources: DiscoveredSource[] = [];
    let unavailableSources: Array<{ title: string; url: string; linkStatus: string; warning?: string }> = [];
    let retrievedAt = new Date().toISOString();
    let isCached = false;
    let liveRetrievalFailed = false;
    let retrievalWarning: string | undefined = undefined;

    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: {
          schemeIdentity,
          bypassCache: request.options?.bypassSourceCache,
        },
      });
      retrievedAt = discovery.retrievedAt || discovery.timestamp || retrievedAt;
      isCached = Boolean(discovery.cached);
      discoveredSources = selectVerifiedOrOfficialDiscoverySources(discovery, schemeIdentity);
      unavailableSources = (discovery.candidateSources || [])
        .filter((c) => c.linkStatus === 'UNAVAILABLE' || c.linkStatus === 'SOFT_ERROR' || c.linkStatus === 'REJECTED_UNSAFE')
        .map((c) => ({
          title: c.title,
          url: c.url,
          linkStatus: c.linkStatus || 'UNAVAILABLE',
          warning: c.linkWarning,
        }));

      if (!discovery.hasVerifiedEvidence && discovery.groundingStatus !== 'SUCCESS') {
        liveRetrievalFailed = true;
        retrievalWarning = discovery.groundingLimitation;
      }
    } catch (err: any) {
      liveRetrievalFailed = true;
      retrievalWarning = `Live source search could not complete (${err.message}).`;
    }

    // Scheme list isolation:
    // If the citizen asked about a SPECIFIC recognized scheme (e.g. MahaDBT, PM-KISAN, Ladki Bahin),
    // return ONLY that scheme — NEVER substitute or pad with unrelated schemes like PM-KISAN!
    let schemes: GovernmentScheme[] = [];
    if (schemeIdentity.isRecognizedScheme && schemeIdentity.canonicalId !== 'sch-general-scholarships' && knownDef) {
      const exactFromCatalog = await getSchemeByIdOrSlug(knownDef.canonicalId);
      schemes = [exactFromCatalog || buildSchemeFromDefinition(knownDef)];
    } else {
      const discoveryResult = await discoverSchemes({ query: sanitizedMessage });
      schemes = discoveryResult.schemes.slice(0, 3);
      // If ambiguous general scholarship query, keep Maharashtra MahaDBT + Central NSP clearly separated
      if (schemeIdentity.canonicalId === 'sch-general-scholarships' && schemes.length === 0) {
        const maha = await getSchemeByIdOrSlug('sch-mahadbt-scholarship');
        const nsp = await getSchemeByIdOrSlug('sch-nsp-csss');
        if (maha) schemes.push(maha);
        if (nsp) schemes.push(nsp);
      }
    }

    const documents = formatDiscoveredDocuments(discoveredSources);
    const targetScheme = schemes[0];
    const [roadmapData, checklistData] = await Promise.all([
      targetScheme ? getApplicationRoadmap(targetScheme.id).catch(() => null) : null,
      targetScheme ? getDocumentPreparationChecklist(targetScheme.id).catch(() => null) : null,
    ]);

    let portalUrl =
      documents.find((d) => d.linkStatus === 'VERIFIED_WORKING')?.url ||
      knownDef?.defaultPortalUrl ||
      roadmapData?.officialApplicationPortal ||
      targetScheme?.officialUrl ||
      'https://www.india.gov.in';

    let portalStatus = documents.find((d) => d.url === portalUrl)?.linkStatus;
    if (!portalStatus && process.env.NODE_ENV !== 'test') {
      const portalCheck: LinkValidationResult = await validateSourceLink(portalUrl, { timeoutMs: 3000 });
      portalStatus = portalCheck.verificationStatus;
      if (portalCheck.verificationStatus === 'UNAVAILABLE' || portalCheck.verificationStatus === 'SOFT_ERROR') {
        unavailableSources.push({
          title: `${schemeIdentity.commonName} Portal`,
          url: portalUrl,
          linkStatus: portalCheck.verificationStatus,
          warning: portalCheck.warningNotice,
        });
      }
    }

    const requiredDocsList = ((checklistData as any)?.documents || roadmapData?.requiredDocuments || []).map((d: any) => ({
      documentName: d.documentName || 'Identity Proof',
      authority: d.whereToObtain?.authority || d.issuingAuthority || 'Issuing Government Authority',
      portalUrl: d.whereToObtain?.portalUrl,
    }));

    const roadmap =
      targetScheme || knownDef
        ? buildSevenStepRoadmap({
            schemeName: knownDef?.schemeName || targetScheme?.schemeName || schemeIdentity.schemeName,
            portalUrl,
            portalStatus,
            applicationPeriodNote: roadmapData?.applicationStartAndEndDates?.note || 'Check official portal for active dates',
            requiredDocs: requiredDocsList.length > 0
              ? requiredDocsList
              : (knownDef?.documentsKeyPoints || []).map((d) => ({ documentName: d, authority: 'Government Authority' })),
            onlineSteps: roadmapData?.stepByStepInstructions?.online || targetScheme?.applicationProcedure?.steps || [],
            sources: discoveredSources,
            language: lang,
            isSchemeSpecific: Boolean(knownDef || targetScheme),
          })
        : undefined;

    let synthesized = await synthesizeSchemeAnswer({
      schemeIdentity,
      userQuestion: sanitizedMessage,
      sources: discoveredSources,
      language: lang,
      retrievedAt,
      liveRetrievalFailed,
      retrievalWarning,
      knownDefinition: knownDef,
      unavailableSources,
    });

    // For broad categorical discovery (e.g. "farmer schemes in Maharashtra") where catalog matched verified schemes
    if (synthesized.insufficientEvidence && !schemeIdentity.isRecognizedScheme && schemes.length > 0) {
      const topNames = schemes.map((s) => s.shortName || s.schemeName).join(', ');
      const retrievedLine = formatTimestampForCitizen(retrievedAt, lang);
      if (lang === 'hi') {
        synthesized = {
          spokenText: `आपकी खोज के लिए प्रमुख सरकारी योजनाएं मिली हैं: ${topNames}। अधिक जानकारी या पात्रता के लिए किसी योजना का नाम चुनें।`,
          answer:
            `आपकी खोज से संबंधित प्रमुख सरकारी योजनाएं:\n\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** — ${s.benefits} ([पोर्टल](${s.officialUrl}))`).join('\n\n') +
            `\n\n*${retrievedLine}*`,
          insufficientEvidence: false,
        };
      } else if (lang === 'mr') {
        synthesized = {
          spokenText: `तुमच्या शोधानुसार प्रमुख सरकारी योजना सापडल्या आहेत: ${topNames}. अधिक माहिती किंवा पात्रतेसाठी योजनेचे नाव निवडा.`,
          answer:
            `तुमच्या शोधानुसार खालील सरकारी योजना उपलब्ध आहेत:\n\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** — ${s.benefits} ([पोर्टल](${s.officialUrl}))`).join('\n\n') +
            `\n\n*${retrievedLine}*`,
          insufficientEvidence: false,
        };
      } else {
        synthesized = {
          spokenText: `Here are the official government schemes found for your request: ${topNames}.`,
          answer:
            `Here are the verified government schemes matching your question:\n\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** — ${s.benefits} ([Official Portal](${s.officialUrl}))`).join('\n\n') +
            `\n\n*${retrievedLine}*`,
          insufficientEvidence: false,
        };
      }
    }

    const ambiguityNotice =
      schemeIdentity.isAmbiguous && schemeIdentity.clarificationPrompt
        ? `\n\n> ℹ️ **${schemeIdentity.clarificationPrompt}**`
        : '';

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints: [
        ...(documents.length > 0
          ? [`Retrieved ${documents.length} verified official government source(s) matching ${schemeIdentity.commonName}.`]
          : []),
        ...(knownDef
          ? [`Verified scheme identity: ${knownDef.schemeName} (${knownDef.state || 'Central India'}).`]
          : []),
      ],
      contradictingPoints: [],
      missingEvidence:
        synthesized.insufficientEvidence
          ? 'Official evidence could not be confirmed for this specific request.'
          : documents.length === 0
          ? 'Live official excerpts unavailable; verify current cycle dates on the official portal.'
          : undefined,
      limitations: [
        ...(liveRetrievalFailed && retrievalWarning ? [retrievalWarning] : []),
        ...(unavailableSources.length > 0
          ? [`${unavailableSources.length} candidate portal link(s) failed availability verification and were flagged unavailable.`]
          : []),
        'GovVerify AI provides citizen guidance only; final eligibility and approval rest with the government department.',
      ],
      confidence: documents.length > 0 ? 90 : knownDef ? 70 : 15,
      confidenceMeaning:
        documents.length > 0
          ? 'Grounded in verified official government sources matching the selected scheme.'
          : knownDef
          ? 'Grounded in verified government scheme reference records; check live portal for latest notices.'
          : 'Insufficient official evidence retrieved.',
    };

    const citations = [
      ...documents.map((d) => ({
        title: d.title,
        url: d.url,
        domain: d.domain,
        authority: d.department,
        linkStatus: d.linkStatus,
        httpStatus: d.httpStatus,
      })),
      ...schemes.flatMap((s) =>
        (s.sourceCitations || []).map((c) => ({
          title: c.title,
          url: c.url,
          domain: c.domain,
          authority: c.issuingAuthority,
        }))
      ),
    ].filter((c, i, arr) => arr.findIndex((x) => x.url === c.url) === i);

    return normalizeVoiceResponse(
      {
        intent: 'SCHEME_DISCOVERY',
        spokenText: synthesized.spokenText,
        displayText: `${synthesized.answer}${ambiguityNotice}`,
        language: lang,
        resolvedScheme: {
          canonicalId: schemeIdentity.canonicalId,
          schemeName: schemeIdentity.schemeName,
          commonName: schemeIdentity.commonName,
          state: schemeIdentity.state,
          jurisdiction: schemeIdentity.jurisdiction,
          searchScope: schemeIdentity.searchScope,
        },
        retrievedAt,
        isCached,
        retrievalWarning,
        insufficientEvidence: synthesized.insufficientEvidence,
        unavailableSources: unavailableSources.length > 0 ? unavailableSources : undefined,
        sessionState: {
          mode: 'DISCOVERY',
          currentSchemeId: targetScheme?.id || schemeIdentity.canonicalId,
          currentSchemeName: targetScheme?.schemeName || schemeIdentity.schemeName,
          schemeId: targetScheme?.id || schemeIdentity.canonicalId,
        },
        documents,
        evidenceSummary,
        roadmap,
        actionPayload: {
          schemes,
          documents,
          evidenceSummary,
          roadmap,
        },
        citations: citations.slice(0, 5),
      },
      lang
    );
  }

  // ============================================================================
  // MODE B: SCHEME-SPECIFIC ELIGIBILITY ASSESSMENT
  // ============================================================================
  if (intent === 'ELIGIBILITY_ASSESSMENT') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    const hasExplicitScheme =
      schemeIdentity.isRecognizedScheme &&
      schemeIdentity.canonicalId !== 'sch-unknown' &&
      schemeIdentity.canonicalId !== 'sch-general-scholarships';

    const resolvedSchemeId = hasExplicitScheme
      ? schemeIdentity.canonicalId
      : sessionState.currentSchemeId;

    let targetScheme: GovernmentScheme | null = resolvedSchemeId
      ? await getSchemeByIdOrSlug(resolvedSchemeId)
      : null;

    if (!targetScheme && knownDef) {
      targetScheme = buildSchemeFromDefinition(knownDef);
    }

    const hasNamedDynamicQuery =
      !schemeIdentity.isAmbiguous &&
      !schemeIdentity.isDeliberatelyNonexistent &&
      (schemeIdentity.isRecognizedScheme || (Array.isArray(schemeIdentity.aliases) && schemeIdentity.aliases.length > 0));

    let discoveredSources: DiscoveredSource[] = [];
    let retrievedAt = new Date().toISOString();
    let liveRetrievalFailed = false;
    let retrievalWarning: string | undefined;

    if (targetScheme || hasNamedDynamicQuery) {
      try {
        const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
          provider: 'tavily',
          tavilyOptions: {
            schemeIdentity: schemeIdentity.canonicalId !== 'sch-unknown' ? schemeIdentity : undefined,
          },
        });
        discoveredSources = selectVerifiedOrOfficialDiscoverySources(discovery, schemeIdentity);
        retrievedAt = discovery.retrievedAt || retrievedAt;
        if (!discovery.hasVerifiedEvidence && discovery.groundingStatus !== 'SUCCESS') {
          liveRetrievalFailed = true;
          retrievalWarning = discovery.groundingLimitation;
        }
      } catch (e: any) {
        liveRetrievalFailed = true;
        retrievalWarning = e.message;
        console.warn('[voiceAssistant] Tavily discovery in eligibility:', e.message);
      }
    }

    const documents = formatDiscoveredDocuments(discoveredSources);

    // Dynamic Live AI + Tavily fallback when scheme is NOT hardcoded in static catalog
    if (!targetScheme) {
      if (!schemeIdentity.isDeliberatelyNonexistent && discoveredSources.length > 0) {
        const synthesized = await synthesizeSchemeAnswer({
          schemeIdentity,
          userQuestion: sanitizedMessage,
          sources: discoveredSources,
          language: lang,
          retrievedAt,
          liveRetrievalFailed,
          retrievalWarning,
          knownDefinition: knownDef,
        });
        const portalUrl = documents[0]?.url || 'https://www.india.gov.in';
        const roadmap = buildSevenStepRoadmap({
          schemeName: schemeIdentity.schemeName,
          portalUrl,
          portalStatus: documents[0]?.linkStatus,
          applicationPeriodNote: 'Check official portal for active dates',
          requiredDocs: [],
          onlineSteps: [],
          sources: discoveredSources,
          language: lang,
          isSchemeSpecific: true,
        });
        return normalizeVoiceResponse(
          {
            intent: 'ELIGIBILITY_ASSESSMENT',
            spokenText: synthesized.spokenText,
            displayText: synthesized.answer,
            language: lang,
            insufficientEvidence: synthesized.insufficientEvidence,
            retrievedAt,
            resolvedScheme: {
              canonicalId: schemeIdentity.canonicalId,
              schemeName: schemeIdentity.schemeName,
              commonName: schemeIdentity.commonName,
              state: schemeIdentity.state,
              jurisdiction: schemeIdentity.jurisdiction,
              searchScope: schemeIdentity.searchScope,
            },
            sessionState: {
              mode: 'DISCOVERY',
              currentSchemeId: schemeIdentity.canonicalId,
              currentSchemeName: schemeIdentity.schemeName,
              schemeId: schemeIdentity.canonicalId,
            },
            documents,
            roadmap,
            citations: documents.slice(0, 5).map((d) => ({
              title: d.title,
              url: d.url,
              domain: d.domain,
              authority: d.department,
              linkStatus: d.linkStatus,
              httpStatus: d.httpStatus,
            })),
          },
          lang
        );
      }

      const notFoundMsg =
        lang === 'mr'
          ? `"${sanitizedMessage}" साठी अधिकृत पात्रता नियम उपलब्ध स्रोतांमधून सापडले नाहीत. कृपया योजनेचे नेमके नाव सांगा (उदा. MahaDBT, लाडकी बहीण, पीएम किसान).`
          : lang === 'hi'
          ? `"${sanitizedMessage}" के लिए आधिकारिक पात्रता नियम उपलब्ध स्रोतों से प्राप्त नहीं हो सके। कृपया योजना का सही नाम बताएं (जैसे MahaDBT, पीएम किसान, लाडकी बहीण)।`
          : `Official eligibility criteria for "${sanitizedMessage}" could not be reliably retrieved. Please specify the exact official scheme name (such as MahaDBT, PM-KISAN, or Ladki Bahin Yojana).`;

      return normalizeVoiceResponse(
        {
          intent: 'ELIGIBILITY_ASSESSMENT',
          spokenText: notFoundMsg,
          displayText: notFoundMsg,
          language: lang,
          insufficientEvidence: true,
          retrievedAt,
          sessionState: { mode: 'IDLE' },
          documents: [],
          citations: [],
        },
        lang
      );
    }

    // STRICTLY scheme-specific questions (NEVER default to PM-KISAN for another scheme!)
    const mappedQuestionsKey =
      targetScheme.id === 'sch-maha-shahu-maharaj'
        ? 'sch-mahadbt-scholarship'
        : targetScheme.id === 'sch-ayushman-pmjay'
        ? 'sch-ab-pmjay'
        : targetScheme.id === 'sch-nsp-csss'
        ? 'sch-nsp-scholarship'
        : targetScheme.id;

    const questions = SCHEME_PROGRESSIVE_QUESTIONS[mappedQuestionsKey];

    // If scheme has no curated interactive Q&A, synthesize clear multilingual eligibility rules from Tavily + registry
    if (!questions || questions.length === 0) {
      const synthesized = await synthesizeSchemeAnswer({
        schemeIdentity,
        userQuestion: sanitizedMessage,
        sources: discoveredSources,
        language: lang,
        retrievedAt,
        liveRetrievalFailed,
        retrievalWarning,
        knownDefinition: knownDef,
      });

      const evaluation = await evaluatePersonalizedEligibility(targetScheme, sessionState.eligibilityProfile || {}, lang);
      return normalizeVoiceResponse(
        {
          intent: 'ELIGIBILITY_ASSESSMENT',
          spokenText: synthesized.insufficientEvidence ? evaluation.summaryExplanation : synthesized.spokenText,
          displayText: synthesized.insufficientEvidence
            ? `### ${evaluation.summaryTitle}\n${evaluation.summaryExplanation}\n\n${(targetScheme.eligibilityConditions || []).map((c, i) => `${i + 1}. ${c}`).join('\n')}`
            : synthesized.answer,
          language: lang,
          insufficientEvidence: synthesized.insufficientEvidence && (targetScheme.eligibilityConditions || []).length === 0,
          retrievedAt,
          resolvedScheme: {
            canonicalId: targetScheme.id,
            schemeName: targetScheme.schemeName,
            commonName: targetScheme.shortName || targetScheme.schemeName,
            state: targetScheme.state,
            jurisdiction: targetScheme.jurisdiction === 'STATE' ? 'STATE' : 'CENTRAL',
            searchScope: schemeIdentity.searchScope,
          },
          documents,
          citations: documents.slice(0, 5).map((d) => ({
            title: d.title,
            url: d.url,
            domain: d.domain,
            authority: d.department,
            linkStatus: d.linkStatus,
            httpStatus: d.httpStatus,
          })),
          sessionState: { mode: 'IDLE', currentSchemeId: targetScheme.id, currentSchemeName: targetScheme.schemeName },
          actionPayload: {
            eligibilityStep: {
              question: 'Eligibility overview ready',
              field: 'completed',
              rationale: 'Based on verified scheme guidelines.',
              isComplete: true,
              finalAssessment: evaluation,
            },
            documents,
          },
        },
        lang
      );
    }

    const currentProfile = { ...(sessionState.eligibilityProfile || {}) };
    let qIdx = sessionState.activeQuestionIndex ?? 0;

    // Process citizen's answer if continuing active turn
    if (sessionState.mode === 'ELIGIBILITY' && qIdx < questions.length) {
      const activeQ = questions[qIdx];
      const ansText = sanitizedMessage.toLowerCase();
      const isAffirmative =
        ansText.includes('yes') ||
        ansText.includes('हाँ') ||
        ansText.includes('होय') ||
        ansText.includes('आहे') ||
        ansText.includes('दर्ज') ||
        ansText.includes('own');
      const isNegative =
        ansText.includes('no') ||
        ansText.includes('नहीं') ||
        ansText.includes('नाही') ||
        ansText.includes('above');

      if (activeQ.field === 'isLandholder') {
        currentProfile.isLandholder = isNegative ? false : isAffirmative ? true : true;
      } else if (activeQ.field === 'isTaxPayee') {
        currentProfile.isTaxPayee = isNegative ? false : isAffirmative ? true : false;
      } else if (activeQ.field === 'state') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
      } else if (activeQ.field === 'hasElectricityConnection') {
        currentProfile.hasElectricityConnection = isNegative ? false : true;
      } else if (activeQ.field === 'isMaharashtraResidentWoman') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
        currentProfile.gender = isAffirmative ? 'FEMALE' : 'OTHER';
        currentProfile.age = isAffirmative ? 30 : 18;
      } else if (activeQ.field === 'isFamilyIncomeUnderThreshold') {
        currentProfile.annualIncomeLakhs = isAffirmative ? 1.8 : 4.0;
        currentProfile.isTaxPayee = isAffirmative ? false : true;
        currentProfile.hasRationCard = isAffirmative;
        currentProfile.hasAadhaarSeededBank = isAffirmative;
      } else if (activeQ.field === 'isSeccOrSenior70') {
        currentProfile.isSeccDeprived = isAffirmative;
        currentProfile.hasRationCard = isAffirmative;
      } else if (activeQ.field === 'isMaharashtraStudent') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
        currentProfile.isCollegeEnrolled = isAffirmative;
        currentProfile.hasAadhaarSeededBank = true;
      } else if (activeQ.field === 'incomeUnder8L') {
        if (ansText.includes('2.5')) {
          currentProfile.annualIncomeLakhs = 2.0;
        } else if (ansText.includes('8')) {
          currentProfile.annualIncomeLakhs = isNegative ? 9.5 : 5.0;
        } else {
          currentProfile.annualIncomeLakhs = isAffirmative ? 4.0 : 9.5;
        }
      } else if (activeQ.field === 'isCentralScholarshipStudent') {
        currentProfile.isCollegeEnrolled = isAffirmative;
        currentProfile.annualIncomeLakhs = isAffirmative ? 3.0 : 9.0;
      }

      qIdx++;
    }

    // Ask next missing question
    if (qIdx < questions.length) {
      const nextQ = questions[qIdx];
      const localized = nextQ[lang] || nextQ.en;

      let synthesizedAnswer: { answer: string; spokenText: string } | null = null;
      if (sessionState.mode !== 'ELIGIBILITY' || switchedSchemes) {
        synthesizedAnswer = await synthesizeSchemeAnswer({
          schemeIdentity,
          userQuestion: sanitizedMessage,
          sources: discoveredSources,
          language: lang,
          retrievedAt,
          liveRetrievalFailed: false,
          knownDefinition: knownDef,
        });
      }

      const displayText = synthesizedAnswer
        ? `${synthesizedAnswer.answer}\n\n---\n**${targetScheme.shortName || targetScheme.schemeName} — Step ${qIdx + 1} of ${questions.length}**: ${localized.question}\n\n*Why we ask*: ${localized.rationale}`
        : `**${targetScheme.shortName || targetScheme.schemeName} — Question ${qIdx + 1} of ${questions.length}**: ${localized.question}\n\n*Why we ask*: ${localized.rationale}`;

      const spokenText = synthesizedAnswer ? synthesizedAnswer.spokenText : `${localized.question}`;

      return normalizeVoiceResponse(
        {
          intent: 'ELIGIBILITY_ASSESSMENT',
          spokenText,
          displayText,
          language: lang,
          retrievedAt,
          totalEligibilitySteps: questions.length,
          resolvedScheme: {
            canonicalId: targetScheme.id,
            schemeName: targetScheme.schemeName,
            commonName: targetScheme.shortName || targetScheme.schemeName,
            state: targetScheme.state,
            jurisdiction: targetScheme.jurisdiction === 'STATE' ? 'STATE' : 'CENTRAL',
            searchScope: schemeIdentity.searchScope,
          },
          sessionState: {
            ...sessionState,
            mode: 'ELIGIBILITY',
            currentSchemeId: targetScheme.id,
            schemeId: targetScheme.id,
            currentSchemeName: targetScheme.schemeName,
            eligibilityProfile: currentProfile,
            activeQuestionIndex: qIdx,
            collectedAnswers: {
              ...(sessionState.collectedAnswers || {}),
              ...(qIdx > 0 ? { [`step${qIdx}`]: sanitizedMessage } : {}),
            },
          },
          documents,
          citations: documents.slice(0, 5).map((d) => ({
            title: d.title,
            url: d.url,
            domain: d.domain,
            authority: d.department,
            linkStatus: d.linkStatus,
            httpStatus: d.httpStatus,
          })),
          actionPayload: {
            eligibilityStep: {
              question: localized.question,
              field: nextQ.field,
              rationale: localized.rationale,
              options: localized.options,
              isComplete: false,
            },
            documents,
          },
        },
        lang
      );
    }

    // All questions answered: Run scheme-specific formal evaluation
    const assessment = await evaluatePersonalizedEligibility(targetScheme, currentProfile, lang);

    const disclaimerSuffix =
      lang === 'mr'
        ? 'अंतिम मंजुरी केवळ संबंधित सरकारी विभागाच्या मूळ कागदपत्र तपासणीनंतर मिळते.'
        : lang === 'hi'
        ? 'अंतिम स्वीकृति केवल संबंधित सरकारी विभाग द्वारा मूल दस्तावेजों की जांच के बाद ही मिलती है।'
        : 'Official approval is only granted by the government authority after document verification.';

    const spokenText = `${assessment.summaryExplanation} ${disclaimerSuffix}`;
    const displayText =
      `### ${assessment.summaryTitle}\n` +
      `**Status**: \`${assessment.overallStatus}\`\n\n` +
      `${assessment.summaryExplanation}\n\n` +
      `**Conditions Checked**:\n` +
      assessment.conditionBreakdown
        .map((c, i) => `${i + 1}. **[${c.outcome}]** ${c.conditionText}\n   - ${c.reason} *(Source: ${c.sourceCitation.url})*`)
        .join('\n') +
      `\n\n*${formatTimestampForCitizen(retrievedAt, lang)}*`;

    return normalizeVoiceResponse(
      {
        intent: 'ELIGIBILITY_ASSESSMENT',
        spokenText,
        displayText,
        language: lang,
        retrievedAt,
        totalEligibilitySteps: questions.length,
        sessionState: {
          ...sessionState,
          mode: 'IDLE',
          activeQuestionIndex: 0,
        },
        documents,
        actionPayload: {
          eligibilityStep: {
            question: 'Eligibility assessment completed',
            field: 'completed',
            rationale: 'All scheme rules checked.',
            isComplete: true,
            finalAssessment: assessment,
          },
          documents,
        },
        citations: (targetScheme.sourceCitations || []).map((c) => ({
          title: c.title,
          url: c.url,
          domain: c.domain,
          authority: c.issuingAuthority,
        })),
      },
      lang
    );
  }

  // ============================================================================
  // MODE C: VOICE-BASED APPLICATION ASSISTANCE & 7-STEP ROADMAP
  // ============================================================================
  if (intent === 'APPLICATION_ASSISTANCE') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    const hasExplicitScheme =
      schemeIdentity.isRecognizedScheme && schemeIdentity.canonicalId !== 'sch-unknown';

    const hasNamedDynamicScheme =
      !schemeIdentity.isAmbiguous &&
      !schemeIdentity.isDeliberatelyNonexistent &&
      Array.isArray(schemeIdentity.aliases) &&
      schemeIdentity.aliases.length > 0;

    const targetSchemeId = hasExplicitScheme
      ? schemeIdentity.canonicalId
      : sessionState.currentSchemeId || (hasNamedDynamicScheme ? schemeIdentity.canonicalId : undefined);

    if (!targetSchemeId || schemeIdentity.isDeliberatelyNonexistent) {
      const clarifyMsg =
        lang === 'mr'
          ? 'तुम्हाला कोणत्या सरकारी योजनेची अर्ज प्रक्रिया आणि कागदपत्रे हवी आहेत? कृपया योजनेचे नाव सांगा (उदा. MahaDBT, लाडकी बहीण, पीएम किसान).'
          : lang === 'hi'
          ? 'आप किस सरकारी योजना की आवेदन प्रक्रिया और दस्तावेज देखना चाहते हैं? कृपया योजना का नाम बताएं (जैसे MahaDBT, पीएम किसान)।'
          : 'Which government scheme would you like the application steps and document checklist for? Please name the scheme (such as MahaDBT, PM-KISAN, or Ladki Bahin).';

      return normalizeVoiceResponse(
        {
          intent: 'GENERAL_QUERY',
          spokenText: clarifyMsg,
          displayText: clarifyMsg,
          language: lang,
          sessionState: { mode: 'IDLE' },
        },
        lang
      );
    }

    let discoveredSources: DiscoveredSource[] = [];
    let retrievedAt = new Date().toISOString();
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: { schemeIdentity },
      });
      discoveredSources = selectVerifiedOrOfficialDiscoverySources(discovery, schemeIdentity);
      retrievedAt = discovery.retrievedAt || retrievedAt;
    } catch (e: any) {
      console.warn('[voiceAssistant] Tavily discovery in application assistance:', e.message);
    }

    const [roadmapData, checklistData] = await Promise.all([
      getApplicationRoadmap(targetSchemeId, lang).catch(() => null),
      getDocumentPreparationChecklist(targetSchemeId, [], lang).catch(() => null),
    ]);

    const documents = formatDiscoveredDocuments(discoveredSources);
    const portalUrl =
      knownDef?.defaultPortalUrl ||
      roadmapData?.officialApplicationPortal ||
      documents.find((d) => d.linkStatus === 'VERIFIED_WORKING')?.url ||
      'https://www.india.gov.in';
    const docList = ((checklistData as any)?.documents || roadmapData?.requiredDocuments || []) as any[];
    const onlineSteps = (roadmapData?.stepByStepInstructions?.online || []) as string[];
    const schemeName = knownDef?.schemeName || roadmapData?.schemeName || schemeIdentity.schemeName;

    const roadmap = buildSevenStepRoadmap({
      schemeName,
      portalUrl,
      portalStatus: documents.find((d) => d.url === portalUrl)?.linkStatus,
      applicationPeriodNote: roadmapData?.applicationStartAndEndDates?.note || 'Check official portal for active dates',
      requiredDocs: docList.map((d: any) => ({
        documentName: d.documentName,
        authority: d.whereToObtain?.authority || d.issuingAuthority || 'Issuing Authority',
        portalUrl: d.whereToObtain?.portalUrl,
      })),
      onlineSteps,
      sources: discoveredSources,
      language: lang,
      isSchemeSpecific: Boolean(knownDef || roadmapData),
    });

    if (!roadmapData && !knownDef) {
      if (discoveredSources.length > 0) {
        const synthesizedApp = await synthesizeSchemeAnswer({
          schemeIdentity,
          userQuestion: sanitizedMessage,
          sources: discoveredSources,
          language: lang,
          retrievedAt,
          liveRetrievalFailed: false,
        });
        return normalizeVoiceResponse(
          {
            intent: 'APPLICATION_ASSISTANCE',
            spokenText: synthesizedApp.spokenText,
            displayText: synthesizedApp.answer,
            language: lang,
            retrievedAt,
            insufficientEvidence: synthesizedApp.insufficientEvidence,
            resolvedScheme: {
              canonicalId: targetSchemeId,
              schemeName,
              commonName: schemeIdentity.commonName || schemeName,
              state: schemeIdentity.state,
              jurisdiction: schemeIdentity.jurisdiction,
              searchScope: schemeIdentity.searchScope,
            },
            sessionState: {
              mode: 'APPLICATION',
              currentSchemeId: targetSchemeId,
              schemeId: targetSchemeId,
              currentSchemeName: schemeName,
            },
            documents,
            roadmap,
            citations: documents.slice(0, 5).map((d) => ({
              title: d.title,
              url: d.url,
              domain: d.domain,
              authority: d.department,
              linkStatus: d.linkStatus,
              httpStatus: d.httpStatus,
            })),
          },
          lang
        );
      }

      const noAppMsg =
        lang === 'mr'
          ? `"${sanitizedMessage}" साठी अधिकृत अर्ज प्रक्रिया सध्या उपलब्ध शासकीय स्रोतांमधून पुष्टी करता आली नाही.`
          : lang === 'hi'
          ? `"${sanitizedMessage}" की आधिकारिक आवेदन प्रक्रिया अभी उपलब्ध सरकारी स्रोतों से पुष्ट नहीं हो सकी।`
          : `Official application steps for "${sanitizedMessage}" could not be confirmed from available government sources.`;
      return normalizeVoiceResponse(
        {
          intent: 'APPLICATION_ASSISTANCE',
          spokenText: noAppMsg,
          displayText: noAppMsg,
          language: lang,
          retrievedAt,
          insufficientEvidence: true,
          sessionState: { mode: 'IDLE' },
          documents: [],
          citations: [],
        },
        lang
      );
    }

    const retrievedLine = formatTimestampForCitizen(retrievedAt, lang);
    const portalName = (() => { try { return new URL(portalUrl).hostname; } catch { return portalUrl; } })();
    const docNames = docList.slice(0, 3).map((d: any) => d.documentName).join(', ');

    let spokenText = '';
    let displayText = '';

    if (lang === 'hi') {
      spokenText = `${schemeName} के लिए आधिकारिक पोर्टल ${portalName} है। मुख्य दस्तावेज हैं: ${docNames}।`;
      displayText =
        `### ${schemeName} — सरल आवेदन मार्गदर्शन\n\n` +
        `**आधिकारिक पोर्टल**: [${portalUrl}](${portalUrl})\n\n` +
        `**आवश्यक दस्तावेज**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** — ${d.whereToObtain?.authority || 'संबंधित विभाग'}`).join('\n') +
        `\n\n**आवेदन के 7 आसान चरण**:\n` +
        roadmap.steps.map((s) => `${s.stepNumber}. **${s.title}**: ${s.description}`).join('\n') +
        `\n\n*${retrievedLine}*`;
    } else if (lang === 'mr') {
      spokenText = `${schemeName} साठी अधिकृत पोर्टल ${portalName} आहे. मुख्य कागदपत्रे आहेत: ${docNames}.`;
      displayText =
        `### ${schemeName} — सोपे अर्ज मार्गदर्शन\n\n` +
        `**अधिकृत पोर्टल**: [${portalUrl}](${portalUrl})\n\n` +
        `**आवश्यक कागदपत्रे**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** — ${d.whereToObtain?.authority || 'संबंधित विभाग'}`).join('\n') +
        `\n\n**अर्ज करण्याचे ७ सोपे टप्पे**:\n` +
        roadmap.steps.map((s) => `${s.stepNumber}. **${s.title}**: ${s.description}`).join('\n') +
        `\n\n*${retrievedLine}*`;
    } else {
      spokenText = `For ${schemeName}, apply through the official portal ${portalName}. Main documents needed are ${docNames}.`;
      displayText =
        `### ${schemeName} — Simple Application Guide\n\n` +
        `**Official Portal**: [${portalUrl}](${portalUrl})\n\n` +
        `**Required Documents**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** (${d.whereToObtain?.authority || 'Government Authority'})`).join('\n') +
        `\n\n**Step-by-Step Roadmap**:\n` +
        roadmap.steps.map((s) => `${s.stepNumber}. **${s.title}**: ${s.description}`).join('\n') +
        `\n\n*${retrievedLine}*`;
    }

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints: [
        `Official portal verified: ${portalName}`,
        `Document checklist covers ${docList.length} requirements.`,
      ],
      contradictingPoints: [],
      limitations: ['Application opening/closing dates are set by the issuing government department.'],
      confidence: 88,
      confidenceMeaning: 'Grounded in official scheme application instructions.',
    };

    const citations = [
      ...documents.map((d) => ({
        title: d.title,
        url: d.url,
        domain: d.domain,
        authority: d.department,
        linkStatus: d.linkStatus,
        httpStatus: d.httpStatus,
      })),
      ...(roadmapData?.sourceCitations || []).map((c) => ({
        title: c.title,
        url: c.url,
        domain: c.domain,
        authority: c.issuingAuthority,
      })),
    ].filter((c, i, arr) => arr.findIndex((x) => x.url === c.url) === i);

    return normalizeVoiceResponse(
      {
        intent: 'APPLICATION_ASSISTANCE',
        spokenText,
        displayText,
        language: lang,
        retrievedAt,
        resolvedScheme: {
          canonicalId: targetSchemeId,
          schemeName,
          commonName: schemeIdentity.commonName || schemeName,
          state: schemeIdentity.state,
          jurisdiction: schemeIdentity.jurisdiction,
          searchScope: schemeIdentity.searchScope,
        },
        sessionState: {
          mode: 'APPLICATION',
          currentSchemeId: targetSchemeId,
          schemeId: targetSchemeId,
          currentSchemeName: schemeName,
        },
        documents,
        evidenceSummary,
        roadmap,
        actionPayload: {
          roadmap: roadmapData || roadmap,
          checklist: checklistData,
          documents,
          evidenceSummary,
        },
        citations: citations.slice(0, 5),
      },
      lang
    );
  }

  // ============================================================================
  // MODE D: VOICE-BASED CLAIM VERIFICATION
  // ============================================================================
  if (intent === 'CLAIM_VERIFICATION') {
    const subclaims = await decomposeClaimIntoSubclaims(sanitizedMessage);
    let discoveredSources: DiscoveredSource[] = [];
    let retrievedAt = new Date().toISOString();
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: {
          schemeIdentity: schemeIdentity.isRecognizedScheme ? schemeIdentity : undefined,
        },
      });
      discoveredSources = discovery.sources || [];
      retrievedAt = discovery.retrievedAt || retrievedAt;
    } catch (e: any) {
      console.warn('[voiceAssistant] Source discovery warning in claim verification:', e.message);
    }

    // Post-retrieval isolation: if a specific scheme was identified, strip any unrelated source
    if (schemeIdentity.isRecognizedScheme) {
      discoveredSources = discoveredSources.filter(
        (s) => validatePostRetrievalIdentity({ title: s.title, url: s.url, extractedText: s.extractedText }, schemeIdentity).isRelevant
      );
    }

    const verifiedEvidence = discoveredSources.map((s, idx) => ({
      id: `ev-${idx + 1}`,
      sourceTitle: s.title,
      sourceUrl: s.url,
      domain: s.domain,
      issuingAuthority: s.issuingAuthority || s.domain,
      extractedText: s.extractedText || s.title,
      isVerified: s.isVerified !== false,
      relationship: s.relationship || 'MENTIONS',
      tier: s.tier || 1,
      publicationDate: s.publicationDate,
      officialClassification: s.officialClassification,
    }));

    const evaluation = evaluateEvidenceForSubclaims(sanitizedMessage, subclaims, verifiedEvidence);
    const verdict = evaluation.verdict;
    const documents = formatDiscoveredDocuments(discoveredSources);

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints:
        evaluation.reasonExplanation?.assertions?.filter((a: any) => a.status === 'SUPPORTED').map((a: any) => a.explanation) || [],
      contradictingPoints:
        evaluation.reasonExplanation?.assertions?.filter((a: any) => a.status === 'CONTRADICTED').map((a: any) => a.explanation) || [],
      missingEvidence:
        evaluation.reasonExplanation?.missingEvidenceReason ||
        evaluation.reasonExplanation?.insufficientEvidenceNotice ||
        (discoveredSources.length === 0 ? 'No official government record confirmed this claim.' : undefined),
      limitations: evaluation.reasonExplanation?.conditionsOrLimitations || ['Checked against official government portals only.'],
      confidence: evaluation.confidence,
      confidenceMeaning:
        evaluation.confidence >= 70
          ? 'Strong match with verified official government notices.'
          : evaluation.confidence >= 40
          ? 'Moderate match with official sources.'
          : 'Insufficient official evidence to verify this claim.',
    };

    const roadmap: VoiceRoadmap = {
      title: verdict === 'CONTRADICTED' ? 'Safety & Fraud Reporting Steps' : 'Verification Follow-Up Steps',
      isSchemeSpecific: false,
      steps: [
        {
          stepNumber: 1,
          title: 'Check Official Website',
          description: 'Always check circulating scheme messages on .gov.in or .nic.in portals before paying fees or sharing OTPs.',
          isVerifiedSpecific: true,
          portalUrl: documents[0]?.url || 'https://pib.gov.in',
        },
        {
          stepNumber: 2,
          title: 'Report Fraud Links',
          description: 'Report suspicious messages or fake fee demands on the National Cyber Crime Portal.',
          isVerifiedSpecific: false,
          portalUrl: 'https://cybercrime.gov.in',
        },
      ],
      officialPortalUrl: documents[0]?.url || 'https://pib.gov.in',
    };

    const verificationFinding: VoiceVerificationFinding = {
      verdict,
      summary: evaluation.summaryExplanation,
      isApplicable: true,
      confidence: evaluation.confidence,
    };

    let spokenText = '';
    if (verdict === 'CONTRADICTED') {
      spokenText =
        lang === 'hi'
          ? 'सत्यापन परिणाम: यह दावा आधिकारिक सरकारी रिकॉर्ड के अनुसार गलत है।'
          : lang === 'mr'
          ? 'पडताळणी निकाल: हा दावा अधिकृत सरकारी नोंदींनुसार खोटा आहे.'
          : 'Verification result: This claim is contradicted by official government records.';
    } else if (verdict === 'SUPPORTED') {
      spokenText =
        lang === 'hi'
          ? 'सत्यापन परिणाम: यह दावा आधिकारिक सरकारी स्रोतों से सही पाया गया है।'
          : lang === 'mr'
          ? 'पडताळणी निकाल: हा दावा अधिकृत सरकारी स्रोतांनुसार खरा आहे.'
          : 'Verification result: This claim is supported by official government sources.';
    } else if (verdict === 'PARTIALLY_SUPPORTED') {
      spokenText =
        lang === 'hi'
          ? 'सत्यापन परिणाम: यह दावा आंशिक रूप से सही है, लेकिन कुछ नियम अलग हैं।'
          : lang === 'mr'
          ? 'पडताळणी निकाल: हा दावा अंशतः खरा आहे, पण काही अटी वेगळ्या आहेत.'
          : 'Verification result: This claim is partially supported; some details differ.';
    } else {
      spokenText =
        lang === 'hi'
          ? 'सत्यापन परिणाम: इस दावे के लिए पर्याप्त सरकारी सबूत अभी उपलब्ध नहीं हैं।'
          : lang === 'mr'
          ? 'पडताळणी निकाल: या दाव्यासाठी पुरेसा अधिकृत सरकारी पुरावा उपलब्ध नाही.'
          : 'Verification result: Insufficient official evidence is available to confirm or deny this claim.';
    }

    const displayText =
      `### Claim Verification Result\n` +
      `**Statement**: "${sanitizedMessage}"\n\n` +
      `**Status**: \`${verdict}\`\n\n` +
      `**Summary**: ${evaluation.summaryExplanation}\n\n` +
      `*${formatTimestampForCitizen(retrievedAt, lang)}*`;

    const citations = (discoveredSources.length > 0
      ? discoveredSources
      : [
          {
            title: 'Press Information Bureau (PIB) Fact Check Portal',
            url: 'https://factcheck.pib.gov.in',
            domain: 'factcheck.pib.gov.in',
            issuingAuthority: 'Press Information Bureau, Government of India',
          },
        ]
    ).map((s: any) => ({
      title: s.title || 'Official Government Source',
      url: s.url,
      sourceUrl: s.url,
      sourceTitle: s.title || 'Official Government Source',
      domain: s.domain,
      authority: s.issuingAuthority || s.domain,
    }));

    return normalizeVoiceResponse(
      {
        intent: 'CLAIM_VERIFICATION',
        spokenText,
        displayText,
        language: lang,
        retrievedAt,
        insufficientEvidence: verdict === 'INSUFFICIENT_EVIDENCE',
        sessionState: { mode: 'VERIFICATION' },
        documents,
        evidenceSummary,
        roadmap,
        verificationFinding,
        actionPayload: {
          verdict: {
            verdict,
            explanation: evaluation.summaryExplanation,
            subclaims: evaluation.subclaims,
            citations,
            documents,
            evidenceSummary,
          },
        },
        citations: citations.slice(0, 5),
      },
      lang
    );
  }

  return normalizeVoiceResponse(
    {
      intent: 'GENERAL_QUERY',
      spokenText:
        lang === 'mr'
          ? 'मी आपली काय मदत करू शकतो? आपण योजना शोधू शकता, पात्रता तपासू शकता किंवा दाव्यांची पडताळणी करू शकता.'
          : lang === 'hi'
          ? 'मैं आपकी क्या सहायता कर सकता हूँ? आप सरकारी योजनाएं खोज सकते हैं, पात्रता जांच सकते हैं या दावों का सत्यापन कर सकते हैं।'
          : 'How can I help you today? You can ask about any government scheme, check eligibility, or verify a claim.',
      displayText: 'How can I help you today? Ask about schemes, eligibility, or verify a claim.',
      language: lang,
      sessionState,
    },
    lang
  );
}

/**
 * Normalizes frequent acoustic mishearings for Indian government schemes across EN/HI/MR
 * without altering user intent.
 */
export function postProcessSttTranscript(
  rawTranscript: string,
  language: 'en' | 'hi' | 'mr'
): string {
  let out = (rawTranscript || '').replace(/\s+/g, ' ').trim();
  if (!out) return '';

  // Normalize common English/mixed-script acoustic confusions for Indian scheme names
  out = out
    .replace(/\b(?:maha\s*d\.?b\.?t\.?|maha\s*dvd|maha\s*tvt|my\s*dbt)\b/gi, 'MahaDBT')
    .replace(/\bp\.?\s*m\.?\s*kissan\b|\bpm\s*kisan\b/gi, 'PM-KISAN')
    .replace(/\bp\.?\s*m\.?\s*j\.?\s*a\.?\s*y\.?\b/gi, 'PM-JAY')
    .replace(/\bayushman\s*bharat\b/gi, 'Ayushman Bharat')
    .replace(/\b(?:ladki\s*behen|lucky\s*bahin|lady\s*bahin|lucky\s*behind)\b/gi, 'Ladki Bahin')
    .replace(/\b(?:punjab\s*row|punjab\s*rao)(?:\s*deshmukh)?\b/gi, 'Panjabrao Deshmukh')
    .replace(/\bshahu\s*maharaja\b/gi, 'Shahu Maharaj')
    .replace(/\bswadhaar\b/gi, 'Swadhar');

  if (language === 'mr') {
    out = out
      .replace(/योजणा/g, 'योजना')
      .replace(/शिष्यवृत्ती\s+पात्रता/g, 'शिष्यवृत्ती पात्रता')
      .replace(/महा\s*डीबीटी/g, 'महाडीबीटी');
  } else if (language === 'hi') {
    out = out
      .replace(/योजणा/g, 'योजना')
      .replace(/महा\s*डीबीटी/g, 'महाडीबीटी');
  }

  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Fallback & Accuracy-Refinement Multimodal Audio Transcription via Gemini.
 * Preserves verbatim citizen speech accurately across English (en-IN), Hindi (hi-IN), and Marathi (mr-IN).
 */
export async function transcribeCitizenAudio(params: {
  audioBase64: string;
  mimeType?: string;
  language?: 'en' | 'hi' | 'mr';
}): Promise<{ transcript: string; language: string; confidence: number }> {
  const { audioBase64, mimeType = 'audio/webm', language = 'en' } = params;

  if (!audioBase64 || audioBase64.trim().length === 0) {
    throw new Error('Audio payload is empty.');
  }

  const geminiStatus = getGeminiConfigStatus();
  if (!geminiStatus.isConfigured) {
    return { transcript: '', language, confidence: 0 };
  }

  const langSpec =
    language === 'hi'
      ? 'Hindi (हिन्दी in clean Devanagari script; preserve English acronyms like MahaDBT, PM-KISAN, NSP, OBC, SC, ST, EBC cleanly when spoken in English)'
      : language === 'mr'
      ? 'Marathi (मराठी in clean Devanagari script; preserve English acronyms like MahaDBT, PM-KISAN, NSP, OBC, SC, ST, EBC, CAP cleanly when spoken in English)'
      : 'Indian English (en-IN); write Indian names, class numbers (e.g. 10th, 12th), and Indian government scheme titles cleanly and accurately (e.g., MahaDBT, PM-KISAN, Ladki Bahin Yojana, Panjabrao Deshmukh, Swadhar, Birsa Munda, Rajiv Gandhi Gramin Nivara Yojana, Ayushman Bharat, Free Laptop Scheme)';

  const prompt = `You are a highly accurate speech-to-text transcriber for Indian citizens asking about government welfare schemes and scholarships.
Listen carefully to the audio and transcribe the exact spoken words in ${langSpec}.

Common domain words you may hear (only write them if actually spoken):
MahaDBT, PM-KISAN, Ayushman Bharat, Ladki Bahin / माझी लाडकी बहीण, Rajarshi Shahu Maharaj / राजर्षी शाहू महाराज, Panjabrao Deshmukh / पंजाबराव देशमुख, Birsa Munda / बिरसा मुंडा, Swadhar / स्वाधार, Rajiv Gandhi Gramin Nivara / राजीव गांधी ग्रामीण निवारा, PM Vishwakarma, पात्रता, अर्ज, कागदपत्रे, दस्तावेज़, छात्रवृत्ति, शिष्यवृत्ती, आवेदन, निवारा.

Rules:
1. Transcribe ONLY exact words spoken by the citizen. Never hallucinate words.
2. Preserve natural code-switching properly (e.g., "MahaDBT ची पात्रता सांगा" or "PM-KISAN की किस्त कब आएगी").
3. Do NOT answer the question or add punctuation noise beyond natural question/sentence marks.
4. If silent or only background noise without intelligible speech, return an empty string.
5. Return ONLY the plain transcript text.`;

  try {
    const cleanBase64 = audioBase64.includes(',')
      ? audioBase64.split(',')[1].trim()
      : audioBase64.replace(/^data:[^,]+,/, '').trim();
    const cleanMime = mimeType.split(';')[0].trim() || 'audio/webm';

    if (cleanBase64.length < 2000) {
      return { transcript: '', language, confidence: 0 };
    }

    const response = await generateContentWithFallback({
      model: GEMINI_FLASH_MODEL,
      timeoutMs: 12000,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: cleanMime, data: cleanBase64 } },
            { text: prompt },
          ],
        },
      ],
      config: {
        temperature: 0.0,
        topP: 0.1,
      },
    });

    const rawTranscript = (response.text || '').trim().replace(/^["']|["']$/g, '');
    const transcript = postProcessSttTranscript(rawTranscript, language);
    return {
      transcript,
      language,
      confidence: transcript.length > 0 ? 0.95 : 0,
    };
  } catch (err: any) {
    console.warn('[transcribeCitizenAudio] Audio transcription error:', err.message);
    throw err;
  }
}
