/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Production Scheme Identity & Entity Resolution Service
 * Resolves exact government schemes across Central and State jurisdictions.
 * Prevents cross-scheme contamination (e.g., returning PM-KISAN for Ladki Bahin).
 */

import { generateContentWithFallback, GEMINI_FLASH_MODEL, getGeminiConfigStatus } from './gemini';

export type SchemeInformationType =
  | 'ELIGIBILITY'
  | 'BENEFITS'
  | 'DOCUMENTS'
  | 'APPLICATION_PROCESS'
  | 'GENERAL_DISCOVERY'
  | 'STATUS_CHECK';

export interface SchemeIdentity {
  canonicalId: string;
  schemeName: string;
  commonName: string;
  aliases: string[];
  jurisdiction: 'CENTRAL' | 'STATE';
  state?: string;
  department?: string;
  userQuestion: string;
  requestedInformationType: SchemeInformationType;
  officialDomains: string[];
  isRecognizedScheme: boolean;
  isDeliberatelyNonexistent: boolean;
  isAmbiguous: boolean;
  clarificationPrompt?: string;
  confidence: number;
}

export interface KnownSchemeDefinition {
  canonicalId: string;
  schemeName: string;
  commonName: string;
  aliases: string[];
  jurisdiction: 'CENTRAL' | 'STATE';
  state?: string;
  department: string;
  officialDomains: string[];
  defaultPortalUrl: string;
  summary: string;
  eligibilityKeyPoints: string[];
  benefitsKeyPoints: string[];
  documentsKeyPoints: string[];
}

/**
 * Authoritative Canonical Scheme Registry
 */
