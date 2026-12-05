/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Search,
  Landmark,
  GraduationCap,
  Sprout,
  HeartPulse,
  Sparkles,
  Briefcase,
  Home,
  Store,
  Wallet,
  HandHeart,
  Users,
  CheckCircle2,
  SlidersHorizontal,
  RotateCcw,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldCheck,
  AlertCircle,
  Loader2,
  ArrowRight,
  Settings2,
} from 'lucide-react';
import {
  PortalCategoryItem,
  PortalDirectoryStats,
  SchemeItem,
  schemeApi,
} from '../../services/api/schemes';
import { SchemePosterCard } from './SchemePosterCard';
import { SchemeIllustration } from './SchemeIllustration';
import { useLanguage } from '../../contexts/LanguageContext';
import { useRouter } from '../../contexts/RouterContext';
import { useAuth } from '../../contexts/AuthContext';

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  'education-scholarships': GraduationCap,
  'agriculture-farmers': Sprout,
  'health-healthcare': HeartPulse,
  'women-empowerment': Sparkles,
  'employment-skill-development': Briefcase,
  'housing-rural-development': Home,
  'business-entrepreneurship': Store,
  'financial-assistance': Wallet,
  'social-welfare': HandHeart,
  'pension-senior-citizens': Users,
};

const CATEGORY_I18N_KEY_MAP: Record<string, string> = {
  'education-scholarships': 'schemesPortal.catEducation',
  'agriculture-farmers': 'schemesPortal.catAgriculture',
  'health-healthcare': 'schemesPortal.catHealth',
  'women-empowerment': 'schemesPortal.catWomen',
  'employment-skill-development': 'schemesPortal.catEmployment',
  'housing-rural-development': 'schemesPortal.catHousing',
  'business-entrepreneurship': 'schemesPortal.catBusiness',
  'financial-assistance': 'schemesPortal.catFinancial',
  'social-welfare': 'schemesPortal.catSocial',
  'pension-senior-citizens': 'schemesPortal.catPension',
};

