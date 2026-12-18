// Copy the built web app (and the Android APK, if built) into ../docs for GitHub Pages.
// Usage: npm run build && (cd android && gradle assembleRelease) && node scripts/publish-docs.mjs
import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, '..', 'docs');
rmSync(docs, { recursive: true, force: true });
cpSync(join(root, 'dist'), docs, { recursive: true, filter: (src) => !src.includes(join('dist', 'single')) });
const apk = join(root, 'android/app/build/outputs/apk/release/app-release.apk');
if (existsSync(apk)) cpSync(apk, join(docs, 'poker-flowchart.apk'));
writeFileSync(join(docs, '.nojekyll'), '');
console.log('docs/ updated' + (existsSync(apk) ? ' (with APK)' : ' (no APK found)'));
