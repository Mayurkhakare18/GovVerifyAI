import fs from 'fs';
import path from 'path';

const typesPath = path.resolve('src/i18n/types.ts');
const enPath = path.resolve('src/i18n/translations/en.ts');
const hiPath = path.resolve('src/i18n/translations/hi.ts');
const mrPath = path.resolve('src/i18n/translations/mr.ts');

const newTypeAdditions = `
  // Common across Modals, Buttons, Badges, and Statuses
  common: {
    loading: string;
    retry: string;
    refresh: string;
    reload: string;
    close: string;
    back: string;
    continue: string;
    cancel: string;
    save: string;
    changeFile: string;
    privacyShield: string;
    extractClaims: string;
    removeDoc: string;
    disclaimer: string;
    officialPortal: string;
    allCategories: string;
    allStatuses: string;
    activeOnly: string;
    upcoming: string;
    closed: string;
    discontinued: string;
    processing: string;
    completed: string;
    queued: string;
    failed: string;
    supported: string;
    partiallySupported: string;
    contradicted: string;
    insufficientEvidence: string;
    openReport: string;
    startVerification: string;
    noRecordsYet: string;
    privacyPolicyNotice: string;
    strictPrivacyGuarantee: string;
  };

  // Landing page specific
  landing: {
    loadingDetails: string;
    illustrativeConsole: string;
    testClaimTitle: string;
    testClaimSubtitle: string;
    lookingForHistory: string;
    openDashboard: string;
    signInDashboard: string;
  };

  // Expanded How It Works Pipeline & Demo
  howItWorksPipeline: {
    pipelineBadge: string;
    pipelineTitle: string;
    pipelineDesc: string;
    pauseFlow: string;
    resumeFlow: string;
    resetFlow: string;
    resetTitle: string;
    liveStatus: string;
    stagePrefix: string;
    stage1Title: string;
    stage1Short: string;
    stage1Desc: string;
    stage1Sub: string;
    stage1Tag: string;
    stage2Title: string;
    stage2Short: string;
    stage2Desc: string;
    stage2Sub: string;
    stage2Tag: string;
    stage3Title: string;
    stage3Short: string;
    stage3Desc: string;
    stage3Sub: string;
    stage3Tag: string;
    stage4Title: string;
    stage4Short: string;
    stage4Desc: string;
    stage4Sub: string;
    stage4Tag: string;
    incomingPayload: string;
    contextSubsidies: string;
    formatTextPdf: string;
    sovereignRegistries: string;
    queriedCount: string;
    assertionVsClause: string;
    clausesCount: string;
    subsidyClaim: string;
    contradictedBadge: string;
    verdictContradicted: string;
    verdictContradictedSub: string;
    verdictSupported: string;
    verdictSupportedSub: string;
    verdictPartially: string;
    verdictPartiallySub: string;
    verdictInsufficient: string;
    verdictInsufficientSub: string;
  };

  // Expanded Principles & Verdicts
  principlesData: {
    standard: string;
    typicalScenario: string;
    verdictsTitle: string;
    verdictsSubtitle: string;
    vSupported: string;
    vSupportedDesc: string;
    vSupportedEx: string;
    vPartially: string;
    vPartiallyDesc: string;
    vPartiallyEx: string;
    vContradicted: string;
    vContradictedDesc: string;
    vContradictedEx: string;
    vInsufficient: string;
    vInsufficientDesc: string;
    vInsufficientEx: string;
  };

  // Expanded Categories
  categoriesData: {
    viewScope: string;
    c1Name: string;
    c1Desc: string;
    c2Name: string;
    c2Desc: string;
    c3Name: string;
    c3Desc: string;
    c4Name: string;
    c4Desc: string;
    c5Name: string;
    c5Desc: string;
    c6Name: string;
    c6Desc: string;
  };

  // Expanded FAQ Items
  faqItems: {
    q1: string;
    a1: string;
    q2: string;
    a2: string;
    q3: string;
    a3: string;
    q4: string;
    a4: string;
    q5: string;
    a5: string;
    q6: string;
    a6: string;
  };

  // Expanded Example Claims
  exampleClaimsData: {
    disclaimerTitle: string;
    disclaimerText: string;
    illustrativeClaim: string;
    clickToPopulate: string;
    tryThisClaim: string;
    ex1Category: string;
    ex1Title: string;
    ex1Claim: string;
    ex1Ministry: string;
    ex1Why: string;
    ex2Category: string;
    ex2Title: string;
    ex2Claim: string;
    ex2Ministry: string;
    ex2Why: string;
    ex3Category: string;
    ex3Title: string;
    ex3Claim: string;
    ex3Ministry: string;
    ex3Why: string;
    ex4Category: string;
    ex4Title: string;
    ex4Claim: string;
    ex4Ministry: string;
    ex4Why: string;
  };

  // Expanded Action Guidance
  actionGuidanceData: {
    noticeTitle: string;
    retryLoading: string;
    dynamicallyDiscovered: string;
    refutedNotice: string;
    conditionalNotice: string;
    unverifiedNotice: string;
    verifiedNotice: string;
    step1Understand: string;
    step2Eligibility: string;
    step3Documents: string;
    step4Apply: string;
    step5Track: string;
    step6FollowUp: string;
    smartAssistant: string;
    officialDisclosure: string;
    contradictedTitle: string;
    partiallyTitle: string;
    insufficientTitle: string;
    supportedTitle: string;
    contradictedDesc: string;
    partiallyDesc: string;
    insufficientDesc: string;
    supportedDesc: string;
    directQuotation: string;
    verifySource: string;
    importantPrerequisites: string;
    absenceProofNotice: string;
    missingEvidenceDetail: string;
    sovereignPortalRecord: string;
  };

  // Expanded Voice Assistant Keys
  voiceExtra: {
    assistantSpeaking: string;
    speechActive: string;
    speakPrompt: string;
    verifyingHardware: string;
    resetConversation: string;
    toggleMinimize: string;
    closeAssistant: string;
    selectLanguageAria: string;
    playResponseAria: string;
    pauseResponseAria: string;
    stopResponseAria: string;
    sovereignSchemes: string;
    statutoryQuestion: string;
    assessmentComplete: string;
    sovereignAudit: string;
    verifiedSources: string;
    resetAssistant: string;
  };

  // Expanded Footer Keys
  footerExtra: {
    disclaimerTitle: string;
    backToTop: string;
    phase2Badge: string;
    privacyPrinciplesTitle: string;
    p1: string;
    p2: string;
    p3: string;
  };
`;

