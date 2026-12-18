// Builds the GitHub Pages site into site/: the browser converter, the plugin download and images.
// Run `node build.mjs` first so dist/plugin is current.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

rmSync('site', { recursive: true, force: true });
mkdirSync('site/images', { recursive: true });
await build({ entryPoints: ['src/web/main.ts'], bundle: true, outfile: 'site/app.js', format: 'esm', target: 'es2020', minify: true, logLevel: 'warning' });
copyFileSync('src/web/index.html', 'site/index.html');
copyFileSync('src/web/app.css', 'site/app.css');
for (const f of readdirSync('docs/images')) copyFileSync(`docs/images/${f}`, `site/images/${f}`);
writeFileSync('site/.nojekyll', '');
copyFileSync('helper/codex-helper.mjs', 'site/codex-helper.mjs');

// Plugin zip: manifest.json + dist/plugin, laid out so the manifest paths resolve after unzipping.
await build({ entryPoints: ['src/web/zip.ts'], bundle: true, outfile: 'site/.zip.mjs', format: 'esm', platform: 'neutral', logLevel: 'warning' });
const { zipBytes } = await import(pathToFileURL('site/.zip.mjs').href);
rmSync('site/.zip.mjs');
const files = ['manifest.json', 'dist/plugin/code.js', 'dist/plugin/ui.html'].map((p) => ({ name: `figma-to-powerapps/${p}`, data: new Uint8Array(readFileSync(p)) }));
writeFileSync('site/figma-to-powerapps-plugin.zip', Buffer.concat(zipBytes(files)));
console.log('built site/');
