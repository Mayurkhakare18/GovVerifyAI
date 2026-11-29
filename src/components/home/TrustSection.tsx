import React from 'react';
import { Scale, Building2, FileCheck2, HelpCircle } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';

export const TrustSection: React.FC = () => {
  const { t } = useLanguage();

  const trustItems = [
    {
      title: t('trustSection.t1Title'),
      description: t('trustSection.t1Desc'),
      icon: Scale,
    },
    {
      title: t('trustSection.t2Title'),
      description: t('trustSection.t2Desc'),
      icon: Building2,
    },
    {
      title: t('trustSection.t3Title'),
      description: t('trustSection.t3Desc'),
      icon: FileCheck2,
    },
    {
      title: t('trustSection.t4Title'),
      description: t('trustSection.t4Desc'),
      icon: HelpCircle,
    },
  ];

  return (
    <section
      aria-label={t('principles.title')}
      className="py-12 bg-white border-b border-brand-border"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {trustItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-5.5 rounded-xl border border-brand-border bg-brand-bg-subtle/80 hover:bg-white hover:border-brand-softblue-border hover:shadow-xs transition-all duration-200"
              >
                <div className="w-9 h-9 rounded-lg bg-brand-softblue text-brand-blue flex items-center justify-center mb-3.5 border border-brand-softblue-border">
                  <Icon className="w-4.5 h-4.5 stroke-[2.2]" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-bold text-brand-navy mb-1.5 leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-brand-slate leading-relaxed">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
