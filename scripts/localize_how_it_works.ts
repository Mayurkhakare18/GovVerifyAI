import fs from 'fs';
import path from 'path';

const filePath = path.resolve('src/components/home/HowItWorks.tsx');
let content = fs.readFileSync(filePath, 'utf-8');

// 1. Add useLanguage import if missing
if (!content.includes('useLanguage')) {
  content = content.replace(
    "import React, { useState, useEffect, useRef } from 'react';",
    "import React, { useState, useEffect, useRef } from 'react';\nimport { useLanguage } from '../../contexts/LanguageContext';"
  );
}

// 2. Add const { t } = useLanguage(); inside component
content = content.replace(
  "export const HowItWorks: React.FC = () => {",
  "export const HowItWorks: React.FC = () => {\n  const { t } = useLanguage();"
);

// 3. Dynamic stages
const oldStagesRegex = /const stages: StageData\[\] = \[[^\]]+\];/s;
const newStages = `const stages: StageData[] = [
    {
      id: 0,
      number: '01',
      title: t('howItWorksPipeline.stage1Title'),
      shortLabel: t('howItWorksPipeline.stage1Short'),
      description: t('howItWorksPipeline.stage1Desc'),
      subtext: t('howItWorksPipeline.stage1Sub'),
      icon: FileText,
      tag: t('howItWorksPipeline.stage1Tag'),
    },
    {
      id: 1,
      number: '02',
      title: t('howItWorksPipeline.stage2Title'),
      shortLabel: t('howItWorksPipeline.stage2Short'),
      description: t('howItWorksPipeline.stage2Desc'),
      subtext: t('howItWorksPipeline.stage2Sub'),
      icon: Search,
      tag: t('howItWorksPipeline.stage2Tag'),
    },
    {
      id: 2,
      number: '03',
      title: t('howItWorksPipeline.stage3Title'),
      shortLabel: t('howItWorksPipeline.stage3Short'),
      description: t('howItWorksPipeline.stage3Desc'),
      subtext: t('howItWorksPipeline.stage3Sub'),
      icon: Scale,
      tag: t('howItWorksPipeline.stage3Tag'),
    },
    {
      id: 3,
      number: '04',
      title: t('howItWorksPipeline.stage4Title'),
      shortLabel: t('howItWorksPipeline.stage4Short'),
      description: t('howItWorksPipeline.stage4Desc'),
      subtext: t('howItWorksPipeline.stage4Sub'),
      icon: CheckCircle2,
      tag: t('howItWorksPipeline.stage4Tag'),
    },
  ];`;
content = content.replace(oldStagesRegex, newStages);

// 4. Dynamic verdictOptions
const oldVerdictRegex = /const verdictOptions = \[[^\]]+\];/s;
const newVerdicts = `const verdictOptions = [
    {
      label: t('howItWorksPipeline.verdictContradicted'),
      sublabel: t('howItWorksPipeline.verdictContradictedSub'),
      color: 'bg-rose-50 text-rose-700 border-rose-200',
      badgeColor: 'bg-rose-600 text-white',
      icon: X,
      source: 'Gazette DL-E-08032024-21943 (Clause 4.2)',
    },
    {
      label: t('howItWorksPipeline.verdictSupported'),
      sublabel: t('howItWorksPipeline.verdictSupportedSub'),
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      badgeColor: 'bg-emerald-600 text-white',
      icon: Check,
      source: 'PIB Press Release Delhi ID: 2018821',
    },
    {
      label: t('howItWorksPipeline.verdictPartially'),
      sublabel: t('howItWorksPipeline.verdictPartiallySub'),
      color: 'bg-amber-50 text-amber-700 border-amber-200',
      badgeColor: 'bg-amber-600 text-white',
      icon: Info,
      source: 'MoHUA Circular No. 19/2024-AMRUT',
    },
    {
      label: t('howItWorksPipeline.verdictInsufficient'),
      sublabel: t('howItWorksPipeline.verdictInsufficientSub'),
      color: 'bg-slate-50 text-slate-700 border-slate-200',
      badgeColor: 'bg-slate-600 text-white',
      icon: HelpCircle,
      source: 'Central Circular Search (No Match)',
    },
  ];`;
content = content.replace(oldVerdictRegex, newVerdicts);

// 5. Section Header
content = content.replace(
  'aria-label="How GovVerify AI Works: Verification Pipeline"',
  'aria-label={t(\'howItWorksPipeline.pipelineTitle\')}'
);
content = content.replace(
  '<span>Continuous Verification Pipeline</span>',
  '<span>{t(\'howItWorksPipeline.pipelineBadge\')}</span>'
);
content = content.replace(
  'How GovVerify AI Evaluates Information',
  '{t(\'howItWorksPipeline.pipelineTitle\')}'
);
content = content.replace(
  'An auditable, four-stage analytical pipeline that ingests public claims, queries sovereign digital gazettes, decomposes assertions against official clauses, and generates evidence-backed outcomes.',
  '{t(\'howItWorksPipeline.pipelineDesc\')}'
);

// 6. Controls
content = content.replace('<span>Pause Flow</span>', "<span>{t('howItWorksPipeline.pauseFlow')}</span>");
content = content.replace('<span>Resume Flow</span>', "<span>{t('howItWorksPipeline.resumeFlow')}</span>");
content = content.replace('<span className="hidden sm:inline">Reset</span>', "<span className=\"hidden sm:inline\">{t('howItWorksPipeline.resetFlow')}</span>");
content = content.replace('title="Reset to Stage 01"', "title={t('howItWorksPipeline.resetTitle')}");
content = content.replace('aria-label="Reset to Stage 01"', "aria-label={t('howItWorksPipeline.resetTitle')}");
content = content.replace('<span className="text-brand-slate-light">Live Status:</span>', "<span className=\"text-brand-slate-light\">{t('howItWorksPipeline.liveStatus')}</span>");
content = content.replace(
  'Stage {stages[activeStage].number} ({stages[activeStage].shortLabel})',
  "{t('howItWorksPipeline.stagePrefix')} {stages[activeStage].number} ({stages[activeStage].shortLabel})"
);

// 7. Visual card labels
content = content.replace('Incoming Claim Payload', "{t('howItWorksPipeline.incomingPayload')}");
content = content.replace('Context: Subsidies', "{t('howItWorksPipeline.contextSubsidies')}");
content = content.replace('Format: Text / PDF', "{t('howItWorksPipeline.formatTextPdf')}");
content = content.replace('Sovereign Registries', "{t('howItWorksPipeline.sovereignRegistries')}");
content = content.replace('● 3 Queried', "● {t('howItWorksPipeline.queriedCount')}");
content = content.replace('Assertion vs Clause', "{t('howItWorksPipeline.assertionVsClause')}");
content = content.replace('3 Clauses', "{t('howItWorksPipeline.clausesCount')}");
content = content.replace('90% Subsidy Claim', "{t('howItWorksPipeline.subsidyClaim')}");
content = content.replace(
  '>Contradicted<',
  '>{t(\'howItWorksPipeline.contradictedBadge\')}<'
);
content = content.replace('<span>Verification Principles</span>', "<span>{t('principles.title')}</span>");

fs.writeFileSync(filePath, content, 'utf-8');
console.log('Successfully updated HowItWorks.tsx');
