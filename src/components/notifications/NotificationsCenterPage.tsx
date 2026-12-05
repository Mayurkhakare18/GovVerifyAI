/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileCheck,
  Landmark,
  Loader2,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  CitizenNotificationItem,
  NotificationCategoryType,
  NotificationFilterTab,
  NotificationPreferencesItem,
  notificationsApi,
} from '../../services/api/notifications';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useRouter } from '../../contexts/RouterContext';

const CATEGORY_KEY_MAP: Record<NotificationCategoryType, string> = {
  NEW_SCHEME: 'notifications.catNewScheme',
  SCHEME_UPDATE: 'notifications.catSchemeUpdate',
  ELIGIBILITY_CHANGE: 'notifications.catEligibilityChange',
  BENEFIT_CHANGE: 'notifications.catBenefitChange',
  DEADLINE_UPDATE: 'notifications.catDeadlineUpdate',
  DOCUMENT_CHANGE: 'notifications.catDocumentChange',
  GOVERNMENT_NOTIFICATION: 'notifications.catGovernmentNotice',
};

const CATEGORY_ICON_MAP: Record<NotificationCategoryType, React.ComponentType<{ className?: string }>> = {
  NEW_SCHEME: Sparkles,
  SCHEME_UPDATE: Landmark,
  ELIGIBILITY_CHANGE: UserCheck,
  BENEFIT_CHANGE: Wallet,
  DEADLINE_UPDATE: CalendarClock,
  DOCUMENT_CHANGE: FileCheck,
  GOVERNMENT_NOTIFICATION: ShieldAlert,
};

const PREFERENCE_CATEGORIES = [
  { slug: 'education-scholarships', i18nKey: 'schemesPortal.catEducation' },
  { slug: 'agriculture-farmers', i18nKey: 'schemesPortal.catAgriculture' },
  { slug: 'health-healthcare', i18nKey: 'schemesPortal.catHealth' },
  { slug: 'women-empowerment', i18nKey: 'schemesPortal.catWomen' },
  { slug: 'employment-skill-development', i18nKey: 'schemesPortal.catEmployment' },
  { slug: 'housing-rural-development', i18nKey: 'schemesPortal.catHousing' },
  { slug: 'business-entrepreneurship', i18nKey: 'schemesPortal.catBusiness' },
  { slug: 'financial-assistance', i18nKey: 'schemesPortal.catFinancial' },
  { slug: 'social-welfare', i18nKey: 'schemesPortal.catSocial' },
  { slug: 'pension-senior-citizens', i18nKey: 'schemesPortal.catPension' },
];

