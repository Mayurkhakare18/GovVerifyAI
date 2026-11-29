import fs from 'fs';
import path from 'path';

const filePath = path.resolve('src/components/voice/VoiceInput.tsx');
let content = fs.readFileSync(filePath, 'utf-8');

// Replace t('voice...') || '...' with t('voice...')
content = content.replace(/t\((['"]voice[^'"]+['"])\)\s*\|\|\s*['"][^'"]+['"]/g, 't($1)');

fs.writeFileSync(filePath, content, 'utf-8');
console.log('Cleaned voice fallbacks in VoiceInput.tsx');