// English Additions
const enAdditions = `
  common: {
    loading: 'Loading sovereign data...',
    retry: 'Retry',
    refresh: 'Refresh',
    reload: 'Reload Page',
    close: 'Close',
    back: 'Back',
    continue: 'Continue',
    cancel: 'Cancel',
    save: 'Save Changes',
    changeFile: 'Change File',
    privacyShield: 'In-Memory Privacy Shield',
    extractClaims: 'Extract Factual Claims',
    removeDoc: 'Permanently remove uploaded document and extracted text from server',
    disclaimer: 'Statutory Disclaimer',
    officialPortal: 'Official Portal',
    allCategories: 'All Categories',
    allStatuses: 'All Statuses',
    activeOnly: 'Active Only',
    upcoming: 'Upcoming',
    closed: 'Closed / Expired',
    discontinued: 'Discontinued',
    processing: 'Processing',
    completed: 'Completed',
    queued: 'Queued',
    failed: 'Failed / Needs Retry',
    supported: 'Supported by Official Evidence',
    partiallySupported: 'Partially Supported',
    contradicted: 'Contradicted by Authoritative Sources',
    insufficientEvidence: 'Insufficient Official Evidence',
    openReport: 'Open Report',
    startVerification: 'Start Your First Verification',
    noRecordsYet: 'No Verification Requests Yet',
    privacyPolicyNotice: 'Strict Privacy & Zero Sensitive Identifier Collection Policy',
    strictPrivacyGuarantee: 'Never submit Aadhaar numbers, PAN numbers, or bank account numbers.',
  },

  landing: {
    loadingDetails: 'Loading sovereign verification details...',
    illustrativeConsole: 'Illustrative Verification Console',
    testClaimTitle: 'Test a Claim or Official Document',
    testClaimSubtitle: 'Submit an illustrative statement or notification to preview how claims are audited against sovereign gazettes and official ministry portals.',
    lookingForHistory: 'Looking for persistent history, source directories, and personal records?',
    openDashboard: 'Open Authenticated Dashboard',
    signInDashboard: 'Sign in to Enter Dashboard',
  },

  howItWorksPipeline: {
    pipelineBadge: 'Continuous Verification Pipeline',
    pipelineTitle: 'How GovVerify AI Evaluates Information',
    pipelineDesc: 'An auditable, four-stage analytical pipeline that ingests public claims, queries sovereign digital gazettes, decomposes assertions against official clauses, and generates evidence-backed outcomes.',
    pauseFlow: 'Pause Flow',
    resumeFlow: 'Resume Flow',
    resetFlow: 'Reset',
    resetTitle: 'Reset to Stage 01',
    liveStatus: 'Live Status:',
    stagePrefix: 'Stage',
    stage1Title: 'Enter a Claim',
    stage1Short: 'Ingest & Parse',
    stage1Desc: 'Submit a public claim, paste a circulating WhatsApp/social message, or upload an official circular PDF for analysis.',
    stage1Sub: 'Sanitizes inputs, extracts core assertions, and formats structured query parameters.',
    stage1Tag: 'Input Ingestion',
    stage2Title: 'Find Authoritative Sources',
    stage2Short: 'Source Retrieval',
    stage2Desc: 'The retrieval engine queries sovereign repositories: Gazette of India, PIB releases, and .gov.in ministry portals.',
    stage2Sub: 'Strictly excludes unverified blogs, promotional websites, and speculative social media threads.',
    stage2Tag: 'Sovereign Repositories',
    stage3Title: 'Compare the Evidence',
    stage3Short: 'Evidence Cross-Check',
    stage3Desc: 'The system deconstructs the claim into atomic assertions and cross-checks each directly against retrieved official clauses.',
    stage3Sub: 'Distinguishes genuine evidentiary support, numeric discrepancies, and fraudulent links.',
    stage3Tag: 'Clause Decomposition',
    stage4Title: 'Review the Verdict',
    stage4Short: 'Auditable Report',
    stage4Desc: 'Receive an explainable outcome (Supported, Partially Supported, Contradicted, or Insufficient Evidence) with citations.',
    stage4Sub: 'Includes circular reference numbers, publication dates, and sovereign gazette URLs.',
    stage4Tag: 'Transparent Verdict',
    incomingPayload: 'Incoming Claim Payload',
    contextSubsidies: 'Context: Subsidies',
    formatTextPdf: 'Format: Text / PDF',
    sovereignRegistries: 'Sovereign Registries',
    queriedCount: '3 Queried',
    assertionVsClause: 'Assertion vs Clause',
    clausesCount: '3 Clauses',
    subsidyClaim: '90% Subsidy Claim',
    contradictedBadge: 'Contradicted',
    verdictContradicted: 'CONTRADICTED',
    verdictContradictedSub: 'Notice contains fabricated subsidy figures',
    verdictSupported: 'SUPPORTED',
    verdictSupportedSub: 'Criteria confirmed by official Gazette',
    verdictPartially: 'PARTIALLY SUPPORTED',
    verdictPartiallySub: 'Scheme valid, benefit timeline inaccurate',
    verdictInsufficient: 'INSUFFICIENT EVIDENCE',
    verdictInsufficientSub: 'No official circular retrieved',
  },

  principlesData: {
    standard: 'Standard:',
    typicalScenario: 'Typical Real-World Scenario:',
    verdictsTitle: 'The Four Sovereign Verdict Categories',
    verdictsSubtitle: 'GovVerify AI outputs one of four auditable verdicts grounded in primary evidence:',
    vSupported: 'Supported by Official Evidence',
    vSupportedDesc: 'Direct, verifiable statements in official notifications, Gazettes of India, ministry press releases, or statutory scheme rules fully confirm every assertion in the claim.',
    vSupportedEx: 'When an official circular confirms both the exact eligibility threshold and the announced benefit figure without discrepancy.',
    vPartially: 'Partially Supported',
    vPartiallyDesc: 'The claim contains genuine elements of truth, but distorts key details such as eligibility criteria, geographical scope, installment dates, or benefit ceilings.',
    vPartiallyEx: 'A message correctly identifies that a scheme was expanded, but misquotes the income cap or omits required document conditions.',
    vContradicted: 'Contradicted by Authoritative Sources',
    vContradictedDesc: 'Authoritative government records, official PIB Fact Checks, or ministry gazettes explicitly disprove the claim, demonstrating it to be false or fabricated.',
    vContradictedEx: 'A viral circular claiming an immediate one-time cash transfer under a non-existent ministry program.',
    vInsufficient: 'Insufficient Official Evidence',
    vInsufficientDesc: 'No authoritative gazette, ministry notification, or official repository could be retrieved that addresses the assertion. The system never guesses or relies on rumors.',
    vInsufficientEx: 'An unconfirmed rumor regarding an unannounced future budget policy for which no government document exists yet.',
  },

  categoriesData: {
    viewScope: 'View Category Scope',
    c1Name: 'Government Schemes',
    c1Desc: 'Flagship central and state welfare programs, direct benefit transfers (DBT), infrastructure incentives, and citizen entitlements.',
    c2Name: 'Scholarships & Education',
    c2Desc: 'National and state scholarship portals, merit-cum-means awards, fellowship quotas, education loan subsidies, and exam guidelines.',
    c3Name: 'Welfare Benefits',
    c3Desc: 'Pension transfers, healthcare subsidies, food rations, disability allowances, and maternity assistance programs.',
    c4Name: 'Policies & Guidelines',
    c4Desc: 'Regulatory frameworks, taxation rules, telecom circulars, reservation rosters, and central civil service statutory guidelines.',
    c5Name: 'Official Announcements',
    c5Desc: 'Cabinet decisions, recruitment notices, public holiday declarations, disaster management advisories, and PIB press statements.',
    c6Name: 'Government Documents',
    c6Desc: 'Procedures for official citizen identity and documentation including Aadhaar, PAN, voter cards, passports, and land records.',
  },

  faqItems: {
    q1: 'What is GovVerify AI?',
    a1: 'GovVerify AI is an independent civic technology platform engineered to help Indian citizens cross-reference claims about government welfare schemes, scholarships, direct benefit transfers, and public policies against authoritative sovereign records.',
    q2: 'How does claim verification work?',
    a2: 'The planned verification pipeline deconstructs a submitted claim into atomic factual assertions. It then searches sovereign government repositories (.gov.in / .nic.in and egazette.gov.in), matches assertions against statutory text, and produces an explainable finding with explicit clause references.',
    q3: 'Which sources will the platform use?',
    a3: 'GovVerify AI restricts its evidentiary retrieval exclusively to authoritative sovereign channels: The Gazette of India (egazette.gov.in), PIB (pib.gov.in), central and state ministry portals ending in .gov.in and .nic.in, and official repositories like myscheme.gov.in.',
    q4: 'Can I upload a government document?',
    a4: 'Yes. In the verification console, you can select official circulars, Office Memorandums (OM), or gazette notifications in PDF or image format. The platform performs secure in-memory processing without collecting personal identity records.',
    q5: 'What does insufficient evidence mean?',
    a5: 'An INSUFFICIENT_EVIDENCE finding occurs when no authoritative gazette, ministry circular, or official government repository addresses the assertion. Unlike generative chat systems that guess or hallucinate, GovVerify AI practices epistemic transparency.',
    q6: 'Does a verification result guarantee that a claim is true?',
    a6: 'No verification system can provide an absolute guarantee of real-world administrative eligibility. Verification results reflect the state of available official evidence at the time of retrieval. Final administrative decisions rest exclusively with the administering ministry.',
  },

  exampleClaimsData: {
    disclaimerTitle: 'Illustrative Input Examples Only — Unverified:',
    disclaimerText: 'These cards serve strictly to demonstrate input formatting and claim scope. GovVerify AI does not hardcode verdicts or fabricated statistics into these samples. Each statement remains unverified until processed by the official verification engine.',
    illustrativeClaim: 'Illustrative Claim',
    clickToPopulate: 'Click to populate console',
    tryThisClaim: 'Try this claim',
    ex1Category: 'Government Scheme Payments',
    ex1Title: 'PM-KISAN Installment Amount Revision',
    ex1Claim: 'PM-KISAN annual financial support has been revised from ₹6,000 to ₹12,000 per year, with each four-month installment now increased to ₹4,000 for small and marginal farmers starting this financial year.',
    ex1Ministry: 'Ministry of Agriculture & Farmers Welfare',
    ex1Why: 'Frequently forwarded on messaging groups regarding supposed installment hikes.',
    ex2Category: 'Scholarship Eligibility',
    ex2Title: 'NMMSS National Scholarship Income Ceiling',
    ex2Claim: 'Under the National Means-cum-Merit Scholarship Scheme (NMMSS), students studying in class 9 in government schools are eligible only if parental annual income does not exceed ₹3,50,000 from all sources.',
    ex2Ministry: 'Ministry of Education (Department of School Education & Literacy)',
    ex2Why: 'Parents and students seek clarity on parental income threshold criteria.',
    ex3Category: 'Housing Benefits',
    ex3Title: 'PMAY-G Financial Assistance for Plain Areas',
    ex3Claim: 'Pradhan Mantri Awas Yojana - Gramin (PMAY-G) provides ₹2,50,000 as direct non-repayable cash assistance to eligible rural households in plain areas for the construction of pucca houses.',
    ex3Ministry: 'Ministry of Rural Development',
    ex3Why: 'Circulating claims often confuse state subsidies with central base unit assistance.',
    ex4Category: 'Health Benefit Coverage',
    ex4Title: 'Ayushman Bharat Senior Citizen (70+) Coverage',
    ex4Claim: 'All senior citizens aged 70 years and above are now eligible for health cover up to ₹5 lakh per year under Ayushman Bharat PM-JAY, regardless of their family socioeconomic or income status.',
    ex4Ministry: 'Ministry of Health & Family Welfare / NHA',
    ex4Why: 'Widespread public interest in recent policy announcements regarding universal senior health coverage.',
  },

  actionGuidanceData: {
    noticeTitle: 'Action Guidance & Roadmap Notice',
    retryLoading: 'Retry Loading',
    dynamicallyDiscovered: 'Dynamically Discovered Scheme',
    refutedNotice: 'Refuted Statement Notice',
    conditionalNotice: 'Conditional Prerequisites Apply',
    unverifiedNotice: 'Unverified Claim Advisory',
    verifiedNotice: 'Verified Government Scheme',
    step1Understand: '1. Understand',
    step2Eligibility: '2. Eligibility',
    step3Documents: '3. Documents',
    step4Apply: '4. Apply',
    step5Track: '5. Track',
    step6FollowUp: '6. Follow-up',
    smartAssistant: 'Smart Application Assistant',
    officialDisclosure: 'Official Verification Disclosure:',
    contradictedTitle: 'Officially Contradicted Statement: Protection & Reporting Roadmap',
    partiallyTitle: 'Partially Supported Initiative: Review Prerequisites & Application Roadmap',
    insufficientTitle: 'Unverified Statement: Official Guidance & Verification Directory',
    supportedTitle: 'Interested in this scheme? Explore your application roadmap.',
    contradictedDesc: 'This claim has been officially refuted by government records. Explore our 6-step protection roadmap to learn how to report suspected fraud, avoid unauthorized fees, and verify authentic gazettes.',
    partiallyDesc: 'Evidence confirms that {scheme} exists, but crucial conditions and prerequisite rules apply. Explore the 6-step roadmap to review mandatory requirements before applying.',
    insufficientDesc: 'Reliable sovereign records could not substantiate this claim. Explore verified directories and guidance steps to safely verify whether an official benefit exists.',
    supportedDesc: 'Evidence-grounded 6-step roadmap for {scheme}. Check eligibility, assemble required documents, apply via verified portals, and track progress without third-party fees.',
    directQuotation: 'Direct Sovereign Source Quotation',
    verifySource: 'Verify Source',
    importantPrerequisites: 'Important Prerequisites, Conditions & Limitations',
    absenceProofNotice: 'Mandatory Integrity Safeguard: Absence of Proof ≠ Falsehood',
    missingEvidenceDetail: 'Missing Evidence Detail:',
    sovereignPortalRecord: 'Sovereign Portal Record',
  },

  voiceExtra: {
    assistantSpeaking: 'Assistant is speaking. Microphone paused to prevent audio feedback.',
    speechActive: 'Speech Active',
    speakPrompt: 'Speak into microphone. Click Stop when finished.',
    verifyingHardware: 'Verifying audio hardware stream readiness.',
    resetConversation: 'Reset conversation',
    toggleMinimize: 'Toggle minimize',
    closeAssistant: 'Close voice assistant',
    selectLanguageAria: 'Select Voice Assistant Language',
    playResponseAria: 'Play Assistant Response',
    pauseResponseAria: 'Pause Assistant Response',
    stopResponseAria: 'Stop Assistant Response',
    sovereignSchemes: 'Sovereign Government Schemes',
    statutoryQuestion: 'Statutory Eligibility Question',
    assessmentComplete: 'Assessment Complete',
    sovereignAudit: 'Sovereign Claim Audit',
    verifiedSources: 'Verified Sovereign Sources:',
    resetAssistant: 'Reset Assistant',
  },

  footerExtra: {
    disclaimerTitle: 'Civic Technology & Non-Affiliation Disclaimer',
    backToTop: 'Back to top',
    phase2Badge: 'Forthcoming in Phase 2',
    privacyPrinciplesTitle: 'Core Privacy Principles Enforced in Phase 1:',
    p1: 'No personal identification numbers (Aadhaar, PAN, phone) are requested or retained.',
    p2: 'No tracking cookies or telemetry beacons are injected.',
    p3: 'All client-side claim text processing is ephemeral.',
  },
`;

