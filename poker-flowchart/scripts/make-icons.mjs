// Renders the app icon (an SVG drawn here) to the PNG sizes the web app and Android app need.
// Run once after changing the design: node scripts/make-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// scale < 1 shrinks the artwork inside the square (maskable icons need a safe zone); round = rounded corners.
function svg({ scale = 1, round = true } = {}) {
  const r = round ? 22 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#1f4a32"/><stop offset="1" stop-color="#0f1a14"/></radialGradient></defs>
  <rect width="100" height="100" rx="${r}" fill="url(#g)"/>
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
    <path d="M50 44 C50 58 30 58 30 72 M50 44 C50 58 70 58 70 72" fill="none" stroke="#e3b448" stroke-width="3.2" stroke-linecap="round"/>
    <rect x="18" y="70" width="24" height="15" rx="4" fill="#2e9e5b"/>
    <rect x="58" y="70" width="24" height="15" rx="4" fill="#8a5cd1"/>
    <path d="M50 12 C44 20 32 26 32 35 C32 41 37 44.5 42 43.5 C45 43 47 41 48 39.5 C47.5 44 46 46.5 43.5 48.5 L56.5 48.5 C54 46.5 52.5 44 52 39.5 C53 41 55 43 58 43.5 C63 44.5 68 41 68 35 C68 26 56 20 50 12 Z" fill="#e3b448"/>
  </g>
</svg>`;
}

const outputs = [
  ['src/icons/icon-192.png', 192, {}],
  ['src/icons/icon-512.png', 512, {}],
  ['src/icons/icon-maskable-512.png', 512, { scale: 0.78, round: false }],
  ['src/icons/apple-touch-icon.png', 180, { round: false }],
  ['android/app/src/main/res/mipmap-mdpi/ic_launcher.png', 48, {}],
  ['android/app/src/main/res/mipmap-hdpi/ic_launcher.png', 72, {}],
  ['android/app/src/main/res/mipmap-xhdpi/ic_launcher.png', 96, {}],
  ['android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png', 144, {}],
  ['android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', 192, {}],
];

writeFileSync(join(root, 'src/icons/icon.svg'), svg());
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, opts] of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg(opts).replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  mkdirSync(dirname(join(root, file)), { recursive: true });
  await page.screenshot({ path: join(root, file), omitBackground: true });
}
await browser.close();
console.log('icons written');
