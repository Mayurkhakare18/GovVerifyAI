import React, { useState } from 'react';
import {
  Building2,
  FileCheck,
  BookmarkCheck,
  SplitSquareVertical,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
  XCircle,
  ChevronRight,
} from 'lucide-react';
import { getLocalizedPrinciples } from '../../data/principles';
import { getLocalizedVerdicts } from '../../data/verdicts';
import { VerificationVerdict } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';

export const VerificationPrinciples: React.FC = () => {
  const { t } = useLanguage();
  const [selectedVerdict, setSelectedVerdict] = useState<VerificationVerdict>('SUPPORTED');

  const principlesList = [
    {
      title: t('principles.p1Title'),
      description: t('principles.p1Desc'),
      benefit: t('principles.p1Desc'),
      icon: Building2,
    },
    {
      title: t('principles.p2Title'),
      description: t('principles.p2Desc'),
      benefit: t('principles.p2Desc'),
      icon: FileCheck,
    },
    {
      title: t('principles.p3Title'),
      description: t('principles.p3Desc'),
      benefit: t('principles.p3Desc'),
      icon: SplitSquareVertical,
    },
    {
      title: t('principles.p4Title'),
      description: t('principles.p4Desc'),
      benefit: t('principles.p4Desc'),
      icon: BookmarkCheck,
    },
    {
      title: t('principles.p5Title'),
      description: t('principles.p5Desc'),
      benefit: t('principles.p5Desc'),
      icon: AlertCircle,
    },
  ];

  const verdicts = getLocalizedVerdicts(t);

  const getVerdictIcon = (verdict: VerificationVerdict) => {
    switch (verdict) {
      case 'SUPPORTED':
        return <CheckCircle2 className="w-5 h-5 text-brand-green" />;
      case 'PARTIALLY_SUPPORTED':
        return <AlertCircle className="w-5 h-5 text-amber-600" />;
      case 'CONTRADICTED':
        return <XCircle className="w-5 h-5 text-rose-600" />;
      case 'INSUFFICIENT_EVIDENCE':
        return <HelpCircle className="w-5 h-5 text-brand-slate" />;
    }
  };

  const currentVerdictDef =
    verdicts.find((v) => v.verdict === selectedVerdict) || verdicts[0];

  return (
    <section
      id="principles"
      aria-label={t('principles.title')}
      className="py-16 md:py-24 bg-white border-b border-brand-border"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mb-14 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-green bg-brand-green-light px-2.5 py-1 rounded-md border border-brand-green-border">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-green" />
            <span>{t('principles.badge')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-brand-navy tracking-tight">
            {t('principles.title')}
          </h2>
          <p className="text-brand-slate text-sm sm:text-base leading-relaxed">
            {t('principles.subtitle')}
          </p>
        </div>

        {/* 5 Distinctive Principles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
          {principlesList.map((principle, index) => {
            const Icon = principle.icon;
            return (
              <div
                key={principle.title}
                className="p-6.5 bg-brand-bg-subtle/80 hover:bg-white rounded-xl border border-brand-border hover:border-brand-green-border hover:shadow-xs transition-all duration-200 flex flex-col justify-between"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-brand-green-light text-brand-green flex items-center justify-center border border-brand-green-border shadow-2xs">
                      <Icon className="w-5 h-5 stroke-[2.2]" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-mono font-bold text-brand-slate-light">
                      0{index + 1}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-brand-navy leading-snug">
                    {principle.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-brand-slate leading-relaxed">
                    {principle.description}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-brand-border text-xs font-medium text-brand-navy">
                  <span className="text-brand-green font-bold">{t('principlesData.standard')} </span>
                  {principle.benefit}
                </div>
              </div>
            );
          })}
        </div>

        {/* The Four Eventual Verdicts Sub-Section */}
        <div className="bg-brand-bg-subtle rounded-2xl border border-brand-border p-6 sm:p-8">
          <div className="max-w-2xl mb-6 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-blue">
              {t('principlesData.verdictsTitle')}
            </span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-brand-navy">
              {t('principlesData.verdictsTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-brand-slate">
              {t('principlesData.verdictsSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Verdict Tabs on Left */}
            <div className="lg:col-span-5 space-y-2">
              {verdicts.map((v) => (
                <button
                  key={v.verdict}
                  type="button"
                  onClick={() => setSelectedVerdict(v.verdict)}
                  className={`w-full text-left p-4 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                    selectedVerdict === v.verdict
                      ? 'bg-white border-brand-blue shadow-xs'
                      : 'bg-white/60 hover:bg-white border-brand-border text-brand-navy'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="shrink-0">{getVerdictIcon(v.verdict)}</div>
                    <div>
                      <div className="text-[11px] font-bold text-brand-slate font-mono">
                        {v.verdict}
                      </div>
                      <div className="text-sm font-bold text-brand-navy">
                        {v.label}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 text-brand-slate transition-transform ${
                      selectedVerdict === v.verdict ? 'rotate-90 text-brand-blue' : ''
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Verdict Detail Card on Right */}
            <div className="lg:col-span-7 bg-white p-6 sm:p-7 rounded-xl border border-brand-border shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-brand-border">
                <div className="flex items-center gap-2">
                  {getVerdictIcon(currentVerdictDef.verdict)}
                  <span className="text-base font-extrabold text-brand-navy">
                    {currentVerdictDef.label}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold text-brand-navy bg-brand-bg-subtle px-2.5 py-1 rounded border border-brand-border">
                  {currentVerdictDef.verdict}
                </span>
              </div>

              <div>
                <div className="text-xs font-bold text-brand-slate uppercase tracking-wider mb-1">
                  {t('principlesData.standard')}
                </div>
                <p className="text-sm text-brand-slate leading-relaxed">
                  {currentVerdictDef.description}
                </p>
              </div>

              <div className="p-3.5 bg-brand-bg-subtle rounded-lg border border-brand-border text-xs space-y-1">
                <div className="font-bold text-brand-navy">{t('principlesData.typicalScenario')}</div>
                <div className="text-brand-slate italic">
                  "{currentVerdictDef.exampleScenario}"
                </div>
              </div>

              <div className="text-[11px] text-brand-slate-light pt-2 border-t border-brand-border">
                {t('actionGuidance.officialPortalNotice')}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
