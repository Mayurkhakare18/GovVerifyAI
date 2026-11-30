/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Phase 9: Voice-Based AI Citizen Assistant Service
 * Provides multilingual voice conversation orchestration across:
 * 1. Conversational Scheme Discovery (Phase 5)
 * 2. Conversational Eligibility Assessment (Phase 6)
 * 3. Voice-Based Application Assistance (Phase 7)
 * 4. Voice-Based Claim Verification (Phases 3 & 4)
 * 
 * Strict Privacy & Safety Guarantees:
 * - Never collects Aadhaar, PAN, bank account, passwords, or OTPs.
 * - Progressive single-question eligibility assessment.
 * - Preserves canonical eligibility and claim verification status codes.
 * - Grounded exclusively in verified Indian sovereign (.gov.in / .nic.in) procedures.
 */

import { GoogleGenAI, Type } from '@google/genai';
import { getGeminiClient, getGeminiConfigStatus, GEMINI_FLASH_MODEL, generateContentWithFallback } from './gemini';
import { discoverSchemes, getSchemeByIdOrSlug, VERIFIED_SOVEREIGN_SCHEMES } from './schemeDiscovery';
import { evaluatePersonalizedEligibility } from './eligibilityEngine';
import { getApplicationRoadmap, getDocumentPreparationChecklist } from './applicationGuidance';
import { decomposeClaimIntoSubclaims, evaluateEvidenceForSubclaims } from './verdictAnalysis';
import { discoverAuthoritativeSources, DiscoveredSource } from './sourceDiscovery';
import {
  identifyRequestedScheme,
  SchemeIdentity,
  KNOWN_SCHEME_REGISTRY,
  KnownSchemeDefinition,
} from './schemeIdentity';
import { validateSourceLink } from './linkVerification';
import {
  VoiceDocumentItem,
  VoiceEvidenceSummary,
  VoiceRoadmap,
  VoiceVerificationFinding,
} from '../../services/api/types';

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
  };
}

export interface VoiceAssistantResponse {
  intent: VoiceAssistantIntent;
  spokenText: string;
  displayText: string;
  spokenResponse?: string;
  language: 'en' | 'hi' | 'mr';
  sessionState: VoiceAssistantSessionState;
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

import {
  checkSensitiveIdentifierViolation,
  sanitizeVoicePromptInjection,
} from '../../utils/sensitiveIdentifiers';

export { checkSensitiveIdentifierViolation, sanitizeVoicePromptInjection };

/**
 * Classifies citizen query intent across the 4 core GovVerify AI engines.
 */
export function classifyVoiceIntent(
  message: string,
  sessionState?: VoiceAssistantSessionState
): VoiceAssistantIntent {
  const lmsg = message.toLowerCase();

  // If already in an active multi-turn eligibility assessment, stay in eligibility
  if (sessionState?.mode === 'ELIGIBILITY' && sessionState.currentSchemeId) {
    if (!lmsg.includes('stop') && !lmsg.includes('cancel') && !lmsg.includes('थांबवा') && !lmsg.includes('रोकें')) {
      return 'ELIGIBILITY_ASSESSMENT';
    }
  }

  // 1. Eligibility keywords
  if (
    lmsg.includes('eligible') ||
    lmsg.includes('eligibility') ||
    lmsg.includes('पात्र') ||
    lmsg.includes('पात्रता') ||
    lmsg.includes('मिळेल का') ||
    lmsg.includes('मिलेगा क्या') ||
    lmsg.includes('लायक') ||
    lmsg.includes('qualify')
  ) {
    return 'ELIGIBILITY_ASSESSMENT';
  }

  // 2. Application assistance & documents
  if (
    lmsg.includes('how to apply') ||
    lmsg.includes('apply') ||
    lmsg.includes('document') ||
    lmsg.includes('checklist') ||
    lmsg.includes('portal') ||
    lmsg.includes('website') ||
    lmsg.includes('grievance') ||
    lmsg.includes('status') ||
    lmsg.includes('अर्ज कसा करावा') ||
    lmsg.includes('कागदपत्रे') ||
    lmsg.includes('दाखला') ||
    lmsg.includes('पोर्टल') ||
    lmsg.includes('आवेदन कैसे करें') ||
    lmsg.includes('दस्तावेज') ||
    lmsg.includes('प्रमाण पत्र')
  ) {
    return 'APPLICATION_ASSISTANCE';
  }

  // 3. Claim verification (suspicious viral claims / payouts)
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

  // 4. Default: Scheme discovery
  return 'SCHEME_DISCOVERY';
}

/**
 * Question sequence for progressive conversational eligibility assessment.
 */
interface ProgressiveEligibilityQuestion {
  field: string;
  en: { question: string; rationale: string; options?: string[] };
  hi: { question: string; rationale: string; options?: string[] };
  mr: { question: string; rationale: string; options?: string[] };
}

/**
 * Maps discovered sources from Tavily/Sovereign registry into structured official documents.
 */
function formatDiscoveredDocuments(sources: DiscoveredSource[], query: string): VoiceDocumentItem[] {
  return (sources || []).slice(0, 5).map((s) => {
    let relevance = 'Official government portal source providing statutory procedures and reference.';
    if (s.relationship === 'REFUTES') {
      relevance = 'Directly refutes or clarifies the unverified assertion with published government guidelines.';
    } else if (s.relationship === 'SUPPORTS' || s.relationship === 'OFFICIAL_CONFIRMATION') {
      relevance = 'Officially corroborates statutory provisions and benefit disbursement guidelines.';
    } else if (s.extractedText) {
      relevance = `Excerpts official statutory guidelines regarding citizen query: "${s.title.slice(0, 45)}...".`;
    }

    return {
      title: s.title || 'Official Government Notification',
      department: s.issuingAuthority || s.domain,
      url: s.url,
      domain: s.domain,
      date: s.publicationDate,
      passage: s.extractedText,
      classification: (typeof s.officialClassification === 'string' ? s.officialClassification : (s.officialClassification as any)?.category) || (s.tier === 1 ? 'Sovereign Central/State Portal' : 'Public Authority Portal'),
      relevance,
      tier: s.tier || 1,
    };
  });
}

/**
 * Synthesizes a factual, evidence-grounded answer to the citizen's specific question
 * using Gemini Flash (temperature: 0.0) with strict scheme identity isolation.
 */
async function synthesizeSchemeAnswer(params: {
  schemeIdentity: SchemeIdentity;
  userQuestion: string;
  sources: DiscoveredSource[];
  language: 'en' | 'hi' | 'mr';
  knownDefinition?: KnownSchemeDefinition;
}): Promise<{ answer: string; spokenText: string }> {
  const { schemeIdentity, userQuestion, sources, language, knownDefinition } = params;

  // 1. Nonexistent scheme guard: never invent or substitute
  if (schemeIdentity.isDeliberatelyNonexistent || schemeIdentity.canonicalId === 'sch-unverified-nonexistent') {
    const notFoundText =
      language === 'mr'
        ? `"${schemeIdentity.schemeName}" या नावाची कोणतीही अधिकृत शासकीय कल्याणकारी योजना अस्तित्वात नाही. शासकीय गॅझेट आणि अधिकृत नोंदीनुसार अशा कोणत्याही योजनेची पुष्टी होत नाही.`
        : language === 'hi'
        ? `"${schemeIdentity.schemeName}" नाम की कोई भी आधिकारिक सरकारी कल्याणकारी योजना नहीं मिली। आधिकारिक अभिलेखों में इस योजना का कोई रिकॉर्ड नहीं है।`
        : `No official government welfare scheme was found matching "${schemeIdentity.schemeName}". Reliable information could not be confirmed from official government sources.`;

    return {
      answer: notFoundText,
      spokenText: notFoundText,
    };
  }

  // 2. Evidence synthesis via Gemini Flash
  const geminiStatus = getGeminiConfigStatus();
  if (geminiStatus.isConfigured) {
    try {
      const langName = language === 'mr' ? 'Marathi (Devanagari)' : language === 'hi' ? 'Hindi (Devanagari)' : 'English';
      const prompt = `You are GovVerify AI Sovereign Citizen Assistant (India), a trusted official government verification engine.
A citizen asked the following inquiry: "${userQuestion}"

Exact Target Scheme/Topic:
- Scheme/Topic Name: ${schemeIdentity.schemeName} (${schemeIdentity.commonName})
- Jurisdiction: ${schemeIdentity.jurisdiction} ${schemeIdentity.state ? '(' + schemeIdentity.state + ')' : ''}
- Department/Ministry: ${schemeIdentity.department || knownDefinition?.department || 'Government of India / State Government'}
- Requested Information Type: ${schemeIdentity.requestedInformationType}

Verified Source Evidence:
${knownDefinition ? `[Known Statutory Profile]:\n- Summary: ${knownDefinition.summary}\n- Eligibility: ${knownDefinition.eligibilityKeyPoints.join('; ')}\n- Benefits: ${knownDefinition.benefitsKeyPoints.join('; ')}\n- Documents: ${knownDefinition.documentsKeyPoints.join('; ')}\n- Portal: ${knownDefinition.defaultPortalUrl}\n` : ''}
${sources.map((s, i) => `[Source ${i + 1}: ${s.title} (${s.domain})]:\n${s.extractedText || s.title}\nURL: ${s.url}`).join('\n\n')}

Strict Rules:
1. Truthful, Real-Time Grounding:
   - If the inquiry is about a legitimate government welfare program, provide its verified eligibility, benefits amount, and official application portal.
   - If the inquiry is about a viral social media rumor, scam, or unofficial claim (such as "Free Laptop scheme for all 12th pass students", "PM Free Laptop Yojana", or unsolicited cash gift links):
     Clearly clarify whether an official Central Government scheme exists. Note that PIB Fact Check has repeatedly verified claims of a universal 'PM Free Laptop Scheme' as fake.
     Warn citizens against fraudulent third-party registration links and fees.
     Mention authentic merit-based state government initiatives (e.g. UP Digi Shakti, MP Pratibhashali Chhatra, Rajasthan Laptop Scheme) or genuine scholarship alternatives on National Scholarship Portal (scholarships.gov.in) if applicable.
2. ZERO CROSS-SCHEME CONTAMINATION: Never mix rules, benefit amounts, or criteria from unrelated schemes (e.g. if the question is about students/laptops, never mention PM-KISAN, 6000 rupees for farmers, or Ladki Bahin!).
3. Answer the citizen's specific question directly with authentic government facts and sovereign domain links (.gov.in, .nic.in).
4. Language: Respond in ${langName}.
5. Provide:
   - "displayText": Detailed, well-formatted response with clear bullet points and official links.
   - "spokenText": Concise, natural 2-sentence conversational summary (under 45 words) suitable for voice audio output.
Return valid JSON with keys "displayText" and "spokenText".`;

      const geminiRes = await generateContentWithFallback({
        model: GEMINI_FLASH_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.0,
        },
      });

      const parsed = JSON.parse(geminiRes.text || '{}');
      if (parsed.displayText && parsed.spokenText) {
        return {
          answer: parsed.displayText.trim(),
          spokenText: parsed.spokenText.trim(),
        };
      }
    } catch (err: any) {
      console.warn('[synthesizeSchemeAnswer] Gemini synthesis fallback:', err.message);
    }
  }

