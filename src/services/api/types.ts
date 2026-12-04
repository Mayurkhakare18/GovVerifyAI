import { VerificationVerdict } from '../../types';

export interface ClaimVerificationRequest {
  claimText: string;
  category?: string;
  language?: string;
  requestedAt: string;
}

export interface VerificationEvidenceReference {
  id: string;
  sourceTitle: string;
  sourceUrl: string;
  officialPublisher: string; // e.g. Ministry of Agriculture & Farmers Welfare, PIB
  publicationDate?: string;
  documentNumberOrGazetteId?: string;
  relevantExcerpt: string;
  relevanceExplanation: string;
  verdictContribution: VerificationVerdict;
}

export type ReasonAssertionStatus = 'SUPPORTED' | 'CONTRADICTED' | 'NOT_ESTABLISHED';

export interface ReasonAssertionDetail {
  assertion: string;
  status: ReasonAssertionStatus;
  explanation: string;
  officialFactInstead?: string;
  sourceQuote?: string;
  sourceCitationId?: string;
  sourceTitle?: string;
  sourceUrl?: string;
  officialPublisher?: string;
}

export interface ClaimReasonExplanation {
  verdictHeading:
    | 'Why this claim is correct'
    | 'Why this claim is wrong'
    | 'What is correct and what is wrong'
    | 'Why we cannot verify this claim yet'
    | string;
  directAnswer: string;
  assertions: ReasonAssertionDetail[];
  conditionsOrLimitations?: string[];
  missingEvidenceReason?: string;
  insufficientEvidenceNotice?: string;
}

export interface AtomicClaimBreakdown {
  statement: string;
  verdict: VerificationVerdict;
  explanation: string;
}

export interface ClaimVerificationResponse {
  id: string;
  originalClaim: string;
  verdict: VerificationVerdict;
  summaryExplanation: string;
  reasonExplanation?: ClaimReasonExplanation;
  atomicBreakdown: AtomicClaimBreakdown[];
  evidenceReferences: VerificationEvidenceReference[];
  confidenceLevel: 'HIGH' | 'MODERATE' | 'LOW';
  processedAt: string;
  engineVersion: string;
}

export interface CandidateExtractedClaim {
  id: string;
  claimText: string;
  category?: string;
  context?: string;
  confidence?: number;
  schemeName?: string;
  benefitAmount?: string;
  targetBeneficiaries?: string;
  eligibilityConditions?: string[];
  applicationDeadline?: string;
  officialSealsIdentified?: string[];
  contactOrUrlsIdentified?: string[];
  documentNotificationNumber?: string;
  departmentOrMinistry?: string;
  isScannedDocument?: boolean;
  pageNumber?: number;
  originalLanguage?: 'en' | 'hi' | 'mr' | 'other';
  translatedExplanation?: string;
}

export interface DocumentVerificationRequest {
  file: File;
  documentCategory?: string;
}

export interface DocumentVerificationResponse {
  documentId: string;
  fileName: string;
  extractedClaimsCount: number;
  extractedClaims: string[];
}

export interface DocumentExtractionApiResponse {
  documentId: string;
  status: 'SUCCESS' | 'UNREADABLE_DOCUMENT' | 'NO_FACTUAL_CLAIMS_FOUND';
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  pageCount: number;
  sha256Hash: string;
  extractedTextPreview: string;
  candidateClaims: CandidateExtractedClaim[];
  warnings?: string[];
  isScannedDocument?: boolean;
  detectedLanguage?: 'en' | 'hi' | 'mr' | 'other';
  officialSealNotice?: string;
  guestToken?: string;
  expiresAt?: string;
  message: string;
}

export interface UrlInspectionResult {
  url: string;
  canonicalUrl: string;
  domain: string;
  isOfficialDomain: boolean;
  sovereignTier?: number;
  impersonationRisk: 'HIGH' | 'MEDIUM' | 'LOW' | 'OFFICIAL';
  impersonationIndicators: string[];
  pageTitle: string;
  suspiciousFeeNotice?: string;
  extractedClaims: CandidateExtractedClaim[];
  safePreview: string;
  warnings: string[];
  suffixCaveatNotice: string;
}

export interface ApiStatusResponse {
  configured: boolean;
  phase: string;
  message: string;
  targetServices: {
    database: string;
    auth: string;
    ai: string;
    search: string;
  };
}

export type VoiceAssistantIntent =
  | 'SCHEME_DISCOVERY'
  | 'ELIGIBILITY_ASSESSMENT'
  | 'APPLICATION_ASSISTANCE'
  | 'CLAIM_VERIFICATION'
  | 'GENERAL_QUERY';

export interface VoiceChatMessage {
  id?: string;
  role?: 'user' | 'assistant';
  sender?: 'citizen' | 'assistant' | 'user';
  content?: string;
  text?: string;
  timestamp?: string;
  intent?: VoiceAssistantIntent;
  schemes?: any[];
  progressiveStep?: any;
  eligibilityResult?: any;
  roadmap?: any;
  verificationResult?: any;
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

export interface VoiceDocumentItem {
  title: string;
  department: string;
  url: string;
  originalUrl?: string;
  finalUrl?: string;
  domain: string;
  date?: string;
  freshnessNote?: string;
  passage?: string;
  classification?: string;
  sourceLabel?: 'Official Government Portal' | 'Government Notification' | 'Scheme Guidelines' | 'PIB Fact Check' | 'Government Press Release' | 'Supporting Reference';
  linkStatus?: 'VERIFIED_WORKING' | 'REDIRECTED_WORKING' | 'BOT_PROTECTED' | 'SOFT_ERROR' | 'UNAVAILABLE' | 'REJECTED_UNSAFE' | 'UNCHECKED';
  httpStatus?: number;
  isPdf?: boolean;
  linkWarning?: string;
  relevance: string;
  tier?: number;
}

export interface VoiceEvidenceSummary {
  supportingPoints: string[];
  contradictingPoints: string[];
  missingEvidence?: string;
  limitations: string[];
  confidence: number;
  confidenceMeaning: string;
}

export interface VoiceRoadmapStep {
  stepNumber: number;
  title: string;
  description: string;
  isVerifiedSpecific: boolean;
  portalUrl?: string;
  sourceTitle?: string;
}

export interface VoiceRoadmap {
  title: string;
  isSchemeSpecific: boolean;
  steps: VoiceRoadmapStep[];
  checklist?: Array<{ documentName: string; authority: string; reason?: string; portalUrl?: string }>;
  officialPortalUrl?: string;
  officialPortalStatus?: string;
}

export interface VoiceVerificationFinding {
  verdict: 'SUPPORTED' | 'PARTIALLY_SUPPORTED' | 'CONTRADICTED' | 'INSUFFICIENT_EVIDENCE';
  summary: string;
  isApplicable: boolean;
  confidence: number;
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