export const NotificationsCenterPage: React.FC = () => {
  const { isAuthenticated, token } = useAuth();
  const { t } = useLanguage();
  const { navigate } = useRouter();

  const [filterTab, setFilterTab] = useState<NotificationFilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategoryType | 'ALL'>('ALL');
  const [page, setPage] = useState(1);

  const [notifications, setNotifications] = useState<CitizenNotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Preferences state
  const [showPreferences, setShowPreferences] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferencesItem | null>(null);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [prefsSavedBanner, setPrefsSavedBanner] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await notificationsApi.listNotifications(token, {
        filter: filterTab,
        category: categoryFilter,
        page,
        limit: 10,
      });
      setNotifications(data.notifications);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setUnreadCount(data.unreadCount);
    } catch (err: any) {
      setErrorMessage(err?.message || t('notifications.errorLoad'));
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, token, filterTab, categoryFilter, page, t]);

  const loadPreferences = useCallback(async () => {
    if (!isAuthenticated || !token) return;
    try {
      const data = await notificationsApi.getPreferences(token);
      setPrefs(data);
    } catch {
      // Non-fatal
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  const handleMarkRead = async (item: CitizenNotificationItem) => {
    if (!token || item.isRead) return;
    try {
      const updated = await notificationsApi.markAsRead(token, item.id);
      setNotifications((prev) => prev.map((n) => (n.id === item.id ? updated : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Non-fatal
    }
  };

  const handleMarkAllRead = async () => {
    if (!token || unreadCount === 0) return;
    try {
      await notificationsApi.markAllAsRead(token);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Non-fatal
    }
  };

  const handleDelete = async (item: CitizenNotificationItem) => {
    if (!token) return;
    try {
      await notificationsApi.deleteNotification(token, item.id);
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));
      setTotal((c) => Math.max(0, c - 1));
      if (!item.isRead) setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Non-fatal
    }
  };

  const handleSavePreferences = async () => {
    if (!token || !prefs) return;
    setIsSavingPrefs(true);
    setPrefsSavedBanner(false);
    try {
      const saved = await notificationsApi.updatePreferences(token, {
        enabled: prefs.enabled,
        newSchemeAlerts: prefs.newSchemeAlerts,
        schemeUpdateAlerts: prefs.schemeUpdateAlerts,
        eligibilityAlerts: prefs.eligibilityAlerts,
        benefitAlerts: prefs.benefitAlerts,
        deadlineAlerts: prefs.deadlineAlerts,
        documentAlerts: prefs.documentAlerts,
        preferredStates: prefs.preferredStates,
        preferredCategories: prefs.preferredCategories,
      });
      setPrefs(saved);
      setPrefsSavedBanner(true);
      setTimeout(() => setPrefsSavedBanner(false), 3000);
    } catch {
      // Non-fatal
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const togglePrefState = (stateVal: string) => {
    if (!prefs) return;
    const exists = prefs.preferredStates.includes(stateVal);
    setPrefs({
      ...prefs,
      preferredStates: exists
        ? prefs.preferredStates.filter((s) => s !== stateVal)
        : [...prefs.preferredStates, stateVal],
    });
  };

  const togglePrefCategory = (catSlug: string) => {
    if (!prefs) return;
    const exists = prefs.preferredCategories.includes(catSlug);
    setPrefs({
      ...prefs,
      preferredCategories: exists
        ? prefs.preferredCategories.filter((c) => c !== catSlug)
        : [...prefs.preferredCategories, catSlug],
    });
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-brand-border rounded-3xl p-8 text-center space-y-3 shadow-2xs">
          <Bell className="w-8 h-8 text-brand-blue mx-auto" />
          <h1 className="text-xl font-bold text-brand-navy">{t('notifications.signInRequiredTitle')}</h1>
          <p className="text-sm text-brand-slate">{t('notifications.signInRequiredDesc')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-brand-border pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-navy tracking-tight">
              {t('notifications.pageTitle')}
            </h1>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200">
                {unreadCount} {t('notifications.unreadLabel')}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-brand-slate">{t('notifications.pageSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-3.5 py-2 rounded-xl bg-white border border-brand-border hover:border-brand-blue text-xs font-bold text-brand-navy inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-brand-blue" />
              <span>{t('notifications.markAllReadBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPreferences((p) => !p)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              showPreferences
                ? 'bg-brand-navy text-white border-brand-navy'
                : 'bg-white text-brand-navy border-brand-border hover:border-brand-blue'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>{t('notifications.preferencesBtn')}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Preferences Panel */}
      {showPreferences && prefs && (
        <section className="bg-white border border-brand-border rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-brand-navy">{t('notifications.preferencesTitle')}</h2>
              <p className="text-xs text-brand-slate">{t('notifications.preferencesSubtitle')}</p>
            </div>
            {prefsSavedBanner && (
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>{t('notifications.prefSavedNotice')}</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {(
              [
                { key: 'enabled', label: t('notifications.prefEnabled') },
                { key: 'newSchemeAlerts', label: t('notifications.prefNewSchemes') },
                { key: 'schemeUpdateAlerts', label: t('notifications.prefSchemeUpdates') },
                { key: 'eligibilityAlerts', label: t('notifications.prefEligibility') },
                { key: 'benefitAlerts', label: t('notifications.prefBenefits') },
                { key: 'deadlineAlerts', label: t('notifications.prefDeadlines') },
                { key: 'documentAlerts', label: t('notifications.prefDocuments') },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key])}
                  onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
                  className="rounded border-brand-border text-brand-blue focus:ring-brand-blue"
                />
                <span className="font-semibold text-brand-navy">{item.label}</span>
              </label>
            ))}
          </div>

          {/* Preferred States & Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                {t('notifications.prefStatesLabel')}
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: 'All India', label: t('notifications.prefStateAllIndia') },
                  { value: 'Maharashtra', label: t('notifications.prefStateMaharashtra') },
                ].map((st) => {
                  const selected = prefs.preferredStates.includes(st.value);
                  return (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => togglePrefState(st.value)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-brand-blue text-white border-brand-blue'
                          : 'bg-white text-brand-navy border-brand-border hover:border-brand-blue'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                {t('notifications.prefCategoriesLabel')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PREFERENCE_CATEGORIES.map((cat) => {
                  const selected = prefs.preferredCategories.includes(cat.slug);
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => togglePrefCategory(cat.slug)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-brand-softblue text-brand-blue border-brand-blue'
                          : 'bg-slate-50 text-brand-slate border-slate-200 hover:border-brand-blue/40'
                      }`}
                    >
                      {t(cat.i18nKey as any)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <p className="text-[11px] text-brand-slate-light">
              {t('notifications.prefNoAutoPushNotice')}
            </p>
            <button
              type="button"
              disabled={isSavingPrefs}
              onClick={handleSavePreferences}
              className="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0"
            >
              {isSavingPrefs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('notifications.prefSaveBtn')}</span>
            </button>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-brand-border rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'all', label: t('notifications.filterAll') },
              { key: 'unread', label: t('notifications.filterUnread') },
              { key: 'read', label: t('notifications.filterRead') },
              { key: 'new_schemes', label: t('notifications.filterNewSchemes') },
              { key: 'scheme_updates', label: t('notifications.filterSchemeUpdates') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilterTab(tab.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                filterTab === tab.key
                  ? 'bg-brand-navy text-white'
                  : 'bg-slate-100 text-brand-slate hover:text-brand-navy'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as any);
            setPage(1);
          }}
          aria-label={t('notifications.allCategoriesOption')}
          className="px-3 py-2 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
        >
          <option value="ALL">{t('notifications.allCategoriesOption')}</option>
          {(Object.keys(CATEGORY_KEY_MAP) as NotificationCategoryType[]).map((catKey) => (
            <option key={catKey} value={catKey}>
              {t(CATEGORY_KEY_MAP[catKey] as any)}
            </option>
          ))}
        </select>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-rose-800 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={loadNotifications}
            className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            {t('notifications.retryBtn')}
          </button>
        </div>
      )}

      {/* Notification Cards */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-slate-100 animate-pulse border border-brand-border" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="bg-white border border-brand-border rounded-3xl p-10 text-center space-y-3 shadow-2xs">
          <Bell className="w-9 h-9 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-brand-navy">{t('notifications.emptyTitle')}</h2>
          <p className="text-xs sm:text-sm text-brand-slate max-w-md mx-auto leading-relaxed">
            {t('notifications.emptyDescription')}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3.5">
            {notifications.map((n) => {
              const Icon = CATEGORY_ICON_MAP[n.notificationType] || Landmark;
              return (
                <article
                  key={n.id}
                  className={`rounded-2xl border p-5 transition-all space-y-3 shadow-2xs ${
                    !n.isRead
                      ? 'bg-white border-brand-blue/40 ring-1 ring-brand-blue/10'
                      : 'bg-white/90 border-brand-border'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          !n.isRead
                            ? 'bg-brand-softblue text-brand-blue'
                            : 'bg-slate-100 text-brand-slate'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="px-2 py-0.5 rounded-md bg-brand-softblue text-brand-blue font-bold">
                            {t((CATEGORY_KEY_MAP[n.notificationType] || 'notifications.catSchemeUpdate') as any)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold ${
                              !n.isRead
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {!n.isRead ? t('notifications.unreadBadge') : t('notifications.readBadge')}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>
                              {n.verificationStatus === 'OUTDATED'
                                ? t('notifications.outdatedBadge')
                                : t('notifications.verifiedSourceBadge')}
                            </span>
                          </span>
                        </div>

                        <h2 className="text-sm sm:text-base font-bold text-brand-navy leading-snug">
                          {n.title}
                        </h2>
                        {n.schemeName && (
                          <div className="text-xs text-brand-slate-light font-semibold">
                            {t('notifications.relatedSchemeLabel')}: {n.schemeName}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-brand-slate-light shrink-0">
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-brand-slate leading-relaxed sm:pl-[52px]">
                    {n.message}
                  </p>

                  {/* Actions Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 sm:pl-[52px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleMarkRead(n);
                          navigate(n.actionUrl || '/schemes');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-blue text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        {t('notifications.viewSchemeBtn')}
                      </button>

                      {n.sourceUrl && (
                        <a
                          href={n.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-white border border-brand-border hover:border-brand-blue text-xs font-bold text-brand-navy inline-flex items-center gap-1 transition-colors"
                        >
                          <span>{t('notifications.viewOfficialSourceBtn')}</span>
                          <ExternalLink className="w-3 h-3 text-brand-blue" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-brand-blue hover:bg-brand-softblue transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('notifications.markReadBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(n)}
                        aria-label={t('notifications.deleteBtn')}
                        title={t('notifications.deleteBtn')}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 border-t border-brand-border">
              <span className="text-xs text-brand-slate font-medium">
                {t('notifications.paginationShowing')} {page} / {totalPages} ({total})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-brand-border bg-white text-xs font-bold text-brand-navy disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{t('notifications.prevBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-brand-border bg-white text-xs font-bold text-brand-navy disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{t('notifications.nextBtn')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
