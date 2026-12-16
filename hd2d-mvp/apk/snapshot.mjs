// Snapshot the playable game into apk/app/, the web root Capacitor serves from inside the APK.
//   node hd2d-mvp/apk/snapshot.mjs
// The same layout tools/serve.py serves in development: the game's own files, plus vendor/three (from
// desktop/node_modules) and vendor/fonts (the @fontsource sheets rewritten to point at copied .woff2 files),
// because index.html loads three.js and the two web fonts from vendor/.
// Unlike desktop/build-app.mjs this does no re-encoding: no cwebp and no pyftsubset are needed, at the cost of a
// heavier APK (the art keeps its desktop resolution).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const game = join(here, '..');
const out = join(here, 'app');
const mods = join(game, 'desktop', 'node_modules');

// Same families and weights as tools/serve.py and desktop/build-app.mjs.
const FACES = [['noto-serif-sc', [400, 600, 900]], ['ma-shan-zheng', [400]], ['lxgw-wenkai-tc', [700]]];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The game itself. assets/ carries everything the Release asset pack unzipped (art, models, audio).
for (const p of ['index.html', 'save-editor.html', 'vignettes.html', 'manifest.webmanifest', 'icon-192.png',
                 'icon-512.png', 'src', 'data', 'locales', 'mods', 'assets']) {
  const from = join(game, p);
  if (!existsSync(from)) { console.warn(`skip (missing): ${p}`); continue; }
  cpSync(from, join(out, p), { recursive: true });
}

// three.js: the build index.html's import map asks for, and the addons its `three/addons/` prefix resolves to.
const three = join(mods, 'three');
mkdirSync(join(out, 'vendor', 'three', 'build'), { recursive: true });
cpSync(join(three, 'build', 'three.module.js'), join(out, 'vendor', 'three', 'build', 'three.module.js'));
cpSync(join(three, 'examples', 'jsm'), join(out, 'vendor', 'three', 'examples', 'jsm'), { recursive: true });
if (existsSync(join(three, 'LICENSE'))) cpSync(join(three, 'LICENSE'), join(out, 'vendor', 'three', 'LICENSE'));

// The fonts: @fontsource's per-weight sheets, woff2 only, their url(./files/…) resolving under vendor/fonts/files/.
mkdirSync(join(out, 'vendor', 'fonts', 'files'), { recursive: true });
let css = '';
for (const [pkg, weights] of FACES) {
  for (const w of weights) {
    const sheet = join(mods, '@fontsource', pkg, `${w}.css`);
    if (!existsSync(sheet)) { console.warn(`skip font (missing): ${pkg} ${w}`); continue; }
    css += readFileSync(sheet, 'utf8')
      .replace(/,\s*url\([^)]*\.woff\) format\('woff'\)/g, '') + '\n';
  }
  const files = join(mods, '@fontsource', pkg, 'files');
  if (existsSync(files)) {
    for (const f of readdirSync(files)) {
      if (f.endsWith('.woff2')) cpSync(join(files, f), join(out, 'vendor', 'fonts', 'files', f));
    }
  }
}
writeFileSync(join(out, 'vendor', 'fonts', 'fonts.css'), css);

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(out);
const bytes = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`snapshot: ${out}  ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
