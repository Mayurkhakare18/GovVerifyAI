/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import express, { Request, Response } from 'express';
import { apiRouter, requireAdmin } from '../src/server/routes/api';
import {
  PORTAL_CATEGORIES,
  clearRuntimeSchemeOverrides,
  computePortalStats,
  getAllEnrichedSchemes,
  getFeaturedSchemes,
  getLatestSchemes,
  getSchemeByIdOrSlug,
  getSchemeCategoriesWithCounts,
  getSchemeSourcesAndVersions,
  listSchemesDirectory,
} from '../src/server/services/schemeDiscovery';
import {
  adminReviewOrUpdateScheme,
  checkUserIsAdmin,
  listAdminGovernanceSchemes,
  listSavedSchemesForUser,
  resetRuntimeGovernanceStores,
  runScheduledSchemeMonitoring,
  saveSchemeForUser,
  unsaveSchemeForUser,
} from '../src/server/services/schemeMonitor';

let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    process.stdout.write(`• Testing: ${name}... `);
    await fn();
    console.log('\x1b[32mPASSED\x1b[0m');
    passedTests++;
  } catch (err: any) {
    console.log('\x1b[31mFAILED\x1b[0m');
    console.error(`  Error: ${err?.message || err}`);
    failedTests++;
  }
}

function createMockRes() {
  let statusCode = 200;
  let body: any = null;
  const res: Partial<Response> = {
    status(code: number) {
      statusCode = code;
      return this as Response;
    },
    json(payload: any) {
      body = payload;
      return this as Response;
    },
  };
  return {
    res: res as Response,
    getResult: () => ({ statusCode, body }),
  };
}

