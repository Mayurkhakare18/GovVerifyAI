/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GovVerify AI — Critical MahaDBT, Grounding, Link Verification & E2E Audit Suite (Cases A–K)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import {
  identifyRequestedScheme,
  transliterateDevanagariToRoman,
  validatePostRetrievalIdentity,
} from '../src/server/services/schemeIdentityResolver';
import {
  discoverSchemes,
  getSchemeByIdOrSlug,
} from '../src/server/services/schemeDiscovery';
import {
  generateTargetedSchemeQueries,
  validateSourceRelevance,
  extractGroundedExcerpt,
} from '../src/server/services/tavily';
import {
  validateSourceLink,
  clearLinkValidationCache,
} from '../src/server/services/linkVerification';
import {
  resolveAndValidateDns,
} from '../src/server/services/urlVerification';
import {
  evaluatePersonalizedEligibility,
} from '../src/server/services/eligibilityEngine';
import {
  getApplicationRoadmap,
  getDocumentPreparationChecklist,
} from '../src/server/services/applicationGuidance';
import {
  processVoiceCitizenRequest,
  classifyVoiceIntent,
  postProcessSttTranscript,
} from '../src/server/services/voiceAssistant';

let passed = 0;
let failed = 0;

async function runCase(name: string, fn: () => Promise<void> | void) {
  try {
    process.stdout.write(`• Case ${name}... `);
    await fn();
    console.log('PASSED');
    passed++;
  } catch (err: any) {
    console.log(`FAILED: ${err?.message || err}`);
    failed++;
  }
}

