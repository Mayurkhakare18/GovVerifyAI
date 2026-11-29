import fs from 'fs';
import path from 'path';

const filePath = path.resolve('src/components/home/VerificationConsole.tsx');
let content = fs.readFileSync(filePath, 'utf-8');

// Replace t('key') || 'English' with t('key')
content = content.replace(/t\((['"](?:console|resultDetail|common)[^'"]+['"])\)\s*\|\|\s*['"][^'"]+['"]/g, 't($1)');

fs.writeFileSync(filePath, content, 'utf-8');
console.log('Cleaned fallbacks in VerificationConsole.tsx');
