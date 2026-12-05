/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileCheck,
  FileText,
  Globe,
  History,
  Landmark,
  Loader2,
  MapPin,
  Mic,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  SchemeChangeLogItem,
  SchemeItem,
  SchemeSourceRecordItem,
  schemeApi,
} from '../../services/api/schemes';
import { SchemeIllustration } from './SchemeIllustration';
import { PersonalizedAssessmentModal } from '../home/PersonalizedAssessmentModal';
import { ApplicationAssistanceModal } from '../guidance/ApplicationAssistanceModal';
import { VoiceAssistant } from '../voice/VoiceAssistant';
import { useLanguage } from '../../contexts/LanguageContext';
import { useRouter } from '../../contexts/RouterContext';
import { useAuth } from '../../contexts/AuthContext';

interface SchemeDetailPageProps {
  schemeId: string;
}

export const SchemeDetailPage: React.FC<SchemeDetailPageProps> = ({ schemeId }) => {
  const { t } = useLanguage();
  const { navigate } = useRouter();
  const { isAuthenticated, token } = useAuth();

  const [scheme, setScheme] = useState<SchemeItem | null>(null);
  const [sources, setSources] = useState<SchemeSourceRecordItem[]>([]);
  const [versions, setVersions] = useState<
    Array<{ id: string; versionNumber: number; changeSummary: string; changedFields: string[]; capturedAt: string }>
  >([]);
  const [changeLogs, setChangeLogs] = useState<SchemeChangeLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [isSaved, setIsSaved] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isEligibilityOpen, setIsEligibilityOpen] = useState(false);
  const [isAssistanceOpen, setIsAssistanceOpen] = useState(false);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setNotFound(false);

    Promise.all([
      schemeApi.getSchemeDetails(schemeId),
      schemeApi.getSchemeSources(schemeId),
    ])
      .then(([loadedScheme, sourceMeta]) => {
        if (!active) return;
        if (!loadedScheme) {
          setNotFound(true);
          setScheme(null);
          return;
        }
        setScheme(loadedScheme);
        setSources(sourceMeta.sources.length > 0 ? sourceMeta.sources : loadedScheme.sources || []);
        setVersions(sourceMeta.versions || []);
        setChangeLogs(sourceMeta.changeLogs || []);
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [schemeId]);

  useEffect(() => {
    if (!isAuthenticated || !token || !scheme) {
      setIsSaved(false);
      return;
    }
    schemeApi
      .getSavedSchemes(token)
      .then((res) => setIsSaved(res.savedIds.includes(scheme.id)))
      .catch(() => {});
  }, [isAuthenticated, token, scheme]);

  const handleToggleSave = async () => {
    if (!scheme) return;
    if (!isAuthenticated || !token) {
      navigate('/app/verify');
      return;
    }
    try {
      if (isSaved) {
        await schemeApi.unsaveScheme(scheme.id, token);
        setIsSaved(false);
      } else {
        await schemeApi.saveScheme(scheme.id, token);
        setIsSaved(true);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard blocked fallback
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 flex flex-col items-center justify-center gap-3 text-brand-slate">
        <Loader2 className="w-8 h-8 animate-spin text-brand-blue" />
        <span className="text-sm font-medium">{t('common.loading')}</span>
      </div>
    );
  }

  if (notFound || !scheme) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white border border-brand-border rounded-3xl p-8 sm:p-10 text-center space-y-4 shadow-2xs">
          <Landmark className="w-10 h-10 text-slate-300 mx-auto" />
          <h1 className="text-xl font-bold text-brand-navy">{t('schemesPortal.schemeNotFoundTitle')}</h1>
          <p className="text-sm text-brand-slate">{t('schemesPortal.schemeNotFoundDesc')}</p>
          <button
            type="button"
            onClick={() => navigate('/schemes')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('schemesPortal.backToSchemes')}</span>
          </button>
        </div>
      </div>
    );
  }

  const isVerified = !scheme.verificationStatus || scheme.verificationStatus === 'VERIFIED';
  const govLabel =
    scheme.jurisdiction === 'CENTRAL'
      ? t('schemesPortal.centralLabel')
      : scheme.jurisdiction === 'STATE'
      ? t('schemesPortal.stateLabel')
      : t('schemesPortal.jointLabel');
  const applicability = scheme.state ? scheme.state : t('schemesPortal.allIndia');
  const mandatoryList =
    scheme.mandatoryCriteria && scheme.mandatoryCriteria.length > 0
      ? scheme.mandatoryCriteria
      : scheme.eligibilityConditions;
  const optionalList = scheme.optionalCriteria || [];

  const officialLinks =
    scheme.officialLinks && scheme.officialLinks.length > 0
      ? scheme.officialLinks
      : [
          {
            label: scheme.schemeName,
            url: scheme.officialUrl,
            kind: 'PORTAL' as const,
            issuingAuthority: scheme.administeringMinistry,
          },
          ...scheme.sourceCitations.map((c) => ({
            label: c.title,
            url: c.url,
            kind: 'GUIDELINES' as const,
            issuingAuthority: c.issuingAuthority,
          })),
        ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Top Back & Bookmark/Share Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/schemes')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-brand-border hover:border-brand-blue text-xs sm:text-sm font-bold text-brand-navy transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-brand-blue" />
          <span>{t('schemesPortal.backToSchemes')}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSave}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
              isSaved
                ? 'bg-brand-blue text-white border-brand-blue'
                : 'bg-white text-brand-navy border-brand-border hover:border-brand-blue'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            <span>{isSaved ? t('schemesPortal.savedScheme') : t('schemesPortal.saveScheme')}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-brand-border hover:border-brand-blue text-xs font-bold text-brand-navy transition-colors cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4" />}
            <span>{copiedLink ? t('schemesPortal.linkCopied') : t('schemesPortal.shareScheme')}</span>
          </button>
        </div>
      </div>

      {/* Main Scheme Poster Header Card */}
      <section className="bg-white border border-brand-border rounded-3xl overflow-hidden shadow-2xs">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-brand-border bg-slate-50/40 flex flex-col justify-between">
            <SchemeIllustration
              categoryKey={scheme.illustrationKey || scheme.portalCategorySlug}
              className="w-full h-48 lg:h-full min-h-[200px]"
            />
          </div>

          <div className="lg:col-span-8 p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-brand-softblue text-brand-blue font-bold border border-brand-softblue-border">
                {govLabel}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-brand-navy font-semibold border border-slate-200 inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-brand-blue" />
                <span>{applicability}</span>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-brand-slate font-semibold">
                {scheme.portalCategoryName || scheme.category}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border ${
                  isVerified
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isVerified ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                <span>
                  {isVerified ? t('schemesPortal.statusVerified') : t('schemesPortal.statusUnderReview')}
                </span>
              </span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-navy leading-tight">
                {scheme.schemeName}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-brand-slate flex items-center gap-2 font-medium">
                <Building2 className="w-4 h-4 text-brand-blue shrink-0" />
                <span>
                  {scheme.administeringMinistry}
                  {scheme.department ? ` • ${scheme.department}` : ''}
                </span>
              </p>
            </div>

            <p className="text-sm sm:text-base text-brand-slate leading-relaxed">
              {scheme.description}
            </p>

            {/* Verification warning if not verified */}
            {!isVerified && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>{t('schemesPortal.underReviewWarning')}</span>
              </div>
            )}

            {/* Integrated Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setIsEligibilityOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>{t('schemesPortal.checkEligibilityBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAssistanceOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>{t('schemesPortal.howToApplyBtn')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsVoiceOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-2xs transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>{t('schemesPortal.askVoiceBtn')}</span>
              </button>

              <a
                href={scheme.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white border border-brand-border hover:border-brand-blue text-brand-navy text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2"
              >
                <span>{t('schemesPortal.openOfficialPortal')}</span>
                <ExternalLink className="w-4 h-4 text-brand-blue" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8 Columns: Benefits, Eligibility, Documents, Application Process */}
        <div className="lg:col-span-8 space-y-6">
          {/* Benefits Card */}
          <div className="bg-white border border-brand-border rounded-2xl p-6 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 text-base font-bold text-brand-navy">
              <Sparkles className="w-5 h-5 text-brand-blue" />
              <h2>{t('schemesPortal.overviewTab')}</h2>
            </div>
            <div className="p-4 rounded-xl bg-brand-softblue/40 border border-brand-softblue-border text-sm text-brand-navy leading-relaxed font-medium">
              {scheme.benefits}
            </div>
          </div>

          {/* Mandatory & Optional Eligibility Card */}
          <div className="bg-white border border-brand-border rounded-2xl p-6 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 text-base font-bold text-brand-navy">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2>{t('schemesPortal.eligibilityTab')}</h2>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                {t('schemesPortal.mandatoryCriteria')}
              </h3>
              {mandatoryList.map((cond, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="text-xs sm:text-sm text-brand-navy leading-relaxed">{cond}</span>
                </div>
              ))}
            </div>

            {optionalList.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                  {t('schemesPortal.optionalCriteria')}
                </h3>
                {optionalList.map((cond, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/40 flex items-start gap-2.5"
                  >
                    <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <span className="text-xs sm:text-sm text-brand-navy leading-relaxed">{cond}</span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-brand-slate-light pt-1">
              {t('schemesPortal.officialChecklistNote')}
            </p>
          </div>

          {/* Required Documents Card */}
          <div className="bg-white border border-brand-border rounded-2xl p-6 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 text-base font-bold text-brand-navy">
              <FileCheck className="w-5 h-5 text-brand-blue" />
              <h2>{t('schemesPortal.documentsTab')}</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {scheme.requiredDocuments.map((doc, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-2.5"
                >
                  <FileText className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" />
                  <span className="text-xs sm:text-sm text-brand-navy font-medium">{doc}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Application Process (Online / Offline / CSC) */}
          <div className="bg-white border border-brand-border rounded-2xl p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-bold text-brand-navy">
                <Compass className="w-5 h-5 text-indigo-600" />
                <h2>{t('schemesPortal.applyTab')}</h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-200">
                {scheme.applicationProcedure.mode}
              </span>
            </div>

            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-slate">
              {t('schemesPortal.onlineProcess')}
            </h3>
            <ol className="space-y-3">
              {scheme.applicationProcedure.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-white"
                >
                  <span className="w-6 h-6 rounded-full bg-brand-navy text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-xs sm:text-sm text-brand-navy leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <h4 className="text-xs font-bold text-brand-navy">{t('schemesPortal.offlineProcess')}</h4>
              <p className="text-xs text-brand-slate leading-relaxed">{t('schemesPortal.cscNote')}</p>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Important Dates, Official Links, Source Verification Evidence, Version History */}
        <div className="lg:col-span-4 space-y-6">
          {/* Important Dates (Honest Only — Never Fabricated) */}
          <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
              <CalendarClock className="w-4 h-4 text-brand-blue" />
              <h2>{t('schemesPortal.importantDates')}</h2>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-brand-slate">{t('schemesPortal.launchDateLabel')}</span>
                <span className="font-bold text-brand-navy">
                  {scheme.launchDate
                    ? new Date(scheme.launchDate).toLocaleDateString()
                    : t('schemesPortal.notSpecifiedOfficial')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-brand-slate">{t('schemesPortal.applicationStart')}</span>
                <span className="font-bold text-brand-navy">
                  {scheme.applicationStartDate
                    ? new Date(scheme.applicationStartDate).toLocaleDateString()
                    : t('schemesPortal.notSpecifiedOfficial')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-brand-slate">{t('schemesPortal.deadlineLabel')}</span>
                <span className="font-bold text-brand-navy">
                  {scheme.applicationDeadline
                    ? new Date(scheme.applicationDeadline).toLocaleDateString()
                    : t('schemesPortal.notSpecifiedOfficial')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-brand-slate">{t('schemesPortal.lastVerifiedLabel')}</span>
                <span className="font-bold text-emerald-700">
                  {new Date(scheme.lastVerifiedDate).toLocaleDateString()}
                </span>
              </div>
            </div>
          </div>

          {/* Official Portal / GR Links */}
          <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
              <Globe className="w-4 h-4 text-brand-blue" />
              <h2>{t('schemesPortal.officialLinksTitle')}</h2>
            </div>
            <div className="space-y-2">
              {officialLinks.map((lnk, idx) => (
                <a
                  key={idx}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl border border-slate-200 hover:border-brand-blue bg-slate-50/70 flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-brand-navy truncate">{lnk.label}</div>
                    <div className="text-[11px] text-brand-slate-light truncate">{lnk.issuingAuthority}</div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-brand-blue shrink-0" />
                </a>
              ))}
            </div>
          </div>

          {/* Source & Verification Evidence Panel */}
          <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h2>{t('schemesPortal.sourceEvidenceTitle')}</h2>
            </div>

            <div className="space-y-3">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-brand-blue hover:underline leading-snug inline-flex items-center gap-1"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-brand-navy shrink-0">
                      {src.sourceType}
                    </span>
                  </div>

                  <div className="text-[11px] text-brand-slate space-y-0.5">
                    <div>
                      <span className="font-semibold">{t('schemesPortal.publishedBy')}: </span>
                      <span>{src.publishingDepartment}</span>
                    </div>
                    <div>
                      <span className="font-semibold">{t('schemesPortal.publicationDate')}: </span>
                      <span>
                        {src.publicationDate
                          ? new Date(src.publicationDate).toLocaleDateString()
                          : t('schemesPortal.notSpecifiedOfficial')}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold">{t('schemesPortal.retrievedAt')}: </span>
                      <span>{new Date(src.retrievedAt).toLocaleDateString()}</span>
                    </div>
                    {src.lastVerifiedAt && (
                      <div>
                        <span className="font-semibold">{t('schemesPortal.verifiedAt')}: </span>
                        <span>{new Date(src.lastVerifiedAt).toLocaleDateString()}</span>
                      </div>
                    )}
                  </div>

                  {src.supportingExcerpt && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-brand-slate leading-relaxed">
                      <span className="font-bold text-brand-navy block mb-0.5">
                        {t('schemesPortal.supportingExcerpt')}:
                      </span>
                      <span>{src.supportingExcerpt}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Recorded Version & Change Logs */}
          {(versions.length > 0 || changeLogs.length > 0) && (
            <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3 shadow-2xs">
              <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
                <History className="w-4 h-4 text-brand-blue" />
                <h2>{t('schemesPortal.versionHistoryTitle')}</h2>
              </div>
              <div className="space-y-2 text-xs">
                {versions.map((ver) => (
                  <div key={ver.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="font-bold text-brand-navy">v{ver.versionNumber}</div>
                    <div className="text-brand-slate mt-0.5">{ver.changeSummary}</div>
                    <div className="text-[11px] text-brand-slate-light mt-1">
                      {new Date(ver.capturedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Integrated Modals & Locked Voice Assistant */}
      {isEligibilityOpen && (
        <PersonalizedAssessmentModal
          scheme={scheme}
          isOpen={isEligibilityOpen}
          onClose={() => setIsEligibilityOpen(false)}
          onSelectAlternativeScheme={(altId) => {
            setIsEligibilityOpen(false);
            navigate(`/schemes/${altId}`);
          }}
        />
      )}

      {isAssistanceOpen && (
        <ApplicationAssistanceModal
          schemeId={scheme.id}
          schemeName={scheme.schemeName}
          isOpen={isAssistanceOpen}
          onClose={() => setIsAssistanceOpen(false)}
        />
      )}

      {isVoiceOpen && (
        <VoiceAssistant
          isOpen={isVoiceOpen}
          onClose={() => setIsVoiceOpen(false)}
          initialSchemeContext={{
            schemeId: scheme.id,
            schemeName: scheme.schemeName,
          }}
        />
      )}
    </div>
  );
};
