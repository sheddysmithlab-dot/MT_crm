/**
 * Polish + pack frontend for Hostinger / VPS web root.
 * Output (only these under deploy/):
 *   deploy/crm/                              — upload this folder (or its contents)
 *   deploy/crm-malwatrolley-frontend-FINAL.zip
 *   deploy/README.md
 */
import {
  cpSync,
  mkdirSync,
  rmSync,
  existsSync,
  writeFileSync,
  readdirSync,
  statSync,
} from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const deployDir = join(root, 'deploy');
const out = join(deployDir, 'crm');
const zipPath = join(deployDir, 'crm-malwatrolley-frontend-FINAL.zip');

const KEEP = new Set(['crm', 'crm-malwatrolley-frontend-FINAL.zip', 'README.md']);

if (!existsSync(dist)) {
  console.error('dist/ missing. Run: npm run build');
  process.exit(1);
}

mkdirSync(deployDir, { recursive: true });

// Remove stale clutter (old frontend/, loose assets at deploy root, etc.)
for (const name of readdirSync(deployDir)) {
  if (KEEP.has(name)) continue;
  const p = join(deployDir, name);
  try {
    rmSync(p, { recursive: true, force: true });
    console.log('Removed stale:', name);
  } catch (e) {
    console.warn('Could not remove', name, e.message);
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(dist, out, { recursive: true });

const bridgeFiles = ['.htaccess', 'api-bridge.php', 'api-backend.txt', 'api-diag.php'];
for (const name of bridgeFiles) {
  const src = join(root, 'public', name);
  if (!existsSync(src)) {
    console.warn('Missing public/' + name);
    continue;
  }
  cpSync(src, join(out, name));
}

const builtJs = readdirSync(join(out, 'assets')).filter((f) => f.startsWith('index-') && f.endsWith('.js'));
const builtCss = readdirSync(join(out, 'assets')).filter((f) => f.startsWith('index-') && f.endsWith('.css'));

writeFileSync(
  join(out, 'DEPLOY.txt'),
  [
    'Malwa CRM Frontend — crm.malwatrolley.com',
    'Build: ' + new Date().toISOString().slice(0, 19).replace('T', ' ') + ' (project deploy/crm/)',
    '',
    'API: https://crm.malwatrolley.com/api',
    'Bridge → VPS http://200.97.171.119:8015',
    'Do NOT use crm.ecomalwa.com',
    '',
    'Upload folder: deploy/crm/',
    '  → Hostinger site ROOT (contents of crm/ OR the crm folder itself',
    '     if your host already points document root at /crm)',
    '',
    'Required files inside crm/:',
    '  index.html',
    '  assets/   (JS/CSS)',
    '  .htaccess          ← Show hidden files ON',
    '  api-bridge.php',
    '  api-backend.txt    ← must be: http://200.97.171.119:8015',
    '  api-diag.php       ← optional check',
    '',
    'After upload:',
    '  1. Hard refresh Ctrl+Shift+R (or Incognito)',
    '  2. Open https://crm.malwatrolley.com/api/health/live → JSON alive',
    '  3. Login: admin@malwatrolley.com / Malwa#822',
    '',
    'Built assets: ' + [...builtJs, ...builtCss].join(', '),
    '',
  ].join('\n'),
  'utf8'
);

writeFileSync(
  join(deployDir, 'README.md'),
  [
    '# Frontend deploy',
    '',
    '```',
    'npm run build:deploy:frontend',
    '```',
    '',
    '- Upload folder: `deploy/crm/`',
    '- Or zip: `deploy/crm-malwatrolley-frontend-FINAL.zip`',
    '',
    'Hostinger document root = contents of `crm/` (bridge files at root, not in assets/).',
    '',
  ].join('\n'),
  'utf8'
);

// Sanity
for (const name of ['index.html', '.htaccess', 'api-bridge.php', 'api-backend.txt']) {
  if (!existsSync(join(out, name))) {
    console.error('FAIL missing:', name);
    process.exit(1);
  }
}

console.log('Deploy folder ready:', out);
console.log('Assets:', builtJs.concat(builtCss).join(', '));

if (existsSync(zipPath)) rmSync(zipPath, { force: true });
try {
  if (process.platform === 'win32') {
    // Zip the crm folder itself so extract gives ./crm/...
    execSync(
      `powershell -NoProfile -Command "Compress-Archive -Path '${out.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`,
      { stdio: 'inherit' }
    );
  } else {
    execSync(`cd "${deployDir}" && zip -r -q crm-malwatrolley-frontend-FINAL.zip crm`, {
      stdio: 'inherit',
    });
  }
  const mb = (statSync(zipPath).size / (1024 * 1024)).toFixed(2);
  console.log('Zip ready:', zipPath, `(${mb} MB)`);
} catch (e) {
  console.warn('Zip skipped:', e.message);
}