async function main() {
  console.log('================================================================');
  console.log('GOVVERIFY AI — GOVERNMENT SCHEMES DISCOVERY PORTAL TEST SUITE');
  console.log('================================================================\n');

  clearRuntimeSchemeOverrides();
  resetRuntimeGovernanceStores();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api', apiRouter);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Navbar Integration & Routing Contracts
    await runTest('1. Navbar order, Lucide Landmark icon, RouterContext, App routes, and Vercel cron config', () => {
      const dashLayout = fs.readFileSync(
        path.resolve('src/components/dashboard/DashboardLayout.tsx'),
        'utf-8'
      );
      const navIdxOverview = dashLayout.indexOf("path: '/app'");
      const navIdxVerify = dashLayout.indexOf("path: '/app/verify'");
      const navIdxSchemes = dashLayout.indexOf("path: '/schemes'");
      const navIdxHistory = dashLayout.indexOf("path: '/app/history'");
      const navIdxSources = dashLayout.indexOf("path: '/app/sources'");

      assert(navIdxOverview > 0, 'Overview nav item missing');
      assert(navIdxVerify > navIdxOverview, 'Verify Claim must come after Overview');
      assert(navIdxSchemes > navIdxVerify, 'Schemes must come after Verify Claim');
      assert(navIdxHistory > navIdxSchemes, 'History must come after Schemes');
      assert(navIdxSources > navIdxHistory, 'Sources & Evidence must come after History');
      assert(dashLayout.includes('Landmark'), 'Landmark icon must be imported and used for Schemes');
      assert(dashLayout.includes('setVoiceAssistantOpen'), 'AI Voice Citizen Assistant must remain in header');

      const publicNavbar = fs.readFileSync(
        path.resolve('src/components/layout/Navbar.tsx'),
        'utf-8'
      );
      assert(publicNavbar.includes('href="/schemes"'), 'Public Navbar Schemes item must link to /schemes');

      const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
      assert(appTsx.includes("currentPath === '/schemes'"), 'App.tsx must handle /schemes');
      assert(appTsx.includes("currentPath === '/schemes/admin'"), 'App.tsx must handle /schemes/admin');
      assert(
        appTsx.includes("if (isAuthenticated && currentPath === '/')"),
        'Existing auth redirect / -> /app must remain untouched'
      );

      const vercelJson = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf-8'));
      assert(Array.isArray(vercelJson.crons) && vercelJson.crons.length >= 1, 'vercel.json crons must be configured');
      assert(
        vercelJson.crons.some((c: any) => c.path.includes('/api/v1/cron/schemes-monitor')),
        'vercel.json must invoke /api/v1/cron/schemes-monitor'
      );
      assert(
        vercelJson.crons.every((c: any) => !String(c.schedule).includes('*/')),
        'vercel.json cron schedule must be daily-compatible for Vercel Hobby plan'
      );
    });

    // 2. All 10 Standardized Categories With Real Counts
    await runTest('2. All 10 required categories return real scheme counts', async () => {
      const categories = await getSchemeCategoriesWithCounts();
      assert(categories.length === 10, `Expected 10 categories, got ${categories.length}`);
      const expectedNames = [
        'Education & Scholarships',
        'Agriculture & Farmers',
        'Health & Healthcare',
        'Women Empowerment',
        'Employment & Skill Development',
        'Housing & Rural Development',
        'Business & Entrepreneurship',
        'Financial Assistance',
        'Social Welfare',
        'Pension & Senior Citizens',
      ];
      for (const name of expectedNames) {
        const cat = categories.find((c) => c.name === name);
        assert(Boolean(cat), `Missing required category: ${name}`);
        assert((cat?.schemeCount || 0) >= 1, `Expected >=1 scheme in category ${name}, got ${cat?.schemeCount}`);
      }
    });

    // 3. Featured, Latest & No Fabricated Dates
    await runTest('3. Featured, Latest sorting, and no fabricated dates on records without dates', async () => {
      const featured = await getFeaturedSchemes(6);
      assert(featured.schemes.length >= 4, 'Expected at least 4 featured verified schemes');
      assert(
        featured.schemes.every((s) => s.verificationStatus === 'VERIFIED' && s.status === 'ACTIVE'),
        'Featured schemes must all be VERIFIED and ACTIVE'
      );

      const latest = await getLatestSchemes({ sortBy: 'latest', limit: 6 });
      const alpha = await getLatestSchemes({ sortBy: 'alphabetical', limit: 6 });
      assert(alpha.schemes.length >= 2, 'Expected schemes for alphabetical sort');
      assert(
        alpha.schemes[0].schemeName.localeCompare(alpha.schemes[1].schemeName) <= 0,
        'Alphabetical sort order invalid'
      );
      assert(latest.lastCheckedAt !== null, 'Last checked timestamp should come from verified catalogue');

      // MahaDBT scholarship does not declare a fabricated deadline -> must stay undefined
      const mahadbt = await getSchemeByIdOrSlug('sch-mahadbt-scholarship');
      assert(mahadbt !== null, 'MahaDBT scheme must exist');
      assert(mahadbt?.applicationDeadline === undefined, 'Missing official applicationDeadline must NOT be fabricated');
    });

    // 4. Directory Filtering, Maharashtra Scoping, Multilingual Search & Pagination
    await runTest('4. Directory filters (government, Maharashtra, category, pagination, Marathi search)', async () => {
      const mahaState = await listSchemesDirectory({
        government: 'STATE',
        state: 'Maharashtra',
      });
      assert(mahaState.total >= 4, `Expected >=4 Maharashtra state schemes, got ${mahaState.total}`);
      assert(
        mahaState.schemes.every((s) => s.jurisdiction === 'STATE' && s.state === 'Maharashtra'),
        'Maharashtra State filter leaked unrelated scheme'
      );

      const page1 = await listSchemesDirectory({ limit: 4, offset: 0 });
      const page2 = await listSchemesDirectory({ limit: 4, offset: 4 });
      assert(page1.schemes.length === 4, 'Page 1 should contain 4 schemes');
      assert(page2.schemes.length >= 1, 'Page 2 should contain remaining schemes');
      assert(page1.schemes[0].id !== page2.schemes[0].id, 'Page 1 and Page 2 must not overlap');

      const marathiRes = await listSchemesDirectory({ query: 'शिष्यवृत्ती' });
      assert(
        marathiRes.schemes.some((s) => s.id.includes('mahadbt') || s.portalCategorySlug === 'education-scholarships'),
        'Marathi scholarship query should match education scholarship schemes'
      );

      const realAll = await getAllEnrichedSchemes();
      const computedStats = computePortalStats(realAll);
      assert(page1.stats.totalSchemes === computedStats.totalSchemes, 'Hero stats must match actual schemes count');
    });

    // 5. Scheme Details & Source Verification Evidence Endpoint
    await runTest('5. HTTP API endpoints: categories, featured, latest, search, and scheme sources evidence', async () => {
      const [catRes, featRes, latRes, searchRes, srcRes, notFoundRes] = await Promise.all([
        fetch(`${baseUrl}/api/v1/schemes/categories`),
        fetch(`${baseUrl}/api/v1/schemes/featured`),
        fetch(`${baseUrl}/api/v1/schemes/latest?sortBy=alphabetical`),
        fetch(`${baseUrl}/api/v1/schemes/search?q=MahaDBT&state=Maharashtra`),
        fetch(`${baseUrl}/api/v1/schemes/sch-mahadbt-scholarship/sources`),
        fetch(`${baseUrl}/api/v1/schemes/non-existent-scheme-xyz`),
      ]);

      assert(catRes.status === 200, `Categories HTTP ${catRes.status}`);
      assert(featRes.status === 200, `Featured HTTP ${featRes.status}`);
      assert(latRes.status === 200, `Latest HTTP ${latRes.status}`);
      assert(searchRes.status === 200, `Search HTTP ${searchRes.status}`);
      assert(srcRes.status === 200, `Sources HTTP ${srcRes.status}`);
      assert(notFoundRes.status === 404, `Expected 404 for unknown scheme, got ${notFoundRes.status}`);

      const catJson = await catRes.json();
      assert(catJson.categories.length === PORTAL_CATEGORIES.length, 'API must return all 10 categories');

      const srcJson = await srcRes.json();
      assert(Array.isArray(srcJson.sources) && srcJson.sources.length >= 1, 'Sources endpoint must return evidence records');
      assert(Boolean(srcJson.sources[0].publishingDepartment), 'Source record must include publishingDepartment');
    });

    // 6. Official Source Monitor: SSRF Guardrail, Non-Auto-Publish & Deduplication/Diff Versioning
    await runTest('6. Scheme monitor rejects unsafe URLs, marks new schemes DISCOVERED, and deduplicates diffs', async () => {
      const run1 = await runScheduledSchemeMonitoring({
        frequency: 'HIGH_6H',
        triggeredBy: 'VERCEL_CRON',
        skipLiveProbe: true,
        mockCandidates: [
          // Should be strictly blocked by SSRF / official domain check
          {
            targetId: 'src-myscheme-latest',
            item: {
              title: 'Fake Private Loan Subsidy Yojana',
              url: 'http://127.0.0.1:8080/internal-admin',
              content: 'Click here to apply for Rs 5 lakh free cash grant.',
            },
          },
          {
            targetId: 'src-pib-schemes',
            item: {
              title: 'Untrusted Commercial Blog Yojana',
              url: 'https://sarkari-blog-example.com/yojana',
              content: 'Apply now on private website.',
            },
          },
          // Valid sovereign announcement -> must be ingested strictly as DISCOVERED (NOT VERIFIED)
          {
            targetId: 'src-myscheme-latest',
            item: {
              title: 'PM Digital Saksharta Citizen Credit Pilot 2026',
              url: 'https://myscheme.gov.in/schemes/pm-digital-saksharta-pilot-2026',
              content:
                'Ministry of Electronics and IT launched PM Digital Saksharta Citizen Credit Pilot 2026 offering digital skills stipends up to Rs 12,000 for rural youth.',
              published_date: '2026-11-15',
            },
          },
        ],
      });

      assert(run1.status === 'COMPLETED', 'Monitoring job should complete');
      assert(
        run1.schemesDiscovered === 1,
        `Expected exactly 1 valid scheme discovered (unsafe rejected), got ${run1.schemesDiscovered}`
      );

      // Verify it IS visible in Admin Governance Queue with DISCOVERED status
      const adminQueue = await listAdminGovernanceSchemes({ verificationStatus: 'DISCOVERED' });
      const discoveredItem = adminQueue.find((s) =>
        s.schemeName.includes('PM Digital Saksharta Citizen Credit Pilot 2026')
      );
      assert(Boolean(discoveredItem), 'Discovered scheme must appear in admin review queue');
      assert(discoveredItem?.verificationStatus === 'DISCOVERED', 'Must carry DISCOVERED status');

      // Verify new discovery is NOT auto-published to public directory!
      const publicCheck = await listSchemesDirectory({ query: 'Saksharta', limit: 50 });
      assert(
        !publicCheck.schemes.some((s) => s.id === discoveredItem!.id),
        'Newly discovered unverified scheme MUST NOT appear in public directory before admin approval'
      );

      // Re-run monitoring with updated benefit amount on same scheme -> must deduplicate & update, NOT duplicate
      const run2 = await runScheduledSchemeMonitoring({
        frequency: 'HIGH_6H',
        triggeredBy: 'VERCEL_CRON',
        skipLiveProbe: true,
        mockCandidates: [
          {
            targetId: 'src-myscheme-latest',
            item: {
              title: 'PM Digital Saksharta Citizen Credit Pilot 2026',
              url: 'https://myscheme.gov.in/schemes/pm-digital-saksharta-pilot-2026',
              content:
                'Updated official notification: stipend increased to Rs 15,000 per verified graduate under PM Digital Saksharta Citizen Credit Pilot 2026.',
              published_date: '2026-11-20',
            },
          },
        ],
      });

      assert(run2.schemesDiscovered === 0, 'Duplicate candidate must NOT create a second scheme');
      assert(run2.schemesUpdated === 1, 'Changed candidate must trigger diff update & version snapshot');
    });

    // 7. Admin Approval Lifecycle, Editing Versions, Outdated & Rejected Hiding
    await runTest('7. Admin review workflow: APPROVE -> public, EDIT -> version log, REJECT -> hidden', async () => {
      const discovered = (await listAdminGovernanceSchemes({ verificationStatus: 'DISCOVERED' }))[0];
      assert(Boolean(discovered), 'Expected a DISCOVERED scheme from test 6');

      const approved = await adminReviewOrUpdateScheme({
        schemeId: discovered.id,
        actorUserId: 'admin-user-1',
        action: 'APPROVE',
        reason: 'Verified against official PIB & MyScheme notice',
      });
      assert(approved?.scheme.verificationStatus === 'VERIFIED', 'APPROVE must transition to VERIFIED');

      const visibleAfterApprove = await listSchemesDirectory({
        query: 'Saksharta',
        limit: 50,
      });
      assert(
        visibleAfterApprove.schemes.some((s) => s.id === discovered.id),
        'Approved scheme must now appear in public directory'
      );

      const edited = await adminReviewOrUpdateScheme({
        schemeId: discovered.id,
        actorUserId: 'admin-user-1',
        action: 'EDIT',
        reason: 'Clarified stipend note',
        patch: { benefits: 'Digital training stipend up to Rs 15,000 for verified trainees.' },
      });
      assert(Boolean(edited?.versionRecorded), 'Admin EDIT must record a version snapshot');

      const sourcesMeta = await getSchemeSourcesAndVersions(discovered.id);
      assert(sourcesMeta.versions.length >= 2, 'Expected version history snapshots persisted');

      const rejected = await adminReviewOrUpdateScheme({
        schemeId: discovered.id,
        actorUserId: 'admin-user-1',
        action: 'REJECT',
        reason: 'Superseded pilot notice',
      });
      assert(rejected?.scheme.verificationStatus === 'REJECTED', 'REJECT must set verificationStatus=REJECTED');

      const visibleAfterReject = await getSchemeByIdOrSlug(discovered.id);
      assert(visibleAfterReject === null, 'Rejected scheme must NEVER be served on public lookup');
    });

    // 8. Strict Authorization & Cron Secret Security Checks
    await runTest('8. Admin & Saved routes return 401/403 properly; cron validates CRON_SECRET', async () => {
      // Unauthenticated HTTP checks
      const [unauthAdmin, unauthMonitor, unauthSaved] = await Promise.all([
        fetch(`${baseUrl}/api/v1/admin/schemes`),
        fetch(`${baseUrl}/api/v1/admin/schemes/monitor/jobs`),
        fetch(`${baseUrl}/api/v1/schemes/saved`),
      ]);
      assert(unauthAdmin.status === 401, `Expected 401 for unauthenticated admin queue, got ${unauthAdmin.status}`);
      assert(unauthMonitor.status === 401, `Expected 401 for unauthenticated monitor jobs, got ${unauthMonitor.status}`);
      assert(unauthSaved.status === 401, `Expected 401 for unauthenticated saved schemes, got ${unauthSaved.status}`);

      // Ordinary Citizen -> requireAdmin MUST reject with 403 FORBIDDEN
      const prevAdmins = process.env.ADMIN_EMAILS;
      process.env.ADMIN_EMAILS = 'admin@govverify.test';
      try {
        const mockCitizenReq = {
          headers: {},
          user: { id: 'citizen-uid-1', email: 'citizen@example.com' },
        } as unknown as Request;
        const citizenMock = createMockRes();
        let nextCalledForCitizen = false;
        await requireAdmin(mockCitizenReq, citizenMock.res, () => {
          nextCalledForCitizen = true;
        });
        assert(!nextCalledForCitizen, 'Ordinary citizen must NOT pass requireAdmin');
        assert(
          citizenMock.getResult().statusCode === 403,
          `Expected 403 for non-admin citizen, got ${citizenMock.getResult().statusCode}`
        );

        // Authorized Admin -> passes requireAdmin
        const isCitizenAdmin = await checkUserIsAdmin('citizen-uid-1', 'citizen@example.com');
        const isRealAdmin = await checkUserIsAdmin('admin-uid-1', 'admin@govverify.test');
        assert(!isCitizenAdmin, 'Citizen email must fail admin role check');
        assert(isRealAdmin, 'Allowlisted admin email must pass admin role check');
      } finally {
        process.env.ADMIN_EMAILS = prevAdmins;
      }

      // Cron Secret validation
      const prevCron = process.env.CRON_SECRET;
      process.env.CRON_SECRET = 'test-super-secret-cron-token';
      try {
        const badCron = await fetch(`${baseUrl}/api/v1/cron/schemes-monitor?frequency=HIGH_6H`);
        assert(badCron.status === 401, `Missing CRON_SECRET must return 401, got ${badCron.status}`);

        const wrongCron = await fetch(`${baseUrl}/api/v1/cron/schemes-monitor`, {
          headers: { Authorization: 'Bearer wrong-token' },
        });
        assert(wrongCron.status === 401, `Wrong CRON_SECRET must return 401, got ${wrongCron.status}`);

        const goodCron = await fetch(`${baseUrl}/api/v1/cron/schemes-monitor?frequency=HIGH_6H`, {
          headers: { Authorization: 'Bearer test-super-secret-cron-token' },
        });
        assert(goodCron.status === 200, `Valid CRON_SECRET must return 200, got ${goodCron.status}`);
        const goodJson = await goodCron.json();
        assert(goodJson.job?.triggeredBy === 'VERCEL_CRON', 'Cron job metadata missing');
      } finally {
        process.env.CRON_SECRET = prevCron;
      }
    });

    // 9. Saved Schemes Owner Isolation
    await runTest('9. Saved schemes are strictly isolated per userId', async () => {
      await saveSchemeForUser('user-A', 'sch-pm-kisan');
      await saveSchemeForUser('user-B', 'sch-mahadbt-scholarship');

      const listA = await listSavedSchemesForUser('user-A');
      const listB = await listSavedSchemesForUser('user-B');

      assert(listA.savedIds.includes('sch-pm-kisan'), 'User A should see sch-pm-kisan');
      assert(!listA.savedIds.includes('sch-mahadbt-scholarship'), 'User A must NOT see User B saved scheme');
      assert(listB.savedIds.includes('sch-mahadbt-scholarship'), 'User B should see sch-mahadbt-scholarship');
      assert(!listB.savedIds.includes('sch-pm-kisan'), 'User B must NOT see User A saved scheme');

      await unsaveSchemeForUser('user-A', 'sch-pm-kisan');
      const listAAfter = await listSavedSchemesForUser('user-A');
      assert(listAAfter.savedIds.length === 0, 'User A unsave failed');
    });
  } finally {
    server.close();
  }

  console.log('\n================================================================');
  console.log(`SUMMARY: ${passedTests} passed, ${failedTests} failed`);
  console.log('================================================================');
  if (failedTests > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