async function main() {
  console.log('================================================================');
  console.log('GOVVERIFY AI — CRITICAL MAHADBT & E2E AUDIT TEST SUITE (A–K)');
  console.log('================================================================\n');

  // Case A: MahaDBT English Query — Strict Resolution & Zero PM-KISAN Contamination
  await runCase('A: MahaDBT English Query resolves strictly with zero PM-KISAN contamination', async () => {
    const id = await identifyRequestedScheme('Tell me about MahaDBT.');
    assert.strictEqual(id.canonicalId, 'sch-mahadbt-scholarship', 'Must resolve strictly to sch-mahadbt-scholarship');
    assert.strictEqual(id.state, 'Maharashtra');
    assert.strictEqual(id.jurisdiction, 'STATE');
    assert.ok(id.officialDomains.includes('mahadbt.maharashtra.gov.in'));

    const queries = generateTargetedSchemeQueries('Tell me about MahaDBT.', id);
    assert.ok(queries.some((q) => q.toLowerCase().includes('mahadbt')), 'Targeted Tavily query must include MahaDBT');
    assert.ok(!queries.some((q) => q.toLowerCase().includes('pm-kisan')), 'Targeted Tavily query must never include PM-KISAN');

    const discovery = await discoverSchemes({ query: 'Tell me about MahaDBT.' });
    assert.ok(discovery.schemes.length >= 1, 'Must return MahaDBT scheme(s)');
    assert.strictEqual(discovery.schemes[0].id, 'sch-mahadbt-scholarship');
    assert.ok(!discovery.schemes.some((s) => s.id === 'sch-pm-kisan'), 'Must NOT return PM-KISAN for MahaDBT query');

    const voiceRes = await processVoiceCitizenRequest({
      message: 'Tell me about MahaDBT.',
      language: 'en',
    });
    assert.ok(!voiceRes.displayText.toLowerCase().includes('pm-kisan'), 'Voice response must not leak PM-KISAN');
    assert.ok(
      voiceRes.displayText.toLowerCase().includes('mahadbt') || voiceRes.displayText.toLowerCase().includes('maharashtra'),
      'Voice displayText must explain MahaDBT'
    );
    assert.strictEqual(voiceRes.resolvedScheme?.canonicalId, 'sch-mahadbt-scholarship');
    assert.strictEqual(voiceRes.sessionState.currentSchemeId, 'sch-mahadbt-scholarship');
  });

  // Case B: PM-KISAN English Query — Strict Resolution & Zero MahaDBT Contamination
  await runCase('B: PM-KISAN English Query resolves strictly with zero MahaDBT contamination', async () => {
    const id = await identifyRequestedScheme('Explain PM-KISAN eligibility and benefit.');
    assert.strictEqual(id.canonicalId, 'sch-pm-kisan');
    assert.strictEqual(id.jurisdiction, 'CENTRAL');

    const discovery = await discoverSchemes({ query: 'PM-KISAN eligibility' });
    assert.ok(discovery.schemes.length >= 1);
    assert.strictEqual(discovery.schemes[0].id, 'sch-pm-kisan');
    assert.ok(!discovery.schemes.some((s) => s.id === 'sch-mahadbt-scholarship'));

    const voiceRes = await processVoiceCitizenRequest({
      message: 'Explain PM-KISAN eligibility and benefit.',
      language: 'en',
    });
    assert.strictEqual(voiceRes.resolvedScheme?.canonicalId, 'sch-pm-kisan');
    assert.strictEqual(voiceRes.sessionState.currentSchemeId, 'sch-pm-kisan');
    assert.ok(!voiceRes.displayText.toLowerCase().includes('mahadbt'), 'PM-KISAN response must not mention MahaDBT');
  });

  // Case C: Cross-Scheme Session Isolation (MahaDBT -> PM-KISAN -> MahaDBT)
  await runCase('C: Cross-scheme sequential isolation (MahaDBT -> PM-KISAN -> MahaDBT)', async () => {
    const turn1 = await processVoiceCitizenRequest({
      message: 'What is MahaDBT scholarship?',
      language: 'en',
    });
    assert.strictEqual(turn1.sessionState.currentSchemeId, 'sch-mahadbt-scholarship');

    // Turn 2 switches explicitly to PM-KISAN while passing Turn 1 sessionState
    const turn2 = await processVoiceCitizenRequest({
      message: 'Now check eligibility criteria for PM-KISAN.',
      language: 'en',
      sessionState: turn1.sessionState,
    });
    assert.strictEqual(turn2.sessionState.currentSchemeId, 'sch-pm-kisan', 'Turn 2 must cleanly switch currentSchemeId to PM-KISAN');
    assert.ok(!turn2.displayText.toLowerCase().includes('mahadbt scholarship'), 'Turn 2 must not bleed MahaDBT');

    // Turn 3 switches back to MahaDBT while passing Turn 2 sessionState
    const turn3 = await processVoiceCitizenRequest({
      message: 'How do I apply on MahaDBT?',
      language: 'en',
      sessionState: turn2.sessionState,
    });
    assert.strictEqual(turn3.sessionState.currentSchemeId, 'sch-mahadbt-scholarship', 'Turn 3 must switch back to MahaDBT');
    assert.ok(!turn3.displayText.toLowerCase().includes('pm-kisan'), 'Turn 3 must not bleed PM-KISAN');
  });

  // Case D: Marathi MahaDBT Query
  await runCase('D: Marathi MahaDBT query resolves accurately and responds in Marathi', async () => {
    const id = await identifyRequestedScheme('महाडीबीटी शिष्यवृत्तीसाठी पात्रता व कागदपत्रे सांगा');
    assert.strictEqual(id.canonicalId, 'sch-mahadbt-scholarship');

    const voiceRes = await processVoiceCitizenRequest({
      message: 'महाडीबीटी शिष्यवृत्तीसाठी पात्रता व कागदपत्रे सांगा',
      language: 'mr',
    });
    assert.strictEqual(voiceRes.sessionState.currentSchemeId, 'sch-mahadbt-scholarship');
    assert.ok(/[\u0900-\u097F]/.test(voiceRes.displayText), 'Response must be rendered in Devanagari/Marathi');
    assert.ok(!voiceRes.displayText.toLowerCase().includes('pm-kisan'), 'Must not leak PM-KISAN');
  });

  // Case E: Hindi MahaDBT Query
  await runCase('E: Hindi MahaDBT query resolves accurately and responds in Hindi', async () => {
    const id = await identifyRequestedScheme('महाडीबीटी छात्रवृत्ति के लिए आवेदन कैसे करें?');
    assert.strictEqual(id.canonicalId, 'sch-mahadbt-scholarship');

    const voiceRes = await processVoiceCitizenRequest({
      message: 'महाडीबीटी छात्रवृत्ति के लिए आवेदन कैसे करें?',
      language: 'hi',
    });
    assert.strictEqual(voiceRes.sessionState.currentSchemeId, 'sch-mahadbt-scholarship');
    assert.ok(/[\u0900-\u097F]/.test(voiceRes.displayText), 'Response must be rendered in Devanagari/Hindi');
    assert.ok(!voiceRes.displayText.toLowerCase().includes('pm-kisan'), 'Must not leak PM-KISAN');
  });

  // Case F: Unverified Claim / Nonexistent Benefit Refusal
  await runCase('F: Unverified claim & fabricated scheme safeguard refuses unverified benefits', async () => {
    const fakeId = await identifyRequestedScheme('Flying Carpet Free Gold Brick Yojana');
    assert.strictEqual(fakeId.isDeliberatelyNonexistent, true);
    assert.strictEqual(fakeId.canonicalId, 'sch-unverified-nonexistent');

    const rel = validateSourceRelevance(
      { title: 'PM-KISAN portal', url: 'https://pmkisan.gov.in/', extractedText: 'PM-KISAN Rs 6000' },
      fakeId
    );
    assert.strictEqual(rel.isRelevant, false, 'Must reject PM-KISAN page for fictional scheme');

    const voiceFake = await processVoiceCitizenRequest({
      message: 'Does MahaDBT automatically give Rs 1,00,000 bonus to every student without income certificate?',
      language: 'en',
    });
    assert.ok(
      !voiceFake.displayText.toLowerCase().includes('confirmed: every student receives 1,00,000'),
      'Must never fabricate confirmation of unverified benefit claims'
    );
  });

  // Case G: Broken / HTTP 500 / Soft-Error / SSRF / DNS Rebinding URL Validation
  await runCase('G: Broken/HTTP 500/SSRF/DNS-rebinding URL checks reject unsafe and broken targets', async () => {
    clearLinkValidationCache();
    const unsafeUrls = [
      'http://127.0.0.1:8080/admin',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal',
      'http://[::ffff:127.0.0.1]/secret',
      'file:///etc/passwd',
      'javascript:alert(1)',
    ];
    for (const bad of unsafeUrls) {
      const res = await validateSourceLink(bad);
      assert.strictEqual(res.isReachable, false, `Unsafe URL must not be reachable: ${bad}`);
      assert.strictEqual(res.verificationStatus, 'REJECTED_UNSAFE', `Must label REJECTED_UNSAFE: ${bad}`);
    }

    const dnsLocal = await resolveAndValidateDns('localhost');
    assert.strictEqual(dnsLocal.isSafe, false, 'DNS rebinding / loopback resolution for localhost must be blocked');

    // Simulate HTTP 500 & ASP.NET runtime error soft-error & SSRF redirect via mocked global fetch
    const origFetch = globalThis.fetch;
    try {
      clearLinkValidationCache();
      globalThis.fetch = (async (url: any) => {
        const u = String(url);
        if (u.includes('error-500')) {
          return new Response('<html><title>Server Error</title><body>Server Error in \'/\' Application. Runtime Error</body></html>', {
            status: 500,
            headers: { 'content-type': 'text/html' },
          });
        }
        if (u.includes('soft-404')) {
          return new Response('<html><title>404 - File or directory not found.</title><body>The resource you are looking for has been removed.</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        if (u.includes('ssrf-redir')) {
          return new Response('', {
            status: 302,
            headers: { location: 'http://127.0.0.1:3000/internal-secrets' },
          });
        }
        return new Response('<html><title>MahaDBT Official Portal</title><body>Post Matric Scholarship guidelines</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }) as any;

      const r500 = await validateSourceLink('https://mahadbt.maharashtra.gov.in/error-500');
      assert.strictEqual(r500.isReachable, false, 'HTTP 500 must not be labeled reachable/working');
      assert.ok(r500.verificationStatus === 'UNAVAILABLE' || r500.verificationStatus === 'SOFT_ERROR');

      const rSoft = await validateSourceLink('https://mahadbt.maharashtra.gov.in/soft-404');
      assert.strictEqual(rSoft.isReachable, false, 'Soft-404 HTML page must not be labeled reachable/working');
      assert.strictEqual(rSoft.verificationStatus, 'SOFT_ERROR');

      const rRedirSsrf = await validateSourceLink('https://mahadbt.maharashtra.gov.in/ssrf-redir');
      assert.strictEqual(rRedirSsrf.isReachable, false, 'Redirect to 127.0.0.1 must be blocked cleanly');
      assert.strictEqual(rRedirSsrf.verificationStatus, 'REJECTED_UNSAFE');
    } finally {
      globalThis.fetch = origFetch;
      clearLinkValidationCache();
    }
  });

  // Case H: Eligibility Engine — Granular Conditions, Normalization & Localization
  await runCase('H: Eligibility engine supports MahaDBT rules, normalization, UNKNOWN & HI/MR output', async () => {
    const scheme = await getSchemeByIdOrSlug('sch-mahadbt-scholarship');
    assert.ok(scheme, 'sch-mahadbt-scholarship must exist in catalog');

    const partialRes = await evaluatePersonalizedEligibility(
      scheme!,
      {
        state: 'Maharashtra',
        annualIncomeLakhs: 150000, // Rupees -> normalized to 1.5L
        isStudent: true,
      } as any,
      'mr'
    );
    assert.ok(partialRes.conditionBreakdown.some((c) => c.outcome === 'SATISFIED'), 'Domicile/Income/Student must match SATISFIED');
    assert.ok(!partialRes.conditionBreakdown.some((c) => c.outcome === 'NOT_SATISFIED'), '150000 Rupees (=1.5L) must NEVER produce NOT_SATISFIED');
    assert.strictEqual(partialRes.overallStatus, 'INSUFFICIENT_INFORMATION', 'Partial profile with valid income and missing bank-seeding must be INSUFFICIENT_INFORMATION');
    assert.ok(partialRes.conditionBreakdown.some((c) => c.outcome === 'UNKNOWN'), 'Omitted criteria must report UNKNOWN rather than failing');
    assert.ok(/[\u0900-\u097F]/.test(partialRes.summaryExplanation), 'Marathi assessment must render Devanagari summary');

    const unmetRes = await evaluatePersonalizedEligibility(
      scheme!,
      {
        state: 'Karnataka',
        annualIncomeLakhs: 1.5,
        isCollegeEnrolled: true,
      },
      'hi'
    );
    assert.strictEqual(unmetRes.overallStatus, 'CRITERIA_UNMET');
    assert.ok(unmetRes.conditionBreakdown.some((c) => c.outcome === 'NOT_SATISFIED'));
    assert.ok(/[\u0900-\u097F]/.test(unmetRes.summaryExplanation), 'Hindi assessment must render Devanagari summary');
  });

  // Case I: Application Roadmap & Checklists — No 404s, No Broken Links, Multilingual
  await runCase('I: Application roadmap resolves MahaDBT & Shahu Maharaj cleanly without broken 500 links', async () => {
    const ids = ['sch-mahadbt-scholarship', 'sch-maha-shahu-maharaj', 'sch-pm-kisan', 'sch-maha-sanjay-gandhi'];
    for (const sid of ids) {
      const roadmapEn = await getApplicationRoadmap(sid, 'en');
      assert.ok(roadmapEn, `Roadmap must exist for ${sid}`);
      assert.ok(!roadmapEn!.officialApplicationPortal.includes('SchemeData?str='), `${sid} must not contain broken SchemeData?str link`);
      assert.ok(!roadmapEn!.officialApplicationPortal.includes('ladkibahin.maharashtra'), `${sid} must not contain dead ladkibahin domain`);
      assert.ok(roadmapEn!.stepByStepInstructions.online.length >= 3, `${sid} must include multi-step guidance`);

      const roadmapHi = await getApplicationRoadmap(sid, 'hi');
      assert.ok(/[\u0900-\u097F]/.test(roadmapHi!.statutoryDisclaimer), `${sid} Hindi roadmap disclaimer must be localized`);

      const checklistMr = await getDocumentPreparationChecklist(sid, [], 'mr');
      assert.ok(checklistMr.documents.length >= 2, `${sid} checklist must list required documents`);
    }
  });

  // Case J: API Security & Client Bundle Leak Scan
  await runCase('J: Zero .env tracked in git & zero API secrets in client source/bundle', () => {
    const trackedEnv = execSync('git ls-files .env .env.*').toString().trim();
    const realEnvTracked = trackedEnv
      .split(/\r?\n/)
      .filter((f) => f && !f.endsWith('.example'));
    assert.strictEqual(realEnvTracked.length, 0, `Real .env files must never be tracked: ${realEnvTracked.join(', ')}`);

    const scanDirs = [path.resolve('src/components'), path.resolve('src/services')];
    const checkDir = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) checkDir(full);
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          const txt = fs.readFileSync(full, 'utf8');
          assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(txt), `Google API key pattern found in client file ${full}`);
          assert.ok(!/tvly-[0-9A-Za-z_-]{12,}/.test(txt), `Tavily API key pattern found in client file ${full}`);
          assert.ok(!/env\.SUPABASE_SECRET_KEY/.test(txt), `env.SUPABASE_SECRET_KEY accessed in client file ${full}`);
          assert.ok(!/env\.GEMINI_API_KEY/.test(txt), `env.GEMINI_API_KEY accessed in client file ${full}`);
          assert.ok(!/env\.TAVILY_API_KEY/.test(txt), `env.TAVILY_API_KEY accessed in client file ${full}`);
        }
      }
    };
    scanDirs.forEach(checkDir);
  });

  // Case K: End-to-End Voice Flow Across Intents (Discovery -> Eligibility -> Roadmap -> Claim Verification)
  await runCase('K: Voice orchestrator classifies intents and executes end-to-end roadmap & claim paths cleanly', async () => {
    const intentApply = classifyVoiceIntent('How to apply for MahaDBT scholarship?');
    assert.strictEqual(intentApply, 'APPLICATION_ASSISTANCE');

    const applyRes = await processVoiceCitizenRequest({
      message: 'How to apply for MahaDBT scholarship?',
      language: 'en',
    });
    assert.ok(applyRes.applicationRoadmap || applyRes.roadmap, 'Voice guidance must return structured applicationRoadmap/roadmap');
    assert.strictEqual(applyRes.sessionState.currentSchemeId, 'sch-mahadbt-scholarship');

    const intentClaim = classifyVoiceIntent('Is PM-KISAN Rs 12000 per year claim true?');
    assert.strictEqual(intentClaim, 'CLAIM_VERIFICATION');
    const claimRes = await processVoiceCitizenRequest({
      message: 'Is PM-KISAN Rs 12000 per year claim true?',
      language: 'en',
    });
    assert.ok(claimRes.displayText.length > 20, 'Voice claim check must populate user-facing displayText');

    // Regression: Panjabrao Deshmukh Marathi eligibility query must resolve cleanly in Marathi without false "not found"
    const panjabraoRes = await processVoiceCitizenRequest({
      message: 'स्कॉलरशिप पंजाबराव देशमुख पात्रता',
      language: 'mr',
    });
    assert.strictEqual(panjabraoRes.resolvedScheme?.canonicalId, 'sch-maha-panjabrao-deshmukh');
    assert.strictEqual(panjabraoRes.insufficientEvidence, false, 'Panjabrao Deshmukh must not falsely claim scheme not found');
    assert.ok(/[\u0900-\u097F]/.test(panjabraoRes.displayText), 'Panjabrao Deshmukh response must be in Marathi');
    assert.ok(!panjabraoRes.displayText.toLowerCase().includes('pm-kisan'), 'Must not leak PM-KISAN');

    // Regression: Devanagari uncatalogued scheme ("राजीव गांधी ग्रामीण निवारा योजना पात्रता") must transliterate & match English .gov.in excerpts
    const roman = transliterateDevanagariToRoman('राजीव गांधी ग्रामीण निवारा योजना पात्रता');
    assert.ok(roman.includes('rajiv') && roman.includes('gandhi') && roman.includes('gramin'), `Roman transliteration failed: ${roman}`);
    const rajivId = await identifyRequestedScheme('राजीव गांधी ग्रामीण निवारा योजना पात्रता');
    assert.ok(rajivId.canonicalId.startsWith('sch-dyn-'), `Expected dynamic ID, got ${rajivId.canonicalId}`);
    assert.ok(rajivId.aliases.includes('rajiv') && rajivId.aliases.includes('gramin'));
    const excerpt = extractGroundedExcerpt(
      'राजीव गांधी ग्रामीण निवारा योजना पात्रता',
      'Rajiv Gandhi Gramin Niwara Yojana (RGGNY) and Indira Awas Yojana primarily focus on slum dwellers and rural poor in Maharashtra housing.',
      undefined,
      rajivId
    );
    assert.ok(excerpt && excerpt.includes('Rajiv Gandhi Gramin'), 'Must extract cross-script grounded excerpt cleanly');

    const vidyutikaranCheck = validatePostRetrievalIdentity(
      {
        title: 'SEBI IPO Prospectus',
        url: 'https://www.sebi.gov.in/sebi_data/attachdocs/1294035325492.pdf',
        extractedText: 'Rajiv Gandhi Grameen Vidyutikaran Yojana Rural Electrification Programme',
      },
      rajivId
    );
    assert.strictEqual(vidyutikaranCheck.isRelevant, false, 'Must reject unrelated Rajiv Gandhi Vidyutikaran scheme');

    const niwaraCheck = validatePostRetrievalIdentity(
      {
        title: 'Economic Survey of Maharashtra',
        url: 'https://mahades.maharashtra.gov.in/files/publication/esm_2010-11_eng.pdf',
        extractedText: 'Rajiv Gandhi Gramin Niwara Yojana (RGGNY) and Indira Awas Yojana focus on slum dwellers and rural poor housing.',
      },
      rajivId
    );
    assert.strictEqual(niwaraCheck.isRelevant, true, 'Must accept Niwara spelling variant for Nivara scheme');

    // Regression: Trilingual STT post-processing normalization (EN / HI / MR)
    assert.strictEqual(postProcessSttTranscript('tell me about maha dvd eligibility', 'en'), 'tell me about MahaDBT eligibility');
    assert.strictEqual(postProcessSttTranscript('lucky behind and punjab row eligibility', 'en'), 'Ladki Bahin and Panjabrao Deshmukh eligibility');
    assert.strictEqual(postProcessSttTranscript('pm kissan किस्त कब आएगी', 'hi'), 'PM-KISAN किस्त कब आएगी');
    assert.strictEqual(postProcessSttTranscript('महाडीबीटी योजणा पात्रता', 'mr'), 'महाडीबीटी योजना पात्रता');
  });

  console.log('\n================================================================');
  console.log(`CRITICAL E2E AUDIT RESULTS: ${passed} Passed | ${failed} Failed`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal test suite crash:', err);
  process.exit(1);
});