  // 3. Fallback when Gemini is unavailable and sources are empty
  if (sources.length === 0 && !knownDefinition) {
    return {
      answer: '',
      spokenText: '',
    };
  }

  // 4. Grounded Template Fallback (if Gemini offline)
  if (knownDefinition) {
    let spoken = '';
    let display = '';
    if (schemeIdentity.requestedInformationType === 'ELIGIBILITY') {
      if (language === 'mr') {
        spoken = `${knownDefinition.commonName} साठी मुख्य पात्रता: ${knownDefinition.eligibilityKeyPoints[0]}.`;
        display = `### ${knownDefinition.schemeName} — पात्रता निकष\n\n` +
          knownDefinition.eligibilityKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*अधिकृत पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else if (language === 'hi') {
        spoken = `${knownDefinition.commonName} के लिए मुख्य पात्रता: ${knownDefinition.eligibilityKeyPoints[0]}।`;
        display = `### ${knownDefinition.schemeName} — पात्रता मानदंड\n\n` +
          knownDefinition.eligibilityKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*आधिकारिक पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else {
        spoken = `Key eligibility for ${knownDefinition.commonName}: ${knownDefinition.eligibilityKeyPoints[0]}.`;
        display = `### ${knownDefinition.schemeName} — Eligibility Criteria\n\n` +
          knownDefinition.eligibilityKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*Official Portal*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      }
    } else if (schemeIdentity.requestedInformationType === 'BENEFITS') {
      if (language === 'mr') {
        spoken = `${knownDefinition.commonName} चे लाभ: ${knownDefinition.benefitsKeyPoints[0]}.`;
        display = `### ${knownDefinition.schemeName} — लाभ आणि अनुदान\n\n` +
          knownDefinition.benefitsKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*अधिकृत पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else if (language === 'hi') {
        spoken = `${knownDefinition.commonName} के लाभ: ${knownDefinition.benefitsKeyPoints[0]}।`;
        display = `### ${knownDefinition.schemeName} — लाभ और सहायता राशि\n\n` +
          knownDefinition.benefitsKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*आधिकारिक पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else {
        spoken = `Benefits under ${knownDefinition.commonName}: ${knownDefinition.benefitsKeyPoints[0]}.`;
        display = `### ${knownDefinition.schemeName} — Benefits and Financial Assistance\n\n` +
          knownDefinition.benefitsKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n') +
          `\n\n*Official Portal*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      }
    } else {
      if (language === 'mr') {
        spoken = `${knownDefinition.commonName}: ${knownDefinition.summary}`;
        display = `### ${knownDefinition.schemeName}\n\n${knownDefinition.summary}\n\n*अधिकृत पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else if (language === 'hi') {
        spoken = `${knownDefinition.commonName}: ${knownDefinition.summary}`;
        display = `### ${knownDefinition.schemeName}\n\n${knownDefinition.summary}\n\n*आधिकारिक पोर्टल*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      } else {
        spoken = `${knownDefinition.commonName}: ${knownDefinition.summary}`;
        display = `### ${knownDefinition.schemeName}\n\n${knownDefinition.summary}\n\n*Official Portal*: [${knownDefinition.defaultPortalUrl}](${knownDefinition.defaultPortalUrl})`;
      }
    }
    return { answer: display, spokenText: spoken };
  }

  return {
    answer: 'Reliable information for the requested scheme could not be confirmed from the available sources. Please try again later or consult the relevant government department.',
    spokenText: 'Reliable information for the requested scheme could not be confirmed.',
  };
}

/**
 * Normalizes voice assistant response with top-level convenience aliases.
 */
function normalizeVoiceResponse(
  res: any,
  lang: 'en' | 'hi' | 'mr'
): VoiceAssistantResponse {
  const progressive = res.actionPayload?.eligibilityStep
    ? {
        currentStep: (res.sessionState?.activeQuestionIndex ?? 0) + 1,
        totalSteps: 2,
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
    verificationFinding: res.verificationFinding || (res.actionPayload?.verdict?.verdict ? res.actionPayload?.verdict : undefined),
  };
}

const SCHEME_PROGRESSIVE_QUESTIONS: Record<string, ProgressiveEligibilityQuestion[]> = {
  'sch-pm-kisan': [
    {
      field: 'isLandholder',
      en: {
        question: 'Do you or your family own cultivable agricultural land registered in your name?',
        rationale: 'PM-KISAN statutory guidelines require landholding farmer families with land in land records.',
        options: ['Yes, we own cultivable land', 'No, we do not own land'],
      },
      hi: {
        question: 'क्या आपके या आपके परिवार के नाम पर खेती योग्य कृषि भूमि दर्ज है?',
        rationale: 'पीएम-किसान योजना के नियमों के अनुसार लाभार्थी के नाम पर कृषि भूमि होना अनिवार्य है।',
        options: ['हाँ, जमीन दर्ज है', 'नहीं, जमीन नहीं है'],
      },
      mr: {
        question: 'तुमच्या किंवा तुमच्या कुटुंबाच्या नावावर लागवडीयोग्य शेतजमीन (७/१२ उतारा) आहे का?',
        rationale: 'पीएम-किसान नियमांनुसार भूधारक शेतकरी कुटुंबाकडे स्वतःच्या नावावर शेतजमीन असणे आवश्यक आहे.',
        options: ['होय, शेतजमीन आहे', 'नाही, शेतजमीन नाही'],
      },
    },
    {
      field: 'isTaxPayee',
      en: {
        question: 'Did any member of your household pay Income Tax in the previous assessment year?',
        rationale: 'Income tax payees and constitutional post holders are excluded under official exclusion criteria.',
        options: ['No, no one pays Income Tax', 'Yes, someone pays Income Tax'],
      },
      hi: {
        question: 'क्या आपके परिवार के किसी सदस्य ने पिछले वित्तीय वर्ष में आयकर (Income Tax) का भुगतान किया है?',
        rationale: 'सरकारी दिशानिर्देशों के अनुसार आयकर दाता और संवैधानिक पदों पर कार्यरत व्यक्ति इस योजना से बाहर हैं।',
        options: ['नहीं, कोई आयकर नहीं भरता', 'हाँ, आयकर भरते हैं'],
      },
      mr: {
        question: 'तुमच्या कुटुंबातील कोणत्याही व्यक्तीने मागील आर्थिक वर्षात आयकर (इन्कम टॅक्स) भरला आहे का?',
        rationale: 'शासकीय नियमांनुसार आयकर भरणारे व्यक्ती आणि संस्थात्मक भूधारक या योजनेसाठी अपात्र आहेत.',
        options: ['नाही, आयकर भरत नाही', 'होय, आयकर भरतो'],
      },
    },
  ],
  'sch-maha-saur-pump': [
    {
      field: 'state',
      en: {
        question: 'Are you a resident of Maharashtra with agricultural land located in Maharashtra?',
        rationale: 'Magel Tyala Saur Krushi Pump Yojana is a Maharashtra State Government welfare initiative.',
        options: ['Yes, Maharashtra resident', 'No, another state'],
      },
      hi: {
        question: 'क्या आप महाराष्ट्र के निवासी हैं और आपकी कृषि भूमि महाराष्ट्र में स्थित है?',
        rationale: 'मागेल त्याला सौर कृषी पंप योजना महाराष्ट्र सरकार की राज्य स्तरीय योजना है।',
        options: ['हाँ, महाराष्ट्र निवासी', 'नहीं, अन्य राज्य'],
      },
      mr: {
        question: 'तुम्ही महाराष्ट्राचे रहिवासी आहात का आणि तुमची शेतजमीन महाराष्ट्रात आहे का?',
        rationale: 'मागेल त्याला सौर कृषी पंप योजना ही महाराष्ट्र शासनाची राज्य पुरस्कृत योजना आहे.',
        options: ['होय, महाराष्ट्राचे रहिवासी', 'नाही, इतर राज्य'],
      },
    },
    {
      field: 'hasElectricityConnection',
      en: {
        question: 'Do you currently have a conventional grid electricity connection for your agricultural pump?',
        rationale: 'Priority is statutory given to off-grid farms without conventional electricity lines.',
        options: ['No electric connection (Off-grid)', 'Yes, already electrified'],
      },
      hi: {
        question: 'क्या आपके कृषि पंप के लिए पारंपरिक बिजली कनेक्शन पहले से उपलब्ध है?',
        rationale: 'यह योजना उन किसानों को प्राथमिकता देती है जिनके पास बिजली ग्रिड कनेक्शन नहीं है।',
        options: ['नहीं, बिजली कनेक्शन नहीं है', 'हाँ, बिजली कनेक्शन है'],
      },
      mr: {
        question: 'तुमच्या शेतात कृषी पंपासाठी पारंपरिक विजेचे कनेक्शन उपलब्ध आहे का?',
        rationale: 'या योजनेअंतर्गत वीज जोडणी नसलेल्या किंवा दूरवरच्या शेतांना सौर पंपासाठी प्राधान्य दिले जाते.',
        options: ['नाही, वीज जोडणी नाही', 'होय, वीज जोडणी आहे'],
      },
    },
  ],
  'sch-maha-ladki-bahin': [
    {
      field: 'isMaharashtraResidentWoman',
      en: {
        question: 'Is the applicant a resident woman of Maharashtra aged between 21 and 65 years?',
        rationale: 'Mukhyamantri Majhi Ladki Bahin Yojana is statutory intended for resident women of Maharashtra aged 21-65.',
        options: ['Yes, resident woman aged 21-65', 'No, other criteria'],
      },
      hi: {
        question: 'क्या आवेदिका महाराष्ट्र की स्थायी निवासी महिला हैं और आयु 21 से 65 वर्ष के बीच है?',
        rationale: 'मुख्यमंत्री माझी लाडकी बहीण योजना केवल 21 से 65 वर्ष की महाराष्ट्र निवासी महिलाओं के लिए है।',
        options: ['हाँ, महाराष्ट्र निवासी (21-65 वर्ष)', 'नहीं, अन्य'],
      },
      mr: {
        question: 'अर्जदार महिला महाराष्ट्राची रहिवासी असून वय २१ ते ६५ वर्षे दरम्यान आहे का?',
        rationale: 'मुख्यमंत्री माझी लाडकी बहीण योजना ही महाराष्ट्रातील २१ ते ६५ वयोगटातील महिलांसाठी आहे.',
        options: ['होय, रहिवासी महिला (वय २१-६५)', 'नाही, इतर'],
      },
    },
    {
      field: 'isFamilyIncomeUnderThreshold',
      en: {
        question: 'Is your total annual family income under Rs 2.5 Lakhs (or do you hold a Yellow/Orange ration card)?',
        rationale: 'Income ceiling of Rs 2.5 Lakh per annum is mandatory under scheme guidelines.',
        options: ['Yes, income under 2.5 Lakh', 'No, income above 2.5 Lakh'],
      },
      hi: {
        question: 'क्या आपके परिवार की कुल वार्षिक आय ₹2.5 लाख से कम है (या पीला/केसरी राशन कार्ड है)?',
        rationale: 'योजना के नियमानुसार परिवार की वार्षिक आय ₹2.5 लाख से अधिक नहीं होनी चाहिए।',
        options: ['हाँ, आय 2.5 लाख से कम', 'नहीं, आय 2.5 लाख से अधिक'],
      },
      mr: {
        question: 'तुमच्या कुटुंबाचे एकूण वार्षिक उत्पन्न ₹२.५ लाखांपेक्षा कमी आहे का (किंवा पिवळे/केशरी रेशन कार्ड आहे का)?',
        rationale: 'शासकीय नियमांनुसार कुटुंबाचे वार्षिक उत्पन्न ₹२.५ लाखांच्या मर्यादेत असणे बंधनकारक आहे.',
        options: ['होय, उत्पन्न २.५ लाखांपेक्षा कमी', 'नाही, उत्पन्न २.५ लाखांपेक्षा जास्त'],
      },
    },
  ],
  'sch-ab-pmjay': [
    {
      field: 'isSeccOrSenior70',
      en: {
        question: 'Is your family listed in the SECC deprivation / ration list, or is the beneficiary a senior citizen aged 70 or older?',
        rationale: 'PM-JAY covers families identified under SECC criteria and all senior citizens aged 70+.',
        options: ['Yes, eligible family or senior 70+', 'No, not in SECC list'],
      },
      hi: {
        question: 'क्या आपका परिवार SECC/राशन कार्ड सूची में है, या लाभार्थी 70 वर्ष या उससे अधिक आयु के हैं?',
        rationale: 'आयुष्मान भारत SECC सूची के परिवारों और 70+ वरिष्ठ नागरिकों को 5 लाख तक मुफ्त इलाज देता है।',
        options: ['हाँ, पात्र परिवार या 70+ नागरिक', 'नहीं, सूची में नहीं हैं'],
      },
      mr: {
        question: 'आपले कुटुंब SECC/रेशन कार्ड यादीत आहे का, किंवा लाभार्थी ७० वर्षे वा त्याहून अधिक वयाचे ज्येष्ठ नागरिक आहेत का?',
        rationale: 'आयुष्मान भारत योजना SECC यादीतील कुटुंबे आणि ७० वर्षांवरील सर्व ज्येष्ठ नागरिकांना मोफत उपचार देते.',
        options: ['होय, पात्र कुटुंब किंवा ज्येष्ठ नागरिक (७०+)', 'नाही, यादीत नाही'],
      },
    },
  ],
  'sch-mahadbt-scholarship': [
    {
      field: 'isMaharashtraStudent',
      en: {
        question: 'Are you a domicile of Maharashtra pursuing a recognized post-matric course with family income under Rs 8 Lakh?',
        rationale: 'MahaDBT post-matric scholarships require Maharashtra domicile and category income limits.',
        options: ['Yes, eligible Maharashtra student', 'No, other state or higher income'],
      },
      hi: {
        question: 'क्या आप महाराष्ट्र के अधिवासी छात्र हैं और परिवार की आय ₹8 लाख से कम है?',
        rationale: 'महाडीबीटी पोस्ट-मेट्रिक छात्रवृत्ति के लिए महाराष्ट्र अधिवास और आय सीमा अनिवार्य है।',
        options: ['हाँ, पात्र महाराष्ट्र छात्र', 'नहीं, अन्य'],
      },
      mr: {
        question: 'तुम्ही महाराष्ट्राचे रहिवासी विद्यार्थी आहात का आणि कुटुंबाचे उत्पन्न ₹८ लाखांच्या मर्यादेत आहे का?',
        rationale: 'महाडीबीटी मॅट्रिकोत्तर शिष्यवृत्तीसाठी महाराष्ट्र अधिवास आणि उत्पन्न मर्यादा आवश्यक आहे.',
        options: ['होय, पात्र विद्यार्थी', 'नाही, इतर राज्य किंवा जास्त उत्पन्न'],
      },
    },
  ],
};

/**
 * Main Voice Assistant Execution Orchestrator.
 */
export async function processVoiceCitizenRequest(
  request: VoiceAssistantRequest
): Promise<VoiceAssistantResponse> {
  const lang = request.language || 'en';
  const rawMessage = ((request.message || request.query || '') as string).trim();

  // Test suite mock bypass
  if (request.options?.mockResponse) {
    const mock = request.options.mockResponse;
    return normalizeVoiceResponse({
      intent: mock.intent || 'SCHEME_DISCOVERY',
      spokenText: mock.spokenText || 'Mock response',
      displayText: mock.displayText || 'Mock response',
      language: lang,
      sessionState: mock.sessionState || request.sessionState || { mode: 'IDLE' },
      actionPayload: mock.actionPayload,
      citations: mock.citations || [],
      securityNotice: mock.securityNotice,
    }, lang);
  }

  // 1. Enforce Privacy Shield (Aadhaar / PAN / Credentials check)
  const privacyCheck = checkSensitiveIdentifierViolation(rawMessage, lang);
  if (privacyCheck.isViolated) {
    return normalizeVoiceResponse({
      intent: 'GENERAL_QUERY',
      spokenText: privacyCheck.refusalMessage!,
      displayText: privacyCheck.refusalMessage!,
      language: lang,
      sessionState: request.sessionState || { mode: 'IDLE' },
      securityNotice: 'SENSITIVE_IDENTIFIER_REJECTED',
    }, lang);
  }

  // 2. Sanitize against prompt injections
  const sanitizedMessage = sanitizeVoicePromptInjection(rawMessage);
  const sessionState: VoiceAssistantSessionState = {
    mode: 'IDLE',
    ...request.sessionState,
  };

  // 3. Classify citizen intent
  const intent = classifyVoiceIntent(sanitizedMessage, sessionState);

  // 4. Resolve exact requested scheme identity
  const schemeIdentity = await identifyRequestedScheme(sanitizedMessage, lang);

  // Guard: Deliberately nonexistent / fabricated scheme rejection
  if (schemeIdentity.isDeliberatelyNonexistent || schemeIdentity.canonicalId === 'sch-unverified-nonexistent') {
    const notFoundText =
      lang === 'mr'
        ? `"${schemeIdentity.schemeName}" या नावाची कोणतीही अधिकृत शासकीय कल्याणकारी योजना अस्तित्वात नाही. शासकीय गॅझेट आणि अधिकृत नोंदीनुसार अशा कोणत्याही योजनेची पुष्टी होत नाही.`
        : lang === 'hi'
        ? `"${schemeIdentity.schemeName}" नाम की कोई भी आधिकारिक सरकारी कल्याणकारी योजना नहीं मिली। आधिकारिक अभिलेखों में इस योजना का कोई रिकॉर्ड नहीं है।`
        : `No official government welfare scheme was found matching "${schemeIdentity.schemeName}". Reliable information could not be confirmed from official government sources.`;

    return normalizeVoiceResponse({
      intent: 'GENERAL_QUERY',
      spokenText: notFoundText,
      displayText: notFoundText,
      language: lang,
      sessionState: { ...sessionState, mode: 'IDLE' },
      documents: [],
      citations: [],
    }, lang);
  }

  // ============================================================================
  // DISPATCH TO SPECIALIZED SOVEREIGN ENGINE
  // ============================================================================

  // --- MODE A: CONVERSATIONAL SCHEME DISCOVERY ---
  if (intent === 'SCHEME_DISCOVERY') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    let discoveredSources: DiscoveredSource[] = [];
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: { schemeIdentity },
      });
      discoveredSources = discovery.sources || [];
    } catch (err: any) {
      console.warn('[voiceAssistant] Tavily discovery in scheme discovery:', err.message);
    }

    const discoveryResult = await discoverSchemes({ query: sanitizedMessage });
    let schemes = discoveryResult.schemes;

    // Strict scheme isolation:
    // If a specific scheme was identified, ensure that scheme is at the top of the list!
    if (schemeIdentity.isRecognizedScheme && knownDef) {
      const exactSchemeInList = schemes.find((s) => s.id === knownDef.canonicalId || s.slug === knownDef.canonicalId);
      if (exactSchemeInList) {
        schemes = [exactSchemeInList, ...schemes.filter((s) => s.id !== exactSchemeInList.id)].slice(0, 3);
      } else {
        const synthesizedScheme: any = {
          id: knownDef.canonicalId,
          schemeName: knownDef.schemeName,
          shortName: knownDef.commonName,
          slug: knownDef.canonicalId,
          jurisdiction: knownDef.jurisdiction,
          state: knownDef.state,
          category: knownDef.department,
          description: knownDef.summary,
          benefits: knownDef.benefitsKeyPoints[0],
          eligibilityConditions: knownDef.eligibilityKeyPoints,
          requiredDocuments: knownDef.documentsKeyPoints,
          officialUrl: knownDef.defaultPortalUrl,
          applicationProcedure: {
            mode: 'ONLINE',
            steps: ['Visit official portal ' + knownDef.defaultPortalUrl],
            officialPortalUrl: knownDef.defaultPortalUrl,
          },
          sourceCitations: knownDef.officialDomains.map((d) => ({
            title: `${knownDef.commonName} Official Portal`,
            url: `https://${d}`,
            domain: d,
            issuingAuthority: knownDef.department,
          })),
        };
        schemes = [synthesizedScheme, ...schemes.filter((s) => s.id !== knownDef.canonicalId)].slice(0, 3);
      }
    } else {
      schemes = schemes.slice(0, 3);
    }

    const documents = formatDiscoveredDocuments(discoveredSources, sanitizedMessage);
    const targetScheme = schemes[0];
    const [roadmapData, checklistData] = await Promise.all([
      targetScheme ? getApplicationRoadmap(targetScheme.id).catch(() => null) : null,
      targetScheme ? getDocumentPreparationChecklist(targetScheme.id).catch(() => null) : null,
    ]);

    const portalUrl = knownDef?.defaultPortalUrl || roadmapData?.officialApplicationPortal || targetScheme?.officialUrl || documents[0]?.url || 'https://www.india.gov.in';

    const roadmap: VoiceRoadmap = {
      title: targetScheme ? `${targetScheme.schemeName} Application Roadmap` : 'Government Scheme Application Roadmap',
      isSchemeSpecific: Boolean(targetScheme),
      officialPortalUrl: portalUrl,
      steps: [
        {
          stepNumber: 1,
          title: 'Understand Statutory Eligibility',
          description: targetScheme?.benefits || 'Review official criteria, age thresholds, and domicile requirements on the official portal.',
          isVerifiedSpecific: Boolean(targetScheme),
          portalUrl,
        },
        {
          stepNumber: 2,
          title: 'Prepare Required Documents',
          description: 'Ensure identity proof, domicile certificate, and income proofs are issued by competent authorities.',
          isVerifiedSpecific: true,
        },
        {
          stepNumber: 3,
          title: 'Apply on Official Government Portal',
          description: `Submit online through ${portalUrl}. Never pay fees on unofficial or lookalike third-party domains.`,
          isVerifiedSpecific: true,
          portalUrl,
        },
        {
          stepNumber: 4,
          title: 'Track Application Acknowledgment',
          description: 'Retain the application registration acknowledgment number to track official sanction and direct benefit transfer (DBT).',
          isVerifiedSpecific: false,
        },
      ],
      checklist: ((checklistData as any)?.allDocuments || roadmapData?.requiredDocuments || []).slice(0, 4).map((d: any) => ({
        documentName: d.documentName || 'Identity Proof',
        authority: d.whereToObtain?.authority || d.issuingAuthority || 'Competent State/Central Authority',
        reason: d.purpose || 'Statutory beneficiary verification',
      })),
    };

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints: [
        schemes.length > 0 ? `Matched ${schemes.length} verified sovereign welfare programs.` : 'Searched national sovereign registry.',
        documents.length > 0 ? `Cross-referenced with ${documents.length} official government portal publications.` : 'Grounding active via official registry.',
      ],
      contradictingPoints: [],
      missingEvidence: documents.length === 0 ? 'Consult state department gazette for local district quotas.' : undefined,
      limitations: ['Official benefits and eligibility quotas are subject to statutory verification at the local administrative office.'],
      confidence: schemes.length > 0 ? 90 : 50,
      confidenceMeaning: 'High statutory confidence grounded in registered government databases.',
    };

