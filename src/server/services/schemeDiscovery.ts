/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Type } from '@google/genai';
import { getGeminiClient, getGeminiConfigStatus, GEMINI_FLASH_MODEL } from './gemini';
import { getServerSupabase, getSupabaseConfigStatus } from '../supabase';

export type SchemeStatus =
  | 'ACTIVE'
  | 'UPCOMING'
  | 'CLOSED'
  | 'DISCONTINUED'
  | 'RENAMED'
  | 'UNKNOWN';

export type SchemeJurisdiction = 'CENTRAL' | 'STATE' | 'JOINT';

export type SchemeVerificationStatus =
  | 'DISCOVERED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'OUTDATED';

export type PortalCategorySlug =
  | 'education-scholarships'
  | 'agriculture-farmers'
  | 'health-healthcare'
  | 'women-empowerment'
  | 'employment-skill-development'
  | 'housing-rural-development'
  | 'business-entrepreneurship'
  | 'financial-assistance'
  | 'social-welfare'
  | 'pension-senior-citizens';

export interface PortalCategoryDefinition {
  slug: PortalCategorySlug;
  name: string;
  description: string;
  iconName: string;
  displayOrder: number;
}

export const PORTAL_CATEGORIES: PortalCategoryDefinition[] = [
  {
    slug: 'education-scholarships',
    name: 'Education & Scholarships',
    description: 'Pre-matric, post-matric, higher education scholarships, and hostel allowances.',
    iconName: 'GraduationCap',
    displayOrder: 1,
  },
  {
    slug: 'agriculture-farmers',
    name: 'Agriculture & Farmers',
    description: 'Income support, solar irrigation pumps, crop subsidies, and farmer welfare.',
    iconName: 'Sprout',
    displayOrder: 2,
  },
  {
    slug: 'health-healthcare',
    name: 'Health & Healthcare',
    description: 'Cashless hospital coverage, medical insurance, and critical illness protection.',
    iconName: 'HeartPulse',
    displayOrder: 3,
  },
  {
    slug: 'women-empowerment',
    name: 'Women Empowerment',
    description: 'Direct benefit transfers, nutrition support, and women livelihood programs.',
    iconName: 'Sparkles',
    displayOrder: 4,
  },
  {
    slug: 'employment-skill-development',
    name: 'Employment & Skill Development',
    description: 'Artisan toolkits, vocational training, apprenticeships, and livelihood support.',
    iconName: 'Briefcase',
    displayOrder: 5,
  },
  {
    slug: 'housing-rural-development',
    name: 'Housing & Rural Development',
    description: 'Pucca rural housing assistance, rooftop solar installations, and basic amenities.',
    iconName: 'Home',
    displayOrder: 6,
  },
  {
    slug: 'business-entrepreneurship',
    name: 'Business & Entrepreneurship',
    description: 'Collateral-free micro-enterprise loans, street vendor credit, and MSME support.',
    iconName: 'Store',
    displayOrder: 7,
  },
  {
    slug: 'financial-assistance',
    name: 'Financial Assistance',
    description: 'Direct income transfers, targeted household relief, and cash support.',
    iconName: 'Wallet',
    displayOrder: 8,
  },
  {
    slug: 'social-welfare',
    name: 'Social Welfare',
    description: 'Support for persons with disabilities, destitute citizens, and vulnerable households.',
    iconName: 'HandHeart',
    displayOrder: 9,
  },
  {
    slug: 'pension-senior-citizens',
    name: 'Pension & Senior Citizens',
    description: 'Guaranteed retirement pensions and monthly assistance for senior citizens.',
    iconName: 'Users',
    displayOrder: 10,
  },
];

export interface SourceCitation {
  title: string;
  url: string;
  domain: string;
  issuingAuthority: string;
}

export interface SchemeSourceRecord {
  id: string;
  schemeId: string;
  title: string;
  url: string;
  publishingDepartment: string;
  sourceType: 'OFFICIAL_PORTAL' | 'GOVERNMENT_RESOLUTION' | 'PRESS_RELEASE' | 'GUIDELINE_PDF';
  publicationDate?: string;
  retrievedAt: string;
  lastVerifiedAt?: string;
  supportingExcerpt: string;
  verificationStatus: SchemeVerificationStatus;
}

export interface SchemeOfficialLink {
  label: string;
  url: string;
  kind: 'PORTAL' | 'APPLICATION' | 'GUIDELINES' | 'GR_NOTIFICATION';
  issuingAuthority: string;
}

export interface ApplicationProcedure {
  mode: 'ONLINE' | 'OFFLINE' | 'HYBRID';
  steps: string[];
  officialPortalUrl: string;
}

export interface GovernmentScheme {
  id: string;
  schemeName: string;
  shortName?: string;
  slug: string;
  administeringMinistry: string;
  department?: string;
  jurisdiction: SchemeJurisdiction;
  state?: string;
  category: string;
  portalCategorySlug?: PortalCategorySlug;
  portalCategoryName?: string;
  beneficiaryType?: string;
  verificationStatus?: SchemeVerificationStatus;
  isFeatured?: boolean;
  launchDate?: string;
  applicationStartDate?: string;
  applicationDeadline?: string;
  lastCheckedAt?: string;
  illustrationKey?: string;
  description: string;
  benefits: string;
  eligibilityConditions: string[];
  mandatoryCriteria?: string[];
  optionalCriteria?: string[];
  requiredDocuments: string[];
  applicationProcedure: ApplicationProcedure;
  officialUrl: string;
  officialLinks?: SchemeOfficialLink[];
  sourceCitations: SourceCitation[];
  sources?: SchemeSourceRecord[];
  status: SchemeStatus;
  lastVerifiedDate: string;
}

export interface SchemeIntent {
  query: string;
  targetDemographic?: string;
  jurisdiction?: 'CENTRAL' | 'STATE' | 'ALL';
  state?: string;
  category?: string;
  benefitType?: string;
  rawIntentSummary: string;
}

export interface SchemeSearchParams {
  query?: string;
  category?: string;
  jurisdiction?: 'CENTRAL' | 'STATE' | 'ALL';
  state?: string;
  status?: SchemeStatus | 'ALL';
  limit?: number;
  offset?: number;
}

export interface SchemeDiscoveryResult {
  query: string;
  parsedIntent: SchemeIntent;
  totalFound: number;
  schemes: GovernmentScheme[];
  similarSchemes: GovernmentScheme[];
  sourceHierarchyNotice: string;
  cached: boolean;
}

export interface EligibilityEvaluationResult {
  schemeId: string;
  schemeName: string;
  evaluationStatus:
    | 'POTENTIALLY_ELIGIBLE'
    | 'CRITERIA_UNMET'
    | 'INSUFFICIENT_INFORMATION';
  matchedCriteria: string[];
  missingCriteria: string[];
  unmetCriteria: string[];
  advisoryNote: string;
}

// ==============================================================================
// 1. IN-MEMORY ANONYMIZED SCHEME CACHE (TTL: 30 minutes)
// Strict Security Rule: User-specific information is NEVER part of cache keys.
// ==============================================================================
interface CacheEntry {
  timestamp: number;
  data: SchemeDiscoveryResult;
}

const schemeDiscoveryCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

function generateAnonymousCacheKey(params: SchemeSearchParams, parsedIntent: SchemeIntent): string {
  const normQuery = (params.query || '').trim().toLowerCase();
  const jur = params.jurisdiction || parsedIntent.jurisdiction || 'ALL';
  const st = (params.state || parsedIntent.state || '').trim().toLowerCase();
  const cat = (params.category || parsedIntent.category || '').trim().toLowerCase();
  const stat = params.status || 'ACTIVE';
  return `${normQuery}|${jur}|${st}|${cat}|${stat}`;
}

// Clean up stale cache entries every 10 minutes
const cacheEvictionTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of schemeDiscoveryCache.entries()) {
    if (now - entry.timestamp > CACHE_TTL_MS) {
      schemeDiscoveryCache.delete(key);
    }
  }
}, 10 * 60 * 1000);
if (cacheEvictionTimer.unref) {
  cacheEvictionTimer.unref();
}

