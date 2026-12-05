/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { SchemeItem } from '../../services/api/schemes';
import { SchemeIllustration } from './SchemeIllustration';
import { useLanguage } from '../../contexts/LanguageContext';

interface SchemePosterCardProps {
  scheme: SchemeItem;
  onExplore: (schemeId: string) => void;
  isSaved?: boolean;
  onToggleSave?: (schemeId: string) => void;
  variant?: 'poster' | 'latest';
}

export const SchemePosterCard: React.FC<SchemePosterCardProps> = ({
  scheme,
  onExplore,
  isSaved = false,
  onToggleSave,
  variant = 'poster',
}) => {
  const { t } = useLanguage();

  const governmentLabel =
    scheme.jurisdiction === 'CENTRAL'
      ? t('schemesPortal.centralLabel')
      : scheme.jurisdiction === 'STATE'
      ? t('schemesPortal.stateLabel')
      : t('schemesPortal.jointLabel');

  const applicability = scheme.state ? scheme.state : t('schemesPortal.allIndia');

  const verificationLabel =
    scheme.verificationStatus === 'UNDER_REVIEW'
      ? t('schemesPortal.statusUnderReview')
      : scheme.verificationStatus === 'DISCOVERED'
      ? t('schemesPortal.statusDiscovered')
      : scheme.verificationStatus === 'OUTDATED'
      ? t('schemesPortal.statusOutdated')
      : t('schemesPortal.statusVerified');

  const isVerified = !scheme.verificationStatus || scheme.verificationStatus === 'VERIFIED';

  const formattedVerifiedDate = scheme.lastVerifiedDate
    ? new Date(scheme.lastVerifiedDate).toLocaleDateString()
    : t('schemesPortal.notSpecifiedOfficial');

  const formattedLaunchDate = scheme.launchDate
    ? new Date(scheme.launchDate).toLocaleDateString()
    : t('schemesPortal.notSpecifiedOfficial');

  return (
    <article className="bg-white border border-brand-border rounded-2xl shadow-2xs hover:shadow-md hover:border-brand-blue/30 transition-all flex flex-col overflow-hidden h-full group">
      {variant === 'poster' && (
        <div className="relative">
          <SchemeIllustration categoryKey={scheme.illustrationKey || scheme.portalCategorySlug} />

          {/* Top Left Jurisdiction Pill */}
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shadow-2xs bg-white/95 ${
                scheme.jurisdiction === 'CENTRAL'
                  ? 'text-indigo-700 border-indigo-200'
                  : scheme.jurisdiction === 'STATE'
                  ? 'text-amber-800 border-amber-200'
                  : 'text-teal-800 border-teal-200'
              }`}
            >
              {governmentLabel}
            </span>
          </div>

          {/* Top Right Save Action */}
          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(scheme.id);
              }}
              aria-label={isSaved ? t('schemesPortal.savedScheme') : t('schemesPortal.saveScheme')}
              className={`absolute top-3 right-3 p-2 rounded-full border shadow-2xs transition-colors cursor-pointer ${
                isSaved
                  ? 'bg-brand-blue text-white border-brand-blue'
                  : 'bg-white/95 text-brand-slate hover:text-brand-blue border-slate-200'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>
          )}
        </div>
      )}

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          {/* Category + Verification Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="px-2.5 py-0.5 rounded-md bg-brand-softblue text-brand-blue font-semibold border border-brand-softblue-border">
              {scheme.portalCategoryName || scheme.category}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                isVerified
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : scheme.verificationStatus === 'OUTDATED'
                  ? 'bg-slate-100 text-slate-700 border border-slate-300'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {isVerified ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              <span>{verificationLabel}</span>
            </span>
          </div>

          {/* Title & Department */}
          <div>
            <h3
              onClick={() => onExplore(scheme.id)}
              className="text-base font-bold text-brand-navy leading-snug group-hover:text-brand-blue transition-colors cursor-pointer line-clamp-2"
            >
              {scheme.schemeName}
            </h3>
            <p className="mt-1 text-xs text-brand-slate-light flex items-center gap-1.5 line-clamp-1">
              <Building2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>{scheme.administeringMinistry}</span>
            </p>
          </div>

          {/* Description */}
          <p className="text-xs sm:text-sm text-brand-slate leading-relaxed line-clamp-2">
            {scheme.description}
          </p>

          {/* Benefit Summary Highlight */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-brand-slate-light">
              {t('schemesPortal.benefitsLabel')}
            </div>
            <p className="text-xs font-medium text-brand-navy leading-relaxed line-clamp-2">
              {scheme.benefits}
            </p>
          </div>

          {/* Latest variant extra official metadata */}
          {variant === 'latest' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-slate pt-1">
              <div>
                <span className="font-semibold text-brand-navy">{t('schemesPortal.launchDateLabel')}: </span>
                <span>{formattedLaunchDate}</span>
              </div>
              <a
                href={scheme.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-blue font-semibold hover:underline"
              >
                <span>{t('schemesPortal.openOfficialPortal')}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>

        {/* Footer Metadata + CTA */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-brand-slate-light">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-brand-blue" />
              <span>{applicability}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {t('schemesPortal.lastUpdatedLabel')}: {formattedVerifiedDate}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => onExplore(scheme.id)}
            className="w-full py-2.5 px-4 rounded-xl bg-brand-navy hover:bg-brand-blue text-white text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t('schemesPortal.exploreButton')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
};
