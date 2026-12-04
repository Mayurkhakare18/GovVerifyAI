/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Production Scheme Identity Resolver Service
 * Resolves exact government schemes across Central and State jurisdictions.
 * Enforces pre-retrieval & post-retrieval identity checks to prevent
 * cross-scheme contamination (e.g., returning PM-KISAN for MahaDBT or Ladki Bahin).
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
  defaultPortalUrl?: string;
  searchScope: string;
  isRecognizedScheme: boolean;
  isDeliberatelyNonexistent: boolean;
  isAmbiguous: boolean;
  clarificationPrompt?: string;
  disambiguationNote?: string;
  confidence: number;
}

export interface KnownSchemeDefinition {
  canonicalId: string;
  schemeName: string;
  commonName: string;
  aliases: string[];
  excludedTerms: string[];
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
      'ladaki bahin',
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
      'लड़की बहन योजना',
    ],
    excludedTerms: ['pm kisan', 'pm-kisan', 'pmkisan', 'kisan samman', 'pm kusum', 'mahadbt', 'ayushman', 'pmjay'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Women and Child Development Department, Government of Maharashtra',
    officialDomains: [
      'ladakibahin.maharashtra.gov.in',
      'maharashtra.gov.in',
      'mahaonline.gov.in',
    ],
    defaultPortalUrl: 'https://ladakibahin.maharashtra.gov.in/',
    summary: 'Direct monthly financial support of Rs 1,500 for eligible women aged 21 to 65 residing in Maharashtra.',
    eligibilityKeyPoints: [
      'Resident woman of Maharashtra state aged 21 to 65 years',
      'Annual family income must not exceed Rs 2.5 Lakhs (or Orange/Yellow ration card holders)',
      'Applicant must have an Aadhaar-seeded active bank account (DBT enabled)',
      'Exclusion: Family members paying income tax or holding permanent government posts are not eligible',
    ],
    benefitsKeyPoints: [
      'Rs 1,500 per month transferred directly to the beneficiary bank account via DBT',
      'Annual financial support of Rs 18,000 per eligible woman',
    ],
    documentsKeyPoints: [
      'Aadhaar Card of the applicant',
      'Maharashtra Domicile Certificate or 15-year Ration Card / School Leaving Certificate',
      'Income Certificate (family income under Rs 2.5 Lakh) or Yellow/Orange Ration Card',
      'Aadhaar-linked Bank Passbook / Bank statement',
      'Hamipatra (Self-declaration form)',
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
      'pmkisan',
      'kisan samman nidhi',
      'pm kisan yojana',
      'pm kisan samman nidhi',
      'kisan samman',
      'पीएम किसान',
      'किसान सम्मान निधि',
      'पीएम किसान योजना',
      'शेतकरी सन्मान निधी',
    ],
    excludedTerms: ['ladki bahin', 'ladaki bahin', 'mahadbt', 'scholarship', 'ayushman', 'pmjay', 'pm kusum', 'solar pump'],
    jurisdiction: 'CENTRAL',
    department: 'Department of Agriculture and Farmers Welfare, Ministry of Agriculture and Farmers Welfare',
    officialDomains: ['pmkisan.gov.in', 'agricoop.nic.in', 'india.gov.in', 'pib.gov.in'],
    defaultPortalUrl: 'https://pmkisan.gov.in/',
    summary: 'Direct income support of Rs 6,000 per year to eligible landholding farmer families across India.',
    eligibilityKeyPoints: [
      'Landholding farmer families with cultivable agricultural land registered in their names',
      'Exclusion: Institutional landholders, income tax payees, constitutional post holders, and retired pensioners with pension Rs 10,000 or more per month are excluded',
    ],
    benefitsKeyPoints: [
      'Rs 6,000 per year transferred directly to bank accounts in three equal 4-monthly installments of Rs 2,000 each',
    ],
    documentsKeyPoints: [
      'Aadhaar Card',
      'Land Ownership Record (Khatauni / 7-12 / Patta)',
      'Aadhaar-linked active bank account with NPCI mapping',
      'Active mobile number',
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
      'आयुष्मान कार्ड',
    ],
    excludedTerms: ['pm kisan', 'pm-kisan', 'ladki bahin', 'mahadbt'],
    jurisdiction: 'CENTRAL',
    department: 'National Health Authority (NHA), Ministry of Health and Family Welfare',
    officialDomains: ['nha.gov.in', 'pmjay.gov.in', 'beneficiary.nha.gov.in', 'ayushmanbharat.gov.in', 'bis.pmjay.gov.in'],
    defaultPortalUrl: 'https://beneficiary.nha.gov.in/',
    summary: 'Government-funded health assurance scheme providing cashless hospital cover of Rs 5 Lakh per family per year.',
    eligibilityKeyPoints: [
      'Families identified under Socio-Economic Caste Census (SECC 2011) rural and urban criteria or active NFSA ration card holders',
      'All senior citizens aged 70 and above, regardless of income (under Ayushman Vaya Vandana expansion)',
    ],
    benefitsKeyPoints: [
      'Cashless hospital coverage up to Rs 5,00,000 per family per year across empaneled public and private hospitals',
      'Covers 3 days pre-hospitalization and 15 days post-hospitalization expenses',
    ],
    documentsKeyPoints: [
      'Aadhaar Card',
      'Ration Card / Family ID',
      'PM-JAY e-KYC / Ayushman Card',
    ],
  },

  // 4. Maharashtra: MahaDBT Scholarships (Direct Benefit Transfer Portal)
  {
    canonicalId: 'sch-mahadbt-scholarship',
    schemeName: 'Maharashtra Direct Benefit Transfer (MahaDBT) Scholarship Schemes',
    commonName: 'MahaDBT',
    aliases: [
      'mahadbt',
      'maha dbt',
      'maha-dbt',
      'mahadbt portal',
      'mahadbt scholarship',
      'mahadbt scholarships',
      'mahadbt scheme',
      'mahadbt schemes',
      'maharashtra dbt',
      'mahadbt2',
      'rajarshi shahu maharaj scholarship',
      'shahu maharaj scholarship',
      'ebc scholarship maharashtra',
      'post matric scholarship maharashtra',
      'महाडीबीटी',
      'महाडीबीटी शिष्यवृत्ती',
      'महाडीबीटी पोर्टल',
      'महाडीबीटी छात्रवृत्ति',
      'महाडीबीटी योजना',
      'राजर्षी शाहू महाराज शिष्यवृत्ती',
    ],
    excludedTerms: ['pm kisan', 'pm-kisan', 'pmkisan', 'kisan samman', 'pm kusum', 'ladki bahin', 'ladaki bahin', 'ayushman'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Government of Maharashtra (Department of Higher & Technical Education, Social Justice, Tribal Development, OBC/VJNT Welfare)',
    officialDomains: [
      'mahadbt.maharashtra.gov.in',
      'mahadbt2.maharashtra.gov.in',
      'mahadbtmahait.gov.in',
      'maharashtra.gov.in',
      'gr.maharashtra.gov.in',
      'sjsa.maharashtra.gov.in',
    ],
    defaultPortalUrl: 'https://mahadbt.maharashtra.gov.in/',
    summary: 'Official Maharashtra Government Direct Benefit Transfer portal hosting post-matric scholarships, tuition fee waivers, exam fee reimbursement, and maintenance allowances for SC, ST, OBC, VJNT, SBC, SEBC, and EWS/EBC students.',
    eligibilityKeyPoints: [
      'Must be a domicile resident of Maharashtra pursuing recognized post-SSC or post-HSC diploma/degree courses',
      'Must satisfy scheme-specific family income limits (e.g., up to Rs 8 Lakh/year for Rajarshi Shahu Maharaj EBC/SEBC/OBC fee reimbursement; up to Rs 2.5 Lakh/year for SC/ST Government of India Post-Matric scholarships)',
      'Admission must be secured through valid Centralized Admission Process (CAP) or approved merit quota where required',
      'Applicant bank account must be Aadhaar-seeded (NPCI DBT mapped)',
    ],
    benefitsKeyPoints: [
      'Direct bank transfer (DBT) reimbursement of 50% to 100% tuition and examination fees depending on category and scheme',
      'Monthly hostel/maintenance allowance for eligible scholars as per Maharashtra Government norms',
    ],
    documentsKeyPoints: [
      'Maharashtra Domicile Certificate',
      'Income Certificate issued by competent authority (Tahsildar / Revenue officer) for current financial year',
      'Caste Certificate and Caste Validity Certificate (for reserved category schemes)',
      'Current year College Admission Letter / Allotment Letter and Fee Receipt / Bonafide Certificate',
      'Previous year Marksheets and Gap Certificate (if applicable)',
      'Aadhaar Card linked to Bank Account (NPCI DBT enabled)',
    ],
  },

  // 4c. Maharashtra: Dr. Panjabrao Deshmukh Vasatigruh Nirvah Bhatta Yojna (MahaDBT Hostel Allowance)
  {
    canonicalId: 'sch-maha-panjabrao-deshmukh',
    schemeName: 'Dr. Panjabrao Deshmukh Vasatigruh Nirvah Bhatta Yojna (MahaDBT)',
    commonName: 'Panjabrao Deshmukh Vasatigruh Nirvah Bhatta Yojna',
    aliases: [
      'panjabrao deshmukh',
      'punjab rao deshmukh',
      'panjabrao deshmukh scholarship',
      'vasatigruh nirvah bhatta',
      'hostel allowance maharashtra',
      'पंजाबराव देशमुख',
      'डॉ पंजाबराव देशमुख',
      'पंजाबराव देशमुख वसतिगृह',
      'वसतिगृह निर्वाह भत्ता',
      'निर्वाह भत्ता योजना',
    ],
    excludedTerms: ['pm kisan', 'pm-kisan', 'ladki bahin'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Directorate of Higher Education / Directorate of Technical Education, Government of Maharashtra (MahaDBT)',
    officialDomains: ['mahadbt.maharashtra.gov.in', 'mahadbt2.maharashtra.gov.in', 'dhepune.gov.in', 'dtemaharashtra.gov.in', 'maharashtra.gov.in'],
    defaultPortalUrl: 'https://mahadbt.maharashtra.gov.in/',
    summary: 'Maharashtra MahaDBT hostel and maintenance allowance scheme for students whose parents are registered construction/labour workers or small/marginal farmers (Alpa Bhu-dharak) pursuing higher/technical courses.',
    eligibilityKeyPoints: [
      'Domicile of Maharashtra studying in a recognized college/institute under DHE/DTE/Agriculture/Medical courses on MahaDBT',
      'Parents must be registered construction workers / marginal landholders (Alpa Bhu-dharak) OR annual family income within Rs 8.00 Lakh ceiling',
      'Minimum 50% attendance in previous term (for renewal) and not availing another hostel stipend',
    ],
    benefitsKeyPoints: [
      'Annual hostel maintenance allowance transferred directly via Aadhaar-seeded DBT (higher allowance slab for Mumbai/Pune/Nagpur/Chhatrapati Sambhajinagar cities and general slab for other regions; verify current rates on mahadbt.maharashtra.gov.in)',
    ],
    documentsKeyPoints: [
      'Maharashtra Domicile Certificate',
      'Current Year Income Certificate (Tahsildar) OR Registered Labour / Marginal Farmer Certificate (Alpa Bhu-dharak)',
      'College Bonafide Certificate, Fee Receipt & CAP Allotment Letter',
      'Hostel Admission / Rent Agreement or Mess Receipt',
      'Aadhaar Card linked with NPCI-seeded Bank Account',
    ],
  },

  // 4b. Maharashtra: MahaDBT Farmer (Distinguished from MahaDBT Scholarship!)
  {
    canonicalId: 'sch-mahadbt-farmer',
    schemeName: 'MahaDBT Farmer Portal (MahaDBT Shetkari Yojana)',
    commonName: 'MahaDBT Farmer Portal',
    aliases: [
      'mahadbt farmer',
      'maha dbt farmer',
      'mahadbt shetkari',
      'mahadbt krishi',
      'mahadbt agriculture',
      'महाडीबीटी शेतकरी',
      'महाडीबीटी कृषि',
      'महाडीबीटी कृषी',
    ],
    excludedTerms: ['pm kisan', 'pm-kisan', 'ladki bahin', 'ayushman', 'post matric'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Department of Agriculture, Government of Maharashtra',
    officialDomains: ['mahadbt.maharashtra.gov.in', 'krishi.maharashtra.gov.in', 'maharashtra.gov.in'],
    defaultPortalUrl: 'https://mahadbt.maharashtra.gov.in/Farmer/Login/Login',
    summary: 'Maharashtra Government Agriculture DBT portal for farm mechanization subsidies, drip/sprinkler micro-irrigation, and crop-related farmer support.',
    eligibilityKeyPoints: [
      'Farmer must be a permanent resident of Maharashtra with 7/12 and 8-A land records',
      'Applicant must have Aadhaar-linked bank account and Farmer ID / Registration on MahaDBT Farmer portal',
    ],
    benefitsKeyPoints: [
      'Category-wise capital subsidy on micro-irrigation, tractors, farm implements, and polyhouse infrastructure',
    ],
    documentsKeyPoints: [
      'Aadhaar Card',
      'Land 7/12 Extract and 8-A Extract',
      'Aadhaar-seeded Bank Passbook',
      'Caste Certificate (for SC/ST higher subsidy slab)',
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
      'राष्ट्रीय छात्रवृत्ति',
    ],
    excludedTerms: ['mahadbt', 'pm kisan', 'ladki bahin'],
    jurisdiction: 'CENTRAL',
    department: 'Department of Higher Education, Ministry of Education / MeitY',
    officialDomains: ['scholarships.gov.in', 'education.gov.in'],
    defaultPortalUrl: 'https://scholarships.gov.in/',
    summary: 'Central Government portal for Pre-Matric, Post-Matric, and Central Sector scholarships across India.',
    eligibilityKeyPoints: [
      'Indian students securing at or above 80th percentile in Class 12 board exams (for Central Sector Scheme)',
      'Annual family income within the notified ministry limit (Rs 4.5 Lakh for CSSS; Rs 2.5L–8L for other ministry schemes)',
    ],
    benefitsKeyPoints: [
      'Rs 12,000 per annum at graduation level and Rs 20,000 per annum at postgraduate level under Central Sector Scheme',
    ],
    documentsKeyPoints: [
      'Aadhaar Number / OTR (One Time Registration)',
      'Previous Class Marksheet',
      'Income Certificate',
      'Bonafide Student Certificate from Institution',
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
      'मागेल त्याला सौर कृषी पंप',
    ],
    excludedTerms: ['pm kisan', 'ladki bahin', 'mahadbt scholarship'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Energy Department / MSEDCL, Government of Maharashtra',
    officialDomains: ['mahadiscom.in', 'maharashtra.gov.in'],
    defaultPortalUrl: 'https://www.mahadiscom.in/solar_MSKPY/',
    summary: 'Off-grid solar agriculture pumps for farmers in Maharashtra with 90-95% state subsidy.',
    eligibilityKeyPoints: [
      'Farmers in Maharashtra with agricultural land and an assured water source (well, borewell, farm pond)',
      'Agricultural land without conventional grid electricity connection',
    ],
    benefitsKeyPoints: [
      '90% subsidy for General category farmers (farmer pays 10%) and 95% subsidy for SC/ST category farmers',
    ],
    documentsKeyPoints: [
      '7/12 Extract and 8-A Extract',
      'Aadhaar Card',
      'Caste Certificate (if claiming 95% subsidy)',
      'Water source self-declaration',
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
      'घरकुल योजना',
    ],
    excludedTerms: ['pm kisan', 'ladki bahin', 'mahadbt'],
    jurisdiction: 'CENTRAL',
    department: 'Ministry of Housing and Urban Affairs / Ministry of Rural Development',
    officialDomains: ['pmaymis.gov.in', 'pmayg.nic.in', 'mohua.gov.in'],
    defaultPortalUrl: 'https://pmayg.nic.in/',
    summary: 'Housing for All scheme helping eligible rural and urban families build pucca houses.',
    eligibilityKeyPoints: [
      'Houseless households and families living in kutcha or dilapidated houses (verified via SECC 2011 / Awaas+)',
      'Beneficiary family must not already own a pucca house in India',
    ],
    benefitsKeyPoints: [
      'Rs 1.20 Lakh grant in plain areas and Rs 1.30 Lakh in hilly areas under PMAY-Gramin',
    ],
    documentsKeyPoints: [
      'Aadhaar Card of all family members',
      'Bank Account details',
      'Job Card / MGNREGA registration (for rural component)',
      'Land ownership or possession certificate',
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
      'सूर्य घर योजना',
    ],
    excludedTerms: ['pm kisan', 'ladki bahin', 'mahadbt'],
    jurisdiction: 'CENTRAL',
    department: 'Ministry of New and Renewable Energy (MNRE)',
    officialDomains: ['pmsuryaghar.gov.in', 'mnre.gov.in'],
    defaultPortalUrl: 'https://pmsuryaghar.gov.in/',
    summary: 'Rooftop solar subsidy scheme providing up to 300 units of free electricity per month for residential households.',
    eligibilityKeyPoints: [
      'Indian citizen owning a residential house with suitable roof space',
      'Active residential electricity connection',
    ],
    benefitsKeyPoints: [
      'Central subsidy of Rs 30,000 for 1 kW, Rs 60,000 for 2 kW, and Rs 78,000 for 3 kW or above',
    ],
    documentsKeyPoints: [
      'Recent Electricity Bill with Consumer Account ID',
      'Aadhaar Card',
      'Bank details / cancelled cheque',
      'Proof of roof ownership',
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
      'निराधार अनुदान योजना',
    ],
    excludedTerms: ['pm kisan', 'ladki bahin', 'mahadbt'],
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    department: 'Social Justice and Special Assistance Department, Maharashtra',
    officialDomains: ['maharashtra.gov.in', 'sjsa.maharashtra.gov.in', 'aaplesarkar.mahaonline.gov.in'],
    defaultPortalUrl: 'https://sjsa.maharashtra.gov.in/',
    summary: 'Monthly financial pension support for destitute persons, disabled individuals, and widows in Maharashtra.',
    eligibilityKeyPoints: [
      'Resident of Maharashtra for at least 15 years',
      'Annual family income must not exceed Rs 21,000 (or BPL card holder)',
      'Applicant is a destitute person below 65 years, widow, or person with 40%+ disability',
    ],
    benefitsKeyPoints: [
      'Rs 1,500 per month for a single beneficiary',
    ],
    documentsKeyPoints: [
      '15-year Maharashtra Domicile / Residence Proof',
      'Tahsildar Income Certificate (under Rs 21,000) or BPL card',
      'Disability Certificate (40%+ disability) or death certificate of spouse where applicable',
      'Aadhaar Card and Bank Account details',
    ],
  },
];

// Canonical ID aliases mapping (ensures UI/catalog IDs resolve consistently)
const CANONICAL_ID_ALIASES: Record<string, string> = {
  'sch-maha-shahu-maharaj': 'sch-mahadbt-scholarship',
  'maha-shahu-maharaj': 'sch-mahadbt-scholarship',
  'mahadbt-shahu-maharaj-scholarship': 'sch-mahadbt-scholarship',
  'sch-mahadbt': 'sch-mahadbt-scholarship',
  'sch-nsp-csss': 'sch-nsp-scholarship',
  'sch-nsp': 'sch-nsp-scholarship',
  'sch-ayushman-pmjay': 'sch-ab-pmjay',
  'sch-pm-awas-gramin': 'sch-pm-awas',
  'ladki-bahin': 'sch-maha-ladki-bahin',
  'pm-kisan': 'sch-pm-kisan',
  'pm-surya-ghar': 'sch-pm-surya-ghar',
  'ab-pmjay': 'sch-ab-pmjay',
  'maha-solar-pump': 'sch-maha-saur-pump',
};

/**
 * Deterministic Devanagari-to-Roman phonetic transliterator so Hindi/Marathi scheme names
 * can always be searched cleanly on English-indexed .gov.in portals even without LLM translation.
 */
export function transliterateDevanagariToRoman(input: string): string {
  const vowelsIndep: Record<string, string> = {
    'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
    'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'अं': 'am', 'अः': 'ah', 'ॲ': 'a', 'ऑ': 'o',
  };
  const matras: Record<string, string> = {
    'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
    'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ः': 'h', '्': '', 'ँ': 'n', 'ॅ': 'a', 'ॉ': 'o',
  };
  const consonants: Record<string, string> = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
    'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क्ष': 'ksh', 'ज्ञ': 'dny',
    'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
  };

  let out = '';
  const chars = Array.from(input);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (vowelsIndep[ch]) {
      out += vowelsIndep[ch];
    } else if (consonants[ch]) {
      out += consonants[ch];
      const next = chars[i + 1];
      if (next && matras[next] !== undefined) {
        out += matras[next];
        i++;
      } else if (next && (consonants[next] || vowelsIndep[next])) {
        out += 'a';
      }
    } else if (matras[ch] !== undefined) {
      out += matras[ch];
    } else {
      out += ch;
    }
  }
  return out
    .replace(/\byojna\b/gi, 'yojana')
    .replace(/\bpatrata\b/gi, 'eligibility')
    .replace(/\bshishyavritti\b|\bshishyavrutti\b|\bskolarship\b/gi, 'scholarship')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes query text for punctuation-safe token & alias matching.
 */
function normalizeQueryForMatching(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Determines the information type requested by the user.
 */
export function determineInformationType(query: string): SchemeInformationType {
  const lquery = normalizeQueryForMatching(query);

  if (
    lquery.includes('eligible') ||
    lquery.includes('eligibility') ||
    lquery.includes('पात्रता') ||
    lquery.includes('पात्र') ||
    lquery.includes('मिळेल का') ||
    lquery.includes('मिलेगा क्या') ||
    lquery.includes('qualify') ||
    lquery.includes('criteria') ||
    lquery.includes('who can apply')
  ) {
    return 'ELIGIBILITY';
  }

  if (
    lquery.includes('how to apply') ||
    lquery.includes('apply') ||
    lquery.includes('application process') ||
    lquery.includes('process') ||
    lquery.includes('portal') ||
    lquery.includes('website') ||
    lquery.includes('registration') ||
    lquery.includes('form') ||
    lquery.includes('अर्ज कसा करावा') ||
    lquery.includes('अर्ज प्रक्रिया') ||
    lquery.includes('अर्ज') ||
    lquery.includes('नोंदणी') ||
    lquery.includes('आवेदन कैसे') ||
    lquery.includes('आवेदन') ||
    lquery.includes('फॉर्म')
  ) {
    return 'APPLICATION_PROCESS';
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
  const lquery = normalizeQueryForMatching(query);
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
    'उड़न खटोला योजना',
  ];

  return fictionalMarkers.some((m) => lquery.includes(m));
}

function buildIdentityFromDef(
  def: KnownSchemeDefinition,
  userQuestion: string,
  infoType: SchemeInformationType,
  confidence: number,
  disambiguationNote?: string
): SchemeIdentity {
  return {
    canonicalId: def.canonicalId,
    schemeName: def.schemeName,
    commonName: def.commonName,
    aliases: def.aliases,
    jurisdiction: def.jurisdiction,
    state: def.state,
    department: def.department,
    userQuestion,
    requestedInformationType: infoType,
    officialDomains: def.officialDomains,
    defaultPortalUrl: def.defaultPortalUrl,
    searchScope: def.jurisdiction === 'STATE' && def.state ? `${def.state} government sources` : 'Central government sources',
    isRecognizedScheme: true,
    isDeliberatelyNonexistent: false,
    isAmbiguous: false,
    disambiguationNote,
    confidence,
  };
}

/**
 * Identifies the exact scheme requested in a citizen query.
 * Implements strict pre-retrieval scheme resolution and disambiguation.
 */
export async function identifyRequestedScheme(
  rawQuery: string,
  language: string = 'en'
): Promise<SchemeIdentity> {
  const query = (rawQuery || '').trim();
  const lquery = normalizeQueryForMatching(query);
  const infoType = determineInformationType(query);

  // 1. Fictional / Nonexistent Scheme Guard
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
      searchScope: 'National official sources',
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

  // 2. Direct Canonical ID / Alias ID Check (from UI chips or API calls)
  for (const [aliasId, canonicalTarget] of Object.entries(CANONICAL_ID_ALIASES)) {
    if (lquery.includes(aliasId.toLowerCase())) {
      const def = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === canonicalTarget);
      if (def) {
        return buildIdentityFromDef(def, query, infoType, 1.0);
      }
    }
  }

  for (const def of KNOWN_SCHEME_REGISTRY) {
    const rawId = def.canonicalId.toLowerCase();
    const shortId = rawId.replace('sch-', '');
    if (lquery.includes(rawId) || (shortId.length > 5 && lquery.includes(shortId))) {
      return buildIdentityFromDef(def, query, infoType, 1.0);
    }
  }

  // 3. Disambiguation for similarly named Central vs State schemes
  // Distinguish MP "Ladli Behna Yojana" from Maharashtra "Majhi Ladki Bahin Yojana"
  if (
    (lquery.includes('ladli behna') || lquery.includes('लाड़ली बहना') || lquery.includes('लाडली बहना')) &&
    (lquery.includes('madhya pradesh') || lquery.includes('mp') || lquery.includes('मध्य प्रदेश'))
  ) {
    return {
      canonicalId: 'sch-mp-ladli-behna',
      schemeName: 'Mukhyamantri Ladli Behna Yojana (Madhya Pradesh)',
      commonName: 'Ladli Behna Yojana MP',
      aliases: ['ladli behna', 'mukhyamantri ladli behna', 'cmladlibahna'],
      jurisdiction: 'STATE',
      state: 'Madhya Pradesh',
      department: 'Women and Child Development Department, Government of Madhya Pradesh',
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: ['cmladlibahna.mp.gov.in', 'mp.gov.in'],
      defaultPortalUrl: 'https://cmladlibahna.mp.gov.in/',
      searchScope: 'Madhya Pradesh government sources',
      isRecognizedScheme: true,
      isDeliberatelyNonexistent: false,
      isAmbiguous: false,
      disambiguationNote: 'Distinguished Madhya Pradesh Ladli Behna Yojana from Maharashtra Majhi Ladki Bahin Yojana.',
      confidence: 0.95,
    };
  }

  // Distinguish MahaDBT Farmer Portal vs MahaDBT Post-Matric Scholarships
  if (
    (lquery.includes('mahadbt') || lquery.includes('maha dbt') || lquery.includes('महाडीबीटी')) &&
    (lquery.includes('farmer') || lquery.includes('shetkari') || lquery.includes('krishi') || lquery.includes('शेतकरी') || lquery.includes('कृषी') || lquery.includes('कृषि') || lquery.includes('किसान'))
  ) {
    const farmerDef = KNOWN_SCHEME_REGISTRY.find((s) => s.canonicalId === 'sch-mahadbt-farmer')!;
    return buildIdentityFromDef(
      farmerDef,
      query,
      infoType,
      0.95,
      'Resolved to MahaDBT Farmer / Agriculture portal (separate from MahaDBT Student Scholarships and Central PM-KISAN).'
    );
  }

  // 4. Match against Known Scheme Registry with alias length + word boundary scoring
  let bestMatch: KnownSchemeDefinition | null = null;
  let bestScore = 0;

  for (const def of KNOWN_SCHEME_REGISTRY) {
    for (const alias of def.aliases) {
      const lalias = normalizeQueryForMatching(alias);
      if (!lalias) continue;
      if (lquery.includes(lalias)) {
        // Exact word/token boost to prevent partial accidental substring matches
        const isWholePhrase = new RegExp(`(^|\\s)${lalias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(lquery);
        const score = lalias.length * 2 + (isWholePhrase ? 10 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestMatch = def;
        }
      }
    }
  }

  if (bestMatch && bestScore > 0) {
    return buildIdentityFromDef(bestMatch, query, infoType, 0.96);
  }

  // 5. Ambiguous Scholarship Query (ONLY when user gave no specific scheme name/keyword)
  const tokens = lquery.split(/\s+/).filter((t) => t.length >= 2);
  const genericWords = new Set([
    'tell', 'me', 'about', 'what', 'is', 'are', 'the', 'scheme', 'schemes', 'yojana', 'yojna', 'eligibility', 'eligible',
    'check', 'how', 'to', 'apply', 'documents', 'required', 'for', 'benefits', 'portal', 'official', 'government',
    'info', 'information', 'details', 'please', 'show', 'help', 'am', 'i', 'scholarship', 'scholarships', 'student', 'students',
    'योजना', 'पात्रता', 'अर्ज', 'कागदपत्रे', 'माहिती', 'सांगा', 'आवेदन', 'दस्तावेज', 'जानकारी', 'बताइए', 'क्या', 'मैं',
    'शिष्यवृत्ती', 'छात्रवृत्ति', 'स्कॉलरशिप', 'कशी', 'कसे', 'कैसे', 'कोणती', 'कौनसी',
  ]);
  const specificTokens = tokens.filter((t) => !genericWords.has(t));

  if (
    specificTokens.length === 0 &&
    (lquery.includes('scholarship') || lquery.includes('शिष्यवृत्ती') || lquery.includes('छात्रवृत्ति') || lquery.includes('स्कॉलरशिप')) &&
    !lquery.includes('mahadbt') &&
    !lquery.includes('nsp') &&
    !lquery.includes('shahu')
  ) {
    if (lquery.includes('maharashtra') || lquery.includes('महाराष्ट्र')) {
      const mahaMatch = KNOWN_SCHEME_REGISTRY.find((s) => s.canonicalId === 'sch-mahadbt-scholarship')!;
      return buildIdentityFromDef(mahaMatch, query, infoType, 0.9);
    }

    return {
      canonicalId: 'sch-general-scholarships',
      schemeName: 'Government Scholarship Schemes (Central & State Portals)',
      commonName: 'Government Scholarships',
      aliases: ['scholarship', 'scholarships', 'शिष्यवृत्ती', 'छात्रवृत्ति'],
      jurisdiction: 'CENTRAL',
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: ['scholarships.gov.in', 'mahadbt.maharashtra.gov.in', 'education.gov.in'],
      searchScope: 'Central and State official scholarship portals',
      isRecognizedScheme: true,
      isDeliberatelyNonexistent: false,
      isAmbiguous: true,
      clarificationPrompt:
        language === 'mr'
          ? 'आपण महाराष्ट्र शासनाची (MahaDBT) शिष्यवृत्ती शोधत आहात की केंद्र शासनाची (NSP) राष्ट्रीय शिष्यवृत्ती?'
          : language === 'hi'
          ? 'क्या आप महाराष्ट्र शासन की (MahaDBT) छात्रवृत्ति खोज रहे हैं या केंद्र सरकार की राष्ट्रीय (NSP) छात्रवृत्ति?'
          : 'Are you looking for Maharashtra State scholarships (MahaDBT) or Central Government scholarships (NSP)?',
      confidence: 0.75,
    };
  }

  // 6. Ambiguous query with NO scheme name at all (e.g. "Am I eligible?", "How to apply?", "Tell me about scheme")
  if (specificTokens.length === 0) {
    return {
      canonicalId: 'sch-unknown',
      schemeName: query,
      commonName: query,
      aliases: [],
      jurisdiction: 'CENTRAL',
      userQuestion: query,
      requestedInformationType: infoType,
      officialDomains: ['india.gov.in', 'gov.in'],
      searchScope: 'Ambiguous query requiring scheme clarification',
      isRecognizedScheme: false,
      isDeliberatelyNonexistent: false,
      isAmbiguous: true,
      clarificationPrompt:
        language === 'mr'
          ? 'कृपया नेमकी सरकारी योजना किंवा पोर्टलचे नाव सांगा (उदा. MahaDBT शिष्यवृत्ती, लाडकी बहीण योजना, पीएम किसान किंवा आयुष्मान भारत).'
          : language === 'hi'
          ? 'कृपया उस सरकारी योजना या पोर्टल का नाम बताएं जिसके बारे में आप जानना चाहते हैं (जैसे MahaDBT छात्रवृत्ति, पीएम किसान, या आयुष्मान भारत)।'
          : 'Please tell me the exact government scheme or portal you want to ask about (for example: MahaDBT Scholarship, PM-KISAN, Ladki Bahin Yojana, or Ayushman Bharat).',
      confidence: 0,
    };
  }

  // 7. Dynamic AI Entity Extraction for uncatalogued Indian Government Schemes (with 4.5s strict timeout)
  const geminiStatus = getGeminiConfigStatus();
  if (geminiStatus.isConfigured) {
    try {
      const extractionPrompt = `You are a Government Scheme Entity Extractor for GovVerify AI (India).
Analyze the citizen's query (may be in English, Hindi, or Marathi): "${query}"

Extract in JSON:
{
  "extractedSchemeName": "Full official English scheme name (transliterate/translate Hindi or Marathi scheme names into exact official Indian government scheme title, or empty string if unclear)",
  "searchKeywords": ["3 to 5 concise English search terms including key person/scheme words and portal name e.g. myscheme or mahadbt"],
  "jurisdiction": "CENTRAL" or "STATE",
  "state": "State name if applicable (e.g. Maharashtra), else null",
  "officialDomainHints": ["relevant official domains like mahadbt.maharashtra.gov.in or myscheme.gov.in"],
  "isRecognizedScheme": true if this refers to a real or plausible Indian government welfare/scholarship scheme, false otherwise,
  "isDeliberatelyNonexistent": true ONLY if clearly fictional nonsense (e.g. flying carpet, moon land grant, alien subsidy)
}
Return ONLY valid JSON.`;

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Entity extraction timeout (4500ms)')), 4500)
      );

      const response = await Promise.race([
        generateContentWithFallback({
          model: GEMINI_FLASH_MODEL,
          contents: extractionPrompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.0,
          },
        }),
        timeoutPromise,
      ]);

      const cleaned = String(response.text || '{}')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '');
      const parsed = JSON.parse(cleaned || '{}');
      if (parsed.extractedSchemeName && parsed.extractedSchemeName.trim()) {
        const cleanName = parsed.extractedSchemeName.trim();
        const isFictional = Boolean(parsed.isDeliberatelyNonexistent);
        const stateVal = parsed.state || undefined;
        const kwList: string[] = Array.isArray(parsed.searchKeywords)
          ? parsed.searchKeywords.map((k: any) => String(k).toLowerCase().trim()).filter(Boolean)
          : [];
        const domainHints: string[] = Array.isArray(parsed.officialDomainHints)
          ? parsed.officialDomainHints.map((d: any) => String(d).toLowerCase().trim()).filter((d: string) => d.includes('.gov.in') || d.includes('.nic.in'))
          : [];

        return {
          canonicalId: isFictional
            ? 'sch-unverified-nonexistent'
            : `sch-dyn-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
          schemeName: cleanName,
          commonName: cleanName,
          aliases: Array.from(new Set([cleanName.toLowerCase(), ...kwList, ...specificTokens])),
          jurisdiction: parsed.jurisdiction === 'STATE' ? 'STATE' : 'CENTRAL',
          state: stateVal,
          userQuestion: query,
          requestedInformationType: infoType,
          officialDomains: Array.from(
            new Set([
              ...domainHints,
              ...(stateVal?.toLowerCase() === 'maharashtra'
                ? ['maharashtra.gov.in', 'mahadbt.maharashtra.gov.in']
                : []),
              'myscheme.gov.in',
              'gov.in',
              'nic.in',
            ])
          ),
          searchScope: stateVal ? `${stateVal} government sources` : 'Central government sources',
          isRecognizedScheme: !isFictional,
          isDeliberatelyNonexistent: isFictional,
          isAmbiguous: false,
          confidence: isFictional ? 0.0 : 0.78,
        };
      }
    } catch {
      // Fall through to deterministic dynamic search identity
    }
  }

  const romanFallback = /[\u0900-\u097F]/.test(query)
    ? transliterateDevanagariToRoman(specificTokens.join(' ') || query)
    : specificTokens.join(' ') || query;
  const romanVariantW = romanFallback.replace(/([a-z])v([aeiou])/gi, '$1w$2');
  const romanTokens = `${romanFallback} ${romanVariantW}`
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  return {
    canonicalId: romanTokens.length > 0 ? `sch-dyn-${romanTokens.slice(0, 5).join('-').replace(/[^a-z0-9-]/g, '')}` : 'sch-unknown',
    schemeName: /[\u0900-\u097F]/.test(query) && romanFallback ? `${query} (${romanFallback})` : query,
    commonName: romanVariantW !== romanFallback ? `${romanFallback}` : (romanFallback || specificTokens.join(' ') || query),
    aliases: Array.from(new Set([...specificTokens, ...romanTokens])),
    jurisdiction: lquery.includes('maharashtra') || lquery.includes('महाराष्ट्र') || /ग्रामीण|निवारा|शेतकरी|शिष्यवृत्ती|वसतिगृह/.test(query) ? 'STATE' : 'CENTRAL',
    state: lquery.includes('maharashtra') || lquery.includes('महाराष्ट्र') ? 'Maharashtra' : undefined,
    userQuestion: query,
    requestedInformationType: infoType,
    officialDomains: ['myscheme.gov.in', 'maharashtra.gov.in', 'gov.in', 'nic.in', 'pib.gov.in'],
    searchScope: 'Indian official government sources',
    isRecognizedScheme: false,
    isDeliberatelyNonexistent: false,
    isAmbiguous: false,
    confidence: 0.45,
  };
}

export const resolveSchemeIdentity = identifyRequestedScheme;

/**
 * Post-Retrieval Identity Validation Guardrail:
 * Verifies that every retrieved web page/source genuinely belongs to the resolved scheme
 * and rejects cross-scheme contamination, login-only pages, or unrelated portals.
 */
export function validatePostRetrievalIdentity(
  source: { title: string; url: string; extractedText?: string },
  identity?: Partial<SchemeIdentity>
): { isRelevant: boolean; relevanceScore: number; rejectionReason?: string } {
  if (!identity) return { isRelevant: true, relevanceScore: 50 };

  if (identity.isDeliberatelyNonexistent || identity.canonicalId === 'sch-unverified-nonexistent') {
    return {
      isRelevant: false,
      relevanceScore: 0,
      rejectionReason: 'Query refers to an unverified or nonexistent scheme.',
    };
  }

  const titleLower = (source.title || '').toLowerCase();
  const textLower = (source.extractedText || '').toLowerCase();
  const urlLower = (source.url || '').toLowerCase();
  const combined = `${titleLower} ${textLower} ${urlLower}`;

  // Reject error / soft-404 pages
  if (
    titleLower.includes('404') ||
    titleLower.includes('page not found') ||
    titleLower.includes('server error in') ||
    textLower.includes('runtime error') ||
    textLower.includes('server error in \'/\' application')
  ) {
    return {
      isRelevant: false,
      relevanceScore: 0,
      rejectionReason: 'Retrieved page is an HTTP/application error page.',
    };
  }

  // Reject pure login endpoints with minimal informational value
  if (urlLower.endsWith('/login/login') || urlLower.endsWith('/login.aspx')) {
    if (textLower.length < 150) {
      return {
        isRelevant: false,
        relevanceScore: 10,
        rejectionReason: 'Login form page does not contain verifiable scheme eligibility or guideline content.',
      };
    }
  }

  const registryDef = KNOWN_SCHEME_REGISTRY.find((d) => d.canonicalId === identity.canonicalId);

  // Strict cross-scheme exclusion checks
  if (registryDef?.excludedTerms) {
    for (const ex of registryDef.excludedTerms) {
      const targetOwnAliasMatchedInTitle = (identity.aliases || []).some(
        (a) => a.length >= 3 && titleLower.includes(a.toLowerCase())
      );
      if ((titleLower.includes(ex) || urlLower.includes(ex.replace(/\s+/g, ''))) && !targetOwnAliasMatchedInTitle) {
        return {
          isRelevant: false,
          relevanceScore: 0,
          rejectionReason: `Source belongs to unrelated term "${ex}", not "${identity.commonName}".`,
        };
      }
    }
  }

  // Special cross-portal isolation for MahaDBT Student Scholarship vs MahaDBT Farmer
  if (identity.canonicalId === 'sch-mahadbt-scholarship') {
    if (urlLower.includes('/farmer/') || titleLower.includes('farmer scheme') || titleLower.includes('shetkari')) {
      return {
        isRelevant: false,
        relevanceScore: 5,
        rejectionReason: 'Source belongs to MahaDBT Farmer agriculture portal rather than MahaDBT Scholarships.',
      };
    }
    if (urlLower.includes('dbtworkflow.mahaonline.gov.in')) {
      return {
        isRelevant: false,
        relevanceScore: 5,
        rejectionReason: 'Internal workflow portal is not a citizen scheme information page.',
      };
    }
  }

  // Calculate relevance score
  let score = 0;
  const sharedPrefixWords = new Set([
    'rajiv', 'gandhi', 'indira', 'mahatma', 'jyotiba', 'phule', 'pradhan', 'mantri', 'gramin', 'grameen',
    'urban', 'national', 'rashtriya', 'mukhyamantri', 'shahu', 'maharaj', 'babasaheb', 'ambedkar',
    'राजीव', 'गांधी', 'ग्रामीण', 'महात्मा', 'ज्योतिबा', 'फुले', 'प्रधानमंत्री', 'मुख्यमंत्री', 'इंदिरा', 'राष्ट्रीय',
  ]);
  const isDynScheme = Boolean(identity.canonicalId?.startsWith('sch-dyn-'));
  const rawTerms = Array.from(
    new Set(
      [
        identity.schemeName || '',
        identity.commonName || '',
        ...(identity.aliases || []),
      ]
        .map((t) => t.toLowerCase().trim())
        .filter((t) => t.length >= 3 && t !== 'scheme' && t !== 'yojana' && t !== 'portal')
    )
  );
  const targetTerms = isDynScheme
    ? rawTerms.filter((t) => t.includes(' ') || !sharedPrefixWords.has(t))
    : rawTerms;

  let matchedAnyTerm = false;
  for (const term of targetTerms) {
    if (titleLower.includes(term)) {
      score += 35;
      matchedAnyTerm = true;
    } else if (urlLower.includes(term.replace(/\s+/g, ''))) {
      score += 30;
      matchedAnyTerm = true;
    } else if (textLower.includes(term)) {
      score += 20;
      matchedAnyTerm = true;
    }
  }

  // Token-level matching for dynamically extracted schemes (sch-dyn-*) so official pages
  // matching core distinguishing terms (e.g. "niwara", "swadhar", "munda", "kranti") are accepted,
  // while rejecting unrelated schemes sharing only leader prefixes (e.g. "Rajiv Gandhi Vidyutikaran").
  if (!matchedAnyTerm && isDynScheme) {
    const stopTokens = new Set(['scheme', 'yojana', 'yojna', 'scholarship', 'maharashtra', 'government', 'central', 'state', 'india', 'portal', 'bhatta', 'grant', 'allowance']);
    const significantWords = Array.from(
      new Set(
        rawTerms
          .flatMap((t) => t.split(/\s+/))
          .filter((w) => w.length >= 4 && !stopTokens.has(w))
      )
    );
    const coreDistinguishingWords = significantWords.filter((w) => !sharedPrefixWords.has(w));
    const wordMatches = significantWords.filter((w) => combined.includes(w));
    const matchedCoreWord =
      coreDistinguishingWords.length === 0 ||
      coreDistinguishingWords.some((w) => combined.includes(w));

    if (wordMatches.length >= 1 && matchedCoreWord) {
      score += Math.min(45, wordMatches.length * 20);
      matchedAnyTerm = true;
    }
  }

  // Official domain alignment bonus
  if (identity.officialDomains?.some((d) => urlLower.includes(d.toLowerCase()))) {
    score += 25;
  }

  // Check if source matches state requirement for state schemes
  if (identity.jurisdiction === 'STATE' && identity.state) {
    if (combined.includes(identity.state.toLowerCase())) {
      score += 10;
    }
  }

  if (!matchedAnyTerm) {
    return {
      isRelevant: false,
      relevanceScore: 0,
      rejectionReason: `Source does not mention requested scheme "${identity.commonName || identity.schemeName}".`,
    };
  }

  return {
    isRelevant: true,
    relevanceScore: Math.min(100, score),
  };
}