// ==============================================================================
// 2. VERIFIED BASELINE CATALOGUE (FALLBACK & ZERO-LATENCY RESOLUTION)
// Guaranteed Sovereign .gov.in and maharashtra.gov.in links.
// ==============================================================================
export const VERIFIED_SOVEREIGN_SCHEMES: GovernmentScheme[] = [
  {
    id: 'sch-maha-ladki-bahin',
    schemeName: 'Mukhyamantri Majhi Ladki Bahin Yojana',
    shortName: 'Majhi Ladki Bahin',
    slug: 'majhi-ladki-bahin',
    administeringMinistry: 'Women and Child Development Department, Government of Maharashtra',
    department: 'Women and Child Development',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Women and Child Welfare',
    description:
      'Direct monthly financial assistance of Rs 1,500 to underprivileged women aged 21 to 65 years residing in Maharashtra for nutritional and economic empowerment.',
    benefits:
      'Rs 1,500 per month transferred directly to the beneficiary bank account via Direct Benefit Transfer (DBT).',
    eligibilityConditions: [
      'Resident woman of Maharashtra state aged 21 to 65 years',
      'Annual family income must not exceed Rs 2.5 Lakhs (Orange or Yellow ration card holders)',
      'Aadhaar-linked active bank account (DBT enabled)',
      'Exclusion: Family members paying income tax or holding permanent government posts are not eligible',
    ],
    requiredDocuments: [
      'Aadhaar Card of the applicant',
      'Maharashtra Domicile Certificate or 15-year Ration Card / School Leaving Certificate',
      'Income Certificate (family income under Rs 2.5 Lakh) or Yellow/Orange Ration Card',
      'Aadhaar-linked Bank Passbook / Bank statement',
      'Hamipatra (Self-declaration form)',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Visit official portal ladakibahin.maharashtra.gov.in',
        'Register applicant profile using mobile number and Aadhaar',
        'Fill application form with family and income details',
        'Upload required documents and Hamipatra',
        'Submit online or through authorized Anganwadi / Maha e-Seva Kendra',
      ],
      officialPortalUrl: 'https://ladakibahin.maharashtra.gov.in/',
    },
    officialUrl: 'https://ladakibahin.maharashtra.gov.in/',
    sourceCitations: [
      {
        title: 'Mukhyamantri Majhi Ladki Bahin Yojana Portal',
        url: 'https://ladakibahin.maharashtra.gov.in/',
        domain: 'ladakibahin.maharashtra.gov.in',
        issuingAuthority: 'Women and Child Development Department, Government of Maharashtra',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-kisan',
    schemeName: 'Pradhan Mantri Kisan Samman Nidhi',
    shortName: 'PM-KISAN',
    slug: 'pm-kisan',
    administeringMinistry: 'Ministry of Agriculture and Farmers Welfare',
    department: 'Department of Agriculture & Farmers Welfare',
    jurisdiction: 'CENTRAL',
    category: 'Agriculture',
    description:
      'Direct income support scheme providing financial assistance to all landholding farmer families across India for procuring agricultural inputs and domestic needs.',
    benefits:
      'Rs 6,000 per year transferred directly to bank accounts in three equal 4-monthly installments of Rs 2,000 each.',
    eligibilityConditions: [
      'All landholding farmer families with cultivable land in their names',
      'Subject to exclusion criteria: institutional landholders, tax-paying individuals, and high-income professionals',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Land ownership documentation (Khatauni / Patta / 7-12 extract)',
      'Active bank account linked with Aadhaar / NPCI mapping',
      'Valid mobile number',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Visit official portal pmkisan.gov.in',
        'Navigate to Farmers Corner and select New Farmer Registration',
        'Authenticate via Aadhaar and OTP',
        'Enter land details, survey number, and bank account',
        'Submit for state revenue authority verification',
      ],
      officialPortalUrl: 'https://pmkisan.gov.in',
    },
    officialUrl: 'https://pmkisan.gov.in',
    sourceCitations: [
      {
        title: 'PM-KISAN Operational Guidelines',
        url: 'https://pmkisan.gov.in/guidelines',
        domain: 'pmkisan.gov.in',
        issuingAuthority: 'Ministry of Agriculture and Farmers Welfare',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-kusum',
    schemeName: 'Pradhan Mantri Kisan Urja Suraksha evam Utthaan Mahabhiyan (Component B)',
    shortName: 'PM-KUSUM',
    slug: 'pm-kusum',
    administeringMinistry: 'Ministry of New and Renewable Energy',
    department: 'Solar Energy Division',
    jurisdiction: 'CENTRAL',
    category: 'Agriculture',
    description:
      'Government initiative aimed at providing clean energy to farmers by supporting the installation of standalone solar-powered agriculture pumps in off-grid areas.',
    benefits:
      'Central Financial Assistance (CFA) of 30% of benchmark cost, state government subsidy of 30%, and remaining 40% financed through farmer contribution / bank loan.',
    eligibilityConditions: [
      'Individual farmers, water user associations, and farmer producer organizations',
      'Possession of cultivable agricultural land',
      'Targeted at areas without grid electricity or replacing existing diesel pumps',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Land ownership / lease records',
      'Bank account details',
      'Passport size photograph',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Apply via state designated nodal agency portal or central PM-KUSUM portal',
        'Select solar pump capacity and type (surface or submersible)',
        'Submit proof of land and identity',
        'Deposit farmer share after preliminary survey approval',
        'Installation and commissioning by empaneled vendors',
      ],
      officialPortalUrl: 'https://pmkusum.mnre.gov.in',
    },
    officialUrl: 'https://pmkusum.mnre.gov.in',
    sourceCitations: [
      {
        title: 'PM-KUSUM Scheme Guidelines',
        url: 'https://pmkusum.mnre.gov.in',
        domain: 'mnre.gov.in',
        issuingAuthority: 'Ministry of New and Renewable Energy',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-nsp-csss',
    schemeName: 'National Scholarship Portal Central Sector Scheme of Scholarship for College and University Students',
    shortName: 'NSP CSSS',
    slug: 'nsp-central-sector-scholarship',
    administeringMinistry: 'Ministry of Education',
    department: 'Department of Higher Education',
    jurisdiction: 'CENTRAL',
    category: 'Scholarships & Education',
    description:
      'Financial support to meritorious students from low-income families to meet day-to-day expenses while pursuing higher education in colleges and universities.',
    benefits:
      'Rs 12,000 per annum at graduation level for the first three years and Rs 20,000 per annum at post-graduation level directly disbursed via DBT.',
    eligibilityConditions: [
      'Above 80th percentile of successful candidates in Class 12 board examination',
      'Pursuing regular full-time degree courses in recognized institutions',
      'Gross family annual income not exceeding Rs 4.5 Lakh',
      'Not availing any other government scholarship',
    ],
    requiredDocuments: [
      'Class 12 marksheet',
      'Income certificate from competent revenue authority',
      'Aadhaar Card',
      'Bonafide student certificate from college/university',
      'Bank passbook',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Register on National Scholarship Portal scholarships.gov.in',
        'Select Central Sector Scheme of Scholarship',
        'Upload academic and income documents',
        'Application verified by Institute Nodal Officer (INO)',
        'State Nodal Officer verification and DBT disbursement via PFMS',
      ],
      officialPortalUrl: 'https://scholarships.gov.in',
    },
    officialUrl: 'https://scholarships.gov.in',
    sourceCitations: [
      {
        title: 'Central Sector Scholarship Guidelines',
        url: 'https://scholarships.gov.in',
        domain: 'scholarships.gov.in',
        issuingAuthority: 'Department of Higher Education, Ministry of Education',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-ayushman-pmjay',
    schemeName: 'Ayushman Bharat Pradhan Mantri Jan Arogya Yojana',
    shortName: 'AB-PMJAY',
    slug: 'ayushman-bharat-pmjay',
    administeringMinistry: 'Ministry of Health and Family Welfare',
    department: 'National Health Authority',
    jurisdiction: 'CENTRAL',
    category: 'Healthcare',
    description:
      'World’s largest government-funded health assurance program providing cashless hospitalization coverage for secondary and tertiary healthcare to vulnerable families.',
    benefits:
      'Health coverage of up to Rs 5 Lakh per family per year on a family floater basis across thousands of public and empaneled private hospitals nationwide.',
    eligibilityConditions: [
      'Identified as eligible under Socio-Economic Caste Census (SECC 2011) deprivation criteria',
      'Active NFSA / Antyodaya ration card holders',
      'Senior citizens aged 70 and above regardless of family income (extended coverage)',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Ration Card',
      'Active mobile number for OTP verification',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Check eligibility on beneficiary.nha.gov.in or nearest Ayushman Mitra kiosk',
        'Complete e-KYC using Aadhaar biometric/OTP',
        'Download official Ayushman Card (Golden Card)',
        'Present at any empaneled hospital for cashless treatment',
      ],
      officialPortalUrl: 'https://beneficiary.nha.gov.in',
    },
    officialUrl: 'https://beneficiary.nha.gov.in',
    sourceCitations: [
      {
        title: 'National Health Authority PM-JAY Guidelines',
        url: 'https://nha.gov.in',
        domain: 'nha.gov.in',
        issuingAuthority: 'National Health Authority',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-svanidhi',
    schemeName: 'Pradhan Mantri Street Vendor AtmaNirbhar Nidhi',
    shortName: 'PM SVANidhi',
    slug: 'pm-svanidhi',
    administeringMinistry: 'Ministry of Housing and Urban Affairs',
    department: 'Urban Livelihoods Division',
    jurisdiction: 'CENTRAL',
    category: 'Small Business & MSME',
    description:
      'Micro-credit scheme providing working capital loans to urban and peri-urban street vendors to resume and expand their livelihoods with interest subsidies.',
    benefits:
      'Initial collateral-free working capital loan up to Rs 10,000, 2nd tranche up to Rs 20,000, and 3rd tranche up to Rs 50,000 with 7% interest subsidy on timely repayment and digital cashback incentives.',
    eligibilityConditions: [
      'Street vendors engaged in vending in urban areas on or before March 24, 2020',
      'Vendors possessing Certificate of Vending or Letter of Recommendation (LoR) from Urban Local Body (ULB)',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Certificate of Vending (CoV) / Identity Card issued by ULB',
      'Bank account passbook',
      'Registered mobile number',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Access official portal pmsvanidhi.mohua.gov.in or visit common service center (CSC)',
        'Check vendor verification status',
        'Submit loan application selecting preferred lending institution',
        'Loan disbursed directly to bank account upon sanction',
      ],
      officialPortalUrl: 'https://pmsvanidhi.mohua.gov.in',
    },
    officialUrl: 'https://pmsvanidhi.mohua.gov.in',
    sourceCitations: [
      {
        title: 'PM SVANidhi Guidelines',
        url: 'https://pmsvanidhi.mohua.gov.in',
        domain: 'mohua.gov.in',
        issuingAuthority: 'Ministry of Housing and Urban Affairs',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-awas-gramin',
    schemeName: 'Pradhan Mantri Awaas Yojana - Gramin',
    shortName: 'PMAY-G',
    slug: 'pmay-gramin',
    administeringMinistry: 'Ministry of Rural Development',
    department: 'Rural Housing Division',
    jurisdiction: 'CENTRAL',
    category: 'Housing',
    description:
      'Flagship social welfare program providing financial assistance to rural homeless families and those living in kutcha and dilapidated houses to build pucca houses with basic amenities.',
    benefits:
      'Direct grant of Rs 1,20,000 in plain areas and Rs 1,30,000 in hilly/difficult areas, alongside 90-95 person-days of unskilled labor under MGNREGA and Rs 12,000 for toilet construction.',
    eligibilityConditions: [
      'Houseless rural families and families with zero, one, or two rooms with kutcha wall and kutcha roof',
      'Identified based on SECC 2011 deprivation scores and verified by Gram Sabha',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'SECC registration number / Job card number',
      'Bank account passbook',
      'Consent document for land usage',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Beneficiary list identified through Awaas+ survey and verified by Gram Sabha',
        'Block Development Officer registers beneficiary on AwaasSoft portal pmayg.nic.in',
        'Geo-tagged photo of existing kutcha house uploaded',
        'Direct stage-wise installment disbursement directly into bank account via FTO',
      ],
      officialPortalUrl: 'https://pmayg.nic.in',
    },
    officialUrl: 'https://pmayg.nic.in',
    sourceCitations: [
      {
        title: 'PMAY-G Scheme Guidelines',
        url: 'https://pmayg.nic.in',
        domain: 'nic.in',
        issuingAuthority: 'Ministry of Rural Development',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-maha-shahu-maharaj',
    schemeName: 'Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti Yojna',
    shortName: 'MahaDBT Shahu Maharaj',
    slug: 'mahadbt-shahu-maharaj-scholarship',
    administeringMinistry: 'Government of Maharashtra',
    department: 'Directorate of Higher Education / MahaDBT',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Scholarships & Education',
    description:
      'State scholarship program reimbursing 50% tuition and exam fees for economically backward class (EBC) students pursuing professional and non-professional higher education in Maharashtra.',
    benefits:
      '50% reimbursement of tuition fees and exam fees in government, government-aided, and non-aided recognized educational colleges.',
    eligibilityConditions: [
      'Domicile of Maharashtra state',
      'Enrolled in approved higher education / professional degree courses through CAP rounds',
      'Family annual income from all sources not exceeding Rs 8.00 Lakh',
      'Minimum 50% attendance in previous semester',
    ],
    requiredDocuments: [
      'Maharashtra Domicile Certificate',
      'Income Certificate issued by Tahsildar for current financial year',
      'HSC / Degree marksheets',
      'Fee receipt and College Bonafide certificate',
      'Aadhaar Card linked to bank account',
      'Ration card',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Register on MahaDBT portal mahadbt.maharashtra.gov.in',
        'Create citizen login and complete Aadhaar authentication',
        'Select Directorate of Higher Education -> Rajarshi Shahu Maharaj Scheme',
        'Enter college, course, and caste/EBC category details',
        'Upload verified certificates and submit before session deadline',
      ],
      officialPortalUrl: 'https://mahadbt.maharashtra.gov.in',
    },
    officialUrl: 'https://mahadbt.maharashtra.gov.in',
    sourceCitations: [
      {
        title: 'MahaDBT DHE Scheme Rules',
        url: 'https://mahadbt.maharashtra.gov.in',
        domain: 'maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-mahadbt-scholarship',
    schemeName: 'Maharashtra Direct Benefit Transfer (MahaDBT) Post-Matric Scholarship Schemes',
    shortName: 'MahaDBT Scholarship',
    slug: 'mahadbt-scholarships',
    administeringMinistry: 'Government of Maharashtra',
    department: 'Higher & Technical Education / Social Justice / Tribal & OBC Welfare, MahaDBT',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Scholarships & Education',
    description:
      'Official Maharashtra State DBT portal providing post-matric scholarships, tuition fee reimbursement, exam fee waivers, and maintenance allowances for SC, ST, OBC, VJNT, SBC, SEBC, and EWS/EBC students.',
    benefits:
      '50% to 100% Tuition and Exam Fee Reimbursement plus monthly maintenance allowance directly via Aadhaar-seeded DBT.',
    eligibilityConditions: [
      'Domicile of Maharashtra state',
      'Enrolled in recognized post-SSC or post-HSC degree/diploma courses (CAP rounds where applicable)',
      'Family annual income within category threshold (up to Rs 8.00 Lakh for EBC/OBC/SEBC; up to Rs 2.50 Lakh for SC/ST)',
      'Aadhaar-linked active bank account (NPCI seeded)',
    ],
    requiredDocuments: [
      'Maharashtra Domicile Certificate',
      'Current financial year Income Certificate issued by Tahsildar',
      'Caste Certificate and Caste Validity Certificate (for reserved categories)',
      'College Fee Receipt, CAP Allotment Letter, and Bonafide Certificate',
      'Previous academic marksheet',
      'Aadhaar Card linked to bank account',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Visit official MahaDBT portal at mahadbt.maharashtra.gov.in',
        'Complete Aadhaar-based Applicant Registration and profile setup',
        'Verify your domicile, income, caste, and current course details',
        'Select your eligible scholarship scheme and upload required documents',
        'Submit the application and provide the printed copy to your college scholarship desk if requested',
      ],
      officialPortalUrl: 'https://mahadbt.maharashtra.gov.in/',
    },
    officialUrl: 'https://mahadbt.maharashtra.gov.in/',
    sourceCitations: [
      {
        title: 'MahaDBT Official Portal - Maharashtra Government',
        url: 'https://mahadbt.maharashtra.gov.in/',
        domain: 'mahadbt.maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra',
      },
      {
        title: 'MahaDBT College Student Information Portal',
        url: 'https://mahadbt2.maharashtra.gov.in/en/college-student',
        domain: 'mahadbt2.maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra (MahaDBT)',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2026-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-maha-mjpsky',
    schemeName: 'Mahatma Jyotirao Phule Shetkari Karjmukti Yojana',
    shortName: 'MJPSKY',
    slug: 'mahatma-jyotirao-phule-karjmukti',
    administeringMinistry: 'Government of Maharashtra',
    department: 'Co-operation, Marketing and Textiles Department',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Agriculture',
    description:
      'Debt relief program providing farm loan waivers to distressed farmers across Maharashtra for outstanding crop loans.',
    benefits:
      'Loan waiver of up to Rs 2.00 Lakh for overdue short-term crop loans, alongside incentive grants of up to Rs 50,000 for farmers who regularly repaid their loans.',
    eligibilityConditions: [
      'Individual farmers with crop loan accounts in cooperative, regional rural, or commercial banks in Maharashtra',
      'Excludes ministers, MLAs/MLCs, government employees (excluding Class IV), and income tax payees',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Loan account passbook',
      'Land 7/12 extract',
      'Bank Aadhaar authentication acknowledgement',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Bank compiles list of overdue crop loan accounts',
        'List displayed at Gram Panchayat and bank branches',
        'Farmer visits nearest CSC with Aadhaar for biometric authentication',
        'Upon verification, waiver amount credited directly to loan account',
      ],
      officialPortalUrl: 'https://mjpsky.maharashtra.gov.in',
    },
    officialUrl: 'https://mjpsky.maharashtra.gov.in',
    sourceCitations: [
      {
        title: 'MJPSKY Government Resolution',
        url: 'https://mjpsky.maharashtra.gov.in',
        domain: 'maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-maha-saur-pump',
    schemeName: 'Mukhyamantri Saur Krushi Pump Yojana (Magel Tyala Saur Krushi Pump)',
    shortName: 'Maharashtra Solar Pump',
    slug: 'maharashtra-saur-krushi-pump',
    administeringMinistry: 'Government of Maharashtra',
    department: 'Energy Department / MSEDCL (Mahavitaran)',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Agriculture',
    description:
      'State-sponsored deployment of subsidized off-grid solar agricultural pumps to farmers to ensure daytime irrigation and eliminate reliance on conventional electricity grid lines.',
    benefits:
      '90% to 95% subsidy on solar pump installation: general category farmers contribute only 10% of total cost; SC/ST category farmers contribute only 5%.',
    eligibilityConditions: [
      'Farmers with agricultural land holding having an assured water source (well, borewell, farm pond)',
      'Traditional electricity connection not available / remote non-electrified areas',
      'Landholding criteria: up to 5 acres eligible for 3 HP or 5 HP; above 5 acres eligible for 7.5 HP',
    ],
    requiredDocuments: [
      '7/12 and 8-A land extracts',
      'Caste Certificate (for SC/ST beneficiaries)',
      'Aadhaar Card',
      'NOC from co-owners if land is joint holding',
      'Water availability undertaking',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Visit official MSEDCL portal mahadiscom.in/solar',
        'Fill A-1 application form with consumer and land details',
        'Upload 7/12 and caste documents',
        'Field survey conducted by MSEDCL engineers',
        'Pay beneficiary share online upon demand note issuance',
      ],
      officialPortalUrl: 'https://www.mahadiscom.in/solar_MSKPY/',
    },
    officialUrl: 'https://www.mahadiscom.in/solar_MSKPY/',
    sourceCitations: [
      {
        title: 'MSEDCL Solar Pump Guidelines',
        url: 'https://www.mahadiscom.in',
        domain: 'maharashtra.gov.in',
        issuingAuthority: 'MSEDCL, Government of Maharashtra',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-maha-sanjay-gandhi',
    schemeName: 'Sanjay Gandhi Niradhar Anudan Yojana',
    shortName: 'SGNRY',
    slug: 'sanjay-gandhi-niradhar-anudan',
    administeringMinistry: 'Government of Maharashtra',
    department: 'Social Justice and Special Assistance Department',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Welfare Benefits',
    description:
      'State monthly pension support for destitute persons, disabled individuals, widows, and vulnerable citizens without support in Maharashtra.',
    benefits:
      'Monthly financial assistance of Rs 1,500 per single beneficiary, or Rs 2,000 per family with more than one beneficiary.',
    eligibilityConditions: [
      'Domicile of Maharashtra residing in the state for minimum 15 years',
      'Destitute persons aged below 65, blind, disabled (40%+ disability), or widows',
      'Family annual income from all sources not exceeding Rs 21,000',
    ],
    requiredDocuments: [
      'Maharashtra 15-year Domicile Certificate',
      'Tahsildar Income Certificate proving annual income under Rs 21,000',
      'Age proof / Birth certificate',
      'Medical certificate of disability from Civil Surgeon (if applicable)',
      'Death certificate of husband (for widows)',
      'Aadhaar Card & Bank account details',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Obtain and submit application form to Tahsildar / Talathi office or via Aaple Sarkar portal aaplesarkar.mahaonline.gov.in',
        'Document verification conducted by Talathi',
        'Scrutiny by Sanjay Gandhi Yojana Committee headed by local MLA/officer',
        'Pension credited monthly directly to bank / post office account',
      ],
      officialPortalUrl: 'https://sjsa.maharashtra.gov.in',
    },
    officialUrl: 'https://sjsa.maharashtra.gov.in',
    sourceCitations: [
      {
        title: 'Social Justice Department SGNRY Rules',
        url: 'https://sjsa.maharashtra.gov.in',
        domain: 'maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-mudra',
    schemeName: 'Pradhan Mantri MUDRA Yojana',
    shortName: 'PMMY',
    slug: 'pm-mudra-yojana',
    administeringMinistry: 'Ministry of Finance',
    department: 'Department of Financial Services',
    jurisdiction: 'CENTRAL',
    category: 'Small Business & MSME',
    description:
      'Refinancing scheme providing institutional loans to non-corporate, non-farm small/micro enterprises with three product tiers: Shishu, Kishor, and Tarun.',
    benefits:
      'Collateral-free business loans up to Rs 20 Lakh (Tarun Plus tier) with competitive interest rates and no processing charges for Shishu loans.',
    eligibilityConditions: [
      'Any Indian citizen with a viable business plan for manufacturing, processing, trading, or service sector enterprise',
      'Satisfactory credit history and no prior default with any financial institution',
    ],
    requiredDocuments: [
      'Identity and address proof (Aadhaar, Voter ID, PAN)',
      'Business registration / Udyam Certificate',
      'Bank statement for last 6 months',
      'Quotation of machinery/items to be purchased',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Apply online on UdyamiMitra portal udyamimitra.in or approach any commercial/RRB bank',
        'Select loan category: Shishu (up to Rs 50K), Kishor (Rs 50K-5L), or Tarun (Rs 5L-10L/20L)',
        'Submit business proposal and KYC documents',
        'Loan disbursed and MUDRA Card issued upon sanction',
      ],
      officialPortalUrl: 'https://www.mudra.org.in',
    },
    officialUrl: 'https://www.mudra.org.in',
    sourceCitations: [
      {
        title: 'MUDRA Scheme Guidelines',
        url: 'https://www.mudra.org.in',
        domain: 'mudra.org.in',
        issuingAuthority: 'Department of Financial Services, Ministry of Finance',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-historical-discontinued-sample',
    schemeName: 'National Swasthya Bima Yojana (Predecessor Program)',
    shortName: 'RSBY',
    slug: 'rashtriya-swasthya-bima-yojana',
    administeringMinistry: 'Ministry of Labour and Employment',
    department: 'Social Security Division',
    jurisdiction: 'CENTRAL',
    category: 'Healthcare',
    description:
      'Early health insurance scheme for BPL families providing Rs 30,000 hospital cover. Officially superseded and subsumed by Ayushman Bharat PM-JAY.',
    benefits:
      'Historical coverage of Rs 30,000 per family. Replaced and upgraded to Rs 5 Lakh under PM-JAY.',
    eligibilityConditions: [
      'Previously eligible BPL families holding RSBY smart cards',
    ],
    requiredDocuments: ['Historical RSBY Smart Card'],
    applicationProcedure: {
      mode: 'OFFLINE',
      steps: [
        'Scheme has been subsumed by Ayushman Bharat PM-JAY',
        'Eligible beneficiaries are automatically migrated to PM-JAY on beneficiary.nha.gov.in',
      ],
      officialPortalUrl: 'https://nha.gov.in',
    },
    officialUrl: 'https://nha.gov.in',
    sourceCitations: [
      {
        title: 'Cabinet Resolution Subsuming RSBY into PM-JAY',
        url: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1525695',
        domain: 'pib.gov.in',
        issuingAuthority: 'Press Information Bureau, Government of India',
      },
    ],
    status: 'DISCONTINUED',
    lastVerifiedDate: '2024-03-01T00:00:00.000Z',
  },
  {
    id: 'sch-pm-vishwakarma',
    schemeName: 'PM Vishwakarma Yojana',
    shortName: 'PM Vishwakarma',
    slug: 'pm-vishwakarma-yojana',
    administeringMinistry: 'Ministry of Micro, Small and Medium Enterprises',
    department: 'Office of Development Commissioner (MSME)',
    jurisdiction: 'CENTRAL',
    category: 'Employment & Skill Development',
    beneficiaryType: 'Artisans & Craftspeople',
    isFeatured: true,
    launchDate: '2023-09-17T00:00:00.000Z',
    description:
      'Central sector scheme providing end-to-end recognition, skill upgradation, toolkit incentive, and collateral-free enterprise credit for traditional artisans and craftspeople across 18 trades.',
    benefits:
      'PM Vishwakarma certificate & ID card, Rs 500/day skill training stipend, up to Rs 15,000 e-voucher toolkit incentive, and collateral-free credit up to Rs 3 Lakh at 5% concessional interest.',
    eligibilityConditions: [
      'Artisan or craftsperson working with hands and tools in one of 18 notified traditional trades',
      'Minimum age of 18 years on the date of registration',
      'Self-employed in the unorganized sector; must not have availed similar credit-based Central/State self-employment loans in the past 5 years',
      'Restricted to one member per family (husband, wife, and unmarried children)',
    ],
    requiredDocuments: [
      'Aadhaar Card and active mobile number linked to Aadhaar',
      'Ration Card or family details',
      'Bank account details linked with Aadhaar for DBT',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Visit nearest Common Service Centre (CSC) for biometric Aadhaar e-KYC and registration on pmvishwakarma.gov.in',
        'Verification by Gram Panchayat / Urban Local Body, District Implementation Committee, and Screening Committee',
        'Complete basic skill training and claim toolkit e-voucher and credit tranches',
      ],
      officialPortalUrl: 'https://pmvishwakarma.gov.in',
    },
    officialUrl: 'https://pmvishwakarma.gov.in',
    sourceCitations: [
      {
        title: 'PM Vishwakarma Official Scheme Guidelines & Portal',
        url: 'https://pmvishwakarma.gov.in',
        domain: 'pmvishwakarma.gov.in',
        issuingAuthority: 'Ministry of MSME, Government of India',
      },
      {
        title: 'PIB Press Release: Launch of PM Vishwakarma Scheme',
        url: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1957636',
        domain: 'pib.gov.in',
        issuingAuthority: 'Press Information Bureau, Government of India',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-02-01T00:00:00.000Z',
  },
  {
    id: 'sch-pm-surya-ghar',
    schemeName: 'PM Surya Ghar: Muft Bijli Yojana',
    shortName: 'PM Surya Ghar',
    slug: 'pm-surya-ghar-muft-bijli',
    administeringMinistry: 'Ministry of New and Renewable Energy',
    department: 'Grid Connected Rooftop Solar Division',
    jurisdiction: 'CENTRAL',
    category: 'Housing & Rural Development',
    beneficiaryType: 'Residential Households',
    isFeatured: true,
    launchDate: '2024-02-13T00:00:00.000Z',
    description:
      'National rooftop solar subsidy scheme offering up to 300 units of free electricity per month and direct bank subsidy for grid-connected residential solar installations.',
    benefits:
      'Central financial assistance of Rs 30,000 for 1 kW, Rs 60,000 for 2 kW, and Rs 78,000 for 3 kW or above rooftop solar systems.',
    eligibilityConditions: [
      'Applicant must be an Indian resident citizen owning a house with a roof suitable for solar panel installation',
      'Household must have a valid domestic electricity connection',
      'Household must not have previously availed any other central rooftop solar subsidy',
    ],
    requiredDocuments: [
      'Latest residential electricity bill',
      'Proof of identity and residence (Aadhaar Card)',
      'Bank account details / cancelled cheque for DBT subsidy release',
      'Roof ownership document / property tax receipt',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Register on the National Portal pmsuryaghar.gov.in using state, electricity distribution company, and consumer number',
        'Submit rooftop solar application and await technical feasibility approval from DISCOM',
        'Install solar plant through a registered vendor, upload net-meter commissioning report, and receive DBT subsidy within 30 days',
      ],
      officialPortalUrl: 'https://pmsuryaghar.gov.in',
    },
    officialUrl: 'https://pmsuryaghar.gov.in',
    sourceCitations: [
      {
        title: 'PM Surya Ghar Muft Bijli Yojana National Portal',
        url: 'https://pmsuryaghar.gov.in',
        domain: 'pmsuryaghar.gov.in',
        issuingAuthority: 'Ministry of New and Renewable Energy, Government of India',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-02-01T00:00:00.000Z',
  },
  {
    id: 'sch-maha-panjabrao-deshmukh',
    schemeName: 'Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna',
    shortName: 'Panjabrao Deshmukh Hostel Allowance',
    slug: 'panjabrao-deshmukh-vastigruh-nirvah-bhatta',
    administeringMinistry: 'Higher and Technical Education Department, Government of Maharashtra',
    department: 'Directorate of Higher Education / MahaDBT',
    jurisdiction: 'STATE',
    state: 'Maharashtra',
    category: 'Education & Scholarships',
    beneficiaryType: 'Students',
    isFeatured: false,
    description:
      'Maharashtra MahaDBT hostel subsistence allowance for students from registered labour, small/marginal farmer, or EBC families studying in recognized degree/diploma institutions.',
    benefits:
      'Hostel maintenance allowance ranging from Rs 20,000 to Rs 30,000 per academic year (depending on metro vs non-metro institute location) for eligible students living away from hometown.',
    eligibilityConditions: [
      'Applicant must be a domicile of Maharashtra',
      'Admitted to professional/technical courses through Centralized Admission Process (CAP)',
      'Annual family income ceiling up to Rs 8 Lakhs (higher priority for wards of registered labourers / marginal landholders)',
      'Student must be staying in an approved hostel or rented accommodation away from permanent residence',
    ],
    requiredDocuments: [
      'Maharashtra Domicile Certificate',
      'Family Income Certificate issued by Tehsildar',
      'Registered Labour Certificate or Marginal Landholder (Alpbhudharak) certificate if applicable',
      'CAP Allotment Letter, Hostel Certificate / Rent Agreement, and Marksheets',
    ],
    applicationProcedure: {
      mode: 'ONLINE',
      steps: [
        'Log in to Maharashtra MahaDBT portal mahadbt.maharashtra.gov.in using Aadhaar-authenticated credentials',
        'Select Directorate of Higher Education / Technical Education -> Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna',
        'Upload hostel/rent proof, income/labour/landholder documents, and submit before institutional scrutiny deadline',
      ],
      officialPortalUrl: 'https://mahadbt.maharashtra.gov.in/',
    },
    officialUrl: 'https://mahadbt.maharashtra.gov.in/',
    sourceCitations: [
      {
        title: 'MahaDBT Portal - Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna',
        url: 'https://mahadbt.maharashtra.gov.in/',
        domain: 'mahadbt.maharashtra.gov.in',
        issuingAuthority: 'Government of Maharashtra (MahaIT / Higher & Technical Education)',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-02-01T00:00:00.000Z',
  },
  {
    id: 'sch-atal-pension-yojana',
    schemeName: 'Atal Pension Yojana',
    shortName: 'APY',
    slug: 'atal-pension-yojana',
    administeringMinistry: 'Ministry of Finance',
    department: 'Pension Fund Regulatory and Development Authority (PFRDA)',
    jurisdiction: 'CENTRAL',
    category: 'Pension & Senior Citizens',
    beneficiaryType: 'Unorganized Sector Workers & Senior Citizens',
    isFeatured: true,
    description:
      'Guaranteed minimum monthly pension scheme for Indian citizens aged 18 to 40 years, providing fixed monthly pension between Rs 1,000 and Rs 5,000 upon turning 60.',
    benefits:
      'Guaranteed monthly pension of Rs 1,000, Rs 2,000, Rs 3,000, Rs 4,000, or Rs 5,000 after age 60, with spouse continuation and corpus return to nominee.',
    eligibilityConditions: [
      'Indian citizen aged between 18 and 40 years at the time of enrolment',
      'Must hold an active savings bank account or post office savings account',
      'Must NOT be an income tax payer (effective October 1, 2022 onwards)',
    ],
    requiredDocuments: [
      'Aadhaar Card',
      'Active Savings Bank Account / Post Office Account details',
      'Mobile number for SMS alerts and PRAN generation',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Approach your bank branch or apply online via netbanking / eNPS APY portal (npscra.nsdl.co.in)',
        'Choose desired guaranteed monthly pension tier (Rs 1,000 to Rs 5,000) and auto-debit frequency',
        'Complete nominee details and receive Permanent Retirement Account Number (PRAN)',
      ],
      officialPortalUrl: 'https://www.npscra.nsdl.co.in/scheme-details.php',
    },
    officialUrl: 'https://www.pfrda.org.in',
    sourceCitations: [
      {
        title: 'PFRDA Atal Pension Yojana Scheme Guidelines',
        url: 'https://www.pfrda.org.in',
        domain: 'pfrda.org.in',
        issuingAuthority: 'Pension Fund Regulatory and Development Authority, Ministry of Finance',
      },
      {
        title: 'MyScheme Official Record - Atal Pension Yojana',
        url: 'https://www.myscheme.gov.in/schemes/apy',
        domain: 'myscheme.gov.in',
        issuingAuthority: 'Government of India',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-25T00:00:00.000Z',
  },
  {
    id: 'sch-ignoaps-pension',
    schemeName: 'Indira Gandhi National Old Age Pension Scheme',
    shortName: 'IGNOAPS',
    slug: 'ignoaps-old-age-pension',
    administeringMinistry: 'Ministry of Rural Development',
    department: 'National Social Assistance Programme (NSAP)',
    jurisdiction: 'JOINT',
    category: 'Pension & Senior Citizens',
    beneficiaryType: 'Senior Citizens (BPL)',
    isFeatured: false,
    description:
      'Monthly non-contributory central pension assistance (supplemented by state top-ups) for elderly citizens aged 60 years and above belonging to Below Poverty Line (BPL) households.',
    benefits:
      'Monthly pension assistance of Rs 200 (central share for age 60-79) and Rs 500 (age 80+), plus applicable state government supplementary pension.',
    eligibilityConditions: [
      'Citizen aged 60 years or above',
      'Applicant must belong to a household living Below Poverty Line (BPL) as per central/state criteria',
    ],
    requiredDocuments: [
      'Age proof (Aadhaar Card / Birth Certificate / School Certificate)',
      'BPL Ration Card or official BPL family list inclusion proof',
      'Aadhaar-linked bank account details',
    ],
    applicationProcedure: {
      mode: 'HYBRID',
      steps: [
        'Apply through local Gram Panchayat / Block Office / Urban Local Body or state DBT/UMANG NSAP portal',
        'Verify age and BPL status with Social Welfare Officer',
        'Sanctioned monthly pension is credited via DBT',
      ],
      officialPortalUrl: 'https://nsap.nic.in',
    },
    officialUrl: 'https://nsap.nic.in',
    sourceCitations: [
      {
        title: 'National Social Assistance Programme (NSAP) Official Portal',
        url: 'https://nsap.nic.in',
        domain: 'nsap.nic.in',
        issuingAuthority: 'Ministry of Rural Development, Government of India',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'sch-pm-jan-dhan',
    schemeName: 'Pradhan Mantri Jan Dhan Yojana',
    shortName: 'PMJDY',
    slug: 'pm-jan-dhan-yojana',
    administeringMinistry: 'Ministry of Finance',
    department: 'Department of Financial Services',
    jurisdiction: 'CENTRAL',
    category: 'Financial Assistance',
    beneficiaryType: 'All Eligible Citizens',
    isFeatured: false,
    launchDate: '2014-08-28T00:00:00.000Z',
    description:
      'National Mission for Financial Inclusion offering zero-balance Basic Savings Bank Deposit Accounts, RuPay debit cards, accident insurance cover, and direct benefit transfer access.',
    benefits:
      'Zero-balance savings bank account with no minimum balance requirement, RuPay Debit Card with Rs 2 Lakh accident insurance cover, and overdraft facility up to Rs 10,000 for eligible holders.',
    eligibilityConditions: [
      'Any Indian citizen aged 10 years and above without an existing bank account',
      'Minors aged above 10 years may open an account with guardian KYC',
    ],
    requiredDocuments: [
      'Aadhaar Card or Officially Valid Document (Voter ID / PAN / Driving Licence / NREGA Job Card)',
      'Passport-size photographs and completed PMJDY Account Opening Form',
    ],
    applicationProcedure: {
      mode: 'OFFLINE',
      steps: [
        'Visit any scheduled commercial bank branch or Bank Mitra (Business Correspondent) outlet',
        'Submit PMJDY Account Opening Form along with Aadhaar / KYC verification',
        'Receive account passbook and RuPay Debit Card activated for Direct Benefit Transfers',
      ],
      officialPortalUrl: 'https://pmjdy.gov.in',
    },
    officialUrl: 'https://pmjdy.gov.in',
    sourceCitations: [
      {
        title: 'Pradhan Mantri Jan Dhan Yojana Official Portal',
        url: 'https://pmjdy.gov.in',
        domain: 'pmjdy.gov.in',
        issuingAuthority: 'Department of Financial Services, Ministry of Finance',
      },
    ],
    status: 'ACTIVE',
    lastVerifiedDate: '2025-01-20T00:00:00.000Z',
  },
];

// ==============================================================================
// 2B. PORTAL CATEGORY NORMALIZATION & SCHEME ENRICHMENT HELPERS
// ==============================================================================
export function normalizePortalCategory(rawCategory?: string, schemeName?: string): PortalCategoryDefinition {
  const exactSlugOrName = (rawCategory || '').trim().toLowerCase();
  const exactMatch = PORTAL_CATEGORIES.find(
    (c) => c.slug === exactSlugOrName || c.name.toLowerCase() === exactSlugOrName
  );
  if (exactMatch) return exactMatch;

  const haystack = `${rawCategory || ''} ${schemeName || ''}`.toLowerCase();

  if (haystack.includes('pension') || haystack.includes('senior') || haystack.includes('old age') || haystack.includes('atal pension')) {
    return PORTAL_CATEGORIES[9];
  }
  if (haystack.includes('scholarship') || haystack.includes('education') || haystack.includes('student') || haystack.includes('vastigruh')) {
    return PORTAL_CATEGORIES[0];
  }
  if (haystack.includes('agriculture') || haystack.includes('farmer') || haystack.includes('kisan') || haystack.includes('kusum') || haystack.includes('saur')) {
    return PORTAL_CATEGORIES[1];
  }
  if (haystack.includes('health') || haystack.includes('ayushman') || haystack.includes('swasthya') || haystack.includes('medical') || haystack.includes('jyotirao phule jan arogya')) {
    return PORTAL_CATEGORIES[2];
  }
  if (haystack.includes('women') || haystack.includes('ladki bahin') || haystack.includes('mahila') || haystack.includes('empowerment')) {
    return PORTAL_CATEGORIES[3];
  }
  if (haystack.includes('employment') || haystack.includes('skill') || haystack.includes('vishwakarma') || haystack.includes('artisan') || haystack.includes('apprentice')) {
    return PORTAL_CATEGORIES[4];
  }
  if (haystack.includes('housing') || haystack.includes('awas') || haystack.includes('rural development') || haystack.includes('surya ghar') || haystack.includes('rooftop solar')) {
    return PORTAL_CATEGORIES[5];
  }
  if (haystack.includes('business') || haystack.includes('entrepreneur') || haystack.includes('msme') || haystack.includes('mudra') || haystack.includes('svanidhi') || haystack.includes('vendor')) {
    return PORTAL_CATEGORIES[6];
  }
  if (haystack.includes('financial assistance') || haystack.includes('jan dhan') || haystack.includes('dbt') || haystack.includes('cash transfer')) {
    return PORTAL_CATEGORIES[7];
  }
  return PORTAL_CATEGORIES[8];
}

function inferBeneficiaryType(scheme: GovernmentScheme): string {
  if (scheme.beneficiaryType) return scheme.beneficiaryType;
  const text = `${scheme.schemeName} ${scheme.category} ${scheme.description}`.toLowerCase();
  if (text.includes('women') || text.includes('mahila') || text.includes('ladki bahin')) return 'Women';
  if (text.includes('farmer') || text.includes('kisan') || text.includes('agriculture') || text.includes('kusum')) return 'Farmers';
  if (text.includes('student') || text.includes('scholarship') || text.includes('tuition') || text.includes('hostel')) return 'Students';
  if (text.includes('pension') || text.includes('old age') || text.includes('senior')) return 'Senior Citizens';
  if (text.includes('artisan') || text.includes('vishwakarma')) return 'Artisans & Workers';
  if (text.includes('vendor') || text.includes('msme') || text.includes('mudra') || text.includes('enterprise')) return 'Entrepreneurs & Vendors';
  if (text.includes('bpl') || text.includes('poor') || text.includes('destitute') || text.includes('widow') || text.includes('disability')) {
    return 'Vulnerable Households';
  }
  return 'All Eligible Citizens';
}

function splitEligibilityCriteria(conditions: string[]): { mandatory: string[]; optional: string[] } {
  const mandatory: string[] = [];
  const optional: string[] = [];
  for (const cond of conditions) {
    const lc = cond.toLowerCase();
    if (lc.includes('optional') || lc.includes('priority') || lc.includes('if applicable') || lc.includes('preference')) {
      optional.push(cond);
    } else {
      mandatory.push(cond);
    }
  }
  return { mandatory, optional };
}

export function enrichSchemeRecord(raw: GovernmentScheme): GovernmentScheme {
  const portalCat = normalizePortalCategory(raw.portalCategoryName || raw.portalCategorySlug || raw.category, raw.schemeName);
  const { mandatory, optional } = splitEligibilityCriteria(raw.eligibilityConditions || []);
  const verificationStatus: SchemeVerificationStatus =
    raw.verificationStatus || (raw.status === 'DISCONTINUED' ? 'OUTDATED' : 'VERIFIED');

  const isFeaturedDefault = [
    'sch-mahadbt-scholarship',
    'sch-maha-ladki-bahin',
    'sch-pm-kisan',
    'sch-ayushman-pmjay',
    'sch-pm-vishwakarma',
    'sch-pm-surya-ghar',
    'sch-pm-awas-gramin',
    'sch-atal-pension-yojana',
  ].includes(raw.id);

  const officialLinks: SchemeOfficialLink[] = raw.officialLinks && raw.officialLinks.length > 0
    ? raw.officialLinks
    : [
        {
          label: `${raw.shortName || raw.schemeName} Official Portal`,
          url: raw.applicationProcedure?.officialPortalUrl || raw.officialUrl,
          kind: 'APPLICATION' as const,
          issuingAuthority: raw.administeringMinistry,
        },
        ...(raw.sourceCitations || []).map((c) => ({
          label: c.title,
          url: c.url,
          kind: (c.domain.includes('pib.gov.in') ? 'GR_NOTIFICATION' : 'GUIDELINES') as 'GR_NOTIFICATION' | 'GUIDELINES',
          issuingAuthority: c.issuingAuthority,
        })),
      ].filter((link, idx, arr) => arr.findIndex((x) => x.url === link.url) === idx);

  const sources: SchemeSourceRecord[] = raw.sources && raw.sources.length > 0
    ? raw.sources
    : (raw.sourceCitations || []).map((c, idx) => ({
        id: `${raw.id}-src-${idx + 1}`,
        schemeId: raw.id,
        title: c.title,
        url: c.url,
        publishingDepartment: c.issuingAuthority,
        sourceType: c.domain.includes('pib.gov.in')
          ? 'PRESS_RELEASE'
          : c.url.toLowerCase().endsWith('.pdf')
          ? 'GUIDELINE_PDF'
          : 'OFFICIAL_PORTAL',
        publicationDate: raw.launchDate,
        retrievedAt: raw.lastCheckedAt || raw.lastVerifiedDate,
        lastVerifiedAt: verificationStatus === 'VERIFIED' ? raw.lastVerifiedDate : undefined,
        supportingExcerpt: `${raw.schemeName}: ${raw.benefits}`,
        verificationStatus,
      }));

  return {
    ...raw,
    portalCategorySlug: raw.portalCategorySlug || portalCat.slug,
    portalCategoryName: raw.portalCategoryName || portalCat.name,
    beneficiaryType: inferBeneficiaryType(raw),
    verificationStatus,
    isFeatured: raw.isFeatured !== undefined ? raw.isFeatured : isFeaturedDefault,
    lastCheckedAt: raw.lastCheckedAt || raw.lastVerifiedDate,
    illustrationKey: raw.illustrationKey || portalCat.slug,
    mandatoryCriteria: raw.mandatoryCriteria || mandatory,
    optionalCriteria: raw.optionalCriteria || optional,
    officialLinks,
    sources,
  };
}

export function mapDbRowToScheme(s: any): GovernmentScheme {
  return enrichSchemeRecord({
    id: s.id,
    schemeName: s.scheme_name,
    shortName: s.short_name || undefined,
    slug: s.slug,
    administeringMinistry: s.administering_ministry,
    department: s.department || undefined,
    jurisdiction: s.jurisdiction,
    state: s.state || undefined,
    category: s.category,
    beneficiaryType: s.beneficiary_type || undefined,
    verificationStatus: (s.verification_status as SchemeVerificationStatus) || undefined,
    isFeatured: typeof s.is_featured === 'boolean' ? s.is_featured : undefined,
    launchDate: s.launch_date || undefined,
    applicationStartDate: s.application_start_date || undefined,
    applicationDeadline: s.application_deadline || undefined,
    lastCheckedAt: s.last_checked_at || undefined,
    illustrationKey: s.illustration_key || undefined,
    description: s.description,
    benefits: s.benefits,
    eligibilityConditions: Array.isArray(s.eligibility_conditions) ? s.eligibility_conditions : [],
    requiredDocuments: Array.isArray(s.required_documents) ? s.required_documents : [],
    applicationProcedure: s.application_procedure || {
      mode: 'ONLINE',
      steps: [],
      officialPortalUrl: s.official_url,
    },
    officialUrl: s.official_url,
    sourceCitations: Array.isArray(s.source_citations) ? s.source_citations : [],
    status: s.status,
    lastVerifiedDate: s.last_verified_date,
  });
}

// ==============================================================================
// 3. MULTILINGUAL DICTIONARY & GEMINI NATURAL-LANGUAGE INTENT EXTRACTION
// ==============================================================================

/**
 * Normalizes Hindi and Marathi administrative & welfare query terms into English equivalents
 * so that citizen search intent resolves to the sovereign canonical scheme catalogue without duplication.
 */
export function normalizeMultilingualTokens(query: string): string[] {
  const lq = query.toLowerCase();
  const tokens: string[] = [];

  const mappings: [RegExp, string[]][] = [
    // Agriculture & Farmers (Hindi: किसान, कृषि, फसल, सिंचाई, वित्तीय सहायता; Marathi: शेतकरी, शेती, पिक, सिंचन, आर्थिक मदत, सौर कृषी पंप)
    [/(?:किसान|शेतकरी|कृषि|कृषी|शेती|फसल|पिक|सिंचाई|सिंचन|वित्तीय सहायता|आर्थिक मदत|बळीराजा)/g, ['farmer', 'kisan', 'agriculture', 'financial assistance', 'income support']],
    [/(?:सौर पंप|सौर कृषी पंप|सोलर पंप|कुसुम)/g, ['solar', 'pump', 'kusum', 'irrigation']],
    // Education & Scholarships (Hindi: छात्रवृत्ति, छात्र, पढ़ाई; Marathi: शिष्यवृत्ती, विद्यार्थी, शिक्षण)
    [/(?:छात्रवृत्ति|शिष्यवृत्ती|विद्यार्थी|छात्र|महाविद्यालय|शिक्षण|कॉलेज|स्कूल)/g, ['scholarship', 'student', 'education', 'college']],
    // Health & Medical (Hindi: स्वास्थ्य, अस्पताल, इलाज, आयुष्मान; Marathi: आरोग्य, रुग्णालय, उपचार, वैद्यकीय, विमा)
    [/(?:स्वास्थ्य|आरोग्य|अस्पताल|रुग्णालय|इलाज|उपचार|वैद्यकीय|आयुष्मान|बीमा|विमा)/g, ['health', 'hospital', 'medical', 'ayushman', 'pmjay']],
    // MSME & Small Business (Hindi: व्यवसाय, व्यापार, ऋण, लोन; Marathi: व्यवसाय, उद्योग, कर्ज, फेरीवाले, पथविक्रेते)
    [/(?:व्यवसाय|उद्योग|व्यापार|ऋण|कर्ज|लोन|फेरीवाले|पथविक्रेते|स्वनिधि|मुद्रा)/g, ['business', 'loan', 'msme', 'vendor', 'svanidhi', 'mudra']],
    // Housing (Hindi: आवास, घर; Marathi: घरकुल, गृहनिर्माण)
    [/(?:आवास|घरकुल|गृहनिर्माण|घर|मकान)/g, ['housing', 'awas', 'home']],
    // Welfare & Pension (Hindi: पेंशन, वृद्धावस्था, दिव्यांग; Marathi: पेन्शन, निराधार, ज्येष्ठ नागरिक, दिव्यांग)
    [/(?:पेंशन|पेन्शन|वृद्धावस्था|ज्येष्ठ नागरिक|निराधार|दिव्यांग|विधवा|कल्याण)/g, ['pension', 'welfare', 'elderly', 'disability', 'widow']],
    // Jurisdiction & Geography
    [/(?:महाराष्ट्र|मुंबई|पुणे|महा)/g, ['maharashtra', 'state']],
    [/(?:केंद्र|राष्ट्रीय|भारत|प्रधानमंत्री|पंतप्रधान|केंद्रीय)/g, ['central', 'national', 'pm']],
  ];

  for (const [regex, mapped] of mappings) {
    if (regex.test(lq)) {
      tokens.push(...mapped);
    }
  }

  return Array.from(new Set(tokens));
}

export async function parseSchemeSearchIntent(userQuery: string): Promise<SchemeIntent> {
  const trimmed = userQuery.trim();
  if (!trimmed) {
    return {
      query: '',
      jurisdiction: 'ALL',
      rawIntentSummary: 'Empty query, returning sovereign directory',
    };
  }

  // Fallback deterministic multilingual intent parser
  const fallbackIntentParser = (q: string): SchemeIntent => {
    const lq = q.toLowerCase();
    let jurisdiction: 'CENTRAL' | 'STATE' | 'ALL' = 'ALL';
    let state: string | undefined = undefined;
    let category: string | undefined = undefined;
    let targetDemographic: string | undefined = undefined;
    let benefitType: string | undefined = undefined;

    // Detect state (English, Hindi, Marathi)
    if (
      lq.includes('maharashtra') ||
      lq.includes('maha') ||
      lq.includes('mumbai') ||
      lq.includes('pune') ||
      lq.includes('ladki bahin') ||
      lq.includes('ladaki bahin') ||
      lq.includes('महाराष्ट्र') ||
      lq.includes('मुंबई') ||
      lq.includes('पुणे') ||
      lq.includes('महाडीबीटी') ||
      lq.includes('लाडकी बहीण')
    ) {
      jurisdiction = 'STATE';
      state = 'Maharashtra';
    } else if (
      lq.includes('central') ||
      lq.includes('pm ') ||
      lq.includes('pm-') ||
      lq.includes('pmkisan') ||
      lq.includes('ayushman') ||
      lq.includes('national') ||
      lq.includes('india') ||
      lq.includes('केंद्र') ||
      lq.includes('राष्ट्रीय') ||
      lq.includes('भारत') ||
      lq.includes('प्रधानमंत्री') ||
      lq.includes('पंतप्रधान') ||
      lq.includes('पीएम किसान')
    ) {
      jurisdiction = 'CENTRAL';
    }

    // Detect category & demographic (English, Hindi, Marathi)
    if (
      lq.includes('mahadbt') ||
      lq.includes('maha dbt') ||
      lq.includes('महाडीबीटी') ||
      lq.includes('shahu maharaj') ||
      lq.includes('scholarship') ||
      lq.includes('student') ||
      lq.includes('college') ||
      lq.includes('education') ||
      lq.includes('exam') ||
      lq.includes('छात्रवृत्ति') ||
      lq.includes('शिष्यवृत्ती') ||
      lq.includes('विद्यार्थी') ||
      lq.includes('छात्र') ||
      lq.includes('शिक्षण')
    ) {
      category = 'Scholarships & Education';
      targetDemographic = 'Students & Researchers';
      benefitType = 'Scholarship & Fee Reimbursement';
    } else if (
      lq.includes('ladki bahin') ||
      lq.includes('ladaki bahin') ||
      lq.includes('लाडकी बहीण')
    ) {
      category = 'Women and Child Welfare';
      targetDemographic = 'Resident Women (21-65 years)';
      benefitType = 'Monthly Direct Cash Assistance';
    } else if (
      lq.includes('farm') ||
      lq.includes('kisan') ||
      lq.includes('crop') ||
      lq.includes('agriculture') ||
      lq.includes('solar pump') ||
      lq.includes('irrigation') ||
      lq.includes('किसान') ||
      lq.includes('शेतकरी') ||
      lq.includes('कृषि') ||
      lq.includes('कृषी') ||
      lq.includes('शेती') ||
      lq.includes('सौर पंप') ||
      lq.includes('सौर कृषी पंप') ||
      lq.includes('पिक') ||
      lq.includes('सिंचाई') ||
      lq.includes('सिंचन')
    ) {
      category = 'Agriculture';
      targetDemographic = 'Farmers & Rural Producers';
      benefitType = 'Income Support & Solar Subsidy';
    } else if (
      lq.includes('health') ||
      lq.includes('hospital') ||
      lq.includes('medical') ||
      lq.includes('ayushman') ||
      lq.includes('insurance') ||
      lq.includes('स्वास्थ्य') ||
      lq.includes('आरोग्य') ||
      lq.includes('रुग्णालय') ||
      lq.includes('अस्पताल') ||
      lq.includes('उपचार') ||
      lq.includes('विमा') ||
      lq.includes('बीमा')
    ) {
      category = 'Healthcare';
      targetDemographic = 'Citizens & Vulnerable Families';
      benefitType = 'Health Assurance & Treatment';
    } else if (
      lq.includes('business') ||
      lq.includes('msme') ||
      lq.includes('loan') ||
      lq.includes('entrepreneur') ||
      lq.includes('startup') ||
      lq.includes('vendor') ||
      lq.includes('व्यवसाय') ||
      lq.includes('उद्योग') ||
      lq.includes('कर्ज') ||
      lq.includes('ऋण') ||
      lq.includes('लोन') ||
      lq.includes('फेरीवाले') ||
      lq.includes('पथविक्रेते') ||
      lq.includes('स्वनिधि')
    ) {
      category = 'Small Business & MSME';
      targetDemographic = 'Entrepreneurs & Micro-Vendors';
      benefitType = 'Subsidized Credit & Working Capital';
    } else if (
      lq.includes('house') ||
      lq.includes('housing') ||
      lq.includes('awas') ||
      lq.includes('home') ||
      lq.includes('आवास') ||
      lq.includes('घरकुल') ||
      lq.includes('घर')
    ) {
      category = 'Housing';
      targetDemographic = 'Homeless & Rural Families';
      benefitType = 'Housing Grant & Amenities';
    } else if (
      lq.includes('pension') ||
      lq.includes('welfare') ||
      lq.includes('widow') ||
      lq.includes('disability') ||
      lq.includes('destitute') ||
      lq.includes('पेंशन') ||
      lq.includes('पेन्शन') ||
      lq.includes('कल्याण') ||
      lq.includes('वृद्ध') ||
      lq.includes('निराधार') ||
      lq.includes('दिव्यांग')
    ) {
      category = 'Welfare Benefits';
      targetDemographic = 'Senior Citizens & Destitute Persons';
      benefitType = 'Monthly Pension Support';
    }

    return {
      query: q,
      targetDemographic,
      jurisdiction,
      state,
      category,
      benefitType,
      rawIntentSummary: `Citizen searching for ${category || 'government assistance'} in ${jurisdiction === 'STATE' ? state : 'Central/National'} domain`,
    };
  };

  const deterministicIntent = fallbackIntentParser(trimmed);
  // Fast-path: If deterministic parser already resolved exact scheme/category, avoid slow LLM roundtrip
  if (deterministicIntent.category) {
    return deterministicIntent;
  }

  const geminiStatus = getGeminiConfigStatus();
  if (!geminiStatus.isConfigured || process.env.NODE_ENV === 'test') {
    return deterministicIntent;
  }

  try {
    const gemini = getGeminiClient();
    const prompt = `You are GovVerify AI Government Scheme Intent Classifier.
Analyze the citizen's query (which may be in English, Hindi, or Marathi/Devanagari script) to identify which Indian government schemes, benefits, or welfare programs they are looking for.
Extract normalized English category, jurisdiction (CENTRAL vs STATE), target demographic, benefit type, and state (especially 'Maharashtra' when relevant).
Never create duplicate scheme records for different languages. The underlying scheme catalog uses canonical English names.

QUERY: "${trimmed}"`;

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Intent extraction timeout (4500ms)')), 4500)
    );

    const response = await Promise.race([
      gemini.models.generateContent({
        model: GEMINI_FLASH_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.0,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description: 'Agriculture, Scholarships & Education, Healthcare, Small Business & MSME, Housing, or Welfare Benefits',
              },
              jurisdiction: {
                type: Type.STRING,
                description: 'CENTRAL, STATE, or ALL',
              },
              state: {
                type: Type.STRING,
                description: 'Target Indian State e.g. Maharashtra if mentioned or implied, otherwise null',
              },
              targetDemographic: {
                type: Type.STRING,
                description: 'e.g. College Students, Farmers, Women Entrepreneurs, Senior Citizens, Street Vendors',
              },
              benefitType: {
                type: Type.STRING,
                description: 'e.g. Direct Cash, Subsidy, Loan, Health Cover, Tuition Waiver',
              },
              summary: {
                type: Type.STRING,
                description: 'Brief 1-sentence explanation of citizen requirement',
              },
            },
            required: ['category', 'jurisdiction', 'summary'],
          },
        },
      }),
      timeoutPromise,
    ]);

    const parsed = JSON.parse(response.text || '{}');
    const jur = parsed.jurisdiction === 'CENTRAL' || parsed.jurisdiction === 'STATE' ? parsed.jurisdiction : 'ALL';

    return {
      query: trimmed,
      targetDemographic: parsed.targetDemographic || undefined,
      jurisdiction: jur,
      state: parsed.state || (trimmed.toLowerCase().includes('maharashtra') ? 'Maharashtra' : undefined),
      category: parsed.category || undefined,
      benefitType: parsed.benefitType || undefined,
      rawIntentSummary: parsed.summary || `Search intent for ${trimmed}`,
    };
  } catch (err: any) {
    console.warn('[GovVerify AI] Scheme intent extraction notice (using fallback):', err.message);
    return fallbackIntentParser(trimmed);
  }
}

// ==============================================================================
// 4. SCHEME DISCOVERY & RETRIEVAL SERVICE
// ==============================================================================
export async function discoverSchemes(params: SchemeSearchParams): Promise<SchemeDiscoveryResult> {
  const queryText = (params.query || '').trim();
  const parsedIntent = await parseSchemeSearchIntent(queryText);

  // Check anonymous in-memory cache
  const cacheKey = generateAnonymousCacheKey(params, parsedIntent);
  const cachedEntry = schemeDiscoveryCache.get(cacheKey);
  const now = Date.now();

  if (cachedEntry && now - cachedEntry.timestamp < CACHE_TTL_MS) {
    return { ...cachedEntry.data, cached: true };
  }

  // Target filter criteria (merging explicit user filter overrides with parsed intent)
  const targetCategory = params.category || parsedIntent.category;
  const targetJurisdiction = params.jurisdiction || parsedIntent.jurisdiction || 'ALL';
  const targetState = params.state || parsedIntent.state;
  const targetStatus = params.status || 'ACTIVE';

  let allSchemes: GovernmentScheme[] = [];

  // Step A: Attempt database retrieval from public.schemes
  const supabaseConfig = getSupabaseConfigStatus();
  if (supabaseConfig.isConfigured) {
    try {
      const supabase = getServerSupabase();
      let query = supabase.from('schemes').select('*');

      if (targetStatus !== 'ALL') {
        query = query.eq('status', targetStatus);
      }
      if (targetJurisdiction === 'CENTRAL' || targetJurisdiction === 'STATE') {
        query = query.eq('jurisdiction', targetJurisdiction);
      }
      if (targetState) {
        query = query.ilike('state', `%${targetState}%`);
      }
      if (targetCategory) {
        query = query.ilike('category', `%${targetCategory}%`);
      }

      const { data: dbSchemes, error: dbError } = await query;
      if (!dbError && Array.isArray(dbSchemes) && dbSchemes.length > 0) {
        allSchemes = dbSchemes
          .filter((s: any) => s.verification_status !== 'REJECTED')
          .map(mapDbRowToScheme);
      }
    } catch (err: any) {
      console.warn('[GovVerify AI] Database scheme query notice:', err.message);
    }
  }

  // Step B: Fallback / Merge baseline catalogue if database is unconfigured or empty
  if (allSchemes.length === 0) {
    allSchemes = VERIFIED_SOVEREIGN_SCHEMES.map(enrichSchemeRecord);
  } else {
    const existingIds = new Set(allSchemes.map((s) => s.id));
    for (const base of VERIFIED_SOVEREIGN_SCHEMES) {
      if (!existingIds.has(base.id)) {
        allSchemes.push(enrichSchemeRecord(base));
      }
    }
  }

  // Step C: Apply in-memory filters and relevance scoring
  let filtered = allSchemes.filter((s) => {
    // Status filter
    if (targetStatus !== 'ALL' && s.status !== targetStatus) return false;

    // Jurisdiction filter
    if (targetJurisdiction === 'CENTRAL' && s.jurisdiction !== 'CENTRAL') return false;
    if (targetJurisdiction === 'STATE' && s.jurisdiction !== 'STATE') return false;

    // State filter (e.g. Maharashtra)
    if (targetState && s.state && !s.state.toLowerCase().includes(targetState.toLowerCase())) return false;
    if (targetState && !s.state && s.jurisdiction === 'STATE') return false;

    // Category filter
    if (targetCategory && !s.category.toLowerCase().includes(targetCategory.toLowerCase())) {
      // Allow cross-match if query specifically matches
      const queryLower = queryText.toLowerCase();
      if (!queryLower || (!s.schemeName.toLowerCase().includes(queryLower) && !s.description.toLowerCase().includes(queryLower))) {
        return false;
      }
    }

    return true;
  });

  // Relevance ranking when search query is provided (punctuation-normalized!)
  if (queryText) {
    const qLower = queryText.toLowerCase().replace(/[.,!?;:"'()[\]{}।]/g, ' ').replace(/\s+/g, ' ').trim();
    const rawTokens = qLower.split(/\s+/).filter((t) => t.length > 2);
    const multilingualTokens = normalizeMultilingualTokens(qLower);
    const queryTokens = Array.from(new Set([...rawTokens, ...multilingualTokens]));

    filtered.sort((a, b) => {
      let scoreA = 0;
      let scoreB = 0;

      // Exact substring matches
      if (a.schemeName.toLowerCase().includes(qLower)) scoreA += 10;
      if (b.schemeName.toLowerCase().includes(qLower)) scoreB += 10;

      if (a.shortName?.toLowerCase().includes(qLower)) scoreA += 8;
      if (b.shortName?.toLowerCase().includes(qLower)) scoreB += 8;

      if (a.description.toLowerCase().includes(qLower)) scoreA += 5;
      if (b.description.toLowerCase().includes(qLower)) scoreB += 5;

      // Token matches (including multilingual mapped tokens)
      for (const tok of queryTokens) {
        const tokLower = tok.toLowerCase();
        if (a.schemeName.toLowerCase().includes(tokLower)) scoreA += 3;
        if (b.schemeName.toLowerCase().includes(tokLower)) scoreB += 3;
        if (a.category.toLowerCase().includes(tokLower)) scoreA += 3;
        if (b.category.toLowerCase().includes(tokLower)) scoreB += 3;
        if (a.benefits.toLowerCase().includes(tokLower)) scoreA += 2;
        if (b.benefits.toLowerCase().includes(tokLower)) scoreB += 2;
        if (a.eligibilityConditions.some((c) => c.toLowerCase().includes(tokLower))) scoreA += 2;
        if (b.eligibilityConditions.some((c) => c.toLowerCase().includes(tokLower))) scoreB += 2;
      }

      return scoreB - scoreA;
    });
  }

  // Deduplication: Ensure unique schemes by slug or officialUrl
  const seenSlugs = new Set<string>();
  const deduplicatedSchemes: GovernmentScheme[] = [];

  for (const s of filtered) {
    const key = s.slug || s.officialUrl;
    if (!seenSlugs.has(key)) {
      seenSlugs.add(key);
      deduplicatedSchemes.push(s);
    }
  }

  // Similar schemes recommendation (schemes in same category not in primary results)
  const primaryIds = new Set(deduplicatedSchemes.map((s) => s.id));
  const similarSchemes: GovernmentScheme[] = allSchemes
    .filter((s) => !primaryIds.has(s.id) && s.status === 'ACTIVE' && (!targetCategory || s.category === targetCategory))
    .slice(0, 3);

  const result: SchemeDiscoveryResult = {
    query: queryText,
    parsedIntent,
    totalFound: deduplicatedSchemes.length,
    schemes: deduplicatedSchemes,
    similarSchemes,
    sourceHierarchyNotice:
      'Information is extracted directly from sovereign central and state portals (.gov.in / .nic.in). Secondary aggregators are strictly excluded.',
    cached: false,
  };

  // Cache result for 30 minutes
  schemeDiscoveryCache.set(cacheKey, { timestamp: now, data: result });

  return result;
}

// ==============================================================================
// 5. SCHEME LOOKUP BY SLUG OR ID
// ==============================================================================
export async function getSchemeByIdOrSlug(idOrSlug: string): Promise<GovernmentScheme | null> {
  const rawNorm = idOrSlug.trim().toLowerCase();
  const aliasMap: Record<string, string> = {
    'sch-ab-pmjay': 'sch-ayushman-pmjay',
    'ab-pmjay': 'sch-ayushman-pmjay',
    'sch-nsp-scholarship': 'sch-nsp-csss',
    'sch-nsp': 'sch-nsp-csss',
    'sch-pm-awas': 'sch-pm-awas-gramin',
    'sch-mahadbt': 'sch-mahadbt-scholarship',
    mahadbt: 'sch-mahadbt-scholarship',
    'panjabrao-deshmukh': 'sch-maha-panjabrao-deshmukh',
    'pm-vishwakarma': 'sch-pm-vishwakarma',
    'pm-surya-ghar': 'sch-pm-surya-ghar',
    'atal-pension': 'sch-atal-pension-yojana',
  };
  const norm = aliasMap[rawNorm] || rawNorm;

  // 0. Check runtime governance overrides first (captures live admin edits/approvals/rejections immediately)
  for (const ov of runtimeSchemeOverrides.values()) {
    if (ov.id.toLowerCase() === norm || ov.slug.toLowerCase() === norm || ov.id.toLowerCase() === rawNorm) {
      return ov.verificationStatus === 'REJECTED' ? null : ov;
    }
  }

  // 1. Check Database first if configured (so admin edits & updates override static baseline cleanly)
  const supabaseConfig = getSupabaseConfigStatus();
  if (supabaseConfig.isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data, error } = await supabase
        .from('schemes')
        .select('*')
        .or(`id.eq.${norm},slug.eq.${norm}`)
        .maybeSingle();

      if (!error && data && data.verification_status !== 'REJECTED') {
        return mapDbRowToScheme(data);
      }
    } catch {
      // Fall back safely to canonical baseline catalogue
    }
  }

  // 2. Check baseline catalogue
  const baselineMatch = VERIFIED_SOVEREIGN_SCHEMES.find(
    (s) => s.id.toLowerCase() === norm || s.slug.toLowerCase() === norm || s.id.toLowerCase() === rawNorm
  );
  if (baselineMatch) return enrichSchemeRecord(baselineMatch);

  return null;
}

// ==============================================================================
// 5B. GOVERNMENT SCHEMES DISCOVERY PORTAL QUERIES
// ==============================================================================
export interface DirectorySearchParams {
  query?: string;
  government?: 'CENTRAL' | 'STATE' | 'JOINT' | 'ALL';
  state?: string; // 'ALL', 'Maharashtra', 'OTHER', or specific state
  category?: string; // slug or display name
  beneficiaryType?: string;
  status?: SchemeStatus | 'ALL';
  verificationStatus?: SchemeVerificationStatus | 'ALL';
  recentlyUpdated?: boolean;
  sortBy?: 'relevance' | 'latest' | 'updated' | 'alphabetical';
  limit?: number;
  offset?: number;
  includeNonVerified?: boolean;
}

export interface PortalDirectoryStats {
  totalSchemes: number;
  verifiedCount: number;
  centralCount: number;
  stateCount: number;
  maharashtraCount: number;
  categoryCount: number;
  lastCheckedAt: string | null;
}

export interface SchemeDirectoryResult {
  schemes: GovernmentScheme[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  offset: number;
  lastCheckedAt: string | null;
  stats: PortalDirectoryStats;
}

const runtimeSchemeOverrides = new Map<string, GovernmentScheme>();
const runtimeSchemeVersionsMap = new Map<
  string,
  Array<{
    id: string;
    versionNumber: number;
    changeSummary: string;
    changedFields: string[];
    capturedAt: string;
  }>
>();
const runtimeSchemeChangeLogsMap = new Map<
  string,
  Array<{
    id: string;
    changeType: string;
    summary: string;
    detectedAt: string;
  }>
>();

export function appendRuntimeVersionAndChangeLog(params: {
  schemeId: string;
  version: {
    id: string;
    versionNumber: number;
    changeSummary: string;
    changedFields: string[];
    capturedAt: string;
  };
  changeLog: {
    id: string;
    changeType: string;
    summary: string;
    detectedAt: string;
  };
}): void {
  const prevV = runtimeSchemeVersionsMap.get(params.schemeId) || [];
  runtimeSchemeVersionsMap.set(params.schemeId, [params.version, ...prevV]);
  const prevC = runtimeSchemeChangeLogsMap.get(params.schemeId) || [];
  runtimeSchemeChangeLogsMap.set(params.schemeId, [params.changeLog, ...prevC]);
}

export function upsertRuntimeSchemeRecord(scheme: GovernmentScheme): GovernmentScheme {
  const enriched = enrichSchemeRecord(scheme);
  runtimeSchemeOverrides.set(enriched.id, enriched);
  schemeDiscoveryCache.clear();
  return enriched;
}

export function clearRuntimeSchemeOverrides(): void {
  runtimeSchemeOverrides.clear();
  runtimeSchemeVersionsMap.clear();
  runtimeSchemeChangeLogsMap.clear();
  schemeDiscoveryCache.clear();
}

export async function getAllEnrichedSchemes(options?: {
  includeRejected?: boolean;
  includeNonVerified?: boolean;
}): Promise<GovernmentScheme[]> {
  const includeRejected = Boolean(options?.includeRejected);
  const includeNonVerified = Boolean(options?.includeNonVerified);
  let dbRows: GovernmentScheme[] = [];

  const supabaseConfig = getSupabaseConfigStatus();
  if (supabaseConfig.isConfigured) {
    try {
      const supabase = getServerSupabase();
      const { data, error } = await supabase.from('schemes').select('*');
      if (!error && Array.isArray(data)) {
        dbRows = data.map(mapDbRowToScheme);
      }
    } catch (err: any) {
      console.warn('[GovVerify AI] Failed fetching portal schemes from Supabase:', err?.message || err);
    }
  }

  const byId = new Map<string, GovernmentScheme>();
  for (const row of dbRows) {
    byId.set(row.id, row);
  }
  for (const base of VERIFIED_SOVEREIGN_SCHEMES) {
    if (!byId.has(base.id)) {
      byId.set(base.id, enrichSchemeRecord(base));
    }
  }
  for (const [id, ov] of runtimeSchemeOverrides.entries()) {
    byId.set(id, ov);
  }

  return Array.from(byId.values()).filter((s) => {
    if (!includeRejected && s.verificationStatus === 'REJECTED') return false;
    if (!includeNonVerified && (s.verificationStatus === 'DISCOVERED' || s.verificationStatus === 'UNDER_REVIEW')) {
      return false;
    }
    return true;
  });
}

export function computePortalStats(schemes: GovernmentScheme[]): PortalDirectoryStats {
  const eligible = schemes.filter((s) => s.verificationStatus !== 'REJECTED');
  let latestCheckMs = 0;
  for (const s of eligible) {
    const dt = Date.parse(s.lastCheckedAt || s.lastVerifiedDate || '');
    if (!Number.isNaN(dt) && dt > latestCheckMs) latestCheckMs = dt;
  }

  return {
    totalSchemes: eligible.length,
    verifiedCount: eligible.filter((s) => s.verificationStatus === 'VERIFIED').length,
    centralCount: eligible.filter((s) => s.jurisdiction === 'CENTRAL').length,
    stateCount: eligible.filter((s) => s.jurisdiction === 'STATE').length,
    maharashtraCount: eligible.filter(
      (s) => (s.state || '').toLowerCase() === 'maharashtra'
    ).length,
    categoryCount: PORTAL_CATEGORIES.length,
    lastCheckedAt: latestCheckMs > 0 ? new Date(latestCheckMs).toISOString() : null,
  };
}

export async function getSchemeCategoriesWithCounts(): Promise<
  Array<PortalCategoryDefinition & { schemeCount: number }>
> {
  const schemes = await getAllEnrichedSchemes({ includeNonVerified: false });
  const counts = new Map<string, number>();
  for (const s of schemes) {
    const slug = s.portalCategorySlug || normalizePortalCategory(s.category, s.schemeName).slug;
    counts.set(slug, (counts.get(slug) || 0) + 1);
  }
  return PORTAL_CATEGORIES.map((cat) => ({
    ...cat,
    schemeCount: counts.get(cat.slug) || 0,
  }));
}

export async function getFeaturedSchemes(limit = 6): Promise<{
  schemes: GovernmentScheme[];
  lastCheckedAt: string | null;
}> {
  const schemes = await getAllEnrichedSchemes();
  const featured = schemes
    .filter((s) => s.isFeatured && s.status === 'ACTIVE' && s.verificationStatus === 'VERIFIED')
    .slice(0, Math.max(1, limit));

  const stats = computePortalStats(schemes);
  return { schemes: featured, lastCheckedAt: stats.lastCheckedAt };
}

export async function getLatestSchemes(options?: {
  sortBy?: 'latest' | 'updated' | 'alphabetical';
  limit?: number;
}): Promise<{ schemes: GovernmentScheme[]; lastCheckedAt: string | null }> {
  const sortBy = options?.sortBy || 'latest';
  const limit = Math.max(1, Math.min(24, options?.limit || 6));
  const schemes = (await getAllEnrichedSchemes({ includeNonVerified: true })).filter(
    (s) => s.verificationStatus !== 'REJECTED'
  );

  const sorted = [...schemes].sort((a, b) => {
    if (sortBy === 'alphabetical') {
      return a.schemeName.localeCompare(b.schemeName);
    }
    if (sortBy === 'updated') {
      return Date.parse(b.lastVerifiedDate || '') - Date.parse(a.lastVerifiedDate || '');
    }
    // 'latest': prefer schemes with verified launchDate descending, then lastVerifiedDate descending
    const launchA = a.launchDate ? Date.parse(a.launchDate) : 0;
    const launchB = b.launchDate ? Date.parse(b.launchDate) : 0;
    if (launchA !== launchB) return launchB - launchA;
    return Date.parse(b.lastVerifiedDate || '') - Date.parse(a.lastVerifiedDate || '');
  });

  const stats = computePortalStats(schemes);
  return { schemes: sorted.slice(0, limit), lastCheckedAt: stats.lastCheckedAt };
}

export async function listSchemesDirectory(
  params: DirectorySearchParams = {}
): Promise<SchemeDirectoryResult> {
  const all = await getAllEnrichedSchemes({
    includeNonVerified: params.includeNonVerified ?? false,
  });
  const stats = computePortalStats(all);

  const queryRaw = (params.query || '').trim().toLowerCase();
  const normQuery = queryRaw.replace(/[.,!?;:"'()[\]{}।]/g, ' ').replace(/\s+/g, ' ').trim();
  const queryTokens = normQuery
    ? Array.from(
        new Set([
          ...normQuery.split(/\s+/).filter((t) => t.length > 1),
          ...normalizeMultilingualTokens(normQuery).map((t) => t.toLowerCase()),
        ])
      )
    : [];

  let filtered = all.filter((s) => {
    if (params.government && params.government !== 'ALL') {
      if (params.government === 'CENTRAL' && s.jurisdiction !== 'CENTRAL') return false;
      if (params.government === 'STATE' && s.jurisdiction !== 'STATE') return false;
      if (params.government === 'JOINT' && s.jurisdiction !== 'JOINT') return false;
    }

    if (params.state && params.state !== 'ALL') {
      if (params.state === 'OTHER') {
        if ((s.state || '').toLowerCase() === 'maharashtra' || s.jurisdiction === 'CENTRAL') {
          return false;
        }
      } else if (!(s.state || '').toLowerCase().includes(params.state.toLowerCase())) {
        return false;
      }
    }

    if (params.category && params.category !== 'ALL') {
      const targetCat = params.category.toLowerCase();
      const matchesSlug = (s.portalCategorySlug || '').toLowerCase() === targetCat;
      const matchesName = (s.portalCategoryName || '').toLowerCase().includes(targetCat);
      const matchesLegacy = (s.category || '').toLowerCase().includes(targetCat);
      if (!matchesSlug && !matchesName && !matchesLegacy) return false;
    }

    if (params.beneficiaryType && params.beneficiaryType !== 'ALL') {
      const bt = (s.beneficiaryType || '').toLowerCase();
      if (!bt.includes(params.beneficiaryType.toLowerCase())) return false;
    }

    if (params.status && params.status !== 'ALL' && s.status !== params.status) {
      return false;
    }

    if (params.verificationStatus && params.verificationStatus !== 'ALL') {
      if (s.verificationStatus !== params.verificationStatus) return false;
    }

    if (params.recentlyUpdated) {
      const refMs = Date.parse(s.lastVerifiedDate || '');
      const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
      const referenceNow = Date.now();
      if (Number.isNaN(refMs) || referenceNow - refMs > ninetyDaysMs) {
        // Fallback check: keep most recently verified items within top chronological window if archive dates are historical
        return refMs >= Date.parse('2025-01-15T00:00:00.000Z');
      }
    }

    if (queryTokens.length > 0) {
      const blob = [
        s.schemeName,
        s.shortName || '',
        s.administeringMinistry,
        s.department || '',
        s.state || 'India',
        s.category,
        s.portalCategoryName || '',
        s.beneficiaryType || '',
        s.description,
        s.benefits,
      ]
        .join(' ')
        .toLowerCase();

      const stopTokens = new Set([
        'pm',
        'yojana',
        'scheme',
        'government',
        'govt',
        'india',
        'for',
        'the',
        'and',
        'of',
        'in',
        'to',
        'citizen',
        'citizens',
      ]);
      const distinctiveTokens = queryTokens.filter((tok) => !stopTokens.has(tok) && tok.length > 2);

      let hasMatch = blob.includes(normQuery);
      if (!hasMatch) {
        if (distinctiveTokens.length >= 3) {
          const matchedCount = distinctiveTokens.filter((tok) => blob.includes(tok)).length;
          hasMatch = matchedCount >= 2;
        } else if (distinctiveTokens.length > 0) {
          hasMatch = distinctiveTokens.some((tok) => blob.includes(tok));
        } else {
          hasMatch = queryTokens.some((tok) => blob.includes(tok));
        }
      }
      if (!hasMatch) return false;
    }

    return true;
  });

  const sortBy = params.sortBy || (normQuery ? 'relevance' : 'updated');
  filtered = [...filtered].sort((a, b) => {
    if (sortBy === 'alphabetical') {
      return a.schemeName.localeCompare(b.schemeName);
    }
    if (sortBy === 'latest') {
      const la = a.launchDate ? Date.parse(a.launchDate) : 0;
      const lb = b.launchDate ? Date.parse(b.launchDate) : 0;
      if (la !== lb) return lb - la;
      return Date.parse(b.lastVerifiedDate || '') - Date.parse(a.lastVerifiedDate || '');
    }
    if (sortBy === 'relevance' && normQuery) {
      const score = (s: GovernmentScheme) => {
        let sc = 0;
        if (s.schemeName.toLowerCase().includes(normQuery)) sc += 10;
        if (s.shortName?.toLowerCase().includes(normQuery)) sc += 8;
        if ((s.state || '').toLowerCase().includes(normQuery)) sc += 4;
        for (const tok of queryTokens) {
          if (s.schemeName.toLowerCase().includes(tok)) sc += 3;
          if ((s.portalCategoryName || '').toLowerCase().includes(tok)) sc += 2;
          if (s.benefits.toLowerCase().includes(tok)) sc += 2;
        }
        return sc;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
    }
    return Date.parse(b.lastVerifiedDate || '') - Date.parse(a.lastVerifiedDate || '');
  });

  const limit = Math.max(1, Math.min(50, params.limit || 12));
  const offset = Math.max(0, params.offset || 0);
  const total = filtered.length;
  const paged = filtered.slice(offset, offset + limit);
  const page = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    schemes: paged,
    total,
    page,
    totalPages,
    limit,
    offset,
    lastCheckedAt: stats.lastCheckedAt,
    stats,
  };
}

export async function getSchemeSourcesAndVersions(idOrSlug: string): Promise<{
  scheme: GovernmentScheme | null;
  sources: SchemeSourceRecord[];
  versions: Array<{
    id: string;
    versionNumber: number;
    changeSummary: string;
    changedFields: string[];
    capturedAt: string;
  }>;
  changeLogs: Array<{
    id: string;
    changeType: string;
    summary: string;
    detectedAt: string;
  }>;
}> {
  const scheme = await getSchemeByIdOrSlug(idOrSlug);
  if (!scheme) {
    return { scheme: null, sources: [], versions: [], changeLogs: [] };
  }

  let dbSources: SchemeSourceRecord[] = [];
  let versions: Array<{
    id: string;
    versionNumber: number;
    changeSummary: string;
    changedFields: string[];
    capturedAt: string;
  }> = [];
  let changeLogs: Array<{
    id: string;
    changeType: string;
    summary: string;
    detectedAt: string;
  }> = [];

  const supabaseConfig = getSupabaseConfigStatus();
  if (supabaseConfig.isConfigured) {
    try {
      const supabase = getServerSupabase();
      const [srcRes, verRes, logRes] = await Promise.all([
        supabase.from('scheme_sources').select('*').eq('scheme_id', scheme.id),
        supabase
          .from('scheme_versions')
          .select('id, version_number, change_summary, changed_fields, captured_at')
          .eq('scheme_id', scheme.id)
          .order('version_number', { ascending: false })
          .limit(10),
        supabase
          .from('scheme_change_logs')
          .select('id, change_type, summary, detected_at')
          .eq('scheme_id', scheme.id)
          .order('detected_at', { ascending: false })
          .limit(10),
      ]);

      if (!srcRes.error && Array.isArray(srcRes.data)) {
        dbSources = srcRes.data.map((r: any) => ({
          id: r.id,
          schemeId: r.scheme_id,
          title: r.title,
          url: r.url,
          publishingDepartment: r.publishing_department,
          sourceType: r.source_type,
          publicationDate: r.publication_date || undefined,
          retrievedAt: r.retrieved_at,
          lastVerifiedAt: r.last_verified_at || undefined,
          supportingExcerpt: r.supporting_excerpt || '',
          verificationStatus: r.verification_status,
        }));
      }

      if (!verRes.error && Array.isArray(verRes.data)) {
        versions = verRes.data.map((v: any) => ({
          id: v.id,
          versionNumber: v.version_number,
          changeSummary: v.change_summary,
          changedFields: Array.isArray(v.changed_fields) ? v.changed_fields : [],
          capturedAt: v.captured_at,
        }));
      }

      if (!logRes.error && Array.isArray(logRes.data)) {
        changeLogs = logRes.data.map((l: any) => ({
          id: l.id,
          changeType: l.change_type,
          summary: l.summary,
          detectedAt: l.detected_at,
        }));
      }
    } catch (err: any) {
      console.warn('[GovVerify AI] Scheme sources query notice:', err?.message || err);
    }
  }

  const mergedSources = dbSources.length > 0 ? dbSources : scheme.sources || [];
  const runtimeV = runtimeSchemeVersionsMap.get(scheme.id) || [];
  const runtimeC = runtimeSchemeChangeLogsMap.get(scheme.id) || [];
  const mergedVersions = versions.length > 0 ? versions : runtimeV;
  const mergedChangeLogs = changeLogs.length > 0 ? changeLogs : runtimeC;

  return {
    scheme,
    sources: mergedSources,
    versions: mergedVersions,
    changeLogs: mergedChangeLogs,
  };
}

// ==============================================================================
// 6. OBJECTIVE ELIGIBILITY-BASED MATCHING SAFEGUARD
// Critical Rule: Never guarantee eligibility without checking all official criteria.
// ==============================================================================
export function evaluateCitizenEligibility(
  scheme: GovernmentScheme,
  citizenDetails: {
    occupation?: string;
    annualIncomeLakhs?: number;
    state?: string;
    isLandholder?: boolean;
    educationLevel?: string;
    casteCategory?: string;
  }
): EligibilityEvaluationResult {
  const matchedCriteria: string[] = [];
  const unmetCriteria: string[] = [];
  const missingCriteria: string[] = [];

  const conds = scheme.eligibilityConditions || [];

  for (const cond of conds) {
    const lcond = cond.toLowerCase();

    // Check state domicile
    if (scheme.state && citizenDetails.state) {
      if (citizenDetails.state.toLowerCase() === scheme.state.toLowerCase()) {
        matchedCriteria.push(`State Domicile: Citizen resides in ${scheme.state}`);
      } else {
        unmetCriteria.push(`State Domicile: Scheme requires domicile in ${scheme.state}, citizen provided ${citizenDetails.state}`);
      }
    }

    // Check income threshold
    if (citizenDetails.annualIncomeLakhs !== undefined) {
      const incomeMatch = lcond.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac)/i);
      if (incomeMatch) {
        const threshold = parseFloat(incomeMatch[1]);
        if (citizenDetails.annualIncomeLakhs <= threshold) {
          matchedCriteria.push(`Income Ceiling: Annual income Rs ${citizenDetails.annualIncomeLakhs}L is below limit of Rs ${threshold}L`);
        } else {
          unmetCriteria.push(`Income Ceiling: Annual income Rs ${citizenDetails.annualIncomeLakhs}L exceeds limit of Rs ${threshold}L`);
        }
      }
    }

    // Check occupation / farmer status
    if (lcond.includes('farmer') || lcond.includes('cultivable land')) {
      if (citizenDetails.isLandholder === true || citizenDetails.occupation?.toLowerCase().includes('farmer')) {
        matchedCriteria.push('Agricultural Status: Landholding / Farmer criteria matched');
      } else if (citizenDetails.isLandholder === false) {
        unmetCriteria.push('Agricultural Status: Scheme requires landholding status');
      } else {
        missingCriteria.push('Landholding Status: Proof of land ownership (7/12 extract / Patta) required');
      }
    }
  }

  let evaluationStatus: 'POTENTIALLY_ELIGIBLE' | 'CRITERIA_UNMET' | 'INSUFFICIENT_INFORMATION';
  let advisoryNote = '';

  if (unmetCriteria.length > 0) {
    evaluationStatus = 'CRITERIA_UNMET';
    advisoryNote =
      'Based on the provided details, one or more official eligibility criteria are not met. Official portal verification is recommended.';
  } else if (matchedCriteria.length > 0 && missingCriteria.length === 0) {
    evaluationStatus = 'POTENTIALLY_ELIGIBLE';
    advisoryNote =
      'Potentially Eligible based on preliminary criteria. Final entitlement is subject to scrutiny of official documents by the administering ministry.';
  } else {
    evaluationStatus = 'INSUFFICIENT_INFORMATION';
    advisoryNote =
      'Insufficient user criteria provided to establish eligibility. Please review all statutory conditions on the official portal before applying.';
  }

  return {
    schemeId: scheme.id,
    schemeName: scheme.schemeName,
    evaluationStatus,
    matchedCriteria,
    missingCriteria,
    unmetCriteria,
    advisoryNote,
  };
}
