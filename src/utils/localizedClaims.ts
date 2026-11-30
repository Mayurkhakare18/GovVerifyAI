/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Multilingual Stored Claim Localizer
 * Preserves the original submitted citizen claim for traceability while
 * providing localized Marathi and Hindi representations for display.
 */

import { SupportedLanguage } from '../i18n/types';

export interface LocalizedClaimResult {
  displayClaim: string;
  originalClaim: string;
  isTranslated: boolean;
  schemeTitle?: string;
}

const CANONICAL_KNOWN_CLAIMS: Array<{
  matchPattern: RegExp;
  titles: Record<SupportedLanguage, string>;
  claims: Record<SupportedLanguage, string>;
}> = [
  {
    matchPattern: /pm-?kisan.*(12,?000|6,?000|doubled|installment|annual)/i,
    titles: {
      en: 'PM-KISAN ₹12,000 Annual Benefit Revision',
      hi: 'पीएम-किसान ₹12,000 वार्षिक लाभ संशोधन',
      mr: 'पीएम-किसान ₹12,000 वार्षिक लाभ सुधारणा',
    },
    claims: {
      en: 'PM-KISAN annual financial support has been revised from ₹6,000 to ₹12,000 per year, with each four-month installment now increased to ₹4,000 for small and marginal farmers starting this financial year.',
      hi: 'पीएम-किसान वार्षिक वित्तीय सहायता को ₹6,000 से बढ़ाकर ₹12,000 प्रति वर्ष कर दिया गया है, जिसमें इस वित्तीय वर्ष से छोटे और सीमांत किसानों के लिए प्रत्येक चार महीने की किस्त अब ₹4,000 कर दी गई है।',
      mr: 'पीएम-किसान वार्षिक आर्थिक सहाय्य ₹6,000 वरून ₹12,000 प्रति वर्ष करण्यात आले आहे, प्रत्येक चार महिन्यांचा हप्ता आता लहान आणि अत्यल्प भूधारक शेतकऱ्यांसाठी ₹4,000 करण्यात आला आहे.',
    },
  },
  {
    matchPattern: /nmmss|means-?cum-?merit|3,?50,?000|scholarship.*income/i,
    titles: {
      en: 'NMMSS National Scholarship Income Ceiling',
      hi: 'एनएमएमएसएस राष्ट्रीय छात्रवृत्ति आय सीमा',
      mr: 'NMMSS राष्ट्रीय शिष्यवृत्ती उत्पन्न मर्यादा',
    },
    claims: {
      en: 'Under the National Means-cum-Merit Scholarship Scheme (NMMSS), students studying in class 9 in government schools are eligible only if parental annual income does not exceed ₹3,50,000 from all sources.',
      hi: 'राष्ट्रीय मीन्स-कम-मेरिट छात्रवृत्ति योजना (NMMSS) के तहत, सरकारी स्कूलों में कक्षा 9 में पढ़ने वाले छात्र केवल तभी पात्र हैं जब सभी स्रोतों से माता-पिता की वार्षिक आय ₹3,50,000 से अधिक न हो।',
      mr: 'नॅशनल मीन्स-कम-मेरिट स्कॉलरशिप स्कीम (NMMSS) अंतर्गत, सरकारी शाळांमध्ये इयत्ता 9 वी मध्ये शिकणारे विद्यार्थी केवळ तेव्हाच पात्र असतात जर सर्व स्रोतांकडून पालकांचे वार्षिक उत्पन्न ₹3,50,000 पेक्षा जास्त नसेल.',
    },
  },
  {
    matchPattern: /pmay|awas.*yojana|2,?50,?000|plain areas/i,
    titles: {
      en: 'PMAY-G Financial Assistance for Plain Areas',
      hi: 'पीएमएवाई-जी मैदानी क्षेत्रों हेतु वित्तीय सहायता',
      mr: 'सपाट क्षेत्रांसाठी PMAY-G आर्थिक सहाय्य',
    },
    claims: {
      en: 'Pradhan Mantri Awas Yojana - Gramin (PMAY-G) provides ₹2,50,000 as direct non-repayable cash assistance to eligible rural households in plain areas for the construction of pucca houses.',
      hi: 'प्रधानमंत्री आवास योजना - ग्रामीण (PMAY-G) पक्के मकानों के निर्माण के लिए मैदानी क्षेत्रों में पात्र ग्रामीण परिवारों को प्रत्यक्ष गैर-वापसी योग्य नकद सहायता के रूप में ₹2,50,000 प्रदान करती है।',
      mr: 'प्रधानमंत्री आवास योजना - ग्रामीण (PMAY-G) पक्की घरे बांधण्यासाठी सपाट भागातील पात्र ग्रामीण कुटुंबांना थेट न परत करण्यायोग्य रोख सहाय्य म्हणून ₹2,50,000 प्रदान करते.',
    },
  },
  {
    matchPattern: /ayushman.*bharat|70\+|senior citizen|5 lakh/i,
    titles: {
      en: 'Ayushman Bharat Senior Citizen (70+) Coverage',
      hi: 'आयुष्मान भारत वरिष्ठ नागरिक (70+) कवरेज',
      mr: 'आयुष्मान भारत ज्येष्ठ नागरिक (70+) संरक्षण',
    },
    claims: {
      en: 'All senior citizens aged 70 years and above are now eligible for health cover up to ₹5 lakh per year under Ayushman Bharat PM-JAY, regardless of their family socioeconomic or income status.',
      hi: '70 वर्ष और उससे अधिक आयु के सभी वरिष्ठ नागरिक अब अपने परिवार की सामाजिक-आर्थिक स्थिति की परवाह किए बिना आयुष्मान भारत पीएम-जेएवाई के तहत प्रति वर्ष ₹5 लाख तक के स्वास्थ्य कवर के लिए पात्र हैं।',
      mr: '70 वर्षे आणि त्याहून अधिक वयाचे सर्व ज्येष्ठ नागरिक आता त्यांच्या कुटुंबाच्या सामाजिक-आर्थिक स्थितीची पर्वा न करता आयुष्मान भारत PM-JAY अंतर्गत दरवर्षी ₹5 लाखांपर्यंतच्या आरोग्य संरक्षणासाठी पात्र आहेत.',
    },
  },
  {
    matchPattern: /aadhaar.*biometric|biometric.*six months|biometrics.*update/i,
    titles: {
      en: 'Aadhaar Biometric Mandatory Update Requirement',
      hi: 'आधार बायोमेट्रिक अनिवार्य अपडेट आवश्यकता',
      mr: 'आधार बायोमेट्रिक अनिवार्य अपडेट आवश्यकता',
    },
    claims: {
      en: 'Is Aadhaar biometric updating mandatory every six months?',
      hi: 'क्या प्रत्येक छह महीने में आधार बायोमेट्रिक अपडेट करना अनिवार्य है?',
      mr: 'प्रत्येक सहा महिन्यांनी आधार बायोमेट्रिक अपडेट करणे अनिवार्य आहे का?',
    },
  },
  {
    matchPattern: /ladki bahin|लाडकी बहीण|ladaki bahin|1500/i,
    titles: {
      en: 'Mukhyamantri Majhi Ladki Bahin Yojana',
      hi: 'मुख्यमंत्री माझी लाड़की बहिन योजना',
      mr: 'मुख्यमंत्री माझी लाडकी बहीण योजना',
    },
    claims: {
      en: 'Mukhyamantri Majhi Ladki Bahin Yojana provides ₹1,500 monthly financial assistance to eligible women in Maharashtra.',
      hi: 'मुख्यमंत्री माझी लाड़की बहिन योजना महाराष्ट्र में पात्र महिलाओं को ₹1,500 मासिक वित्तीय सहायता प्रदान करती है।',
      mr: 'मुख्यमंत्री माझी लाडकी बहीण योजना महाराष्ट्रातील पात्र महिलांना दरमहा ₹1,500 आर्थिक सहाय्य प्रदान करते.',
    },
  },
];

/**
 * Returns localized display text for a claim while preserving the original user-submitted claim.
 */
export function getLocalizedClaim(
  rawClaim: string,
  lang: SupportedLanguage
): LocalizedClaimResult {
  if (!rawClaim) {
    return {
      displayClaim: '',
      originalClaim: '',
      isTranslated: false,
    };
  }

  const trimmed = rawClaim.trim();

  // Find matching known claim
  for (const item of CANONICAL_KNOWN_CLAIMS) {
    if (item.matchPattern.test(trimmed)) {
      const displayClaim = item.claims[lang] || item.claims.en;
      const schemeTitle = item.titles[lang] || item.titles.en;
      return {
        displayClaim,
        originalClaim: trimmed,
        isTranslated: lang !== 'en' && displayClaim !== trimmed,
        schemeTitle,
      };
    }
  }

  // Not a known canned claim: preserve original claim verbatim
  return {
    displayClaim: trimmed,
    originalClaim: trimmed,
    isTranslated: false,
  };
}
