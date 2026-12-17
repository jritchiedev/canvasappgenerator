// Loads the plugin UI, feeds it a result, checks tabs and that the images zip is valid.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const html = readFileSync(new URL('../dist/plugin/ui.html', import.meta.url), 'utf8');
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 460, height: 760 }, deviceScaleFactor: 2, acceptDownloads: true });
await pg.setContent(html);
const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64');
await pg.evaluate(({ png, svg }) => window.postMessage({ pluginMessage: { type: 'result', yaml: '- conHome:\n    Control: GroupContainer@1.5.0\n', formulas: 'ColorPrimary = RGBA(37, 99, 235, 1);\n', appYaml: 'App:\n', media: [{ name: 'assetLogo', fileName: 'assetLogo.svg', dataUri: svg }, { name: 'assetHero', fileName: 'assetHero.png', dataUri: png }], warnings: ['Font "Inter" is not built into Power Apps.'], stats: { container: 3, label: 4 }, frames: [{ name: 'conHome', width: 1366, height: 768 }], fileName: 'conHome.pa.yaml' } }, '*'), { png, svg });
await pg.waitForTimeout(200);
await pg.click('.tabs [data-t=media]');
await pg.screenshot({ path: process.argv[2] ?? '/tmp/claude-0/ui.png' });
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#download')]);
await dl.saveAs('/tmp/claude-0/imgs.zip');
console.log(execSync('cd /tmp/claude-0 && rm -rf z && mkdir z && cd z && unzip -o ../imgs.zip && cat assetLogo.svg').toString());
await pg.click('.tabs [data-t=formulas]');
console.log('formulas tab:', await pg.inputValue('#yaml'));
// several screens with merged formulas
await pg.click('#output button[data-v=screen]');
await pg.evaluate(() => { document.querySelector('details.merge').open = true; window.postMessage({ pluginMessage: { type: 'result', yaml: 'Screens:\n  LightHomeScreen:\n', formulas: 'ColorPrimary = RGBA(37, 99, 235, 1); // fig:V:1\n', formulaNote: 'App.Formulas merged with earlier conversions: 1 added, 0 updated. Replace all of App.Formulas with it.', appYaml: 'App:\n', media: [], warnings: [], stats: { container: 30, label: 40 }, frames: [{ name: 'LightHomeScreen', width: 393, height: 883 }, { name: 'DarkHomeScreen', width: 393, height: 883 }, { name: 'DetailsScreen', width: 393, height: 883 }], fileName: 'Screens.pa.yaml' } }, '*'); });
await pg.waitForTimeout(200);
const steps = await pg.textContent('#meta');
if (!/All 3 screens arrive together/.test(steps) || !/1 added/.test(steps)) { console.log('FAIL multi-screen meta: ' + steps); process.exit(1); }
await pg.screenshot({ path: (process.argv[2] ?? '/tmp/claude-0/ui.png').replace(/\.png$/, '-multi.png') });
console.log('multi-screen meta ok');
await b.close();
