// Builds the GitHub Pages site into site/: the browser converter, the plugin download and images.
// Run `node build.mjs` first so dist/plugin is current.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

rmSync('site', { recursive: true, force: true });
mkdirSync('site/images', { recursive: true });
await build({ entryPoints: ['src/web/main.ts'], bundle: true, outfile: 'site/app.js', format: 'esm', target: 'es2020', minify: true, logLevel: 'warning' });
copyFileSync('src/web/app.css', 'site/app.css');
// Browsers keep app.js and app.css for a while (GitHub Pages: 10 minutes). A version in the address
// makes a new index.html always load its own script, never an older one that expects other elements.
const version = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10);
writeFileSync('site/index.html', readFileSync('src/web/index.html', 'utf8')
  .replace('href="app.css"', `href="app.css?v=${version('site/app.css')}"`)
  .replace('src="app.js"', `src="app.js?v=${version('site/app.js')}"`));
for (const f of readdirSync('docs/images')) copyFileSync(`docs/images/${f}`, `site/images/${f}`);
writeFileSync('site/.nojekyll', '');

// Plugin zip: manifest.json + dist/plugin, laid out so the manifest paths resolve after unzipping.
await build({ entryPoints: ['src/web/zip.ts'], bundle: true, outfile: 'site/.zip.mjs', format: 'esm', platform: 'neutral', logLevel: 'warning' });
const { zipBytes } = await import(pathToFileURL('site/.zip.mjs').href);
rmSync('site/.zip.mjs');
const files = ['manifest.json', 'dist/plugin/code.js', 'dist/plugin/ui.html'].map((p) => ({ name: `figma-to-powerapps/${p}`, data: new Uint8Array(readFileSync(p)) }));
writeFileSync('site/figma-to-powerapps-plugin.zip', Buffer.concat(zipBytes(files)));
console.log('built site/');
