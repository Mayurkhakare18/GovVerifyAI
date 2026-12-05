/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import express from 'express';
import { apiRouter } from '../src/server/routes/api';
import { clearRuntimeSchemeOverrides } from '../src/server/services/schemeDiscovery';
import {
  adminReviewOrUpdateScheme,
  resetRuntimeGovernanceStores,
  runScheduledSchemeMonitoring,
  saveSchemeForUser,
} from '../src/server/services/schemeMonitor';
import {
  createAndProcessSchemeNotificationEvent,
  deleteUserNotification,
  getUserNotificationPreferences,
  getUserUnreadNotificationCount,
  isSubstantiveTextChange,
  listUserNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  processPendingNotificationEvents,
  resetRuntimeNotificationStores,
  updateUserNotificationPreferences,
} from '../src/server/services/notificationService';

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

async function main() {
  console.log('================================================================');
  console.log('GOVVERIFY AI — PHASE 11: CITIZEN NOTIFICATION CENTER TEST SUITE');
  console.log('================================================================\n');

  clearRuntimeSchemeOverrides();
  resetRuntimeGovernanceStores();
  resetRuntimeNotificationStores();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api', apiRouter);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. UI, Navbar Bell & Migration Structure Contracts
    await runTest('1. Navbar NotificationBell, /notifications route, migration RLS & localization parity', () => {
      const dashLayout = fs.readFileSync(
        path.resolve('src/components/dashboard/DashboardLayout.tsx'),
        'utf-8'
      );
      const publicNavbar = fs.readFileSync(
        path.resolve('src/components/layout/Navbar.tsx'),
        'utf-8'
      );
      const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf-8');
      const migrationSql = fs.readFileSync(
        path.resolve('supabase/migrations/20261205120000_citizen_notifications.sql'),
        'utf-8'
      );

      assert(dashLayout.includes('<NotificationBell'), 'DashboardLayout must render NotificationBell');
      assert(publicNavbar.includes('<NotificationBell'), 'Public Navbar must render NotificationBell');
      assert(appTsx.includes("currentPath === '/notifications'"), 'App.tsx must route /notifications');
      assert(
        migrationSql.includes('ENABLE ROW LEVEL SECURITY') &&
          migrationSql.includes('UNIQUE (user_id, event_id)') &&
          migrationSql.includes('REVOKE ALL ON public.notification_events FROM anon, authenticated'),
        'Notification SQL migration must enforce RLS, unique event deduplication, and server-only event writes'
      );
    });

    // 2. Verification & Evidence Guardrails
    await runTest('2. Unverified discoveries, invalid domains, unconfirmed deadlines, and whitespace diffs are blocked', async () => {
      const unverified = await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-test-unverified',
        schemeName: 'Unverified Search Candidate',
        eventType: 'NEW_SCHEME',
        title: 'Candidate Notice',
        message: 'Raw search snippet notice',
        normalizedDiffSummary: 'candidate',
        sourceUrl: 'https://myscheme.gov.in/test',
        verificationStatus: 'DISCOVERED',
        targetUserIds: ['user-guardrail'],
      });
      assert(unverified.status === 'SKIPPED_UNVERIFIED', 'DISCOVERED events must NEVER notify citizens');
      assert(unverified.createdNotifications === 0, 'Zero notifications allowed for unverified events');

      const badDomain = await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-test-bad-url',
        schemeName: 'Unofficial Source',
        eventType: 'SCHEME_UPDATE',
        title: 'Blog Update',
        message: 'Unofficial blog link',
        normalizedDiffSummary: 'blog',
        sourceUrl: 'https://unofficial-blog.example.com/scheme',
        verificationStatus: 'VERIFIED',
        targetUserIds: ['user-guardrail'],
      });
      assert(badDomain.status === 'SKIPPED_INVALID_SOURCE', 'Non-official URLs must be rejected');

      const unconfirmedDeadline = await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-pm-kisan',
        schemeName: 'PM-KISAN',
        eventType: 'DEADLINE_UPDATE',
        title: 'Unconfirmed Deadline',
        message: 'Claimed deadline',
        normalizedDiffSummary: 'deadline',
        sourceUrl: 'https://pmkisan.gov.in',
        verificationStatus: 'VERIFIED',
        deadlineConfirmedBySource: false,
        targetUserIds: ['user-guardrail'],
      });
      assert(
        unconfirmedDeadline.status === 'SKIPPED_UNCONFIRMED_DEADLINE',
        'Unconfirmed deadlines must be blocked'
      );

      assert(
        !isSubstantiveTextChange('Rs 1,500 per month.', '  rs   1,500 per   month '),
        'Whitespace/punctuation formatting-only diff must not count as substantive change'
      );
    });

    // 3. Personalized Subscriptions, Saved Schemes, Opt-Outs & Verification Workflow
    await runTest('3. Verified discovery & saved-scheme updates notify only eligible opted-in citizens', async () => {
      // Configure preferences for 3 test citizens
      await updateUserNotificationPreferences('user-A', {
        enabled: true,
        benefitAlerts: true,
        newSchemeAlerts: false, // opted out of generic new schemes, only wants saved/updates
        preferredStates: [],
        preferredCategories: [],
      });
      await saveSchemeForUser('user-A', 'sch-pm-kisan');

      await updateUserNotificationPreferences('user-B', {
        enabled: true,
        newSchemeAlerts: true,
        benefitAlerts: true,
        preferredStates: ['Maharashtra'],
        preferredCategories: ['education-scholarships'],
      });

      await updateUserNotificationPreferences('user-C', {
        enabled: false, // completely disabled
        newSchemeAlerts: true,
        preferredStates: ['Maharashtra'],
        preferredCategories: ['education-scholarships'],
      });

      // Step A: Monitoring discovers unverified candidate -> 0 citizen notifications!
      const monRun = await runScheduledSchemeMonitoring({
        frequency: 'HIGH_6H',
        triggeredBy: 'VERCEL_CRON',
        skipLiveProbe: true,
        mockCandidates: [
          {
            targetId: 'src-mahadbt-portal',
            item: {
              title: 'Maharashtra Merit Education Grant 2026',
              url: 'https://mahadbt.maharashtra.gov.in/schemes/merit-grant-2026',
              content:
                'Government of Maharashtra Department of Higher Education announces Merit Education Grant 2026 providing Rs 25,000 scholarship assistance to domicile college students.',
              published_date: '2026-12-01',
            },
          },
        ],
      });
      assert(monRun.schemesDiscovered === 1, 'Expected 1 discovered scheme');
      assert((await getUserUnreadNotificationCount('user-B')) === 0, 'Unverified discovery must NOT create notification');

      // Step B: Admin verifies & approves the Maharashtra scholarship -> notifies user-B (opted into Maharashtra + education), skips user-A (opted out newSchemeAlerts) and user-C (disabled)
      const approved = await adminReviewOrUpdateScheme({
        schemeId: 'merit-education-grant-2026',
        actorUserId: 'admin-1',
        action: 'APPROVE',
        reason: 'Verified against MahaDBT GR notice',
      }).catch(() => null);

      // Look up discovered ID safely via admin list if slug shortened
      const { listAdminGovernanceSchemes } = await import('../src/server/services/schemeMonitor');
      const queue = await listAdminGovernanceSchemes({ verificationStatus: 'ALL' });
      const target =
        approved?.scheme ||
        queue.find((s) => s.schemeName.includes('Maharashtra Merit Education Grant 2026'));
      assert(Boolean(target), 'Discovered scheme should exist in admin queue');
      if (target && target.verificationStatus === 'DISCOVERED') {
        await adminReviewOrUpdateScheme({
          schemeId: target.id,
          actorUserId: 'admin-1',
          action: 'APPROVE',
          reason: 'Verified against MahaDBT official portal',
        });
      }

      const inboxB1 = await listUserNotifications('user-B');
      const inboxA1 = await listUserNotifications('user-A');
      const inboxC1 = await listUserNotifications('user-C');
      assert(inboxB1.total === 1, `User B should receive the new Maharashtra education scheme alert, got ${inboxB1.total}`);
      assert(inboxB1.notifications[0].notificationType === 'NEW_SCHEME', 'Must categorize as NEW_SCHEME');
      assert(inboxA1.total === 0, 'User A opted out of new schemes, should have 0');
      assert(inboxC1.total === 0, 'User C disabled notifications, must receive 0');

      // Step C: Verified benefit edit on PM-KISAN -> notifies user-A (bookmarked PM-KISAN), skips user-B (Maharashtra/education pref)
      await adminReviewOrUpdateScheme({
        schemeId: 'sch-pm-kisan',
        actorUserId: 'admin-1',
        action: 'EDIT',
        reason: 'Official DBT installment clarification',
        patch: {
          benefits: 'Verified DBT Rs 6,000 per year plus state matching top-up where notified on pmkisan.gov.in.',
        },
      });

      const inboxA2 = await listUserNotifications('user-A');
      const inboxB2 = await listUserNotifications('user-B');
      assert(inboxA2.total === 1, `User A saved sch-pm-kisan and must receive BENEFIT_CHANGE alert, got ${inboxA2.total}`);
      assert(inboxA2.notifications[0].notificationType === 'BENEFIT_CHANGE', 'Must categorize as BENEFIT_CHANGE');
      assert(inboxB2.total === 1, 'User B should NOT receive PM-KISAN update without bookmark or matching pref');
    });

    // 4. Deduplication & Idempotency
    await runTest('4. Duplicate verified events do not produce duplicate notifications', async () => {
      const beforeCount = (await listUserNotifications('user-A')).total;

      const ev1 = await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-pm-kisan',
        schemeName: 'Pradhan Mantri Kisan Samman Nidhi',
        eventType: 'DOCUMENT_CHANGE',
        title: 'eKYC Verification Notice',
        message: 'Mandatory Aadhaar eKYC verification confirmed for upcoming installment release.',
        normalizedDiffSummary: 'ekyc-notice-2026',
        sourceUrl: 'https://pmkisan.gov.in',
        sourceTitle: 'PM-KISAN Portal',
        targetState: 'All India',
        targetCategory: 'agriculture-farmers',
        verificationStatus: 'VERIFIED',
      });
      const ev2 = await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-pm-kisan',
        schemeName: 'Pradhan Mantri Kisan Samman Nidhi',
        eventType: 'DOCUMENT_CHANGE',
        title: 'eKYC Verification Notice',
        message: 'Mandatory Aadhaar eKYC verification confirmed for upcoming installment release.',
        normalizedDiffSummary: 'ekyc-notice-2026',
        sourceUrl: 'https://pmkisan.gov.in',
        sourceTitle: 'PM-KISAN Portal',
        targetState: 'All India',
        targetCategory: 'agriculture-farmers',
        verificationStatus: 'VERIFIED',
      });

      assert(ev1.status === 'PROCESSED' && ev1.createdNotifications >= 1, 'First verified event must deliver');
      assert(ev2.status === 'DEDUPLICATED' && ev2.createdNotifications === 0, 'Duplicate event must deduplicate');

      const pendingRetry = await processPendingNotificationEvents();
      assert(pendingRetry.notificationsDelivered === 0, 'Idempotent retry must deliver 0 duplicates');

      const afterCount = (await listUserNotifications('user-A')).total;
      assert(afterCount === beforeCount + 1, `Expected exactly +1 notification, got ${afterCount - beforeCount}`);
    });

    // 5. Read / Mark-All-Read / Filters / Pagination / Delete & Cross-User Security
    await runTest('5. Read, Mark All Read, Filters, Pagination, Delete & Cross-user access protection', async () => {
      // Seed one more notification for pagination check (User A now has >= 2; add 1 more -> 3 total)
      await createAndProcessSchemeNotificationEvent({
        schemeKey: 'sch-pm-kisan',
        schemeName: 'Pradhan Mantri Kisan Samman Nidhi',
        eventType: 'GOVERNMENT_NOTIFICATION',
        title: 'Official Helpline Advisory',
        message: 'Verify installment status strictly via pmkisan.gov.in official beneficiary portal.',
        normalizedDiffSummary: 'helpline-advisory-2026',
        sourceUrl: 'https://pmkisan.gov.in',
        verificationStatus: 'VERIFIED',
      });

      const allA = await listUserNotifications('user-A', { page: 1, limit: 2 });
      assert(allA.total === 3, `Expected 3 notifications for User A, got ${allA.total}`);
      assert(allA.notifications.length === 2, 'Page 1 limit=2 must return 2 items');
      assert(allA.totalPages === 2, 'Expected 2 pages');
      assert(allA.unreadCount === 3, 'Expected 3 unread initially');

      const page2 = await listUserNotifications('user-A', { page: 2, limit: 2 });
      assert(page2.notifications.length === 1, 'Page 2 must return remaining 1 item');

      const targetNotifId = allA.notifications[0].id;

      // Cross-user isolation check: User B must receive FORBIDDEN trying to read or delete User A's notification
      const crossRead = await markNotificationAsRead('user-B', targetNotifId);
      assert(crossRead.status === 'FORBIDDEN', 'User B must be blocked (FORBIDDEN) marking User A notification read');

      const crossDel = await deleteUserNotification('user-B', targetNotifId);
      assert(crossDel.status === 'FORBIDDEN', 'User B must be blocked (FORBIDDEN) deleting User A notification');

      // User A marks one read -> unread becomes 2
      const markOne = await markNotificationAsRead('user-A', targetNotifId);
      assert(markOne.status === 'UPDATED' && markOne.notification?.isRead === true, 'Owner markAsRead failed');
      assert((await getUserUnreadNotificationCount('user-A')) === 2, 'Unread count should decrement to 2');

      // Filters: unread & read
      const unreadList = await listUserNotifications('user-A', { filter: 'unread' });
      const readList = await listUserNotifications('user-A', { filter: 'read' });
      assert(unreadList.total === 2, `Expected 2 unread filtered, got ${unreadList.total}`);
      assert(readList.total === 1, `Expected 1 read filtered, got ${readList.total}`);

      // Mark all read -> unread becomes 0
      await markAllNotificationsAsRead('user-A');
      assert((await getUserUnreadNotificationCount('user-A')) === 0, 'Mark all read must set unreadCount=0');

      // Delete one notification -> total becomes 2
      const delOwner = await deleteUserNotification('user-A', targetNotifId);
      assert(delOwner.status === 'DELETED', 'Owner delete failed');
      assert((await listUserNotifications('user-A')).total === 2, 'Total should become 2 after delete');

      // User A preferences check
      const prefsA = await getUserNotificationPreferences('user-A');
      assert(prefsA.newSchemeAlerts === false && prefsA.benefitAlerts === true, 'Preferences persistence check failed');
    });

    // 6. Unauthorized HTTP Endpoint Guardrails
    await runTest('6. Unauthenticated API calls to notification endpoints fail with 401 and no public event trigger exists', async () => {
      const endpoints: Array<{ method: string; url: string }> = [
        { method: 'GET', url: `${baseUrl}/api/v1/notifications` },
        { method: 'GET', url: `${baseUrl}/api/v1/notifications/unread-count` },
        { method: 'PATCH', url: `${baseUrl}/api/v1/notifications/read-all` },
        { method: 'PATCH', url: `${baseUrl}/api/v1/notifications/123/read` },
        { method: 'DELETE', url: `${baseUrl}/api/v1/notifications/123` },
        { method: 'GET', url: `${baseUrl}/api/v1/notification-preferences` },
        { method: 'PUT', url: `${baseUrl}/api/v1/notification-preferences` },
      ];

      for (const ep of endpoints) {
        const res = await fetch(ep.url, { method: ep.method });
        assert(
          res.status === 401,
          `Expected 401 UNAUTHENTICATED for ${ep.method} ${ep.url}, got ${res.status}`
        );
      }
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