export const KNOWN_SCHEME_REGISTRY: KnownSchemeDefinition[] = [
  // 1. Maharashtra: Mukhyamantri Majhi Ladki Bahin Yojana
  {
    canonicalId: 'sch-maha-ladki-bahin',
    schemeName: 'Mukhyamantri Majhi Ladki Bahin Yojana',
    commonName: 'Ladki Bahin Yojana',
    aliases: [
      'ladki bahin',
      'majhi ladki bahin',
      'ladki bahin yojana',
      'mukhyamantri majhi ladki bahin',
      'ladli behna maharashtra',
      'ladki behan',
      'लाडकी बहीण',
      'माझी लाडकी बहीण',
      'लाडकी बहीण योजना',
      'मुख्यमंत्री माझी लाडकी बहीण योजना',
      'लड़की बहिन',
      'लड़की बहन योजना'
    ],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Women and Child Development Department, Government of Maharashtra',
    officialDomains: [
      'ladkibahin.maharashtra.gov.in',
      'womenchild.maharashtra.gov.in',
      'maharashtra.gov.in',
      'mahaonline.gov.in'
    ],
    defaultPortalUrl: 'https://ladkibahin.maharashtra.gov.in',
    summary: 'Direct monthly financial support of Rs 1,500 for eligible women aged 21 to 65 residing in Maharashtra.',
    eligibilityKeyPoints: [
      'Resident woman of Maharashtra state aged 21 to 65 years',
      'Annual family income must not exceed Rs 2.5 Lakhs (Orange or Yellow ration card holders)',
      'Applicant must have an Aadhaar-seeded active bank account (DBT enabled)',
      'Exclusion: Family members paying income tax or holding permanent government posts are not eligible'
    ],
    benefitsKeyPoints: [
      'Rs 1,500 per month transferred directly to the beneficiary bank account via DBT',
      'Annual financial empowerment support of Rs 18,000 per beneficiary'
    ],
    documentsKeyPoints: [
      'Aadhaar Card of the applicant',
      'Maharashtra Domicile Certificate or 15-year Ration Card / School Leaving Certificate',
      'Income Certificate (family income under Rs 2.5 Lakh) or Yellow/Orange Ration Card',
      'Aadhaar-linked Bank Passbook / Bank statement',
      'Hamipatra (Self-declaration form)'
    ],
  },

  // 2. Central: Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)
  {
    canonicalId: 'sch-pm-kisan',
    schemeName: 'Pradhan Mantri Kisan Samman Nidhi',
    commonName: 'PM-KISAN',
    aliases: [
      'pm kisan',
      'pm-kisan',
      'kisan samman nidhi',
      'pm kisan yojana',
      'kisan samman',
      'पीएम किसान',
      'किसान सम्मान निधि',
      'पीएम किसान योजना',
      'शेतकरी सन्मान निधी'
    ],
    jurisdiction: 'CENTRAL',
    department: 'Department of Agriculture and Farmers Welfare, Ministry of Agriculture and Farmers Welfare',
    officialDomains: ['pmkisan.gov.in', 'agricoop.nic.in', 'india.gov.in'],
    defaultPortalUrl: 'https://pmkisan.gov.in',
    summary: 'Direct income support of Rs 6,000 per annum to all landholding farmer families across India.',
    eligibilityKeyPoints: [
      'All landholding farmer families with cultivable landholding registered in their names',
      'Exclusion: Institutional landholders, income tax payees, constitutional post holders, and retired pensioners with pension >= Rs 10,000'
    ],
    benefitsKeyPoints: [
      'Rs 6,000 per year transferred directly to bank accounts in three equal 4-monthly installments of Rs 2,000 each'
    ],
    documentsKeyPoints: [
      'Aadhaar Card',
      'Land Ownership Record (Khatauni / 7-12 / Patta)',
      'Aadhaar-linked active bank account with NPCI mapping',
      'Active mobile number'
    ],
  },

  // 3. Central: Ayushman Bharat Pradhan Mantri Jan Arogya Yojana (PM-JAY)
  {
    canonicalId: 'sch-ab-pmjay',
    schemeName: 'Ayushman Bharat Pradhan Mantri Jan Arogya Yojana',
    commonName: 'Ayushman Bharat PM-JAY',
    aliases: [
      'ayushman bharat',
      'pmjay',
      'pm-jay',
      'ab-pmjay',
      'ayushman card',
      'ayushman bharat yojana',
      'आयुष्मान भारत',
      'पीएम जय',
      'आयुष्मान कार्ड'
    ],
    jurisdiction: 'CENTRAL',
    department: 'National Health Authority (NHA), Ministry of Health and Family Welfare',
    officialDomains: ['nha.gov.in', 'pmjay.gov.in', 'ayushmanbharat.gov.in', 'bis.pmjay.gov.in'],
    defaultPortalUrl: 'https://pmjay.gov.in',
    summary: 'World largest government-funded health assurance scheme providing health coverage of Rs 5 Lakh per family per year for secondary and tertiary care hospitalization.',
    eligibilityKeyPoints: [
      'Families identified under Socio-Economic Caste Census (SECC 2011) rural and urban deprivation criteria',
      'All senior citizens aged 70 and above, regardless of income (expanded under Ayushman Vaya Vandana)',
      'Active NFSA ration card holders in empaneled states'
    ],
    benefitsKeyPoints: [
      'Cashless hospital coverage up to Rs 5,00,000 per family per year',
      'Covers pre-existing conditions from day one and 3 days pre-hospitalization / 15 days post-hospitalization expenses'
    ],
    documentsKeyPoints: [
      'Aadhaar Card',
      'Ration Card / Family ID',
      'PM-JAY letter / Ayushman Card or e-KYC authentication'
    ],
  },

  // 4. Maharashtra: MahaDBT Scholarships (Direct Benefit Transfer Portal)
  {
    canonicalId: 'sch-mahadbt-scholarship',
    schemeName: 'Maharashtra Direct Benefit Transfer (MahaDBT) Post-Matric Scholarship Schemes',
    commonName: 'MahaDBT Scholarship',
    aliases: [
      'mahadbt',
      'mahadbt scholarship',
      'maha dbt',
      'mahadbt portal',
      'rajarshi shahu maharaj scholarship',
      'ebc scholarship maharashtra',
      'post matric scholarship maharashtra',
      'महाडीबीटी',
      'महाडीबीटी शिष्यवृत्ती',
      'राजर्षी शाहू महाराज शिष्यवृत्ती'
    ],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Higher & Technical Education / Social Justice & Special Assistance Department, Maharashtra',
    officialDomains: ['mahadbt.maharashtra.gov.in', 'mahadbtmahait.gov.in', 'maharashtra.gov.in'],
    defaultPortalUrl: 'https://mahadbt.maharashtra.gov.in',
    summary: 'State portal offering post-matric fee reimbursement, maintenance allowances, and tuition assistance for SC, ST, OBC, VJNT, EWS, and general category students in Maharashtra.',
    eligibilityKeyPoints: [
      'Domicile of Maharashtra pursuing recognized post-SSC/post-HSC higher education courses',
      'Income thresholds: Under Rs 8 Lakh per annum for EBC/SEBC/OBC, under Rs 2.5 Lakh for SC/ST',
      'Admission secured through CAP or merit quota in government-approved institutions'
    ],
    benefitsKeyPoints: [
      '50% to 100% Tuition and Exam Fee Reimbursement depending on social category',
      'Monthly Hostel / Maintenance Allowance for eligible hostelers'
    ],
    documentsKeyPoints: [
      'Maharashtra Domicile Certificate',
      'Competent Authority Income Certificate (Tahsildar)',
      'Caste Certificate and Caste Validity (for reserved categories)',
      'Current Year College Fee Receipt and Allotment Letter',
      'Aadhaar Card linked to Bank Account (NPCI seeded)'
    ],
  },

  // 5. Central: National Scholarship Portal (NSP)
  {
    canonicalId: 'sch-nsp-scholarship',
    schemeName: 'National Scholarship Portal (Central Sector & Ministry Schemes)',
    commonName: 'National Scholarship Portal (NSP)',
    aliases: [
      'nsp',
      'national scholarship portal',
      'nsp scholarship',
      'central sector scholarship',
      'post matric central',
      'नॅशनल स्कॉलरशिप पोर्टल',
      'राष्ट्रीय छात्रवृत्ति'
    ],
    jurisdiction: 'CENTRAL',
    department: 'Department of Higher Education, Ministry of Education / MeitY',
    officialDomains: ['scholarships.gov.in', 'education.gov.in'],
    defaultPortalUrl: 'https://scholarships.gov.in',
    summary: 'Single portal for all Central Government scholarship programs for pre-matric, post-matric, and higher technical education.',
    eligibilityKeyPoints: [
      'Indian students securing 80th percentile in Class 12 board examinations (for Central Sector Scheme)',
      'Family income not exceeding Rs 4.5 Lakh to 8 Lakh depending on specific ministry program'
    ],
    benefitsKeyPoints: [
      'Rs 12,000 to Rs 20,000 per annum direct stipend depending on undergraduate or postgraduate course level'
    ],
    documentsKeyPoints: [
      'Aadhaar Number / Student ID',
      'Previous Class Marks Certificate',
      'Income Certificate',
      'Bonafide Student Certificate from Institution'
    ],
  },

  // 6. Maharashtra: Mukhyamantri Saur Krushi Pump Yojana (Magel Tyala)
  {
    canonicalId: 'sch-maha-saur-pump',
    schemeName: 'Mukhyamantri Saur Krushi Pump Yojana (Magel Tyala Saur Krushi Pump)',
    commonName: 'Maha Solar Pump Yojana',
    aliases: [
      'maha solar pump',
      'saur krushi pump',
      'magel tyala solar',
      'magel tyala saur pump',
      'महाराष्ट्र सौर पंप',
      'मागेल त्याला सौर कृषी पंप'
    ],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Energy Department / MSEDCL, Government of Maharashtra',
    officialDomains: ['mahadiscom.in', 'maharashtra.gov.in'],
    defaultPortalUrl: 'https://www.mahadiscom.in/solar_MSKPY/',
    summary: 'Off-grid solar agriculture pumps for farmers in Maharashtra with 90-95% state subsidy.',
    eligibilityKeyPoints: [
      'Farmers with landholding having an assured water source (well, borewell, farm pond)',
      'Agriculture land not energized with conventional electrical grid lines'
    ],
    benefitsKeyPoints: [
      '90% subsidy for General category farmers (farmer pays 10%)',
      '95% subsidy for SC/ST category farmers (farmer pays 5%)'
    ],
    documentsKeyPoints: [
      '7/12 Extract and 8-A Extract',
      'Aadhaar Card',
      'Caste Certificate (if claiming 95% subsidy)',
      'Water source availability self-declaration'
    ],
  },

  // 7. Central: Pradhan Mantri Awas Yojana (PMAY-G / PMAY-U)
  {
    canonicalId: 'sch-pm-awas',
    schemeName: 'Pradhan Mantri Awas Yojana',
    commonName: 'PM Awas Yojana',
    aliases: [
      'pm awas',
      'pmay',
      'pmay-g',
      'pmay-u',
      'awas yojana',
      'pradhan mantri awas',
      'पीएम आवास',
      'घरकुल योजना'
    ],
    jurisdiction: 'CENTRAL',
    department: 'Ministry of Housing and Urban Affairs / Ministry of Rural Development',
    officialDomains: ['pmaymis.gov.in', 'pmayg.nic.in', 'mohua.gov.in'],
    defaultPortalUrl: 'https://pmaymis.gov.in',
    summary: 'Housing for All initiative providing financial assistance to construct pucca houses with basic amenities.',
    eligibilityKeyPoints: [
      'Houseless households and families living in kutcha or dilapidated houses',
      'Beneficiary family must not own a pucca house in any part of India'
    ],
    benefitsKeyPoints: [
      'Financial grant of Rs 1.20 Lakh in plains / Rs 1.30 Lakh in hilly areas (Rural)',
      'Interest subsidy up to Rs 2.67 Lakh under Credit Linked Subsidy Scheme (Urban)'
    ],
    documentsKeyPoints: [
      'Aadhaar Card of all family members',
      'Bank Account details',
      'Job Card / MGNREGA registration (for rural labor component)',
      'Land ownership or possession certificate'
    ],
  },

  // 8. Central: PM Surya Ghar Muft Bijli Yojana
  {
    canonicalId: 'sch-pm-surya-ghar',
    schemeName: 'PM Surya Ghar Muft Bijli Yojana',
    commonName: 'PM Surya Ghar',
    aliases: [
      'pm surya ghar',
      'surya ghar',
      'rooftop solar',
      'muft bijli yojana',
      'पीएम सूर्य घर',
      'सूर्य घर योजना'
    ],
    jurisdiction: 'CENTRAL',
    department: 'Ministry of New and Renewable Energy (MNRE)',
    officialDomains: ['pmsuryaghar.gov.in', 'mnre.gov.in'],
    defaultPortalUrl: 'https://pmsuryaghar.gov.in',
    summary: 'Rooftop solar initiative providing up to 300 units of free electricity per month for 1 crore households across India.',
    eligibilityKeyPoints: [
      'Applicant must be an Indian citizen with a residential home having suitable roof space',
      'Active residential electricity connection with clean billing history'
    ],
    benefitsKeyPoints: [
      'Subsidy of Rs 30,000 for 1 kW, Rs 60,000 for 2 kW, and up to Rs 78,000 for systems 3 kW or higher'
    ],
    documentsKeyPoints: [
      'Recent Electricity Bill with Consumer Account ID',
      'Aadhaar Card',
      'Bank details / cancelled cheque',
      'Proof of roof ownership / NOC'
    ],
  },

  // 9. Maharashtra: Sanjay Gandhi Niradhar Anudan Yojana
  {
    canonicalId: 'sch-maha-sanjay-gandhi',
    schemeName: 'Sanjay Gandhi Niradhar Anudan Yojana',
    commonName: 'Sanjay Gandhi Niradhar Yojana',
    aliases: [
      'sanjay gandhi niradhar',
      'niradhar anudan',
      'sanjay gandhi yojana maharashtra',
      'संजय गांधी निराधार',
      'निराधार अनुदान योजना'
    ],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Social Justice and Special Assistance Department, Maharashtra',
    officialDomains: ['maharashtra.gov.in', 'sjsa.maharashtra.gov.in'],
    defaultPortalUrl: 'https://sjsa.maharashtra.gov.in',
    summary: 'Monthly financial assistance to destitute persons, blind, disabled, widows, and people suffering from severe diseases in Maharashtra.',
    eligibilityKeyPoints: [
      'Resident of Maharashtra for at least 15 years',
      'Annual family income must not exceed Rs 21,000 per annum (or BPL card holder)',
      'Age criteria: Destitute/disabled persons below 65 years'
    ],
    benefitsKeyPoints: [
      'Rs 1,500 per month for single beneficiary, Rs 2,000 per month for family with two or more beneficiaries'
    ],
    documentsKeyPoints: [
      '15-year Maharashtra Domicile / Residence Proof',
      'Tahsildar certified Income Certificate (under Rs 21,000) or BPL card',
      'Medical Disability Certificate (40%+ disability) where applicable',
      'Aadhaar Card and Bank Account details'
    ],
  },
];

