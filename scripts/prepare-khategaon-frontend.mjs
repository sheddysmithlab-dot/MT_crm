/**
 * Pack a Khategaon-only frontend. Never writes deploy/crm/.
 * Bridge talks only to VPS :8016 — no fallback to workshop CRM :8015.
 */
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'deploy', 'khategaon');
const API = 'http://200.97.171.119:8016';

if (!existsSync(dist)) {
  console.error('dist/ missing. Run: npm run build');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(dist, out, { recursive: true });

function rewritePort(text) {
  return text
    .replaceAll('http://200.97.171.119:8015', API)
    .replaceAll('http://127.0.0.1:8015', 'http://127.0.0.1:8016')
    .replaceAll(':8015', ':8016')
    .replaceAll('crm.malwatrolley.com', 'khategaon.malwatrolley.com');
}

const htaccess = readFileSync(join(root, 'public', '.htaccess'), 'utf8');
writeFileSync(
  join(out, '.htaccess'),
  'DirectoryIndex index.html\n\n' + rewritePort(htaccess),
  'utf8'
);

writeFileSync(
  join(out, 'api-bridge.php'),
  rewritePort(readFileSync(join(root, 'public', 'api-bridge.php'), 'utf8')),
  'utf8'
);
writeFileSync(
  join(out, 'api-diag.php'),
  rewritePort(readFileSync(join(root, 'public', 'api-diag.php'), 'utf8')),
  'utf8'
);
writeFileSync(
  join(out, 'api-backend.txt'),
  [
    '# Khategaon CRM only. Do not add :8015 — that is the other CRM.',
    API,
    '',
  ].join('\n'),
  'utf8'
);

const bridge = readFileSync(join(out, 'api-bridge.php'), 'utf8');
if (bridge.includes('8015') || !bridge.includes('8016')) {
  console.error('api-bridge.php still points at the live CRM port');
  process.exit(1);
}

const builtJs = readdirSync(join(out, 'assets')).filter((f) => f.startsWith('index-') && f.endsWith('.js'));
writeFileSync(
  join(out, 'DEPLOY.txt'),
  [
    'Khategaon CRM — khategaon.malwatrolley.com',
    'API bridge → ' + API,
    'Do NOT upload this folder to public_html/crm',
    'Login: admin@khategaon.malwatrolley.com / Khategaon#8224',
    'Assets: ' + builtJs.join(', '),
    '',
  ].join('\n'),
  'utf8'
);

console.log('Packed', out);
console.log('Bridge target', API);