// Hindi Additions
const hiAdditions = `
  common: {
    loading: 'संप्रभु डेटा लोड हो रहा है...',
    retry: 'पुनः प्रयास करें',
    refresh: 'रीफ्रेश करें',
    reload: 'पेज रीलोड करें',
    close: 'बंद करें',
    back: 'वापस जाएं',
    continue: 'आगे बढ़ें',
    cancel: 'रद्द करें',
    save: 'परिवर्तन सुरक्षित करें',
    changeFile: 'फ़ाइल बदलें',
    privacyShield: 'इन-मेमोरी गोपनीयता शील्ड',
    extractClaims: 'तथ्य दावे निकालें',
    removeDoc: 'अपलोड किया गया दस्तावेज़ सर्वर से स्थायी रूप से हटाएं',
    disclaimer: 'वैधानिक अस्वीकरण',
    officialPortal: 'आधिकारिक पोर्टल',
    allCategories: 'सभी श्रेणियां',
    allStatuses: 'सभी स्थितियां',
    activeOnly: 'केवल सक्रिय',
    upcoming: 'आगामी',
    closed: 'बंद / समाप्त',
    discontinued: 'बंद की गई',
    processing: 'प्रक्रिया जारी है',
    completed: 'पूर्ण',
    queued: 'कतार में',
    failed: 'विफल / पुनः प्रयास आवश्यक',
    supported: 'आधिकारिक साक्ष्य द्वारा समर्थित',
    partiallySupported: 'आंशिक रूप से समर्थित',
    contradicted: 'आधिकारिक स्रोतों द्वारा खंडित',
    insufficientEvidence: 'अपर्याप्त आधिकारिक साक्ष्य',
    openReport: 'रिपोर्ट खोलें',
    startVerification: 'पहला सत्यापन शुरू करें',
    noRecordsYet: 'अभी तक कोई सत्यापन अनुरोध नहीं',
    privacyPolicyNotice: 'कठोर गोपनीयता एवं शून्य संवेदनशील पहचान संग्रह नीति',
    strictPrivacyGuarantee: 'कभी भी आधार संख्या, पैन संख्या या बैंक खाता संख्या जमा न करें।',
  },

  landing: {
    loadingDetails: 'संप्रभु सत्यापन विवरण लोड हो रहा है...',
    illustrativeConsole: 'चित्रणात्मक सत्यापन कंसोल',
    testClaimTitle: 'दावे या आधिकारिक दस्तावेज़ का परीक्षण करें',
    testClaimSubtitle: 'एक चित्रणात्मक विवरण या अधिसूचना प्रस्तुत करें और देखें कि आधिकारिक राजपत्रों और मंत्रालय पोर्टलों से दावों का मिलान कैसे किया जाता है।',
    lookingForHistory: 'क्या आप स्थायी इतिहास, स्रोत निर्देशिका और व्यक्तिगत रिकॉर्ड खोज रहे हैं?',
    openDashboard: 'सत्यापित डैशबोर्ड खोलें',
    signInDashboard: 'डैशबोर्ड में जाने के लिए साइन इन करें',
  },

  howItWorksPipeline: {
    pipelineBadge: 'निरंतर सत्यापन पाइपलाइन',
    pipelineTitle: 'GovVerify AI जानकारी का मूल्यांकन कैसे करता है',
    pipelineDesc: 'एक पारदर्शी, चार-चरणीय विश्लेषणात्मक पाइपलाइन जो सार्वजनिक दावों को प्राप्त करती है, संप्रभु डिजिटल राजपत्रों की जांच करती है, आधिकारिक उपबंधों से मिलान करती है और साक्ष्य-आधारित परिणाम उत्पन्न करती है।',
    pauseFlow: 'प्रवाह रोकें',
    resumeFlow: 'प्रवाह जारी रखें',
    resetFlow: 'रीसेट',
    resetTitle: 'चरण 01 पर रीसेट करें',
    liveStatus: 'सक्रिय स्थिति:',
    stagePrefix: 'चरण',
    stage1Title: 'दावा दर्ज करें',
    stage1Short: 'इनपुट व पार्सिंग',
    stage1Desc: 'विश्लेषण के लिए एक सार्वजनिक दावा प्रस्तुत करें, प्रसारित संदेश पेस्ट करें, या आधिकारिक परिपत्र पीडीएफ अपलोड करें।',
    stage1Sub: 'इनपुट को शुद्ध करता है, मूल दावों को निकालता है, और संरचित खोज तैयार करता है।',
    stage1Tag: 'इनपुट ग्रहण',
    stage2Title: 'प्रामाणिक स्रोत खोजें',
    stage2Short: 'स्रोत पुनर्प्राप्ति',
    stage2Desc: 'पुनर्प्राप्ति इंजन संप्रभु भंडारों की खोज करता है: भारत का राजपत्र, पीआईबी विज्ञप्ति, और .gov.in मंत्रालय पोर्टल।',
    stage2Sub: 'अपुष्ट ब्लॉग, प्रचार वेबसाइटों और सोशल मीडिया अफवाहों को पूरी तरह से छोड़ देता है।',
    stage2Tag: 'संप्रभु भंडार',
    stage3Title: 'साक्ष्य की तुलना करें',
    stage3Short: 'साक्ष्य परीक्षण',
    stage3Desc: 'प्रणाली दावे को छोटे घटकों में विभाजित करती है और प्रत्येक को सीधे आधिकारिक उपबंधों के साथ मिलान करती है।',
    stage3Sub: 'वास्तविक प्रमाण, संख्यात्मक विसंगतियों और धोखाधड़ी वाले लिंक में अंतर करता है।',
    stage3Tag: 'उपबंध विभाजन',
    stage4Title: 'निर्णय की समीक्षा करें',
    stage4Short: 'लेखा-परीक्षण योग्य रिपोर्ट',
    stage4Desc: 'सटीक संदर्भों के साथ एक व्याख्यात्मक परिणाम (समर्थित, आंशिक रूप से समर्थित, खंडित, या अपर्याप्त साक्ष्य) प्राप्त करें।',
    stage4Sub: 'परिपत्र संदर्भ संख्या, प्रकाशन तिथियां और राजपत्र यूआरएल शामिल हैं।',
    stage4Tag: 'पारदर्शी निर्णय',
    incomingPayload: 'आगत दावा पेलोड',
    contextSubsidies: 'संदर्भ: सब्सिडी',
    formatTextPdf: 'प्रारूप: टेक्स्ट / पीडीएफ',
    sovereignRegistries: 'संप्रभु रजिस्ट्रियां',
    queriedCount: '3 जांची गईं',
    assertionVsClause: 'दावा बनाम उपबंध',
    clausesCount: '3 उपबंध',
    subsidyClaim: '90% सब्सिडी दावा',
    contradictedBadge: 'खंडित',
    verdictContradicted: 'खंडित',
    verdictContradictedSub: 'अधिसूचना में गढ़े गए सब्सिडी आंकड़े शामिल हैं',
    verdictSupported: 'समर्थित',
    verdictSupportedSub: 'मापदंड आधिकारिक राजपत्र द्वारा पुष्ट',
    verdictPartially: 'आंशिक रूप से समर्थित',
    verdictPartiallySub: 'योजना वैध, लाभ समयसीमा गलत',
    verdictInsufficient: 'अपर्याप्त साक्ष्य',
    verdictInsufficientSub: 'कोई आधिकारिक परिपत्र प्राप्त नहीं हुआ',
  },

  principlesData: {
    standard: 'मानक:',
    typicalScenario: 'विशिष्ट वास्तविक परिदृश्य:',
    verdictsTitle: 'चार संप्रभु निर्णय श्रेणियां',
    verdictsSubtitle: 'GovVerify AI प्राथमिक साक्ष्य पर आधारित चार सत्यापन निर्णयों में से एक प्रस्तुत करता है:',
    vSupported: 'आधिकारिक साक्ष्य द्वारा समर्थित',
    vSupportedDesc: 'आधिकारिक अधिसूचनाओं, भारत के राजपत्रों, मंत्रालय प्रेस विज्ञप्तियों, या वैधानिक योजना नियमों में प्रत्यक्ष विवरण दावे की पूरी पुष्टि करते हैं।',
    vSupportedEx: 'जब कोई आधिकारिक परिपत्र बिना किसी विसंगति के पात्रता सीमा और घोषित लाभ दोनों की पुष्टि करता है।',
    vPartially: 'आंशिक रूप से समर्थित',
    vPartiallyDesc: 'दावे में सच्चाई के वास्तविक तत्व हैं, लेकिन पात्रता मानदंड, भौगोलिक दायरे, किस्त की तारीखों, या लाभ की अधिकतम सीमा का गलत विवरण है।',
    vPartiallyEx: 'संदेश सही पहचानता है कि योजना का विस्तार किया गया था, लेकिन आय सीमा को गलत बताता है।',
    vContradicted: 'आधिकारिक स्रोतों द्वारा खंडित',
    vContradictedDesc: 'आधिकारिक सरकारी रिकॉर्ड, पीआईबी फैक्ट चेक, या मंत्रालय राजपत्र दावे को स्पष्ट रूप से गलत या मनगढ़ंत साबित करते हैं।',
    vContradictedEx: 'एक गैर-मौजूद मंत्रालय कार्यक्रम के तहत तत्काल एकमुश्त नकद हस्तांतरण का दावा करने वाला वायरल संदेश।',
    vInsufficient: 'अपर्याप्त आधिकारिक साक्ष्य',
    vInsufficientDesc: 'कोई भी आधिकारिक राजपत्र, मंत्रालय अधिसूचना या आधिकारिक भंडार प्राप्त नहीं हो सका जो दावे को संबोधित करता हो। प्रणाली कभी अनुमान नहीं लगाती।',
    vInsufficientEx: 'एक अघोषित भविष्य की बजट नीति के बारे में अपुष्ट अफवाह जिसके लिए अभी तक कोई सरकारी दस्तावेज़ मौजूद नहीं है।',
  },

  categoriesData: {
    viewScope: 'श्रेणी का दायरा देखें',
    c1Name: 'सरकारी योजनाएं',
    c1Desc: 'प्रमुख केंद्रीय और राज्य कल्याणकारी कार्यक्रम, प्रत्यक्ष लाभ अंतरण (डीबीटी), बुनियादी ढांचा प्रोत्साहन और नागरिक अधिकार।',
    c2Name: 'छात्रवृत्तियां और शिक्षा',
    c2Desc: 'राष्ट्रीय और राज्य छात्रवृत्ति पोर्टल, योग्यता-सह-साधन पुरस्कार, फेलोशिप कोटा, शिक्षा ऋण सब्सिडी और परीक्षा दिशानिर्देश।',
    c3Name: 'कल्याणकारी लाभ',
    c3Desc: 'पेंशन अंतरण, स्वास्थ्य देखभाल सब्सिडी, खाद्य राशन, विकलांगता भत्ता और मातृत्व सहायता कार्यक्रम।',
    c4Name: 'नीतियां और दिशानिर्देश',
    c4Desc: 'नियामक ढांचे, कराधान नियम, दूरसंचार परिपत्र, आरक्षण रोस्टर और केंद्रीय नागरिक सेवा वैधानिक दिशानिर्देश।',
    c5Name: 'आधिकारिक घोषणाएं',
    c5Desc: 'मंत्रिमंडल के फैसले, भर्ती नोटिस, सार्वजनिक अवकाश घोषणाएं, आपदा प्रबंधन सलाह और पीआईबी प्रेस वक्तव्य।',
    c6Name: 'सरकारी दस्तावेज़',
    c6Desc: 'आधार, पैन, मतदाता कार्ड, पासपोर्ट और भूमि रिकॉर्ड सहित आधिकारिक नागरिक पहचान और दस्तावेज़ीकरण की प्रक्रियाएं।',
  },

  faqItems: {
    q1: 'GovVerify AI क्या है?',
    a1: 'GovVerify AI एक स्वतंत्र नागरिक प्रौद्योगिकी मंच है जिसे भारतीय नागरिकों को आधिकारिक संप्रभु अभिलेखों के विरुद्ध सरकारी कल्याणकारी योजनाओं, छात्रवृत्तियों, प्रत्यक्ष लाभ अंतरण और सार्वजनिक नीतियों के बारे में दावों की जांच करने में मदद करने के लिए डिज़ाइन किया गया है।',
    q2: 'दावा सत्यापन कैसे काम करता है?',
    a2: 'सत्यापन पाइपलाइन प्रस्तुत दावे को स्वतंत्र तथ्यात्मक प्रस्तावों में विभाजित करती है। फिर यह संप्रभु सरकारी भंडारों (.gov.in / .nic.in और egazette.gov.in) में खोज करती है, वैधानिक पाठ से मिलान करती है और सटीक संदर्भों के साथ स्पष्ट परिणाम देती है।',
    q3: 'मंच किन स्रोतों का उपयोग करेगा?',
    a3: 'GovVerify AI अपने साक्ष्य पुनर्प्राप्ति को विशेष रूप से आधिकारिक संप्रभु चैनलों तक सीमित करता है: भारत का राजपत्र (egazette.gov.in), पीआईबी (pib.gov.in), .gov.in और .nic.in पर समाप्त होने वाले मंत्रालय पोर्टल, और myscheme.gov.in जैसे आधिकारिक भंडार।',
    q4: 'क्या मैं कोई सरकारी दस्तावेज़ अपलोड कर सकता हूँ?',
    a4: 'हाँ। सत्यापन कंसोल में, आप पीडीएफ या छवि प्रारूप में आधिकारिक परिपत्र, कार्यालय ज्ञापन (ओएम), या राजपत्र अधिसूचनाएं चुन सकते हैं। मंच व्यक्तिगत पहचान रिकॉर्ड एकत्र किए बिना सुरक्षित इन-मेमोरी प्रसंस्करण करता है।',
    q5: 'अपर्याप्त साक्ष्य का क्या अर्थ है?',
    a5: 'INSUFFICIENT_EVIDENCE परिणाम तब आता है जब कोई आधिकारिक राजपत्र या मंत्रालय परिपत्र दावे को संबोधित नहीं करता है। अनुमान लगाने वाले जनरेटिव चैट सिस्टम के विपरीत, GovVerify AI पूर्ण पारदर्शिता का पालन करता है।',
    q6: 'क्या सत्यापन परिणाम गारंटी देता है कि दावा सच है?',
    a6: 'कोई भी सत्यापन प्रणाली वास्तविक दुनिया की प्रशासनिक पात्रता की पूर्ण गारंटी प्रदान नहीं कर सकती है। परिणाम पुनर्प्राप्ति के समय उपलब्ध आधिकारिक साक्ष्य की स्थिति को दर्शाते हैं। अंतिम निर्णय संबंधित मंत्रालयों के पास रहता है।',
  },

  exampleClaimsData: {
    disclaimerTitle: 'केवल चित्रणात्मक इनपुट उदाहरण — असत्यापित:',
    disclaimerText: 'ये कार्ड केवल इनपुट प्रारूप और दावे के दायरे को प्रदर्शित करने के लिए हैं। GovVerify AI इन नमूनों में मनगढ़ंत आंकड़े शामिल नहीं करता है। आधिकारिक सत्यापन इंजन द्वारा संसाधित होने तक प्रत्येक कथन असत्यापित रहता है।',
    illustrativeClaim: 'चित्रणात्मक दावा',
    clickToPopulate: 'कंसोल भरने के लिए क्लिक करें',
    tryThisClaim: 'इस दावे का परीक्षण करें',
    ex1Category: 'सरकारी योजना भुगतान',
    ex1Title: 'पीएम-किसान किस्त राशि संशोधन',
    ex1Claim: 'पीएम-किसान वार्षिक वित्तीय सहायता को ₹6,000 से बढ़ाकर ₹12,000 प्रति वर्ष कर दिया गया है, जिसमें प्रत्येक चार महीने की किस्त अब छोटे और सीमांत किसानों के लिए ₹4,000 कर दी गई है।',
    ex1Ministry: 'कृषि एवं किसान कल्याण मंत्रालय',
    ex1Why: 'किस्त में वृद्धि के बारे में मैसेजिंग समूहों पर अक्सर अग्रेषित किया जाता है।',
    ex2Category: 'छात्रवृत्ति पात्रता',
    ex2Title: 'एनएमएमएसएस राष्ट्रीय छात्रवृत्ति आय सीमा',
    ex2Claim: 'राष्ट्रीय साधन-सह-योग्यता छात्रवृत्ति योजना (एनएमएमएसएस) के तहत, सरकारी स्कूलों में कक्षा 9 में पढ़ने वाले छात्र केवल तभी पात्र हैं जब सभी स्रोतों से माता-पिता की वार्षिक आय ₹3,50,000 से अधिक न हो।',
    ex2Ministry: 'शिक्षा मंत्रालय (स्कूल शिक्षा एवं साक्षरता विभाग)',
    ex2Why: 'अभिभावक और छात्र आय सीमा मानदंड पर स्पष्टता चाहते हैं।',
    ex3Category: 'आवास लाभ',
    ex3Title: 'मैदानी क्षेत्रों के लिए पीएमएवाई-जी वित्तीय सहायता',
    ex3Claim: 'प्रधानमंत्री आवास योजना - ग्रामीण (पीएमएवाई-जी) पक्के मकानों के निर्माण के लिए मैदानी क्षेत्रों के पात्र ग्रामीण परिवारों को प्रत्यक्ष गैर-वापसी योग्य नकद सहायता के रूप में ₹2,50,000 प्रदान करती है।',
    ex3Ministry: 'ग्रामीण विकास मंत्रालय',
    ex3Why: 'प्रसारित दावे अक्सर राज्य सब्सिडी को केंद्रीय सहायता के साथ भ्रमित करते हैं।',
    ex4Category: 'स्वास्थ्य लाभ कवरेज',
    ex4Title: 'आयुष्मान भारत वरिष्ठ नागरिक (70+) कवरेज',
    ex4Claim: '70 वर्ष और उससे अधिक आयु के सभी वरिष्ठ नागरिक अब आयुष्मान भारत पीएम-जय के तहत प्रति वर्ष ₹5 लाख तक के स्वास्थ्य कवर के लिए पात्र हैं, चाहे उनकी पारिवारिक सामाजिक-आर्थिक स्थिति कुछ भी हो।',
    ex4Ministry: 'स्वास्थ्य एवं परिवार कल्याण मंत्रालय / एनएचए',
    ex4Why: 'सार्वभौमिक वरिष्ठ स्वास्थ्य कवरेज के संबंध में व्यापक जनहित।',
  },

  actionGuidanceData: {
    noticeTitle: 'कार्यवाही मार्गदर्शन एवं रोडमैप सूचना',
    retryLoading: 'पुनः लोड करें',
    dynamicallyDiscovered: 'गतिशील रूप से खोजी गई योजना',
    refutedNotice: 'खंडित कथन सूचना',
    conditionalNotice: 'सशर्त पूर्वापेक्षाएं लागू',
    unverifiedNotice: 'असत्यापित दावा सलाह',
    verifiedNotice: 'सत्यापित सरकारी योजना',
    step1Understand: '1. समझें',
    step2Eligibility: '2. पात्रता',
    step3Documents: '3. दस्तावेज़',
    step4Apply: '4. आवेदन',
    step5Track: '5. ट्रैक करें',
    step6FollowUp: '6. अनुवर्ती कार्यवाही',
    smartAssistant: 'स्मार्ट आवेदन सहायक',
    officialDisclosure: 'आधिकारिक सत्यापन प्रकटीकरण:',
    contradictedTitle: 'आधिकारिक रूप से खंडित कथन: सुरक्षा एवं रिपोर्टिंग रोडमैप',
    partiallyTitle: 'आंशिक रूप से समर्थित पहल: पूर्वापेक्षाएं और आवेदन रोडमैप की समीक्षा करें',
    insufficientTitle: 'असत्यापित कथन: आधिकारिक मार्गदर्शन और सत्यापन निर्देशिका',
    supportedTitle: 'इस योजना में रुचि है? अपना आवेदन रोडमैप देखें।',
    contradictedDesc: 'सरकारी अभिलेखों द्वारा इस दावे का आधिकारिक रूप से खंडन किया गया है। संदिग्ध धोखाधड़ी की रिपोर्ट करने, अनधिकृत शुल्कों से बचने और प्रामाणिक राजपत्रों को सत्यापित करने का तरीका जानने के लिए हमारे 6-चरणीय रोडमैप का अन्वेषण करें।',
    partiallyDesc: 'साक्ष्य पुष्टि करते हैं कि {scheme} मौजूद है, लेकिन महत्वपूर्ण शर्तें और पूर्वापेक्षा नियम लागू होते हैं। आवेदन करने से पहले अनिवार्य आवश्यकताओं की समीक्षा करने के लिए 6-चरणीय रोडमैप देखें।',
    insufficientDesc: 'विश्वसनीय संप्रभु अभिलेख इस दावे की पुष्टि नहीं कर सके। आधिकारिक लाभ मौजूद है या नहीं, यह सुरक्षित रूप से सत्यापित करने के लिए सत्यापित निर्देशिकाओं का अन्वेषण करें।',
    supportedDesc: '{scheme} के लिए साक्ष्य-आधारित 6-चरणीय रोडमैप। पात्रता जांचें, आवश्यक दस्तावेज़ एकत्र करें, सत्यापित पोर्टलों के माध्यम से आवेदन करें, और बिना किसी तृतीय-पक्ष शुल्क के प्रगति ट्रैक करें।',
    directQuotation: 'प्रत्यक्ष संप्रभु स्रोत उद्धरण',
    verifySource: 'स्रोत सत्यापित करें',
    importantPrerequisites: 'महत्वपूर्ण पूर्वापेक्षाएं, शर्तें और सीमाएं',
    absenceProofNotice: 'अनिवार्य सत्यनिष्ठा सुरक्षा: प्रमाण का अभाव ≠ असत्य',
    missingEvidenceDetail: 'अनुपलब्ध साक्ष्य विवरण:',
    sovereignPortalRecord: 'संप्रभु पोर्टल रिकॉर्ड',
  },

  voiceExtra: {
    assistantSpeaking: 'सहायक बोल रहा है। ऑडियो फीडबैक रोकने के लिए माइक्रोफ़ोन रोका गया है।',
    speechActive: 'आवाज सक्रिय',
    speakPrompt: 'माइक्रोफ़ोन में बोलें। समाप्त होने पर रोकें (Stop) पर क्लिक करें।',
    verifyingHardware: 'ऑडियो हार्डवेयर स्ट्रीम तत्परता की पुष्टि की जा रही है।',
    resetConversation: 'बातचीत रीसेट करें',
    toggleMinimize: 'न्यूनतम / बड़ा करें',
    closeAssistant: 'वॉयस सहायक बंद करें',
    selectLanguageAria: 'वॉयस सहायक भाषा चुनें',
    playResponseAria: 'सहायक का उत्तर चलाएं',
    pauseResponseAria: 'सहायक का उत्तर रोकें',
    stopResponseAria: 'सहायक का उत्तर बंद करें',
    sovereignSchemes: 'संप्रभु सरकारी योजनाएं',
    statutoryQuestion: 'वैधानिक पात्रता प्रश्न',
    assessmentComplete: 'मूल्यांकन पूर्ण',
    sovereignAudit: 'संप्रभु दावा लेखा-परीक्षा',
    verifiedSources: 'सत्यापित संप्रभु स्रोत:',
    resetAssistant: 'सहायक रीसेट करें',
  },

  footerExtra: {
    disclaimerTitle: 'नागरिक प्रौद्योगिकी एवं गैर-संबद्धता अस्वीकरण',
    backToTop: 'ऊपर जाएं',
    phase2Badge: 'चरण 2 में आगामी',
    privacyPrinciplesTitle: 'चरण 1 में लागू मुख्य गोपनीयता सिद्धांत:',
    p1: 'कोई व्यक्तिगत पहचान संख्या (आधार, पैन, फोन) मांगी या रखी नहीं जाती है।',
    p2: 'कोई ट्रैकिंग कुकीज़ या टेलीमेट्री बीकन नहीं जोड़े जाते हैं।',
    p3: 'सभी क्लाइंट-साइड दावा पाठ प्रसंस्करण तात्कालिक है।',
  },
`;