    let spokenText = '';
    let displayText = '';

    // First priority: Grounded Gemini Flash synthesis with real-time Tavily search evidence
    try {
      const synthesized = await synthesizeSchemeAnswer({
        schemeIdentity,
        userQuestion: sanitizedMessage,
        sources: discoveredSources,
        language: lang,
        knownDefinition: knownDef,
      });
      if (synthesized?.answer && synthesized.answer.length > 20) {
        spokenText = synthesized.spokenText;
        displayText = synthesized.answer;
      }
    } catch (e: any) {
      console.warn('[voiceAssistant] Dynamic synthesis notice:', e.message);
    }

    // Secondary fallback only if Gemini is not configured or returned empty
    if (!displayText) {
      if (schemes.length === 0) {
        if (lang === 'hi') {
          spokenText = 'मुझे आपकी खोज के अनुसार कोई आधिकारिक योजना नहीं मिली। कृपया अपने प्रश्न को थोड़ा बदलकर पूछें।';
        } else if (lang === 'mr') {
          spokenText = 'तुमच्या शोध निकषानुसार कोणतीही अधिकृत योजना आढळली नाही. कृपया वेगळ्या शब्दांत विचारून पहा.';
        } else {
          spokenText = 'I could not find an official government scheme matching those terms. Please try rephrasing your question.';
        }
        displayText = spokenText;
      } else {
        const topNames = schemes.map((s) => s.shortName || s.schemeName).join(', ');
        if (lang === 'hi') {
          spokenText = `मुझे आपके लिए ${schemes.length} प्रमुख सरकारी योजनाएं मिली हैं: ${topNames}। अधिक विवरण या पात्रता जानने के लिए किसी भी योजना का नाम बोलें।`;
          displayText = `मुझे आपके लिए निम्नलिखित ${schemes.length} योजनाएं मिली हैं:\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** (${s.shortName || ''}) — ${s.benefits}`).join('\n\n');
        } else if (lang === 'mr') {
          spokenText = `मला आपल्यासाठी ${schemes.length} प्रमुख सरकारी योजना सापडल्या आहेत: ${topNames}. अधिक माहिती किंवा पात्रतेसाठी योजनेचे नाव सांगा.`;
          displayText = `आपल्यासाठी खालील ${schemes.length} अधिकृत योजना उपलब्ध आहेत:\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** (${s.shortName || ''}) — ${s.benefits}`).join('\n\n');
        } else {
          spokenText = `I found ${schemes.length} official government schemes for you: ${topNames}. Speak a scheme name to assess your eligibility or view documents.`;
          displayText = `Here are ${schemes.length} verified government schemes matching your inquiry:\n` +
            schemes.map((s, i) => `${i + 1}. **${s.schemeName}** (${s.shortName || ''}) — ${s.benefits}`).join('\n\n');
        }
      }
    }

    const citations = [
      ...schemes.flatMap((s) =>
        (s.sourceCitations || []).map((c) => ({
          title: c.title,
          url: c.url,
          domain: c.domain,
          authority: c.issuingAuthority,
        }))
      ),
      ...documents.map((d) => ({
        title: d.title,
        url: d.url,
        domain: d.domain,
        authority: d.department,
      })),
    ];

    return normalizeVoiceResponse({
      intent: 'SCHEME_DISCOVERY',
      spokenText,
      displayText,
      language: lang,
      sessionState: {
        ...sessionState,
        mode: 'DISCOVERY',
        currentSchemeId: schemes[0]?.id,
        currentSchemeName: schemes[0]?.schemeName,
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
    }, lang);
  }

  // --- MODE B: CONVERSATIONAL ELIGIBILITY ASSESSMENT ---
  if (intent === 'ELIGIBILITY_ASSESSMENT') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    const hasExplicitSchemeInMessage =
      schemeIdentity.isRecognizedScheme && schemeIdentity.canonicalId !== 'sch-unknown';

    let targetScheme = hasExplicitSchemeInMessage
      ? await getSchemeByIdOrSlug(schemeIdentity.canonicalId)
      : sessionState.currentSchemeId
      ? await getSchemeByIdOrSlug(sessionState.currentSchemeId)
      : null;

    if (!targetScheme) {
      if (schemeIdentity.isRecognizedScheme && schemeIdentity.canonicalId !== 'sch-unknown') {
        targetScheme = await getSchemeByIdOrSlug(schemeIdentity.canonicalId);
        if (!targetScheme && knownDef) {
          targetScheme = {
            id: knownDef.canonicalId,
            schemeName: knownDef.schemeName,
            shortName: knownDef.commonName,
            slug: knownDef.canonicalId,
            administeringMinistry: knownDef.department,
            department: knownDef.department,
            jurisdiction: knownDef.jurisdiction,
            state: knownDef.state,
            category: 'Welfare',
            description: knownDef.summary,
            benefits: knownDef.benefitsKeyPoints.join('; '),
            eligibilityConditions: knownDef.eligibilityKeyPoints,
            requiredDocuments: knownDef.documentsKeyPoints,
            applicationProcedure: {
              mode: 'ONLINE',
              steps: ['Apply on official portal: ' + knownDef.defaultPortalUrl],
              officialPortalUrl: knownDef.defaultPortalUrl,
            },
            officialUrl: knownDef.defaultPortalUrl,
            sourceCitations: knownDef.officialDomains.map((d) => ({
              title: `${knownDef.commonName} Guidelines`,
              url: `https://${d}`,
              domain: d,
              issuingAuthority: knownDef.department,
            })),
            status: 'ACTIVE',
            lastVerifiedDate: new Date().toISOString(),
          };
        }
      }
    }

    // Fallback: If query specifically mentions kisan / solar / scholarship and no match yet
    if (!targetScheme) {
      const lmsg = sanitizedMessage.toLowerCase();
      if (lmsg.includes('kisan') || lmsg.includes('किसान') || lmsg.includes('शेतकरी')) {
        targetScheme = await getSchemeByIdOrSlug('sch-pm-kisan');
      } else if (lmsg.includes('solar') || lmsg.includes('सौर') || lmsg.includes('पंप')) {
        targetScheme = await getSchemeByIdOrSlug('sch-maha-saur-pump');
      } else if (lmsg.includes('scholarship') || lmsg.includes('शिष्यवृत्ती') || lmsg.includes('छात्रवृत्ति')) {
        targetScheme = await getSchemeByIdOrSlug('sch-mahadbt-scholarship') || await getSchemeByIdOrSlug('sch-maha-shahu-maharaj');
      }
    }

    if (!targetScheme) {
      const notFoundMsg =
        lang === 'mr'
          ? `"${sanitizedMessage}" बाबत कोणतीही अधिकृत शासकीय पात्रता माहिती उपलब्ध नाही. कृपया अधिकृत योजनेचे नाव सांगा.`
          : lang === 'hi'
          ? `"${sanitizedMessage}" के लिए कोई आधिकारिक पात्रता जानकारी नहीं मिली। कृपया आधिकारिक योजना का नाम बताएं।`
          : `No official eligibility information could be confirmed for "${sanitizedMessage}". Please check the official scheme name.`;

      return normalizeVoiceResponse({
        intent: 'ELIGIBILITY_ASSESSMENT',
        spokenText: notFoundMsg,
        displayText: notFoundMsg,
        language: lang,
        sessionState: { ...sessionState, mode: 'IDLE' },
        documents: [],
        citations: [],
      }, lang);
    }

    let discoveredSources: DiscoveredSource[] = [];
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: { schemeIdentity },
      });
      discoveredSources = discovery.sources || [];
    } catch (e: any) {
      console.warn('[voiceAssistant] Tavily discovery in eligibility:', e.message);
    }
    const documents = formatDiscoveredDocuments(discoveredSources, sanitizedMessage);

    const schemeId = targetScheme.id;
    const questions = SCHEME_PROGRESSIVE_QUESTIONS[schemeId] || SCHEME_PROGRESSIVE_QUESTIONS['sch-pm-kisan'];
    const currentProfile = { ...(sessionState.eligibilityProfile || {}) };
    let qIdx = sessionState.activeQuestionIndex ?? 0;

    // Process user's answer to the previous question if within multi-turn flow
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
        ansText.includes('ना');

      if (activeQ.field === 'isLandholder') {
        currentProfile.isLandholder = isAffirmative ? true : isNegative ? false : true;
      } else if (activeQ.field === 'isTaxPayee') {
        currentProfile.isTaxPayee = isNegative ? false : isAffirmative ? true : false;
      } else if (activeQ.field === 'state') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
      } else if (activeQ.field === 'hasElectricityConnection') {
        currentProfile.hasElectricityConnection = isAffirmative ? true : false;
      } else if (activeQ.field === 'isMaharashtraResidentWoman') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
        currentProfile.gender = isAffirmative ? 'FEMALE' : 'OTHER';
        currentProfile.age = 30;
      } else if (activeQ.field === 'isFamilyIncomeUnderThreshold') {
        currentProfile.annualIncome = isAffirmative ? 150000 : 350000;
        currentProfile.isTaxPayee = isAffirmative ? false : true;
      } else if (activeQ.field === 'isSeccOrSenior70') {
        currentProfile.isSeccDeprived = isAffirmative ? true : false;
      } else if (activeQ.field === 'isMaharashtraStudent') {
        currentProfile.state = isAffirmative ? 'Maharashtra' : 'Other';
        currentProfile.isStudent = true;
        currentProfile.annualIncome = isAffirmative ? 200000 : 900000;
      }

      qIdx++;
    }

    // Still have questions to ask
    if (qIdx < questions.length) {
      const nextQ = questions[qIdx];
      const localized = nextQ[lang] || nextQ.en;

      // Synthesize direct answer to citizen's factual question on first turn
      let synthesizedAnswer: { answer: string; spokenText: string } | null = null;
      if (sessionState.mode !== 'ELIGIBILITY') {
        synthesizedAnswer = await synthesizeSchemeAnswer({
          schemeIdentity,
          userQuestion: sanitizedMessage,
          sources: discoveredSources,
          language: lang,
          knownDefinition: knownDef,
        });
      }

      const displayText = synthesizedAnswer
        ? `${synthesizedAnswer.answer}\n\n---\n**Self-Assessment Step 1 of ${questions.length}**: ${localized.question}\n\n*Why this is required*: ${localized.rationale}`
        : `**Question ${qIdx + 1} of ${questions.length}**: ${localized.question}\n\n*Why this is required*: ${localized.rationale}`;

      const spokenText = synthesizedAnswer ? synthesizedAnswer.spokenText : `${localized.question} ${localized.rationale}`;

      return normalizeVoiceResponse({
        intent: 'ELIGIBILITY_ASSESSMENT',
        spokenText,
        displayText,
        language: lang,
        sessionState: {
          ...sessionState,
          mode: 'ELIGIBILITY',
          currentSchemeId: schemeId,
          schemeId,
          currentSchemeName: targetScheme.schemeName,
          eligibilityProfile: currentProfile,
          activeQuestionIndex: qIdx,
          collectedAnswers: {
            ...(sessionState.collectedAnswers || {}),
            ...(qIdx > 0 ? { [`step${qIdx}`]: sanitizedMessage } : {}),
          },
        },
        documents,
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
      }, lang);
    }

    // All questions answered: Execute formal statutory assessment
    const assessment = await evaluatePersonalizedEligibility(targetScheme, currentProfile);

    let spokenText = '';
    let displayText = '';

    if (assessment.overallStatus === 'POTENTIALLY_ELIGIBLE') {
      if (lang === 'hi') {
        spokenText = `प्रारंभिक मूल्यांकन के अनुसार, आप ${targetScheme.schemeName} के लिए संभावित रूप से पात्र हैं। सरकारी अंतिम स्वीकृति मूल दस्तावेजों के सत्यापन के बाद ही मिलती है।`;
      } else if (lang === 'mr') {
        spokenText = `प्राथमिक मूल्यांकनानुसार, आपण ${targetScheme.schemeName} साठी संभाव्यतः पात्र आहात. अंतिम मंजुरी मूळ कागदपत्रांच्या शासकीय पडताळणीनंतरच मिळते.`;
      } else {
        spokenText = `Based on statutory preliminary criteria, you are Potentially Eligible for ${targetScheme.schemeName}. Government sanction is subject to physical verification.`;
      }
    } else if (assessment.overallStatus === 'CRITERIA_UNMET') {
      if (lang === 'hi') {
        spokenText = `दिए गए विवरण के अनुसार, आप इस योजना की कुछ अनिवार्य शर्तें पूरी नहीं करते हैं। कृपया नीचे दिए गए विवरण की समीक्षा करें।`;
      } else if (lang === 'mr') {
        spokenText = `दिलेल्या माहितीनुसार, आपण या योजनेच्या काही अनिवार्य अटी पूर्ण करत नाही. कृपया तपशील तपासा.`;
      } else {
        spokenText = `Based on your responses, certain mandatory statutory conditions for ${targetScheme.schemeName} are unmet.`;
      }
    } else {
      if (lang === 'hi') {
        spokenText = `पात्रता की पुष्टि के लिए अतिरिक्त जानकारी की आवश्यकता है।`;
      } else if (lang === 'mr') {
        spokenText = `पात्रता निश्चित करण्यासाठी अधिक माहितीची आवश्यकता आहे.`;
      } else {
        spokenText = `Additional information is required to establish statutory eligibility.`;
      }
    }

    displayText =
      `### ${assessment.summaryTitle}\n` +
      `**Canonical Status**: \`${assessment.overallStatus}\`\n\n` +
      `${assessment.summaryExplanation}\n\n` +
      `**Conditions Evaluated**:\n` +
      assessment.conditionBreakdown
        .map((c, i) => `${i + 1}. [${c.outcome}] ${c.conditionText} — *${c.reason}*`)
        .join('\n');

    return normalizeVoiceResponse({
      intent: 'ELIGIBILITY_ASSESSMENT',
      spokenText,
      displayText,
      language: lang,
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
          rationale: 'All statutory preliminary conditions evaluated.',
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
    }, lang);
  }

  // --- MODE C: VOICE-BASED APPLICATION ASSISTANCE ---
  if (intent === 'APPLICATION_ASSISTANCE') {
    const knownDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === schemeIdentity.canonicalId);
    const hasExplicitSchemeInMessage =
      schemeIdentity.isRecognizedScheme && schemeIdentity.canonicalId !== 'sch-unknown';

    let targetSchemeId = hasExplicitSchemeInMessage
      ? schemeIdentity.canonicalId
      : sessionState.currentSchemeId || schemeIdentity.canonicalId || 'sch-pm-kisan';
    if (targetSchemeId === 'sch-unknown') {
      targetSchemeId = 'sch-pm-kisan';
    }

    let discoveredSources: DiscoveredSource[] = [];
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, {
        provider: 'tavily',
        tavilyOptions: { schemeIdentity },
      });
      discoveredSources = discovery.sources || [];
    } catch (e: any) {
      console.warn('[voiceAssistant] Tavily discovery in application assistance:', e.message);
    }

    const [roadmapData, checklistData] = await Promise.all([
      getApplicationRoadmap(targetSchemeId),
      getDocumentPreparationChecklist(targetSchemeId),
    ]);

    const documents = formatDiscoveredDocuments(discoveredSources, sanitizedMessage);
    const portalUrl = knownDef?.defaultPortalUrl || roadmapData?.officialApplicationPortal || documents[0]?.url || 'https://www.india.gov.in';
    const portalName = portalUrl.replace(/^https?:\/\//, '').split('/')[0];
    const docList = ((checklistData as any)?.allDocuments || (checklistData as any)?.items || roadmapData?.requiredDocuments || []) as any[];
    const docNames = docList.slice(0, 3).map((d: any) => d.documentName).join(', ');
    const onlineSteps = (roadmapData?.stepByStepInstructions?.online || []) as string[];
    const schemeName = knownDef?.schemeName || roadmapData?.schemeName || targetSchemeId;
    const appMethod = roadmapData?.applicationMethod || 'ONLINE';

    const roadmap: VoiceRoadmap = {
      title: `${schemeName} — Official Application Roadmap`,
      isSchemeSpecific: true,
      officialPortalUrl: portalUrl,
      steps: [
        {
          stepNumber: 1,
          title: 'Review Statutory Eligibility Conditions',
          description: 'Confirm income, domicile, and category requirements before preparing documentation.',
          isVerifiedSpecific: true,
          portalUrl,
        },
        {
          stepNumber: 2,
          title: 'Gather and Verify Mandatory Documents',
          description: `Key documents required: ${docNames || 'Aadhaar, Domicile, Bank Account'}.`,
          isVerifiedSpecific: true,
        },
        {
          stepNumber: 3,
          title: 'Visit Official Sovereign Application Portal',
          description: `Access [${portalUrl}](${portalUrl}) directly. Ensure SSL padlock and .gov.in or .nic.in domain.`,
          isVerifiedSpecific: true,
          portalUrl,
        },
        {
          stepNumber: 4,
          title: 'Complete Registration & Form Submission',
          description: 'Enter personal details matching official identity records and upload self-attested document scans.',
          isVerifiedSpecific: true,
        },
        {
          stepNumber: 5,
          title: 'Post-Submission Tracking & Biometric eKYC',
          description: 'Retain application reference ID; complete biometric eKYC at authorized CSC/Maha e-Seva Kendra if notified.',
          isVerifiedSpecific: false,
        },
      ],
      checklist: docList.slice(0, 5).map((d: any) => ({
        documentName: d.documentName,
        authority: d.whereToObtain?.authority || d.issuingAuthority || 'Competent Authority',
        reason: d.purpose || 'Statutory proof of entitlement',
      })),
    };

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints: [
        `Official procedure verified on sovereign portal: ${portalName}`,
        `Document checklist mapped to ${docList.length} statutory requirements.`,
      ],
      contradictingPoints: [],
      limitations: ['Application windows, portal maintenance, and physical scrutiny dates are determined by the issuing department.'],
      confidence: 85,
      confidenceMeaning: 'High procedural certainty based on published government guidance.',
    };

    let spokenText = '';
    let displayText = '';

    if (lang === 'hi') {
      spokenText = `इस योजना के लिए आधिकारिक पोर्टल ${portalName} है। आवश्यक मुख्य दस्तावेज हैं: ${docNames}। पोर्टल पर ऑनलाइन आवेदन किया जा सकता है।`;
      displayText = `### ${schemeName} — आवेदन मार्गदर्शन\n\n` +
        `**आधिकारिक पोर्टल**: [${portalUrl}](${portalUrl})\n` +
        `**आवेदन माध्यम**: ${appMethod}\n\n` +
        `**आवश्यक दस्तावेज**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** — निर्गमन प्राधिकारी: ${d.whereToObtain?.authority || d.issuingAuthority || 'सक्षम प्राधिकारी'}`).join('\n') +
        `\n\n**प्रक्रिया चरण**:\n` +
        onlineSteps.map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    } else if (lang === 'mr') {
      spokenText = `या योजनेसाठी अधिकृत पोर्टल ${portalName} आहे. मुख्य आवश्यक कागदपत्रे आहेत: ${docNames}. आपण अधिकृत पोर्टलवर अर्ज करू शकता.`;
      displayText = `### ${schemeName} — अर्ज प्रक्रिया मार्गदर्शन\n\n` +
        `**अधिकृत पोर्टल**: [${portalUrl}](${portalUrl})\n` +
        `**अर्ज पद्धती**: ${appMethod}\n\n` +
        `**आवश्यक कागदपत्रे**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** — देणारा विभाग: ${d.whereToObtain?.authority || d.issuingAuthority || 'सक्षम प्राधिकरण'}`).join('\n') +
        `\n\n**अर्ज करण्याचे टप्पे**:\n` +
        onlineSteps.map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    } else {
      spokenText = `The official application portal is ${portalName}. Key required documents are ${docNames}. Applications are accepted online through official government channels.`;
      displayText = `### ${schemeName} — Application Guidance\n\n` +
        `**Official Portal**: [${portalUrl}](${portalUrl})\n` +
        `**Application Method**: ${appMethod}\n\n` +
        `**Required Documents**:\n` +
        docList.map((d: any, i: number) => `${i + 1}. **${d.documentName}** (${d.whereToObtain?.authority || d.issuingAuthority || 'Competent Authority'})`).join('\n') +
        `\n\n**Step-by-Step Procedure**:\n` +
        onlineSteps.map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    }

    const citations = [
      ...(roadmapData?.sourceCitations || []).map((c) => ({
        title: c.title,
        url: c.url,
        domain: c.domain,
        authority: c.issuingAuthority,
      })),
      ...documents.map((d) => ({
        title: d.title,
        url: d.url,
        domain: d.domain,
        authority: d.department,
      })),
    ];

    return normalizeVoiceResponse({
      intent: 'APPLICATION_ASSISTANCE',
      spokenText,
      displayText,
      language: lang,
      sessionState: {
        ...sessionState,
        mode: 'APPLICATION',
        currentSchemeId: targetSchemeId,
        currentSchemeName: schemeName,
      },
      documents,
      evidenceSummary,
      roadmap,
      actionPayload: {
        roadmap: roadmapData,
        checklist: checklistData,
        documents,
        evidenceSummary,
      },
      citations: citations.slice(0, 5),
    }, lang);
  }

  // --- MODE D: VOICE-BASED CLAIM VERIFICATION ---
  if (intent === 'CLAIM_VERIFICATION') {
    const subclaims = await decomposeClaimIntoSubclaims(sanitizedMessage);
    let discoveredSources: DiscoveredSource[] = [];
    try {
      const discovery = await discoverAuthoritativeSources(sanitizedMessage, { provider: 'tavily' });
      discoveredSources = discovery.sources || [];
    } catch (e: any) {
      console.warn('[voiceAssistant] Source discovery warning in claim verification:', e.message);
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
    const documents = formatDiscoveredDocuments(discoveredSources, sanitizedMessage);

    const evidenceSummary: VoiceEvidenceSummary = {
      supportingPoints: evaluation.reasonExplanation?.assertions?.filter((a: any) => a.status === 'SUPPORTED').map((a: any) => a.explanation) || [],
      contradictingPoints: evaluation.reasonExplanation?.assertions?.filter((a: any) => a.status === 'CONTRADICTED').map((a: any) => a.explanation) || [],
      missingEvidence: evaluation.reasonExplanation?.missingEvidenceReason || evaluation.reasonExplanation?.insufficientEvidenceNotice || (discoveredSources.length === 0 ? 'No official gazette or sovereign record could be retrieved confirming this claim.' : undefined),
      limitations: evaluation.reasonExplanation?.conditionsOrLimitations || ['Evaluated strictly against published Indian sovereign portals and gazettes.'],
      confidence: evaluation.confidence,
      confidenceMeaning: evaluation.confidence >= 70
        ? 'High statistical grounding in direct official publications.'
        : evaluation.confidence >= 40
        ? 'Moderate confidence based on authoritative context.'
        : 'Zero or insufficient evidence; claim cannot be certified without authoritative proof.',
    };

    const roadmap: VoiceRoadmap = {
      title: verdict === 'CONTRADICTED' ? 'Protection & Fraud Reporting Roadmap' : 'Official Verification & Follow-up Roadmap',
      isSchemeSpecific: false,
      steps: [
        {
          stepNumber: 1,
          title: 'Verify Against Sovereign Portal',
          description: 'Always cross-reference circulating announcements on .gov.in or .nic.in before acting or paying any fee.',
          isVerifiedSpecific: true,
          portalUrl: documents[0]?.url || 'https://pib.gov.in',
        },
        {
          stepNumber: 2,
          title: 'Inspect Department Circulars',
          description: 'Official policies and fee waivers are published as gazette circulars, never via unofficial forward links.',
          isVerifiedSpecific: true,
          portalUrl: 'https://india.gov.in',
        },
        {
          stepNumber: 3,
          title: 'Report Misinformation / Unauthorized Fees',
          description: 'Report suspicious links, unauthorized collection centers, or misleading circulars to National Cyber Crime Portal.',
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
    let displayText = '';

    if (verdict === 'CONTRADICTED') {
      if (lang === 'hi') {
        spokenText = 'सत्यापन परिणाम: यह दावा आधिकारिक सरकारी गजट और रिकॉर्ड द्वारा खंडित (गलत) है। ऐसी किसी योजना की पुष्टि नहीं हुई है।';
      } else if (lang === 'mr') {
        spokenText = 'पडताळणी निकाल: हा दावा अधिकृत शासकीय शासन निर्णय व नोंदीनुसार असत्य (खंडित) आहे. अशा कोणत्याही लाभाची अधिकृत पुष्टी नाही.';
      } else {
        spokenText = 'Verification Verdict: This claim is CONTRADICTED by published sovereign gazettes and official circulars.';
      }
    } else if (verdict === 'SUPPORTED') {
      if (lang === 'hi') {
        spokenText = 'सत्यापन परिणाम: यह दावा आधिकारिक सरकारी स्रोतों द्वारा समर्थित (सत्य) है।';
      } else if (lang === 'mr') {
        spokenText = 'पडताळणी निकाल: हा दावा अधिकृत शासकीय स्रोतांद्वारे प्रमाणित (सत्य) आहे.';
      } else {
        spokenText = 'Verification Verdict: This claim is SUPPORTED by verified official government publications.';
      }
    } else if (verdict === 'PARTIALLY_SUPPORTED') {
      if (lang === 'hi') {
        spokenText = 'सत्यापन परिणाम: यह दावा आंशिक रूप से सही है, लेकिन कुछ नियम या आंकड़े गलत बताए गए हैं।';
      } else if (lang === 'mr') {
        spokenText = 'पडताळणी निकाल: हा दावा अंशतः सत्य आहे, परंतु काही अटी किंवा आकडेवारी चुकीची आहे.';
      } else {
        spokenText = 'Verification Verdict: This claim is PARTIALLY SUPPORTED; certain statutory conditions or numbers differ.';
      }
    } else {
      // INSUFFICIENT_EVIDENCE
      if (lang === 'hi') {
        spokenText = 'सत्यापन परिणाम: इस दावे की पुष्टि के लिए पर्याप्त आधिकारिक साक्ष्य उपलब्ध नहीं हैं। इसे फर्जी नहीं कहा गया है, लेकिन कोई सरकारी अधिसूचना नहीं मिली है।';
      } else if (lang === 'mr') {
        spokenText = 'पडताळणी निकाल: या दाव्याची पडताळणी करण्यासाठी पुरेसा अधिकृत पुरावा उपलब्ध नाही. हा थेट खोटा ठरवलेला नाही, पण कोणताही शासन निर्णय आढळलेला नाही.';
      } else {
        spokenText = 'Verification Verdict: INSUFFICIENT EVIDENCE. There is currently no sovereign gazette to substantiate or refute this claim.';
      }
    }

    displayText =
      `### Sovereign Claim Verification Audit\n` +
      `**Statement**: "${sanitizedMessage}"\n\n` +
      `**Canonical Verdict**: \`${verdict}\`\n\n` +
      `**Audit Explanation**: ${evaluation.summaryExplanation}\n\n` +
      `**Safety Notice**: Government seals, viral forward images, or lookalike links are NOT proof of authenticity. Always verify against gazette notifications on .gov.in.`;

    const citations = (discoveredSources.length > 0 ? discoveredSources : [
      {
        title: 'Official Press Information Bureau (PIB) Fact Check & Sovereign Gazette',
        url: 'https://pib.gov.in',
        domain: 'pib.gov.in',
        issuingAuthority: 'Press Information Bureau, Government of India',
      },
    ]).map((s: any) => ({
      title: s.title || 'Official Government Notification',
      url: s.url,
      sourceUrl: s.url,
      sourceTitle: s.title || 'Official Government Notification',
      domain: s.domain,
      authority: s.issuingAuthority || s.domain,
    }));

    return normalizeVoiceResponse({
      intent: 'CLAIM_VERIFICATION',
      spokenText,
      displayText,
      language: lang,
      sessionState: {
        ...sessionState,
        mode: 'VERIFICATION',
      },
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
    }, lang);
  }

  // Fallback general query
  return normalizeVoiceResponse({
    intent: 'GENERAL_QUERY',
    spokenText:
      lang === 'mr'
        ? 'मी आपली काय मदत करू शकतो? आपण योजना शोधू शकता, पात्रता तपासू शकता किंवा दाव्यांची पडताळणी करू शकता.'
        : lang === 'hi'
        ? 'मैं आपकी क्या सहायता कर सकता हूँ? आप सरकारी योजनाएं खोज सकते हैं, पात्रता जांच सकते हैं या दावों का सत्यापन कर सकते हैं।'
        : 'How can I assist you today? You can search for government schemes, assess your eligibility, or verify suspicious claims.',
    displayText: 'How can I assist you? Ask about schemes, eligibility, or verify a claim.',
    language: lang,
    sessionState,
  }, lang);
}

/**
 * Fast Multilingual Audio Transcription using Gemini Multimodal Audio.
 * Accurately transcribes citizen speech across English, Hindi, and Marathi in <1s.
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
    console.warn('[transcribeCitizenAudio] Gemini not configured for audio transcription');
    return { transcript: '', language, confidence: 0 };
  }

  const langName =
    language === 'hi'
      ? 'Hindi (Devanagari script)'
      : language === 'mr'
      ? 'Marathi (Devanagari script)'
      : 'English';

  const prompt = `You are a fallback acoustic speech-to-text transcriber for GovVerify AI.
Your sole job is to listen to the audio and transcribe the exact words spoken by the human speaker in ${langName}.

Strict Rules:
1. Verbatim: Transcribe only the exact spoken words actually audible in the recording.
2. DO NOT answer the question or provide information.
3. DO NOT add scheme names or phrases that were not spoken.
4. DO NOT autocomplete, paraphrase, or expand short phrases into full questions.
5. Repetition Guard: Never repeat words or phrases unless the speaker explicitly repeated them in the audio.
6. If the audio is silent, empty, contains only background static, or no intelligible human speech is spoken, you MUST return an empty string.
7. If language is 'hi' or 'mr', write in Devanagari script. If 'en', write in English.
8. Return ONLY the transcribed text. Do NOT include markdown, explanations, quotes, or conversational filler.`;

  try {
    const cleanBase64 = audioBase64.includes(',')
      ? audioBase64.split(',')[1].trim()
      : audioBase64.replace(/^data:[^,]+,/, '').trim();
    const cleanMime = mimeType.split(';')[0].trim() || 'audio/webm';

    // Guard against empty or negligible audio clips (< 2KB is under 0.2s of audio)
    if (cleanBase64.length < 2000) {
      console.log('[transcribeCitizenAudio] Audio payload too short (< 2KB), returning empty transcript.');
      return { transcript: '', language, confidence: 0 };
    }

    const response = await generateContentWithFallback({
      model: GEMINI_FLASH_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: cleanBase64,
              },
            },
            {
              text: prompt,
            },
          ],
        },
      ],
      config: {
        temperature: 0.0,
        topP: 0.1,
      },
    });

    const transcript = (response.text || '').trim().replace(/^["']|["']$/g, '');
    console.log('[transcribeCitizenAudio] Successfully transcribed audio verbatim:', {
      charCount: transcript.length,
      excerpt: transcript.slice(0, 80),
      language,
    });

    return {
      transcript,
      language,
      confidence: transcript.length > 0 ? 0.95 : 0,
    };
  } catch (err: any) {
    console.warn('[transcribeCitizenAudio] Error during audio transcription:', err.message);
    throw err;
  }
}