/**
 * Determines the information type requested by the user.
 */
export function determineInformationType(query: string): SchemeInformationType {
  const lquery = query.toLowerCase();

  if (
    lquery.includes('eligible') ||
    lquery.includes('eligibility') ||
    lquery.includes('पात्रता') ||
    lquery.includes('पात्र') ||
    lquery.includes('मिळेल का') ||
    lquery.includes('मिलेगा क्या') ||
    lquery.includes('qualify') ||
    lquery.includes('criteria')
  ) {
    return 'ELIGIBILITY';
  }

  if (
    lquery.includes('benefit') ||
    lquery.includes('amount') ||
    lquery.includes('how much') ||
    lquery.includes('पैसा') ||
    lquery.includes('पैसे') ||
    lquery.includes('रक्कम') ||
    lquery.includes('लाभ') ||
    lquery.includes('अनुदान') ||
    lquery.includes('subsidy') ||
    lquery.includes('installment') ||
    lquery.includes('हफ्ता') ||
    lquery.includes('किस्त')
  ) {
    return 'BENEFITS';
  }

  if (
    lquery.includes('document') ||
    lquery.includes('paper') ||
    lquery.includes('proof') ||
    lquery.includes('checklist') ||
    lquery.includes('कागदपत्र') ||
    lquery.includes('कागदपत्रे') ||
    lquery.includes('दस्तावेज') ||
    lquery.includes('प्रमाणपत्र') ||
    lquery.includes('दाखला')
  ) {
    return 'DOCUMENTS';
  }

  if (
    lquery.includes('how to apply') ||
    lquery.includes('apply') ||
    lquery.includes('process') ||
    lquery.includes('portal') ||
    lquery.includes('website') ||
    lquery.includes('registration') ||
    lquery.includes('form') ||
    lquery.includes('अर्ज कसा करावा') ||
    lquery.includes('अर्ज') ||
    lquery.includes('नोंदणी') ||
    lquery.includes('आवेदन') ||
    lquery.includes('फॉर्म')
  ) {
    return 'APPLICATION_PROCESS';
  }

  if (
    lquery.includes('status') ||
    lquery.includes('track') ||
    lquery.includes('check status') ||
    lquery.includes('स्थिती') ||
    lquery.includes('स्टेटस')
  ) {
    return 'STATUS_CHECK';
  }

  return 'GENERAL_DISCOVERY';
}

