/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Complete Internationalization (i18n) Type Definitions
 * Supports English ('en'), Hindi ('hi'), and Marathi ('mr').
 */

export type SupportedLanguage = 'en' | 'hi' | 'mr';

export interface LanguageOption {
  code: SupportedLanguage;
  name: string;
  native: string;
  flag?: string;
}

export const SUPPORTED_I18N_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
];

export interface TranslationDictionary {
  // Navigation & Common
  nav: {
    home: string;
    howItWorks: string;
    schemes: string;
    features: string;
    resources: string;
    about: string;
    dashboard: string;
    signIn: string;
    getStarted: string;
    profile: string;
    signOut: string;
    selectLanguage: string;
    publicSite: string;
    account: string;
    homeAria: string;
    mainNavAria: string;
    viewAccount: string;
    authenticatedCitizen: string;
    savedVerifications: string;
    verifyNewClaim: string;
    profileAndPreferences: string;
    voiceAssistant: string;
  };

  // Auth & Citizen Session Modal
  auth: {
    signInTitle: string;
    signUpTitle: string;
    profileTitle: string;
    emailLabel: string;
    passwordLabel: string;
    nameLabel: string;
    languageLabel: string;
    submitSignIn: string;
    submitSignUp: string;
    guestContinue: string;
    guestBadge: string;
    savePreferences: string;
    signOut: string;
    emailNotConfirmed: string;
    resendConfirmation: string;
    switchSignIn: string;
    switchSignUp: string;
    guestModeTitle: string;
    guestModeDesc: string;
    closeModalAria: string;
    emailPlaceholder: string;
    namePlaceholder: string;
    needNewLink: string;
  };

  // Hero Section
  hero: {
    badge: string;
    titleStart: string;
    titleHighlight: string;
    subtitle: string;
    ctaDashboard: string;
    ctaGetStarted: string;
    ctaHowItWorks: string;
  };

  // Feature Section
  features: {
    badge: string;
    title: string;
    subtitle: string;
    claimLevelTitle: string;
    claimLevelSub: string;
    claimLevelDesc: string;
    claimLevelWorkflow: string;
    evidenceTitle: string;
    evidenceSub: string;
    evidenceDesc: string;
    evidenceWorkflow: string;
    documentTitle: string;
    documentSub: string;
    documentDesc: string;
    documentWorkflow: string;
  };

  // How It Works
  howItWorks: {
    badge: string;
    title: string;
    subtitle: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    step4Title: string;
    step4Desc: string;
  };

  // About Section
  about: {
    badge: string;
    title: string;
    p1: string;
    p2: string;
    c1Title: string;
    c1Desc: string;
    c2Title: string;
    c2Desc: string;
    c3Title: string;
    c3Desc: string;
  };

  // Principles & Trust
  principles: {
    badge: string;
    title: string;
    subtitle: string;
    p1Title: string;
    p1Desc: string;
    p2Title: string;
    p2Desc: string;
    p3Title: string;
    p3Desc: string;
    p4Title: string;
    p4Desc: string;
    p5Title: string;
    p5Desc: string;
  };

  // Footer
  footer: {
    mission: string;
    platform: string;
    legal: string;
    sovereignNotice: string;
    allRightsReserved: string;
    terms: string;
    privacy: string;
    disclaimer: string;
    systemStatus: string;
  };

  // Citizen Dashboard Common & Overview
  dashboard: {
    overview: string;
    verifyClaim: string;
    history: string;
    sources: string;
    welcomeBack: string;
    citizenWorkspace: string;
    accountSubtitle: string;
    totalAudited: string;
    supportedClaims: string;
    refutedClaims: string;
    pendingScrutiny: string;
    recentActivity: string;
    quickVerification: string;
    quickVerifyPlaceholder: string;
    verifyButton: string;
    viewAllHistory: string;
    totalAuditedDesc: string;
    synthesizedReportsDesc: string;
    confirmedByGazettesDesc: string;
    refutedClaimsDesc: string;
    emptyStateTitle: string;
    emptyStateDesc: string;
    tryExamples: string;
  };

