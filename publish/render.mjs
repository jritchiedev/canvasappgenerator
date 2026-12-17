// Renders publish/icon.png (128 x 128) and publish/cover.png (1920 x 1080) from publish/art.html.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const here = new URL('.', import.meta.url);
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1920, height: 1300 }, deviceScaleFactor: 1 });
await pg.goto(new URL('art.html', here).href);
await pg.locator('#icon').screenshot({ path: fileURLToPath(new URL('icon.png', here)), omitBackground: true });
await pg.locator('#cover').screenshot({ path: fileURLToPath(new URL('cover.png', here)) });
await b.close();
console.log('wrote publish/icon.png and publish/cover.png');