// Marathi Additions
const mrAdditions = `
  common: {
    loading: 'सार्वभौम डेटा लोड होत आहे...',
    retry: 'पुन्हा प्रयत्न करा',
    refresh: 'रीफ्रेश करा',
    reload: 'पृष्ठ रीलोड करा',
    close: 'बंद करा',
    back: 'मागे जा',
    continue: 'पुढे जा',
    cancel: 'रद्द करा',
    save: 'बदल जतन करा',
    changeFile: 'फाइल बदला',
    privacyShield: 'इन-मेमरी गोपनीयता शील्ड',
    extractClaims: 'तथ्यपूर्ण दावे काढा',
    removeDoc: 'अपलोड केलेले दस्तऐवज सर्व्हरवरून कायमचे हटवा',
    disclaimer: 'वैधानिक अस्वीकरण',
    officialPortal: 'अधिकृत पोर्टल',
    allCategories: 'सर्व वर्ग',
    allStatuses: 'सर्व स्थिती',
    activeOnly: 'फक्त सक्रिय',
    upcoming: 'आगामी',
    closed: 'बंद / कालबाह्य',
    discontinued: 'बंद करण्यात आलेली',
    processing: 'प्रक्रिया सुरू आहे',
    completed: 'पूर्ण झाले',
    queued: 'रांगेत आहे',
    failed: 'अयशस्वी / पुन्हा प्रयत्न आवश्यक',
    supported: 'अधिकृत पुराव्याद्वारे समर्थित',
    partiallySupported: 'अंशतः समर्थित',
    contradicted: 'अधिकृत स्रोतांद्वारे खंडित',
    insufficientEvidence: 'अपूरा अधिकृत पुरावा',
    openReport: 'अहवाल उघडा',
    startVerification: 'पहिले पडताळणी सुरू करा',
    noRecordsYet: 'अद्याप कोणतीही पडताळणी विनंती नाही',
    privacyPolicyNotice: 'कठोर गोपनीयता आणि शून्य संवेदनशील ओळख संकलन धोरण',
    strictPrivacyGuarantee: 'कधीही आधार क्रमांक, पॅन क्रमांक किंवा बँक खाते क्रमांक सादर करू नका.',
  },

  landing: {
    loadingDetails: 'सार्वभौम पडताळणी तपशील लोड होत आहेत...',
    illustrativeConsole: 'चित्रणात्मक पडताळणी कन्सोल',
    testClaimTitle: 'दावा किंवा अधिकृत दस्तऐवज तपासा',
    testClaimSubtitle: 'एक चित्रणात्मक विधान किंवा परिपत्रक सादर करा आणि राजपत्रांशी व मंत्रालय पोर्टल्सशी दाव्यांचे मूल्यांकन कसे केले जाते ते पहा.',
    lookingForHistory: 'तुम्ही कायमस्वरूपी इतिहास, स्रोत निर्देशिका आणि वैयक्तिक नोंदी शोधत आहात का?',
    openDashboard: 'सत्यापित डॅशबोर्ड उघडा',
    signInDashboard: 'डॅशबोर्डमध्ये जाण्यासाठी साइन इन करा',
  },

  howItWorksPipeline: {
    pipelineBadge: 'सतत पडताळणी पाइपलाइन',
    pipelineTitle: 'GovVerify AI माहितीचे मूल्यांकन कसे करते',
    pipelineDesc: 'एक पारदर्शक, चार-टप्प्यांची विश्लेषणात्मक पाइपलाइन जी सार्वजनिक दाव्यांचे ग्रहण करते, सार्वभौम डिजिटल राजपत्रांची तपासणी करते, अधिकृत कलमांशी जुळवून घेते आणि पुरावा-आधारित निष्कर्ष तयार करते.',
    pauseFlow: 'प्रवाह थांबवा',
    resumeFlow: 'प्रवाह सुरू ठेवा',
    resetFlow: 'रीसेट',
    resetTitle: 'टप्पा 01 वर रीसेट करा',
    liveStatus: 'थेट स्थिती:',
    stagePrefix: 'टप्पा',
    stage1Title: 'दावा प्रविष्ट करा',
    stage1Short: 'इनपुट व विश्लेषण',
    stage1Desc: 'विश्लेषणासाठी सार्वजनिक दावा सादर करा, फिरणारा संदेश पेस्ट करा, किंवा अधिकृत परिपत्रक पीडीएफ अपलोड करा.',
    stage1Sub: 'इनपुट शुद्ध करते, मुख्य विधाने काढते आणि शोध रचना तयार करते.',
    stage1Tag: 'इनपुट ग्रहण',
    stage2Title: 'अधिकृत स्रोत शोधा',
    stage2Short: 'स्रोत पुनर्प्राप्ती',
    stage2Desc: 'पुनर्प्राप्ती इंजिन सार्वभौम भांडारांमध्ये शोध घेते: भारताचे राजपत्र, पीआईबी प्रसिद्धीपत्रक आणि .gov.in मंत्रालय पोर्टल्स.',
    stage2Sub: 'अप्रमाणित ब्लॉग, जाहिरात वेबसाइट्स आणि सोशल मीडिया अफवा पूर्णपणे वगळते.',
    stage2Tag: 'सार्वभौम भांडारे',
    stage3Title: 'पुराव्याची तुलना करा',
    stage3Short: 'पुरावा पडताळणी',
    stage3Desc: 'प्रणाली दाव्याचे लहान घटकांमध्ये विभाजन करते आणि प्रत्येकाची थेट अधिकृत कलमांशी पडताळणी करते.',
    stage3Sub: 'खरा पुरावा, आकड्यांमधील विसंगती आणि बनावट लिंक्स यामध्ये भेद करते.',
    stage3Tag: 'कलम विश्लेषण',
    stage4Title: 'निष्कर्षाचे पुनरावलोकन करा',
    stage4Short: 'तपासणीयोग्य अहवाल',
    stage4Desc: 'संदर्भ आणि पुराव्यासह स्पष्ट निकाल (समर्थित, अंशतः समर्थित, खंडित किंवा अपुरा पुरावा) प्राप्त करा.',
    stage4Sub: 'परिपत्रक संदर्भ क्रमांक, प्रकाशन तारीख आणि राजपत्र यूआरएल समाविष्ट आहेत.',
    stage4Tag: 'पारदर्शक निकाल',
    incomingPayload: 'आगत दावा पेलोड',
    contextSubsidies: 'संदर्भ: सबसिडी',
    formatTextPdf: 'स्वरुप: मजकूर / पीडीएफ',
    sovereignRegistries: 'सार्वभौम नोंदवह्या',
    queriedCount: '3 तपासल्या',
    assertionVsClause: 'दावा विरुद्ध कलम',
    clausesCount: '3 कलमे',
    subsidyClaim: '90% सबसिडी दावा',
    contradictedBadge: 'खंडित',
    verdictContradicted: 'खंडित',
    verdictContradictedSub: 'परिपत्रकात बनावट अनुदानाचे आकडे समाविष्ट आहेत',
    verdictSupported: 'समर्थित',
    verdictSupportedSub: 'निकष अधिकृत राजपत्राद्वारे पुष्ट',
    verdictPartially: 'अंशतः समर्थित',
    verdictPartiallySub: 'योजना वैध, लाभाची कालमर्यादा चुकीची',
    verdictInsufficient: 'अपुरा पुरावा',
    verdictInsufficientSub: 'कोणतेही अधिकृत परिपत्रक उपलब्ध नाही',
  },

  principlesData: {
    standard: 'मानक:',
    typicalScenario: 'विशिष्ट वास्तववादी प्रसंग:',
    verdictsTitle: 'चार सार्वभौम निर्णय वर्ग',
    verdictsSubtitle: 'GovVerify AI प्राथमिक पुराव्यावर आधारित चार पडताळणी निकालांपैकी एक सादर करते:',
    vSupported: 'अधिकृत पुराव्याद्वारे समर्थित',
    vSupportedDesc: 'अधिकृत अधिसूचना, भारताचे राजपत्र, मंत्रालय प्रसिद्धीपत्रक किंवा वैधानिक योजना नियमांमधील थेट विधाने दाव्याची पूर्णपणे पुष्टी करतात.',
    vSupportedEx: 'जेव्हा एखादे अधिकृत परिपत्रक कोणत्याही विसंगतीशिवाय पात्रता निकष आणि घोषित लाभ या दोन्हींची पुष्टी करते.',
    vPartially: 'अंशतः समर्थित',
    vPartiallyDesc: 'दाव्यात सत्याचे घटक आहेत, परंतु पात्रता निकष, भौगोलिक व्याप्ती, हप्त्याच्या तारखा किंवा लाभ मर्यादा यांसारख्या महत्त्वाच्या तपशीलांचा विपर्यास केला आहे.',
    vPartiallyEx: 'संदेश योग्यरित्या ओळखतो की योजनेचा विस्तार केला गेला होता, परंतु उत्पन्नाची मर्यादा चुकीची सांगतो.',
    vContradicted: 'अधिकृत स्रोतांद्वारे खंडित',
    vContradictedDesc: 'अधिकृत सरकारी नोंदी, पीआयबी फॅक्ट चेक किंवा मंत्रालय राजपत्रे दाव्याचे स्पष्टपणे खंडन करतात, ते खोटे किंवा बनावट असल्याचे दाखवतात.',
    vContradictedEx: 'अस्तित्वात नसलेल्या मंत्रालय कार्यक्रमांतर्गत त्वरित एकरकमी रोख हस्तांतरणाचा दावा करणारे व्हायरल परिपत्रक.',
    vInsufficient: 'अपूरा अधिकृत पुरावा',
    vInsufficientDesc: 'कोणतेही अधिकृत राजपत्र किंवा मंत्रालय अधिसूचना उपलब्ध नाही जी दाव्याशी संबंधित असेल. प्रणाली कधीही अंदाज लावत नाही.',
    vInsufficientEx: 'अघोषित भविष्यातील अर्थसंकल्पीय धोरणाबाबतची एक अप्रमाणित अफवा ज्यासाठी अद्याप कोणतेही सरकारी दस्तऐवज उपलब्ध नाही.',
  },

  categoriesData: {
    viewScope: 'श्रेणीची व्याप्ती पहा',
    c1Name: 'शासकीय योजना',
    c1Desc: 'प्रमुख केंद्र आणि राज्य कल्याणकारी कार्यक्रम, थेट लाभ हस्तांतरण (DBT), पायाभूत सुविधा प्रोत्साहन आणि नागरिक हक्क.',
    c2Name: 'शिष्यवृत्ती आणि शिक्षण',
    c2Desc: 'राष्ट्रीय आणि राज्य शिष्यवृत्ती पोर्टल्स, गुणवत्ता-सह-साधन पुरस्कार, फेलोशिप कोटा, शैक्षणिक कर्ज अनुदान आणि परीक्षा मार्गदर्शक तत्त्वे.',
    c3Name: 'कल्याणकारी लाभ',
    c3Desc: 'पेन्शन हस्तांतरण, आरोग्य सेवा अनुदान, अन्न रेशन, दिव्यांग भत्ता आणि मातृत्व सहाय्य कार्यक्रम.',
    c4Name: 'धोरणे आणि मार्गदर्शक तत्त्वे',
    c4Desc: 'नियामक आराखडे, कर आकारणी नियम, दूरसंचार परिपत्रके, आरक्षण रोस्टर आणि केंद्रीय नागरी सेवा वैधानिक मार्गदर्शक तत्त्वे.',
    c5Name: 'अधिकृत घोषणा',
    c5Desc: 'मंत्रिमंडळाचे निर्णय, भरती सूचना, सार्वजनिक सुट्टीच्या घोषणा, आपत्ती व्यवस्थापन सूचना आणि पीआयबी प्रसिद्धीपत्रके.',
    c6Name: 'शासकीय दस्तऐवज',
    c6Desc: 'आधार, पॅन, मतदार ओळखपत्र, पासपोर्ट आणि जमीन महसूल नोंदींसह अधिकृत नागरिक ओळख आणि दस्तऐवजीकरण प्रक्रिया.',
  },

  faqItems: {
    q1: 'GovVerify AI काय आहे?',
    a1: 'GovVerify AI हे एक स्वतंत्र नागरी तंत्रज्ञान व्यासपीठ आहे जे भारतीय नागरिकांना अधिकृत शासकीय अभिलेखांच्या आधारे सरकारी कल्याणकारी योजना, शिष्यवृत्ती, थेट लाभ हस्तांतरण आणि सार्वजनिक धोरणांविषयीच्या दाव्यांची पडताळणी करण्यास मदत करते.',
    q2: 'दावा पडताळणी कशी कार्य करते?',
    a2: 'नियोजित पडताळणी पाइपलाइन सादर केलेल्या दाव्याचे स्वतंत्र तथ्यात्मक घटकांमध्ये विभाजन करते. त्यानंतर ती सार्वभौम सरकारी भांडारांमध्ये (.gov.in / .nic.in आणि egazette.gov.in) शोध घेते, वैधानिक मजकुराशी जुळवून घेते आणि स्पष्ट संदर्भ देते.',
    q3: 'व्यासपीठ कोणते स्रोत वापरेल?',
    a3: 'GovVerify AI त्याचे पुरावे पुनर्प्राप्ती केवळ अधिकृत सार्वभौम माध्यमांपुरती मर्यादित करते: भारताचे राजपत्र (egazette.gov.in), पीआयबी (pib.gov.in), .gov.in आणि .nic.in वर समाप्त होणारे मंत्रालय पोर्टल्स, आणि myscheme.gov.in सारखी अधिकृत भांडारे.',
    q4: 'मी शासकीय दस्तऐवज अपलोड करू शकतो का?',
    a4: 'होय. पडताळणी कन्सोलमध्ये, तुम्ही अधिकृत परिपत्रके, कार्यालयीन ज्ञापने (OM), किंवा राजपत्र अधिसूचना पीडीएफ किंवा इमेज स्वरूपात निवडू शकता. व्यासपीठ वैयक्तिक ओळख नोंदी गोळा न करता सुरक्षित इन-मेमरी प्रक्रिया करते.',
    q5: 'अपूरा पुरावा म्हणजे काय?',
    a5: 'INSUFFICIENT_EVIDENCE हा निकाल तेव्हा येतो जेव्हा कोणतेही अधिकृत राजपत्र किंवा परिपत्रक विधानाचा उल्लेख करत नाही. अंदाज लावणाऱ्या चॅट सिस्टिम्सच्या विपरीत, GovVerify AI संपूर्ण पारदर्शकता पाळते.',
    q6: 'पडताळणीचा निकाल दावा खरा असण्याची हमी देतो का?',
    a6: 'कोणतीही पडताळणी प्रणाली वास्तविक प्रशासकीय पात्रतेची परिपूर्ण हमी देऊ शकत नाही. निकाल शोधण्याच्या वेळी उपलब्ध अधिकृत पुराव्याची स्थिती दर्शवतात. अंतिम प्रशासकीय निर्णय संबंधित मंत्रालयांकडेच राखीव असतात.',
  },

  exampleClaimsData: {
    disclaimerTitle: 'केवळ चित्रणात्मक इनपुट उदाहरणे — अप्रमाणित:',
    disclaimerText: 'ही कार्डे केवळ इनपुट स्वरूप आणि दाव्याची व्याप्ती दर्शवण्यासाठी आहेत. GovVerify AI या नमुन्यांमध्ये बनावट आकडेवारी किंवा निकाल समाविष्ट करत नाही. अधिकृत पडताळणी इंजिनद्वारे प्रक्रिया होईपर्यंत प्रत्येक विधान असत्यापित राहते.',
    illustrativeClaim: 'चित्रणात्मक दावा',
    clickToPopulate: 'कन्सोल भरण्यासाठी क्लिक करा',
    tryThisClaim: 'या दाव्याची चाचणी घ्या',
    ex1Category: 'शासकीय योजना देयके',
    ex1Title: 'पीएम-किसान हप्ता रक्कम सुधारणा',
    ex1Claim: 'पीएम-किसान वार्षिक आर्थिक सहाय्य ₹6,000 वरून ₹12,000 प्रति वर्ष करण्यात आले आहे, प्रत्येक चार महिन्यांचा हप्ता आता लहान आणि अत्यल्प भूधारक शेतकऱ्यांसाठी ₹4,000 करण्यात आला आहे.',
    ex1Ministry: 'कृषी आणि शेतकरी कल्याण मंत्रालय',
    ex1Why: 'हप्त्यात वाढ झाल्याबद्दल मेसेजिंग ग्रुपवर वारंवार फॉरवर्ड केले जाते.',
    ex2Category: 'शिष्यवृत्ती पात्रता',
    ex2Title: 'NMMSS राष्ट्रीय शिष्यवृत्ती उत्पन्न मर्यादा',
    ex2Claim: 'नॅशनल मीन्स-कम-मेरिट स्कॉलरशिप स्कीम (NMMSS) अंतर्गत, सरकारी शाळांमध्ये इयत्ता 9 वी मध्ये शिकणारे विद्यार्थी केवळ तेव्हाच पात्र असतात जर सर्व स्रोतांकडून पालकांचे वार्षिक उत्पन्न ₹3,50,000 पेक्षा जास्त नसेल.',
    ex2Ministry: 'शिक्षण मंत्रालय (शालेय शिक्षण आणि साक्षरता विभाग)',
    ex2Why: 'पालक आणि विद्यार्थी उत्पन्न मर्यादा निकषांवर स्पष्टता शोधतात.',
    ex3Category: 'गृहनिर्माण लाभ',
    ex3Title: 'सपाट क्षेत्रांसाठी PMAY-G आर्थिक सहाय्य',
    ex3Claim: 'प्रधानमंत्री आवास योजना - ग्रामीण (PMAY-G) पक्की घरे बांधण्यासाठी सपाट भागातील पात्र ग्रामीण कुटुंबांना थेट न परत करण्यायोग्य रोख सहाय्य म्हणून ₹2,50,000 प्रदान करते.',
    ex3Ministry: 'ग्रामीण विकास मंत्रालय',
    ex3Why: 'फिरणारे दावे अनेकदा राज्य अनुदानाशी केंद्रीय सहाय्याची गल्लत करतात.',
    ex4Category: 'आरोग्य लाभ संरक्षण',
    ex4Title: 'आयुष्मान भारत ज्येष्ठ नागरिक (70+) संरक्षण',
    ex4Claim: '70 वर्षे आणि त्याहून अधिक वयाचे सर्व ज्येष्ठ नागरिक आता त्यांच्या कुटुंबाच्या सामाजिक-आर्थिक स्थितीची पर्वा न करता आयुष्मान भारत PM-JAY अंतर्गत दरवर्षी ₹5 लाखांपर्यंतच्या आरोग्य संरक्षणासाठी पात्र आहेत.',
    ex4Ministry: 'आरोग्य आणि कुटुंब कल्याण मंत्रालय / NHA',
    ex4Why: 'सार्वभौमिक ज्येष्ठ आरोग्य संरक्षणाविषयी अलीकडील धोरण घोषणांबाबत व्यापक जनहित.',
  },

  actionGuidanceData: {
    noticeTitle: 'कृती मार्गदर्शन आणि रोडमॅप सूचना',
    retryLoading: 'पुन्हा लोड करा',
    dynamicallyDiscovered: 'गतिमानपणे शोधलेली योजना',
    refutedNotice: 'खंडित विधान सूचना',
    conditionalNotice: 'सशर्त पूर्वअटी लागू',
    unverifiedNotice: 'असत्यापित दावा सूचना',
    verifiedNotice: 'सत्यापित शासकीय योजना',
    step1Understand: '1. समजून घ्या',
    step2Eligibility: '2. पात्रता',
    step3Documents: '3. कागदपत्रे',
    step4Apply: '4. अर्ज करा',
    step5Track: '5. ट्रॅक करा',
    step6FollowUp: '6. पाठपुरावा',
    smartAssistant: 'स्मार्ट अर्ज सहाय्यक',
    officialDisclosure: 'अधिकृत पडताळणी प्रकटीकरण:',
    contradictedTitle: 'अधिकृतपणे खंडित विधान: संरक्षण आणि तक्रार रोडमॅप',
    partiallyTitle: 'अंशतः समर्थित पुढाकार: पूर्वअटी आणि अर्ज रोडमॅपचे पुनरावलोकन करा',
    insufficientTitle: 'असत्यापित विधान: अधिकृत मार्गदर्शन आणि पडताळणी निर्देशिका',
    supportedTitle: 'या योजनेत स्वारस्य आहे? तुमचा अर्ज रोडमॅप पहा.',
    contradictedDesc: 'सरकारी नोंदींद्वारे या दाव्याचे अधिकृतपणे खंडन करण्यात आले आहे. संशयित फसवणुकीची तक्रार कशी करावी, अनधिकृत शुल्क कसे टाळावे आणि अस्सल राजपत्रांची पडताळणी कशी करावी हे जाणून घेण्यासाठी आमचा 6-टप्प्यांचा रोडमॅप पहा.',
    partiallyDesc: 'पुरावे पुष्टी करतात की {scheme} अस्तित्वात आहे, परंतु महत्त्वपूर्ण अटी आणि पूर्वअटी लागू आहेत. अर्ज करण्यापूर्वी अनिवार्य आवश्यकता तपासण्यासाठी 6-टप्प्यांचा रोडमॅप पहा.',
    insufficientDesc: 'विश्वसनीय सार्वभौम नोंदी या दाव्याची पुष्टी करू शकल्या नाहीत. अधिकृत लाभ अस्तित्वात आहे की नाही हे सुरक्षितपणे सत्यापित करण्यासाठी सत्यापित निर्देशिका शोधा.',
    supportedDesc: '{scheme} साठी पुराव्यावर आधारित 6-टप्प्यांचा रोडमॅप. पात्रता तपासा, आवश्यक कागदपत्रे गोळा करा, अधिकृत पोर्टल्सद्वारे अर्ज करा आणि कोणत्याही मध्यस्थ शुल्काशिवाय प्रगती ट्रॅक करा.',
    directQuotation: 'थेट सार्वभौम स्रोत अवतरण',
    verifySource: 'स्रोत पडताळा',
    importantPrerequisites: 'महत्त्वाच्या पूर्वअटी, शर्ती आणि मर्यादा',
    absenceProofNotice: 'अनिवार्य सत्यनिष्ठा सुरक्षा: पुराव्याचा अभाव ≠ असत्य',
    missingEvidenceDetail: 'अनुपलब्ध पुरावा तपशील:',
    sovereignPortalRecord: 'सार्वभौम पोर्टल नोंद',
  },

  voiceExtra: {
    assistantSpeaking: 'सहाय्यक बोलत आहे. ऑडिओ फीडबॅक टाळण्यासाठी मायक्रोफोन थांबवला आहे.',
    speechActive: 'आवाज सक्रिय',
    speakPrompt: 'मायक्रोफोनमध्ये बोला. पूर्ण झाल्यावर थांबवा (Stop) वर क्लिक करा.',
    verifyingHardware: 'ऑडिओ हार्डवेअर प्रवाह तत्परता तपासत आहे.',
    resetConversation: 'संभाषण रीसेट करा',
    toggleMinimize: 'लहान / मोठे करा',
    closeAssistant: 'व्हॉइस सहाय्यक बंद करा',
    selectLanguageAria: 'व्हॉइस सहाय्यक भाषा निवडा',
    playResponseAria: 'सहाय्यकाचे उत्तर ऐका',
    pauseResponseAria: 'सहाय्यकाचे उत्तर थांबवा',
    stopResponseAria: 'सहाय्यकाचे उत्तर बंद करा',
    sovereignSchemes: 'सार्वभौम शासकीय योजना',
    statutoryQuestion: 'वैधानिक पात्रता प्रश्न',
    assessmentComplete: 'मूल्यांकन पूर्ण झाले',
    sovereignAudit: 'सार्वभौम दावा लेखापरीक्षण',
    verifiedSources: 'सत्यापित सार्वभौम स्रोत:',
    resetAssistant: 'सहाय्यक रीसेट करा',
  },

  footerExtra: {
    disclaimerTitle: 'नागरी तंत्रज्ञान आणि गैर-संलग्नता अस्वीकरण',
    backToTop: 'वर जा',
    phase2Badge: 'टप्पा 2 मध्ये आगामी',
    privacyPrinciplesTitle: 'टप्पा 1 मध्ये लागू केलेली मुख्य गोपनीयता तत्त्वे:',
    p1: 'कोणताही वैयक्तिक ओळख क्रमांक (आधार, पॅन, फोन) मागितला किंवा साठवला जात नाही.',
    p2: 'कोणतीही ट्रॅकिंग कुकीज किंवा टेलिमेट्री बीकन्स जोडली जात नाहीत.',
    p3: 'सर्व क्लायंट-साइड दावा मजकूर प्रक्रिया तात्कालिक आहे.',
  },
`;