  // Verification Workspace
  workspace: {
    title: string;
    subtitle: string;
    tabText: string;
    tabImage: string;
    tabPdf: string;
    tabUrl: string;
    intakePlaceholder: string;
    verifyButton: string;
    verifying: string;
    guidelinesTitle: string;
    resultTitle: string;
    noClaimEntered: string;
    examplesLabel: string;
    clearButton: string;
    inputLabel: string;
    categoryLabel: string;
    charCountHint: string;
    privacyNotice: string;
    verifyWithGovVerify: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    step4Title: string;
    step4Desc: string;
    categories: {
      all: string;
      scheme: string;
      announcement: string;
      eligibility: string;
      policy: string;
      other: string;
    };
  };

  // Verification History
  history: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    allStatus: string;
    statusSupported: string;
    statusContradicted: string;
    statusInsufficient: string;
    dateCol: string;
    claimCol: string;
    verdictCol: string;
    actionsCol: string;
    noRecords: string;
    deleteRecord: string;
    viewReport: string;
    paginationPage: string;
    paginationOf: string;
    statusCompleted: string;
    statusProcessing: string;
    statusQueued: string;
    statusFailed: string;
    allFindings: string;
    findingSupported: string;
    findingPartiallySupported: string;
    findingContradicted: string;
    findingInsufficient: string;
    searchBtn: string;
    retryBtn: string;
    showingPage: string;
    totalRecords: string;
    prevPage: string;
    nextPage: string;
    deleteConfirm: string;
  };

  // Verification Result Detail
  resultDetail: {
    title: string;
    subtitle: string;
    verdictBadge: string;
    confidence: string;
    explanationTitle: string;
    assertionsTitle: string;
    citationsTitle: string;
    backButton: string;
    printReport: string;
    reVerify: string;
    statutoryDisclaimer: string;
    evaluatedStatement: string;
    auditedVerdict: string;
    modelAgreement: string;
    confidenceLabel: string;
    summaryTitle: string;
    whyThisResult: string;
    whatWeFound: string;
    evidenceTitle: string;
    recommendedActions: string;
    technicalDetails: string;
    shareBtn: string;
    copiedBtn: string;
    printBtn: string;
    newCheckBtn: string;
    copyBtn: string;
    breadcrumbVerify: string;
    breadcrumbResult: string;
    breadcrumbDashboard: string;
    checksOut: string;
    needsClarification: string;
    contradicted: string;
    noCitations: string;
  };

  // Sources & Evidence Directory
  sources: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    allDomains: string;
    authorityCol: string;
    tierCol: string;
    sampleEvidenceCol: string;
    noSources: string;
    officialBadge: string;
    openPortal: string;
  };

  // Scheme Discovery Section
  schemes: {
    sectionBadge: string;
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    searchButton: string;
    popularLabel: string;
    popularPills: {
      collegeScholarship: string;
      farmerSupport: string;
      solarPump: string;
      womenEntrepreneurs: string;
      healthCoverage: string;
      businessLoan: string;
    };
    filters: {
      allIndia: string;
      centralOnly: string;
      maharashtra: string;
      allCategories: string;
      allStatuses: string;
      resetFilters: string;
    };
    resultsCount: string;
    sovereignRepositories: string;
    noSchemesFound: string;
    noSchemesMessage: string;
    detailsButton: string;
    checkEligibility: string;
    applicationAssistance: string;
    officialPortal: string;
    statusActive: string;
    statusUpcoming: string;
    statusClosed: string;
  };

  // Scheme Detail Modal
  schemeDetail: {
    overviewTab: string;
    eligibilityTab: string;
    documentsTab: string;
    roadmapTab: string;
    checkerTab: string;
    benefitsTitle: string;
    criteriaTitle: string;
    documentsTitle: string;
    portalTitle: string;
    verifyClaimAction: string;
    closeButton: string;
    ministryLabel: string;
    jurisdictionLabel: string;
    stateLabel: string;
  };

  // Eligibility Engine (Phase 6)
  eligibility: {
    modalTitle: string;
    step1Privacy: string;
    step2Profile: string;
    step3ConditionAudit: string;
    step4DocReadiness: string;
    step5Roadmap: string;
    step6Alternatives: string;
    privacyNoticeTitle: string;
    privacyNoticeBody: string;
    noAadhaarGuarantee: string;
    evaluationSummaryTitle: string;
    statusPotentiallyEligible: string;
    statusCriteriaUnmet: string;
    statusInsufficientInfo: string;
    conditionSatisfied: string;
    conditionNotSatisfied: string;
    conditionUnknown: string;
    conditionNotApplicable: string;
    ageLabel: string;
    stateLabel: string;
    incomeLabel: string;
    educationLabel: string;
    occupationLabel: string;
    landholderLabel: string;
    landholdingSize: string;
    businessOwnerLabel: string;
    casteCategoryLabel: string;
    genderLabel: string;
    collegeEnrolledLabel: string;
    kutchaHouseLabel: string;
    electricityConnectionLabel: string;
    evaluateButton: string;
    reEvaluateButton: string;
    disclaimer: string;
  };

  // Application Guidance & Roadmap (Phase 7)
  guidance: {
    modalTitle: string;
    tabRoadmap: string;
    tabDocuments: string;
    tabStatus: string;
    tabAssistant: string;
    applicationMethod: string;
    onlineMethod: string;
    offlineMethod: string;
    hybridMethod: string;
    verifiedPortal: string;
    unverifiedPortal: string;
    openOfficialPortal: string;
    prepareDocuments: string;
    applicationWindow: string;
    submissionAuthority: string;
    onlinePathwayTitle: string;
    offlinePathwayTitle: string;
    approvalStagesTitle: string;
    helpdeskTitle: string;
    verifiedSourcesTitle: string;
    statutoryDisclaimer: string;
    docReadinessTitle: string;
    docsReadyCount: string;
    markReady: string;
    markedReady: string;
    mandatory: string;
    optional: string;
    issuedBy: string;
    formatReq: string;
    validityReq: string;
    obtainVia: string;
    docPrivacyNotice: string;
    selectStatusLabel: string;
    statusMeaningTitle: string;
    recommendedNextSteps: string;
    trackingChannelsTitle: string;
    appealPathwayTitle: string;
    statusDisclaimer: string;
    generalGuidance: string;
    tabChecklist: string;
    openPortal: string;
  };

  // AI Application Assistant
  assistant: {
    welcomeMessage: string;
    promptSuggestions: {
      mandatoryDocs: string;
      cscApply: string;
      timeline: string;
      trackStatus: string;
    };
    groundedBadge: string;
    unverifiedBadge: string;
    citationsLabel: string;
    consultingNotice: string;
    inputPlaceholder: string;
    askButton: string;
    piiWarningAadhaar: string;
    piiWarningPan: string;
    piiWarningCreds: string;
    disclaimer: string;
  };

  // Voice Citizen Assistant
  voice: {
    title: string;
    subtitle: string;
    startRecording: string;
    stopRecording: string;
    listening: string;
    processing: string;
    micPermissionDenied: string;
    micUnsupported: string;
    noSpeechDetected: string;
    retryRecording: string;
    detectingSpeech: string;
    micNotFound: string;
    editTranscriptNotice: string;
    sendQuery: string;
    clearTranscript: string;
    inputPlaceholder: string;
    speechSpeed: string;
    playingAudio: string;
    pauseAudio: string;
    resumeAudio: string;
    stopAudio: string;
    quickPromptsTitle: string;
    prompts: {
      discovery: string;
      eligibility: string;
      application: string;
      verification: string;
    };
    privacyBadge: string;
    speakPrompt: string;
    greeting: string;
    notSupported: string;
    assistantSpeaking: string;
    speechActive: string;
    lifecycle: {
      requestingPermission: string;
      verifyingMic: string;
      listening: string;
      processing: string;
      submitting: string;
      responding: string;
      transcriptReady: string;
    };
  };

  // Verification Console (Public Home)
  console: {
    title: string;
    authoritativeBadge: string;
    authenticatedCitizen: string;
    publicAccess: string;
    tabClaim: string;
    tabDocument: string;
    tabUrl: string;
    claimPlaceholder: string;
    verifyButton: string;
    verifying: string;
    queuedBadge: string;
    queuedTitle: string;
    queuedDesc: string;
    requestId: string;
    copyId: string;
    copiedId: string;
    downloadReport: string;
    urlPlaceholder: string;
    inspectUrlButton: string;
    inspectingUrl: string;
    examplesLabel: string;
    clearButton: string;
  };

  // Category Explorer
  categoryExplorer: {
    badge: string;
    title: string;
    subtitle: string;
    exploreBtn: string;
  };

  // Trust Section
  trustSection: {
    t1Title: string;
    t1Desc: string;
    t2Title: string;
    t2Desc: string;
    t3Title: string;
    t3Desc: string;
    t4Title: string;
    t4Desc: string;
  };

  // Evidence Explainer
  evidenceExplainer: {
    badge: string;
    title: string;
    subtitle: string;
    sampleInputTitle: string;
    sampleInputType: string;
    sampleInputText: string;
    breakdownTitle: string;
    breakdownDesc: string;
    crosscheckTitle: string;
    crosscheckDesc: string;
  };

  // Example Claims
  exampleClaims: {
    badge: string;
    title: string;
    subtitle: string;
    clickToVerify: string;
  };

  // FAQ Section
  faqSection: {
    badge: string;
    title: string;
    subtitle: string;
  };

  // CTA Section
  ctaSection: {
    badge: string;
    title: string;
    subtitle: string;
    getStarted: string;
    reviewPrinciples: string;
  };

  // Action Guidance
  actionGuidance: {
    title: string;
    subtitle: string;
    officialPortalNotice: string;
    grievanceNotice: string;
    safePracticesNotice: string;
  };

  // Status Guide
  statusGuide: {
    title: string;
    subtitle: string;
    notStarted: string;
    documentsPending: string;
    readyToApply: string;
    submitted: string;
    underReview: string;
    approved: string;
    rejected: string;
    unknown: string;
  };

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
    sovereignFactVerification: string;
    extractionNotice: string;
    dismissError: string;
    uploadDocAria: string;
    fileTypesAllowed: string;
    fileTypesDetailed: string;
    removeDocServerAria: string;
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

  // Government Schemes Discovery Portal
  schemesPortal: {
    navLabel: string;
    navDescription: string;
    title: string;
    subtitle: string;
    heroHeading: string;
    heroDescription: string;
    heroBadge: string;
    searchPlaceholder: string;
    searchButton: string;
    featuredSpotlight: string;
    statTotal: string;
    statVerified: string;
    statCentral: string;
    statMaharashtra: string;
    statCategories: string;
    lastChecked: string;
    categoriesTitle: string;
    categoriesSubtitle: string;
    allCategories: string;
    catEducation: string;
    catAgriculture: string;
    catHealth: string;
    catWomen: string;
    catEmployment: string;
    catHousing: string;
    catBusiness: string;
    catFinancial: string;
    catSocial: string;
    catPension: string;
    schemeCountUnit: string;
    featuredTitle: string;
    featuredSubtitle: string;
    latestTitle: string;
    latestSubtitle: string;
    directoryTitle: string;
    directorySubtitle: string;
    sortLatest: string;
    sortUpdated: string;
    sortAlphabetical: string;
    sortRelevance: string;
    filterGovernment: string;
    filterAllGov: string;
    filterCentral: string;
    filterState: string;
    filterStateLabel: string;
    filterAllStates: string;
    filterMaharashtra: string;
    filterOtherStates: string;
    filterCategory: string;
    filterBeneficiary: string;
    filterAllBeneficiaries: string;
    benStudents: string;
    benFarmers: string;
    benWomen: string;
    benArtisans: string;
    benEntrepreneurs: string;
    benSeniorCitizens: string;
    filterStatus: string;
    filterAllStatuses: string;
    filterRecentlyUpdated: string;
    resetFilters: string;
    viewAllTab: string;
    viewSavedTab: string;
    centralLabel: string;
    stateLabel: string;
    jointLabel: string;
    allIndia: string;
    exploreButton: string;
    departmentLabel: string;
    applicabilityLabel: string;
    benefitsLabel: string;
    lastUpdatedLabel: string;
    lastVerifiedLabel: string;
    launchDateLabel: string;
    deadlineLabel: string;
    notSpecifiedOfficial: string;
    statusVerified: string;
    statusDiscovered: string;
    statusUnderReview: string;
    statusOutdated: string;
    statusRejected: string;
    schemeActive: string;
    schemeUpcoming: string;
    schemeClosed: string;
    schemeDiscontinued: string;
    saveScheme: string;
    savedScheme: string;
    shareScheme: string;
    linkCopied: string;
    backToSchemes: string;
    overviewTab: string;
    eligibilityTab: string;
    documentsTab: string;
    applyTab: string;
    sourcesTab: string;
    mandatoryCriteria: string;
    optionalCriteria: string;
    officialChecklistNote: string;
    onlineProcess: string;
    offlineProcess: string;
    cscNote: string;
    importantDates: string;
    applicationStart: string;
    applicationWindow: string;
    officialLinksTitle: string;
    sourceEvidenceTitle: string;
    underReviewWarning: string;
    publishedBy: string;
    publicationDate: string;
    retrievedAt: string;
    verifiedAt: string;
    supportingExcerpt: string;
    versionHistoryTitle: string;
    checkEligibilityBtn: string;
    howToApplyBtn: string;
    askVoiceBtn: string;
    openOfficialPortal: string;
    schemeNotFoundTitle: string;
    schemeNotFoundDesc: string;
    noSchemesTitle: string;
    noSchemesDesc: string;
    retryBtn: string;
    showingRange: string;
    previousPage: string;
    nextPage: string;
    signInToSaveNotice: string;
    adminConsoleBtn: string;
    adminTitle: string;
    adminSubtitle: string;
    triggerMonitorBtn: string;
    monitoringRunning: string;
    queueAll: string;
    queueDiscovered: string;
    queueUnderReview: string;
    queueVerified: string;
    queueOutdated: string;
    queueRejected: string;
    approveBtn: string;
    rejectBtn: string;
    markOutdatedBtn: string;
    editBtn: string;
    saveChangesBtn: string;
    cancelBtn: string;
    reasonPlaceholder: string;
    jobsTitle: string;
    changesTitle: string;
    sourcesMonitoredTitle: string;
    noPendingItems: string;
    accessDeniedTitle: string;
    accessDeniedDesc: string;
  };

  // Phase 11: Citizen Notification Center
  notifications: {
    bellLabel: string;
    unreadLabel: string;
    viewAllBtn: string;
    markReadBtn: string;
    markAllReadBtn: string;
    deleteBtn: string;
    noRecentNotifications: string;
    pageTitle: string;
    pageSubtitle: string;
    filterAll: string;
    filterUnread: string;
    filterRead: string;
    filterNewSchemes: string;
    filterSchemeUpdates: string;
    allCategoriesOption: string;
    catNewScheme: string;
    catSchemeUpdate: string;
    catEligibilityChange: string;
    catBenefitChange: string;
    catDeadlineUpdate: string;
    catDocumentChange: string;
    catGovernmentNotice: string;
    readBadge: string;
    unreadBadge: string;
    verifiedSourceBadge: string;
    outdatedBadge: string;
    relatedSchemeLabel: string;
    viewSchemeBtn: string;
    viewOfficialSourceBtn: string;
    emptyTitle: string;
    emptyDescription: string;
    errorLoad: string;
    retryBtn: string;
    preferencesBtn: string;
    preferencesTitle: string;
    preferencesSubtitle: string;
    prefEnabled: string;
    prefNewSchemes: string;
    prefSchemeUpdates: string;
    prefEligibility: string;
    prefBenefits: string;
    prefDeadlines: string;
    prefDocuments: string;
    prefStatesLabel: string;
    prefCategoriesLabel: string;
    prefStateAllIndia: string;
    prefStateMaharashtra: string;
    prefSaveBtn: string;
    prefSavedNotice: string;
    prefNoAutoPushNotice: string;
    paginationShowing: string;
    prevBtn: string;
    nextBtn: string;
    signInRequiredTitle: string;
    signInRequiredDesc: string;
  };
}
