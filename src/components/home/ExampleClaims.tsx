import React from 'react';
import {
  Coins,
  GraduationCap,
  Home,
  HeartPulse,
  ArrowUpRight,
  AlertCircle,
  Building,
} from 'lucide-react';
import { getLocalizedExampleClaims } from '../../data/examples';
import { ExampleClaim } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';

interface ExampleClaimsProps {
  onSelectClaim: (claimText: string) => void;
}

export const ExampleClaims: React.FC<ExampleClaimsProps> = ({ onSelectClaim }) => {
  const { t } = useLanguage();
  const exampleClaims = getLocalizedExampleClaims(t);

  const getCategoryIcon = (iconName?: string) => {
    switch (iconName) {
      case 'Coins':
        return <Coins className="w-4.5 h-4.5" />;
      case 'GraduationCap':
        return <GraduationCap className="w-4.5 h-4.5" />;
      case 'Home':
        return <Home className="w-4.5 h-4.5" />;
      case 'HeartPulse':
        return <HeartPulse className="w-4.5 h-4.5" />;
      default:
        return <Coins className="w-4.5 h-4.5" />;
    }
  };

  const handleSelect = (claim: ExampleClaim) => {
    onSelectClaim(claim.claimText);
    const consoleEl = document.getElementById('verification-console');
    if (consoleEl) {
      consoleEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => {
        const textarea = document.getElementById('claim-input');
        if (textarea) textarea.focus();
      }, 400);
    }
  };

  return (
    <section
      id="examples"
      aria-label={t('exampleClaims.title')}
      className="py-16 md:py-20 bg-brand-bg-subtle border-b border-brand-border"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mb-10 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-blue bg-brand-softblue px-2.5 py-1 rounded-md border border-brand-softblue-border">
            <span>{t('exampleClaims.badge')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-brand-navy tracking-tight">
            {t('exampleClaims.title')}
          </h2>
          <p className="text-brand-slate text-sm sm:text-base leading-relaxed">
            {t('exampleClaims.subtitle')}
          </p>
        </div>

        {/* Clear Illustrative Disclaimer Banner */}
        <div className="mb-8 p-4 rounded-xl border border-amber-200 bg-amber-50/70 flex items-start gap-3">
          <AlertCircle className="w-4.5 h-4.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs sm:text-sm text-amber-900 leading-relaxed">
            <span className="font-bold">{t('exampleClaimsData.disclaimerTitle')}</span>{' '}
            {t('exampleClaimsData.disclaimerText')}
          </div>
        </div>

        {/* 4 Polished Example Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {exampleClaims.map((item) => (
            <div
              key={item.id}
              className="group flex flex-col justify-between p-6 bg-white hover:bg-white rounded-xl border border-brand-border hover:border-brand-blue hover:shadow-md transition-all duration-200"
            >
              <div className="space-y-3.5">
                {/* Category Header with Icon */}
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-bold text-brand-blue">
                    <div className="w-7 h-7 rounded-lg bg-brand-softblue text-brand-blue flex items-center justify-center shrink-0 border border-brand-softblue-border">
                      {getCategoryIcon(item.iconName)}
                    </div>
                    <span>{item.category}</span>
                  </div>
                  <span className="text-brand-slate-light font-mono text-[11px]">{t('exampleClaimsData.illustrativeClaim')}</span>
                </div>

                {/* Title */}
                <h3 className="text-base font-bold text-brand-navy group-hover:text-brand-blue transition-colors leading-snug">
                  {item.title}
                </h3>

                {/* Claim Text (Quoted) */}
                <div className="p-3 bg-brand-bg-subtle border-l-2 border-brand-blue rounded-r text-xs sm:text-sm text-brand-slate leading-relaxed font-serif italic">
                  "{item.claimText}"
                </div>

                {/* Context & Ministry */}
                <div className="space-y-1.5 pt-1 text-xs">
                  <div className="flex items-center gap-1.5 text-brand-navy font-medium">
                    <Building className="w-3.5 h-3.5 text-brand-slate shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.targetMinistry}</span>
                  </div>
                  <div className="text-brand-slate-light text-[11px] leading-relaxed">
                    <span className="font-medium text-brand-slate">{t('common.disclaimer')}:</span> {item.whyPeopleAsk}
                  </div>
                </div>
              </div>

              {/* Action Button: Populate Console */}
              <div className="mt-5 pt-4 border-t border-brand-border/70 flex items-center justify-between">
                <span className="text-xs text-brand-slate-light font-medium group-hover:text-brand-slate transition-colors">
                  {t('exampleClaimsData.clickToPopulate')}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelect(item)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue group-hover:text-brand-blue-hover cursor-pointer"
                  aria-label={`${t('exampleClaimsData.tryThisClaim')}: ${item.title}`}
                >
                  <span>{t('exampleClaimsData.tryThisClaim')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
