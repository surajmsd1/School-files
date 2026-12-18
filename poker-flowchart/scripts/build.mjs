// Build: bundle the modules into dist/ (web app + offline service worker) and dist/single/ (one self-contained HTML file).
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'single'), { recursive: true });

const result = await build({
  entryPoints: [join(src, 'js/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2019', 'safari13'],
  minify: true,
  legalComments: 'none',
  write: false,
  banner: { js: `/* Poker Flowchart ${pkg.version} */` },
});
const js = result.outputFiles[0].text;
writeFileSync(join(dist, 'app.js'), js);
for (const f of ['index.html', 'styles.css', 'manifest.webmanifest']) cpSync(join(src, f), join(dist, f));
cpSync(join(src, 'icons'), join(dist, 'icons'), { recursive: true });

// Service worker: cache every file; the version changes whenever any file changes.
const files = ['./', 'index.html', 'app.js', 'styles.css', 'manifest.webmanifest', ...readdirSync(join(dist, 'icons')).map((f) => 'icons/' + f)];
const hash = createHash('sha256');
for (const f of files.slice(1)) hash.update(readFileSync(join(dist, f)));
const version = pkg.version + '-' + hash.digest('hex').slice(0, 10);
writeFileSync(join(dist, 'sw.js'), readFileSync(join(src, 'sw.js'), 'utf8')
  .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)));

// Single-file version (CSS + JS inline, no service worker): opens straight from a file or an artifact.
const css = readFileSync(join(src, 'styles.css'), 'utf8');
const html = readFileSync(join(src, 'index.html'), 'utf8')
  .replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`);
writeFileSync(join(dist, 'single', 'poker-flowchart.html'), html);

console.log(`Built ${version}: dist/ (${files.length} cached files), dist/single/poker-flowchart.html (${(html.length / 1024).toFixed(0)} KB)`);