export const SchemesPortalPage: React.FC = () => {
  const { t } = useLanguage();
  const { navigate } = useRouter();
  const { isAuthenticated, token, profile } = useAuth();

  // Categories, Featured & Latest states
  const [categories, setCategories] = useState<PortalCategoryItem[]>([]);
  const [featuredSchemes, setFeaturedSchemes] = useState<SchemeItem[]>([]);
  const [latestSchemes, setLatestSchemes] = useState<SchemeItem[]>([]);
  const [latestSort, setLatestSort] = useState<'latest' | 'updated' | 'alphabetical'>('latest');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  // Directory Search & Filter states
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [governmentFilter, setGovernmentFilter] = useState<'ALL' | 'CENTRAL' | 'STATE'>('ALL');
  const [stateFilter, setStateFilter] = useState<'ALL' | 'Maharashtra' | 'OTHER'>('ALL');
  const [beneficiaryFilter, setBeneficiaryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [recentlyUpdatedOnly, setRecentlyUpdatedOnly] = useState(false);
  const [directoryTab, setDirectoryTab] = useState<'all' | 'saved'>('all');
  const [page, setPage] = useState(1);

  // Directory Results
  const [directorySchemes, setDirectorySchemes] = useState<SchemeItem[]>([]);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<PortalDirectoryStats | null>(null);

  // Saved Schemes (for logged in users)
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedSchemes, setSavedSchemes] = useState<SchemeItem[]>([]);

  // Loading & Error flags
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isDirectoryLoading, setIsDirectoryLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchPortalOverview = useCallback(async () => {
    setIsInitialLoading(true);
    setErrorMessage(null);
    try {
      const [cats, feat, lat] = await Promise.all([
        schemeApi.getCategories(),
        schemeApi.getFeaturedSchemes(6),
        schemeApi.getLatestSchemes(latestSort, 6),
      ]);
      setCategories(cats);
      setFeaturedSchemes(feat.schemes);
      setLatestSchemes(lat.schemes);
      setLastCheckedAt(lat.lastCheckedAt || feat.lastCheckedAt || null);
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to load scheme discovery portal data.');
    } finally {
      setIsInitialLoading(false);
    }
  }, [latestSort]);

  const fetchDirectory = useCallback(async () => {
    setIsDirectoryLoading(true);
    try {
      const result = await schemeApi.listDirectory({
        q: appliedQuery,
        government: governmentFilter,
        state: stateFilter,
        category: selectedCategory,
        beneficiaryType: beneficiaryFilter,
        status: statusFilter,
        recentlyUpdated: recentlyUpdatedOnly,
        sortBy: appliedQuery ? 'relevance' : 'updated',
        page,
        limit: 9,
      });
      setDirectorySchemes(result.schemes);
      setDirectoryTotal(result.total);
      setTotalPages(result.totalPages);
      setStats(result.stats);
      if (result.lastCheckedAt) {
        setLastCheckedAt(result.lastCheckedAt);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Directory search failed.');
    } finally {
      setIsDirectoryLoading(false);
    }
  }, [
    appliedQuery,
    governmentFilter,
    stateFilter,
    selectedCategory,
    beneficiaryFilter,
    statusFilter,
    recentlyUpdatedOnly,
    page,
  ]);

  useEffect(() => {
    fetchPortalOverview();
  }, [fetchPortalOverview]);

  useEffect(() => {
    fetchDirectory();
  }, [fetchDirectory]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setSavedIds([]);
      setSavedSchemes([]);
      return;
    }
    schemeApi
      .getSavedSchemes(token)
      .then((res) => {
        setSavedIds(res.savedIds);
        setSavedSchemes(res.schemes);
      })
      .catch(() => {
        // Non-fatal saved sync warning
      });
  }, [isAuthenticated, token]);

  const handleToggleSave = async (schemeId: string) => {
    if (!isAuthenticated || !token) {
      navigate('/app/verify');
      return;
    }
    const alreadySaved = savedIds.includes(schemeId);
    try {
      const nextIds = alreadySaved
        ? await schemeApi.unsaveScheme(schemeId, token)
        : await schemeApi.saveScheme(schemeId, token);
      setSavedIds(nextIds);
      const refreshed = await schemeApi.getSavedSchemes(token);
      setSavedSchemes(refreshed.schemes);
    } catch {
      // Safe revert on failure
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDirectoryTab('all');
    setPage(1);
    setAppliedQuery(searchInput.trim());
    document.getElementById('schemes-directory')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCategorySelect = (slug: string) => {
    setDirectoryTab('all');
    setSelectedCategory(slug);
    setPage(1);
    document.getElementById('schemes-directory')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setAppliedQuery('');
    setSelectedCategory('ALL');
    setGovernmentFilter('ALL');
    setStateFilter('ALL');
    setBeneficiaryFilter('ALL');
    setStatusFilter('ALL');
    setRecentlyUpdatedOnly(false);
    setDirectoryTab('all');
    setPage(1);
  };

  const spotlightScheme = useMemo(() => {
    return featuredSchemes[0] || directorySchemes[0] || null;
  }, [featuredSchemes, directorySchemes]);

  const activeDirectoryList = directoryTab === 'saved' ? savedSchemes : directorySchemes;

  const isAdmin = profile?.role === 'admin';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-10">
      {/* Page Title & Admin/Freshness Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-brand-border pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-blue">
            <Landmark className="w-4 h-4" />
            <span>{t('schemesPortal.heroBadge')}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-navy tracking-tight">
            {t('schemesPortal.title')}
          </h1>
          <p className="text-sm text-brand-slate max-w-3xl leading-relaxed">
            {t('schemesPortal.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {lastCheckedAt && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-brand-border text-xs text-brand-slate">
              <Clock className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {t('schemesPortal.lastChecked')}: {new Date(lastCheckedAt).toLocaleString()}
              </span>
            </div>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/schemes/admin')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-navy hover:bg-brand-blue text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Settings2 className="w-4 h-4" />
              <span>{t('schemesPortal.adminConsoleBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* A. HERO SECTION */}
      <section className="bg-white border border-brand-border rounded-3xl p-6 sm:p-8 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-brand-navy leading-tight tracking-tight">
            {t('schemesPortal.heroHeading')}
          </h2>
          <p className="text-sm sm:text-base text-brand-slate leading-relaxed">
            {t('schemesPortal.heroDescription')}
          </p>

          {/* Hero Search Bar */}
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-brand-slate-light absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('schemesPortal.searchPlaceholder')}
                aria-label={t('schemesPortal.searchPlaceholder')}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-brand-border bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-brand-blue/25 focus:border-brand-blue text-sm text-brand-navy outline-none transition-all"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-3 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>{t('schemesPortal.searchButton')}</span>
            </button>
          </form>

          {/* Database-backed Live Statistics Strip */}
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xl font-extrabold text-brand-navy">{stats.totalSchemes}</div>
                <div className="text-[11px] font-semibold text-brand-slate-light">
                  {t('schemesPortal.statTotal')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                <div className="text-xl font-extrabold text-emerald-700">{stats.verifiedCount}</div>
                <div className="text-[11px] font-semibold text-emerald-800">
                  {t('schemesPortal.statVerified')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                <div className="text-xl font-extrabold text-indigo-700">{stats.centralCount}</div>
                <div className="text-[11px] font-semibold text-indigo-800">
                  {t('schemesPortal.statCentral')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
                <div className="text-xl font-extrabold text-amber-800">{stats.maharashtraCount}</div>
                <div className="text-[11px] font-semibold text-amber-900">
                  {t('schemesPortal.statMaharashtra')}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Hero Featured Scheme Visual Card */}
        <div className="lg:col-span-5">
          {spotlightScheme ? (
            <div className="border border-brand-border rounded-2xl overflow-hidden bg-slate-50/60 shadow-2xs">
              <SchemeIllustration
                categoryKey={spotlightScheme.illustrationKey || spotlightScheme.portalCategorySlug}
                className="w-full h-36"
              />
              <div className="p-5 space-y-3 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
                    {t('schemesPortal.featuredSpotlight')}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{t('schemesPortal.statusVerified')}</span>
                  </span>
                </div>
                <h3 className="text-lg font-bold text-brand-navy leading-snug">
                  {spotlightScheme.schemeName}
                </h3>
                <p className="text-xs text-brand-slate leading-relaxed line-clamp-2">
                  {spotlightScheme.benefits}
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/schemes/${spotlightScheme.id}`)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue hover:underline cursor-pointer"
                >
                  <span>{t('schemesPortal.exploreButton')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="h-64 rounded-2xl bg-slate-100 animate-pulse border border-brand-border" />
          )}
        </div>
      </section>

      {/* B. CATEGORY NAVIGATION (10 Categories) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-brand-navy">{t('schemesPortal.categoriesTitle')}</h2>
            <p className="text-xs sm:text-sm text-brand-slate">{t('schemesPortal.categoriesSubtitle')}</p>
          </div>
          {selectedCategory !== 'ALL' && (
            <button
              type="button"
              onClick={() => handleCategorySelect('ALL')}
              className="text-xs font-bold text-brand-blue hover:underline self-start sm:self-auto cursor-pointer"
            >
              {t('schemesPortal.allCategories')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {categories.map((cat) => {
            const Icon = CATEGORY_ICON_MAP[cat.slug] || Landmark;
            const labelKey = CATEGORY_I18N_KEY_MAP[cat.slug];
            const translatedName = labelKey ? t(labelKey as any) : cat.name;
            const isSelected = selectedCategory === cat.slug;

            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => handleCategorySelect(isSelected ? 'ALL' : cat.slug)}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                  isSelected
                    ? 'bg-brand-softblue border-brand-blue shadow-xs'
                    : 'bg-white border-brand-border hover:border-brand-blue/40 hover:shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      isSelected ? 'bg-brand-blue text-white' : 'bg-slate-100 text-brand-blue'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-brand-slate">
                    {cat.schemeCount}
                  </span>
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-brand-navy leading-snug">
                    {translatedName}
                  </div>
                  <div className="text-[11px] text-brand-slate-light mt-0.5">
                    {cat.schemeCount} {t('schemesPortal.schemeCountUnit')}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* C. FEATURED SCHEMES */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-brand-navy">{t('schemesPortal.featuredTitle')}</h2>
          <p className="text-xs sm:text-sm text-brand-slate">{t('schemesPortal.featuredSubtitle')}</p>
        </div>

        {isInitialLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 rounded-2xl bg-slate-100 animate-pulse border border-brand-border" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredSchemes.map((s) => (
              <SchemePosterCard
                key={s.id}
                scheme={s}
                variant="poster"
                isSaved={savedIds.includes(s.id)}
                onToggleSave={handleToggleSave}
                onExplore={(id) => navigate(`/schemes/${id}`)}
              />
            ))}
          </div>
        )}
      </section>

      {/* D. LATEST GOVERNMENT SCHEMES */}
      <section className="space-y-4 bg-white border border-brand-border rounded-3xl p-5 sm:p-7 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-brand-navy">{t('schemesPortal.latestTitle')}</h2>
            <p className="text-xs sm:text-sm text-brand-slate">{t('schemesPortal.latestSubtitle')}</p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 self-start sm:self-auto">
            {(['latest', 'updated', 'alphabetical'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setLatestSort(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  latestSort === mode
                    ? 'bg-white text-brand-navy shadow-2xs'
                    : 'text-brand-slate hover:text-brand-navy'
                }`}
              >
                {mode === 'latest'
                  ? t('schemesPortal.sortLatest')
                  : mode === 'updated'
                  ? t('schemesPortal.sortUpdated')
                  : t('schemesPortal.sortAlphabetical')}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {latestSchemes.map((s) => (
            <SchemePosterCard
              key={s.id}
              scheme={s}
              variant="latest"
              isSaved={savedIds.includes(s.id)}
              onToggleSave={handleToggleSave}
              onExplore={(id) => navigate(`/schemes/${id}`)}
            />
          ))}
        </div>
      </section>

      {/* E. COMPLETE SCHEMES DIRECTORY */}
      <section id="schemes-directory" className="space-y-5 scroll-mt-20">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-brand-navy">{t('schemesPortal.directoryTitle')}</h2>
            <p className="text-xs sm:text-sm text-brand-slate">{t('schemesPortal.directorySubtitle')}</p>
          </div>

          {/* All Schemes vs Saved Schemes Switcher */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-brand-border self-start md:self-auto">
            <button
              type="button"
              onClick={() => setDirectoryTab('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                directoryTab === 'all'
                  ? 'bg-white text-brand-navy shadow-2xs'
                  : 'text-brand-slate hover:text-brand-navy'
              }`}
            >
              {t('schemesPortal.viewAllTab')} ({directoryTotal})
            </button>
            <button
              type="button"
              onClick={() => setDirectoryTab('saved')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                directoryTab === 'saved'
                  ? 'bg-white text-brand-navy shadow-2xs'
                  : 'text-brand-slate hover:text-brand-navy'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>
                {t('schemesPortal.viewSavedTab')} ({savedIds.length})
              </span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        {directoryTab === 'all' && (
          <div className="bg-white border border-brand-border rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-slate">
                <SlidersHorizontal className="w-3.5 h-3.5 text-brand-blue" />
                <span>{t('schemesPortal.filterCategory')}</span>
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-bold text-brand-blue hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('schemesPortal.resetFilters')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Government Filter */}
              <select
                value={governmentFilter}
                onChange={(e) => {
                  setGovernmentFilter(e.target.value as any);
                  setPage(1);
                }}
                aria-label={t('schemesPortal.filterGovernment')}
                className="px-3 py-2.5 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
              >
                <option value="ALL">{t('schemesPortal.filterAllGov')}</option>
                <option value="CENTRAL">{t('schemesPortal.filterCentral')}</option>
                <option value="STATE">{t('schemesPortal.filterState')}</option>
              </select>

              {/* State Filter */}
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value as any);
                  setPage(1);
                }}
                aria-label={t('schemesPortal.filterStateLabel')}
                className="px-3 py-2.5 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
              >
                <option value="ALL">{t('schemesPortal.filterAllStates')}</option>
                <option value="Maharashtra">{t('schemesPortal.filterMaharashtra')}</option>
                <option value="OTHER">{t('schemesPortal.filterOtherStates')}</option>
              </select>

              {/* Category Filter */}
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setPage(1);
                }}
                aria-label={t('schemesPortal.filterCategory')}
                className="px-3 py-2.5 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
              >
                <option value="ALL">{t('schemesPortal.allCategories')}</option>
                {categories.map((cat) => {
                  const key = CATEGORY_I18N_KEY_MAP[cat.slug];
                  return (
                    <option key={cat.slug} value={cat.slug}>
                      {key ? t(key as any) : cat.name}
                    </option>
                  );
                })}
              </select>

              {/* Beneficiary Type Filter */}
              <select
                value={beneficiaryFilter}
                onChange={(e) => {
                  setBeneficiaryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label={t('schemesPortal.filterBeneficiary')}
                className="px-3 py-2.5 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
              >
                <option value="ALL">{t('schemesPortal.filterAllBeneficiaries')}</option>
                <option value="Students">{t('schemesPortal.benStudents')}</option>
                <option value="Farmers">{t('schemesPortal.benFarmers')}</option>
                <option value="Women">{t('schemesPortal.benWomen')}</option>
                <option value="Artisans">{t('schemesPortal.benArtisans')}</option>
                <option value="Entrepreneurs">{t('schemesPortal.benEntrepreneurs')}</option>
                <option value="Senior Citizens">{t('schemesPortal.benSeniorCitizens')}</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label={t('schemesPortal.filterStatus')}
                className="px-3 py-2.5 rounded-xl border border-brand-border bg-slate-50 text-xs font-medium text-brand-navy focus:border-brand-blue outline-none"
              >
                <option value="ALL">{t('schemesPortal.filterAllStatuses')}</option>
                <option value="ACTIVE">{t('schemesPortal.schemeActive')}</option>
                <option value="UPCOMING">{t('schemesPortal.schemeUpcoming')}</option>
                <option value="CLOSED">{t('schemesPortal.schemeClosed')}</option>
                <option value="DISCONTINUED">{t('schemesPortal.schemeDiscontinued')}</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-brand-navy cursor-pointer select-none">
              <input
                type="checkbox"
                checked={recentlyUpdatedOnly}
                onChange={(e) => {
                  setRecentlyUpdatedOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-brand-border text-brand-blue focus:ring-brand-blue"
              />
              <span>{t('schemesPortal.filterRecentlyUpdated')}</span>
            </label>
          </div>
        )}

        {/* Guest notice for Saved Tab */}
        {directoryTab === 'saved' && !isAuthenticated && (
          <div className="p-6 rounded-2xl bg-brand-softblue/40 border border-brand-softblue-border text-center space-y-2">
            <ShieldCheck className="w-6 h-6 text-brand-blue mx-auto" />
            <p className="text-sm font-medium text-brand-navy">{t('schemesPortal.signInToSaveNotice')}</p>
          </div>
        )}

        {/* Error banner */}
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                fetchPortalOverview();
                fetchDirectory();
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 cursor-pointer"
            >
              {t('schemesPortal.retryBtn')}
            </button>
          </div>
        )}

        {/* Directory Results Grid */}
        {isDirectoryLoading ? (
          <div className="flex items-center justify-center py-12 text-brand-slate gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-brand-blue" />
            <span>{t('common.loading')}</span>
          </div>
        ) : activeDirectoryList.length === 0 ? (
          <div className="bg-white border border-brand-border rounded-2xl p-10 text-center space-y-3">
            <Landmark className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-brand-navy">{t('schemesPortal.noSchemesTitle')}</h3>
            <p className="text-xs sm:text-sm text-brand-slate max-w-md mx-auto">
              {t('schemesPortal.noSchemesDesc')}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 rounded-xl bg-brand-blue text-white text-xs font-bold hover:bg-brand-blue-hover cursor-pointer"
            >
              {t('schemesPortal.resetFilters')}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {activeDirectoryList.map((s) => (
                <SchemePosterCard
                  key={s.id}
                  scheme={s}
                  variant="poster"
                  isSaved={savedIds.includes(s.id)}
                  onToggleSave={handleToggleSave}
                  onExplore={(id) => navigate(`/schemes/${id}`)}
                />
              ))}
            </div>

            {/* Pagination Footer */}
            {directoryTab === 'all' && totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 border-t border-brand-border">
                <span className="text-xs text-brand-slate font-medium">
                  {t('schemesPortal.showingRange')}: {page} / {totalPages} ({directoryTotal})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-brand-border bg-white text-xs font-bold text-brand-navy disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{t('schemesPortal.previousPage')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-brand-border bg-white text-xs font-bold text-brand-navy disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                  >
                    <span>{t('schemesPortal.nextPage')}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