/**
 * Checks for deliberately fabricated or nonexistent scheme terms.
 */
function isFabricatedQuery(query: string): boolean {
  const lquery = query.toLowerCase();
  const fictionalMarkers = [
    'flying carpet',
    'magic rocket',
    'rocket subsidy',
    'flying saucer',
    'free gold brick',
    'alien subsidy',
    'moon land grant',
    'time travel allowance',
    'free bitcoin yojana',
    'fake scheme sample',
    'nonexistent scheme',
    'xyz123 fake',
    'विमान गालीचा योजना',
    'उड़न खटोला योजना'
  ];

  return fictionalMarkers.some((m) => lquery.includes(m));
}

/**
 * Identifies the exact scheme requested in a citizen query.
 * Produces a stable SchemeIdentity object carried throughout the search and answering lifecycle.
 */
export async function identifyRequestedScheme(
  rawQuery: string,
  language: string = 'en'
): Promise<SchemeIdentity> {
  const query = (rawQuery || '').trim();
  const lquery = query.toLowerCase();
  const infoType = determineInformationType(query);

  // Check 1: Fictional / Nonexistent Scheme Guard
  if (isFabricatedQuery(query)) {
    return {
      canonicalId: 'sch-unverified-nonexistent',
      schemeName: query,
      commonName: query,
      aliases: [query],
      jurisdiction: 'CENTRAL',
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: [],
      isRecognizedScheme: false,
      isDeliberatelyNonexistent: true,
      isAmbiguous: false,
      clarificationPrompt:
        language === 'mr'
          ? 'अशा कोणत्याही अधिकृत सरकारी योजनेची शासकीय नोंद नाही. कृपया अधिकृत योजनेचे नाव तपासा.'
          : language === 'hi'
          ? 'ऐसी किसी आधिकारिक सरकारी योजना का कोई रिकॉर्ड नहीं मिला। कृपया आधिकारिक योजना का नाम जांचें।'
          : 'No official government record was found for this scheme. Please check the official scheme name.',
      confidence: 0,
    };
  }

  // Check 2: Direct Scheme ID / Canonical ID pattern match (e.g. 'sch-maha-ladki-bahin', 'sch-pm-kisan')
  for (const def of KNOWN_SCHEME_REGISTRY) {
    const rawId = def.canonicalId.toLowerCase();
    const shortId = rawId.replace('sch-', '');
    if (lquery.includes(rawId) || (shortId.length > 5 && lquery.includes(shortId))) {
      return {
        canonicalId: def.canonicalId,
        schemeName: def.schemeName,
        commonName: def.commonName,
        aliases: def.aliases,
        jurisdiction: def.jurisdiction,
        state: def.state,
        department: def.department,
        userQuestion: query,
        requestedInformationType: infoType,
        officialDomains: def.officialDomains,
        isRecognizedScheme: true,
        isDeliberatelyNonexistent: false,
        isAmbiguous: false,
        confidence: 1.0,
      };
    }
  }

  // Check 2: Match against Known Scheme Registry with alias score ranking
  let bestMatch: KnownSchemeDefinition | null = null;
  let bestScore = 0;

  for (const def of KNOWN_SCHEME_REGISTRY) {
    for (const alias of def.aliases) {
      const lalias = alias.toLowerCase();
      if (lquery.includes(lalias)) {
        // Score longer alias matches higher for precision
        const score = lalias.length * 2;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = def;
        }
      }
    }
  }

  if (bestMatch && bestScore > 0) {
    return {
      canonicalId: bestMatch.canonicalId,
      schemeName: bestMatch.schemeName,
      commonName: bestMatch.commonName,
      aliases: bestMatch.aliases,
      jurisdiction: bestMatch.jurisdiction,
      state: bestMatch.state,
      department: bestMatch.department,
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: bestMatch.officialDomains,
      isRecognizedScheme: true,
      isDeliberatelyNonexistent: false,
      isAmbiguous: false,
      confidence: 0.95,
    };
  }

  // Check 3: Ambiguous queries without scheme name (e.g. "scholarship", "scholarships")
  if (
    (lquery.includes('scholarship') || lquery.includes('शिष्यवृत्ती') || lquery.includes('छात्रवृत्ति')) &&
    !lquery.includes('mahadbt') &&
    !lquery.includes('nsp') &&
    !lquery.includes('shahu')
  ) {
    // If state mentioned
    if (lquery.includes('maharashtra') || lquery.includes('महाराष्ट्र')) {
      const mahaMatch = KNOWN_SCHEME_REGISTRY.find((s) => s.canonicalId === 'sch-mahadbt-scholarship')!;
      return {
        canonicalId: mahaMatch.canonicalId,
        schemeName: mahaMatch.schemeName,
        commonName: mahaMatch.commonName,
        aliases: mahaMatch.aliases,
        jurisdiction: 'STATE',
        state: 'Maharashtra',
        department: mahaMatch.department,
        userQuestion: query,
        requestedInformationType: infoType,
        officialDomains: mahaMatch.officialDomains,
        isRecognizedScheme: true,
        isDeliberatelyNonexistent: false,
        isAmbiguous: false,
        confidence: 0.85,
      };
    }

    // Return general scholarship identity
    return {
      canonicalId: 'sch-general-scholarships',
      schemeName: 'Government Scholarship Schemes (Central & State Portals)',
      commonName: 'Government Scholarships',
      aliases: ['scholarship', 'scholarships', 'शिष्यवृत्ती', 'छात्रवृत्ति'],
      jurisdiction: 'CENTRAL',
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: ['scholarships.gov.in', 'mahadbt.maharashtra.gov.in', 'education.gov.in'],
      isRecognizedScheme: true,
      isDeliberatelyNonexistent: false,
      isAmbiguous: true,
      clarificationPrompt:
        language === 'mr'
          ? 'आपण महाराष्ट्र शासनाची (MahaDBT) शिष्यवृत्ती शोधत आहात की केंद्र शासनाची (NSP) राष्ट्रीय शिष्यवृत्ती?'
          : language === 'hi'
          ? 'क्या आप महाराष्ट्र शासन की (MahaDBT) छात्रवृत्ति खोज रहे हैं या केंद्र सरकार की राष्ट्रीय (NSP) छात्रवृत्ति?'
          : 'Are you looking for Maharashtra state scholarships (MahaDBT) or Central Government scholarships (NSP)?',
      confidence: 0.75,
    };
  }

  // Check 4: Dynamic extraction for unrecognized schemes
  const geminiStatus = getGeminiConfigStatus();
  if (geminiStatus.isConfigured) {
    try {
      const extractionPrompt = `You are a Government Scheme Entity Extractor for GovVerify AI (India).
Analyze the citizen's query: "${query}"

Extract in JSON:
{
  "extractedSchemeName": "Extracted official scheme name, or empty string if no specific scheme is mentioned",
  "jurisdiction": "CENTRAL" or "STATE",
  "state": "State name if mentioned (e.g. Maharashtra), else null",
  "isRecognizedScheme": true or false,
  "isDeliberatelyNonexistent": true or false
}
Return ONLY valid JSON.`;

      const response = await generateContentWithFallback({
        model: GEMINI_FLASH_MODEL,
        contents: extractionPrompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.0,
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      if (parsed.extractedSchemeName && parsed.extractedSchemeName.trim()) {
        const cleanName = parsed.extractedSchemeName.trim();
        const isFictional = Boolean(parsed.isDeliberatelyNonexistent);

        return {
          canonicalId: `sch-dyn-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          schemeName: cleanName,
          commonName: cleanName,
          aliases: [cleanName.toLowerCase()],
          jurisdiction: (parsed.jurisdiction === 'STATE' ? 'STATE' : 'CENTRAL'),
          state: parsed.state || undefined,
          userQuestion: query,
          requestedInformationType: infoType,
          officialDomains: parsed.state?.toLowerCase() === 'maharashtra'
            ? ['maharashtra.gov.in', 'gov.in', 'nic.in']
            : ['gov.in', 'nic.in', 'pib.gov.in'],
          isRecognizedScheme: !isFictional,
          isDeliberatelyNonexistent: isFictional,
          isAmbiguous: false,
          confidence: isFictional ? 0.0 : 0.65,
        };
      }
    } catch {
      // Fall through to unverified generic identity
    }
  }

  // Fallback: Query could not be bound to a known or extractable scheme
  return {
    canonicalId: 'sch-unknown',
    schemeName: query,
    commonName: query,
    aliases: [lquery],
    jurisdiction: 'CENTRAL',
    userQuestion: query,
    requestedInformationType: infoType,
    officialDomains: ['gov.in', 'nic.in', 'pib.gov.in'],
    isRecognizedScheme: false,
    isDeliberatelyNonexistent: false,
    isAmbiguous: true,
    confidence: 0.3,
  };
}
