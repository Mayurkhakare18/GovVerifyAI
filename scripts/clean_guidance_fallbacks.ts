import fs from 'fs';
import path from 'path';

function cleanFile(relPath: string) {
  const filePath = path.resolve(relPath);
  let content = fs.readFileSync(filePath, 'utf-8');
  content = content.replace(/t\((['"][^'"]+['"])\)\s*\|\|\s*['"][^'"]+['"]/g, 't($1)');
  fs.writeFileSync(filePath, content, 'utf-8');
  console.log(`Cleaned ${relPath}`);
}

cleanFile('src/components/guidance/ApplicationRoadmap.tsx');
cleanFile('src/components/guidance/ApplicationStatusGuide.tsx');
cleanFile('src/components/guidance/ApplicationAssistanceModal.tsx');
cleanFile('src/components/dashboard/VerificationWorkspace.tsx');
cleanFile('src/components/dashboard/VerificationResultView.tsx');
cleanFile('src/components/dashboard/VerificationHistory.tsx');
cleanFile('src/components/dashboard/DashboardLayout.tsx');
cleanFile('src/components/dashboard/DashboardOverview.tsx');
