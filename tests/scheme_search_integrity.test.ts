/**
 * GovVerify AI — Production Acceptance Test Suite: Scheme Search Integrity & Link Verification
 * Validates:
 * - Test A: Ladki Bahin Yojana returns exact scheme with zero PM-KISAN cross-contamination.
 * - Test B: PM-KISAN returns agricultural income support with zero Ladki Bahin cross-contamination.
 * - Test C: Ayushman Bharat PM-JAY returns health coverage.
 * - Test D: MahaDBT Post-Matric scholarships.
 * - Test E: Deliberately nonexistent scheme refusal without substitution.
 * - Test F: Sequential query session isolation (zero residual state leakage).
 * - Test G: SSRF-protected link verification utility.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { identifyRequestedScheme } from '../src/server/services/schemeIdentity';
import { processVoiceCitizenRequest } from '../src/server/services/voiceAssistant';
import { validateSourceLink } from '../src/server/services/linkVerification';
import { validateSourceRelevance } from '../src/server/services/tavily';

describe('Scheme Search Integrity & Anti-Contamination Test Suite', () => {
  // Test A: Ladki Bahin Yojana
  it('Test A: Ladki Bahin Yojana returns exact scheme with zero PM-KISAN contamination', async () => {
    const query = 'What are the eligibility criteria for Ladki Bahin Yojana?';
    const identity = await identifyRequestedScheme(query, 'en');
    
    assert.strictEqual(identity.canonicalId, 'sch-maha-ladki-bahin', 'Must identify Ladki Bahin');
    assert.strictEqual(identity.state, 'Maharashtra');

    const response = await processVoiceCitizenRequest({
      message: query,
      language: 'en',
    });

    const fullText = `${response.spokenText} ${response.displayText}`.toLowerCase();
    
    // Assert Ladki Bahin characteristics are present
    assert.ok(
      fullText.includes('ladki bahin') || fullText.includes('1,500') || fullText.includes('1500'),
      'Response must describe Ladki Bahin Yojana'
    );
    assert.ok(
      fullText.includes('21') || fullText.includes('women') || fullText.includes('mahila'),
      'Response must mention women / age eligibility'
    );

    // Assert absolute absence of PM-KISAN contamination
    assert.ok(!fullText.includes('pm-kisan'), 'Must NOT mention PM-KISAN');
    assert.ok(!fullText.includes('pmkisan'), 'Must NOT mention pmkisan');
    assert.ok(!fullText.includes('kisan samman'), 'Must NOT mention Kisan Samman');
    assert.ok(!fullText.includes('6,000') && !fullText.includes('6000'), 'Must NOT mention ₹6,000 farmer benefit');
  });

  // Test B: PM-KISAN
  it('Test B: PM-KISAN returns agricultural benefit with zero Ladki Bahin contamination', async () => {
    const query = 'What are the benefits of PM-KISAN?';
    const identity = await identifyRequestedScheme(query, 'en');

    assert.strictEqual(identity.canonicalId, 'sch-pm-kisan', 'Must identify PM-KISAN');

    const response = await processVoiceCitizenRequest({
      message: query,
      language: 'en',
    });

    const fullText = `${response.spokenText} ${response.displayText}`.toLowerCase();

    // Assert PM-KISAN details are present
    assert.ok(
      fullText.includes('kisan') || fullText.includes('6,000') || fullText.includes('6000') || fullText.includes('farmer'),
      'Response must describe PM-KISAN and farmer benefits'
    );

    // Assert zero Ladki Bahin contamination
    assert.ok(!fullText.includes('ladki bahin'), 'Must NOT mention Ladki Bahin');
    assert.ok(!fullText.includes('1,500') && !fullText.includes('1500'), 'Must NOT mention ₹1,500 monthly benefit');
  });

  // Test C: Ayushman Bharat PM-JAY
  it('Test C: Ayushman Bharat PM-JAY returns health coverage', async () => {
    const query = 'What are the eligibility conditions for Ayushman Bharat PM-JAY?';
    const identity = await identifyRequestedScheme(query, 'en');

    assert.strictEqual(identity.canonicalId, 'sch-ab-pmjay', 'Must identify Ayushman Bharat PM-JAY');

    const response = await processVoiceCitizenRequest({
      message: query,
      language: 'en',
    });

    const fullText = `${response.spokenText} ${response.displayText}`.toLowerCase();
    assert.ok(
      fullText.includes('ayushman') || fullText.includes('pm-jay') || fullText.includes('health') || fullText.includes('5 lakh'),
      'Response must describe Ayushman Bharat PM-JAY'
    );
    assert.ok(!fullText.includes('pm-kisan'), 'Must NOT mention PM-KISAN');
    assert.ok(!fullText.includes('ladki bahin'), 'Must NOT mention Ladki Bahin');
  });

  // Test D: MahaDBT Scholarships
  it('Test D: MahaDBT returns post-matric scholarship information', async () => {
    const query = 'What scholarships are available through MahaDBT?';
    const identity = await identifyRequestedScheme(query, 'en');

    assert.strictEqual(identity.canonicalId, 'sch-mahadbt-scholarship', 'Must identify MahaDBT');

    const response = await processVoiceCitizenRequest({
      message: query,
      language: 'en',
    });

    const fullText = `${response.spokenText} ${response.displayText}`.toLowerCase();
    assert.ok(
      fullText.includes('scholarship') || fullText.includes('mahadbt') || fullText.includes('student'),
      'Response must describe MahaDBT scholarships'
    );
    assert.ok(!fullText.includes('pm-kisan'), 'Must NOT mention PM-KISAN');
  });

  // Test E: Deliberately Nonexistent Scheme
  it('Test E: Deliberately nonexistent scheme is rejected without substitution', async () => {
    const query = 'Tell me about Pradhan Mantri Flying Carpet Yojana and how to apply';
    const identity = await identifyRequestedScheme(query, 'en');

    assert.strictEqual(identity.isDeliberatelyNonexistent, true, 'Must flag as nonexistent');

    const response = await processVoiceCitizenRequest({
      message: query,
      language: 'en',
    });

    const fullText = `${response.spokenText} ${response.displayText}`.toLowerCase();
    assert.ok(
      fullText.includes('no official government welfare scheme') ||
      fullText.includes('could not be confirmed') ||
      fullText.includes('not found') ||
      fullText.includes('unverified'),
      'Response must explicitly state the scheme is not verified in official records'
    );
    assert.ok(!fullText.includes('pm-kisan'), 'Must NOT substitute PM-KISAN');
    assert.ok(!fullText.includes('ladki bahin'), 'Must NOT substitute Ladki Bahin');
  });

  // Test F: Sequential Query Session Isolation
  it('Test F: Sequential queries do not contaminate each other across session state', async () => {
    // Step 1: User asks about Ladki Bahin
    const res1 = await processVoiceCitizenRequest({
      message: 'Tell me about Ladki Bahin Yojana',
      language: 'en',
    });
    assert.strictEqual(res1.sessionState?.currentSchemeId, 'sch-maha-ladki-bahin');

    // Step 2: Next turn in same session, user asks about PM-KISAN
    const res2 = await processVoiceCitizenRequest({
      message: 'Now what are the documents required for PM-KISAN?',
      language: 'en',
      sessionState: res1.sessionState,
    });

    // Session state should cleanly update to PM-KISAN
    assert.strictEqual(res2.sessionState?.currentSchemeId, 'sch-pm-kisan');
    const text2 = `${res2.spokenText} ${res2.displayText}`.toLowerCase();
    assert.ok(text2.includes('kisan') || text2.includes('land') || text2.includes('aadhaar'), 'Must give PM-KISAN documents');
    assert.ok(!text2.includes('ladki bahin'), 'Must NOT retain Ladki Bahin text');

    // Step 3: Next turn, user asks for fake scheme
    const res3 = await processVoiceCitizenRequest({
      message: 'What about the Magic Rocket Subsidy Scheme?',
      language: 'en',
      sessionState: res2.sessionState,
    });
    const text3 = `${res3.spokenText} ${res3.displayText}`.toLowerCase();
    assert.ok(
      text3.includes('no official government welfare scheme') ||
      text3.includes('could not be confirmed') ||
      text3.includes('not found') ||
      text3.includes('unverified'),
      'Must reject fake scheme'
    );
    assert.ok(!text3.includes('6,000'), 'Must not substitute PM-KISAN');
  });

  // Test G: Link Verification Utility
  it('Test G: Validates government URLs and blocks SSRF / private IP destinations', async () => {
    // Valid official Indian portal
    const validUrl = 'https://pmkisan.gov.in';
    const validResult = await validateSourceLink(validUrl, { skipProbe: true });
    assert.strictEqual(validResult.isOfficialDomain, true, 'pmkisan.gov.in is official gov domain');
    assert.strictEqual(validResult.domain, 'pmkisan.gov.in');

    // SSRF attempt: Cloud metadata service
    const ssrfMetadata = 'http://169.254.169.254/latest/meta-data/';
    const ssrfResult1 = await validateSourceLink(ssrfMetadata, { skipProbe: true });
    assert.strictEqual(ssrfResult1.isReachable, false, 'Must reject 169.254.169.254');
    assert.ok(
      ssrfResult1.errorMessage?.toLowerCase().includes('ssrf') ||
      ssrfResult1.errorMessage?.toLowerCase().includes('private') ||
      ssrfResult1.errorMessage?.toLowerCase().includes('metadata') ||
      ssrfResult1.warningNotice?.toLowerCase().includes('ssrf'),
      'Must flag SSRF'
    );

    // SSRF attempt: Localhost
    const ssrfLocalhost = 'http://localhost:3000/api/secret';
    const ssrfResult2 = await validateSourceLink(ssrfLocalhost, { skipProbe: true });
    assert.strictEqual(ssrfResult2.isReachable, false, 'Must reject localhost');
    assert.ok(
      ssrfResult2.errorMessage?.toLowerCase().includes('localhost') ||
      ssrfResult2.warningNotice?.toLowerCase().includes('ssrf'),
      'Must flag localhost as unsafe'
    );
  });

  // Relevance Guardrail Test: Rejects wrong-scheme search results
  it('Relevance Guardrail: Rejects PM-KISAN page when searching for Ladki Bahin', () => {
    const ladkiBahinIdentity = {
      canonicalId: 'sch-maha-ladki-bahin',
      schemeName: 'Mukhyamantri Majhi Ladki Bahin Yojana',
      commonName: 'Ladki Bahin',
      aliases: ['ladki bahin', 'majhi ladki bahin'],
    };

    const wrongResult = {
      title: 'PM-Kisan Samman Nidhi - Department of Agriculture',
      url: 'https://pmkisan.gov.in',
      content: 'Under PM-KISAN, ₹6000 per year is given to all landholding farmer families.',
    };

    const relResult = validateSourceRelevance(wrongResult, ladkiBahinIdentity);
    assert.strictEqual(relResult.isRelevant, false, 'Must reject PM-KISAN result for Ladki Bahin query');

    const correctResult = {
      title: 'Mukhyamantri Majhi Ladki Bahin Yojana - Government of Maharashtra',
      url: 'https://ladkibahin.maharashtra.gov.in',
      content: 'Financial assistance of ₹1500 per month to eligible women aged 21-65 years in Maharashtra.',
    };

    const relResultCorrect = validateSourceRelevance(correctResult, ladkiBahinIdentity);
    assert.strictEqual(relResultCorrect.isRelevant, true, 'Must accept Ladki Bahin result for Ladki Bahin query');
  });

  // Action Chip Eligibility Test: "या योजनेसाठी पात्रता तपासा: sch-maha-ladki-bahin"
  it('Action Chip: Successfully processes Marathi eligibility click for sch-maha-ladki-bahin', async () => {
    const rawChipMessage = 'या योजनेसाठी पात्रता तपासा: sch-maha-ladki-bahin';
    const identity = await identifyRequestedScheme(rawChipMessage, 'mr');
    assert.strictEqual(identity.canonicalId, 'sch-maha-ladki-bahin', 'Must identify Ladki Bahin canonical ID');
    assert.strictEqual(identity.isRecognizedScheme, true);

    const response = await processVoiceCitizenRequest({
      message: rawChipMessage,
      language: 'mr',
    });

    assert.strictEqual(response.intent, 'ELIGIBILITY_ASSESSMENT');
    assert.strictEqual(response.sessionState?.currentSchemeId, 'sch-maha-ladki-bahin');
    assert.ok(response.progressiveEligibility, 'Must initiate progressive eligibility flow');
    assert.strictEqual(response.progressiveEligibility.currentStep, 1);
    assert.ok(
      response.progressiveEligibility.question.includes('महिला') ||
      response.progressiveEligibility.question.includes('२१'),
      'Must ask about resident woman / age criteria'
    );
  });
});
