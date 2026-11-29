import fs from 'fs';
import path from 'path';

const filePath = path.resolve('src/components/dashboard/ActionGuidanceSection.tsx');
let content = fs.readFileSync(filePath, 'utf-8');

// 1. Add import
if (!content.includes('useLanguage')) {
  content = content.replace(
    "import { useAuth } from '../../contexts/AuthContext';",
    "import { useAuth } from '../../contexts/AuthContext';\nimport { useLanguage } from '../../contexts/LanguageContext';"
  );
}

// 2. Add hook call
if (!content.includes('langContext = useLanguage()')) {
  content = content.replace(
    "  let authContext: any = null;",
    `  let authContext: any = null;\n  let langContext: any = null;\n  try {\n    langContext = useLanguage();\n  } catch {}\n  const t = langContext?.t || ((k: string, p?: any) => k);`
  );
}

// 3. Roadmap steps metadata
const oldSteps = `  const ROADMAP_STEPS_METADATA: Array<{ id: RoadmapStepId; number: number; label: string; icon: any }> = [
    { id: 'understand_scheme', number: 1, label: '1. Understand', icon: Compass },
    { id: 'check_eligibility', number: 2, label: '2. Eligibility', icon: ShieldCheck },
    { id: 'prepare_documents', number: 3, label: '3. Documents', icon: FileText },
    { id: 'apply_online_offline', number: 4, label: '4. Apply', icon: BookOpen },
    { id: 'track_application', number: 5, label: '5. Track', icon: Clock },
    { id: 'follow_up_recourse', number: 6, label: '6. Follow-up', icon: HelpCircle },
  ];`;

const newSteps = `  const ROADMAP_STEPS_METADATA: Array<{ id: RoadmapStepId; number: number; label: string; icon: any }> = [
    { id: 'understand_scheme', number: 1, label: t('actionGuidanceData.step1Understand'), icon: Compass },
    { id: 'check_eligibility', number: 2, label: t('actionGuidanceData.step2Eligibility'), icon: ShieldCheck },
    { id: 'prepare_documents', number: 3, label: t('actionGuidanceData.step3Documents'), icon: FileText },
    { id: 'apply_online_offline', number: 4, label: t('actionGuidanceData.step4Apply'), icon: BookOpen },
    { id: 'track_application', number: 5, label: t('actionGuidanceData.step5Track'), icon: Clock },
    { id: 'follow_up_recourse', number: 6, label: t('actionGuidanceData.step6FollowUp'), icon: HelpCircle },
  ];`;

content = content.replace(oldSteps, newSteps);

// 4. Badges and labels
content = content.replace('<span>Action Guidance & Roadmap Notice</span>', "<span>{t('actionGuidanceData.noticeTitle')}</span>");
content = content.replace('<span>Retry Loading</span>', "<span>{t('actionGuidanceData.retryLoading')}</span>");
content = content.replace('<span>Dynamically Discovered Scheme</span>', "<span>{t('actionGuidanceData.dynamicallyDiscovered')}</span>");
content = content.replace('<span>Refuted Statement Notice</span>', "<span>{t('actionGuidanceData.refutedNotice')}</span>");
content = content.replace('<span>Conditional Prerequisites Apply</span>', "<span>{t('actionGuidanceData.conditionalNotice')}</span>");
content = content.replace('<span>Unverified Claim Advisory</span>', "<span>{t('actionGuidanceData.unverifiedNotice')}</span>");
content = content.replace('<span>Verified Government Scheme</span>', "<span>{t('actionGuidanceData.verifiedNotice')}</span>");
content = content.replace('<span>Smart Application Assistant</span>', "<span>{t('actionGuidanceData.smartAssistant')}</span>");
content = content.replace('<span>Official Verification Disclosure:</span>', "<span>{t('actionGuidanceData.officialDisclosure')}</span>");

fs.writeFileSync(filePath, content, 'utf-8');
console.log('ActionGuidanceSection updated successfully.');