function injectBeforeClosing(filePath: string, addition: string) {
  let content = fs.readFileSync(filePath, 'utf-8');
  const lastBraceIndex = content.lastIndexOf('};');
  if (lastBraceIndex === -1) {
    const fallbackBrace = content.lastIndexOf('}');
    content = content.slice(0, fallbackBrace) + addition + '\n' + content.slice(fallbackBrace);
  } else {
    content = content.slice(0, lastBraceIndex) + addition + '\n' + content.slice(lastBraceIndex);
  }
  fs.writeFileSync(filePath, content, 'utf-8');
  console.log(`Updated ${filePath}`);
}

function injectTypes(filePath: string, addition: string) {
  let content = fs.readFileSync(filePath, 'utf-8');
  const lastBraceIndex = content.lastIndexOf('}');
  content = content.slice(0, lastBraceIndex) + addition + '\n' + content.slice(lastBraceIndex);
  fs.writeFileSync(filePath, content, 'utf-8');
  console.log(`Updated types in ${filePath}`);
}

injectTypes(typesPath, newTypeAdditions);
injectBeforeClosing(enPath, enAdditions);
injectBeforeClosing(hiPath, hiAdditions);
injectBeforeClosing(mrPath, mrAdditions);

console.log("All dictionaries successfully enriched!");
