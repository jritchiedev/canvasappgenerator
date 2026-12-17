// Makes a fidelity snapshot small enough to commit: keeps the frames you name, drops assets no kept
// frame uses and instance-swap lists, and turns big pictures (and SVGs that embed photos) into
// JPEG/PNG at the size they are drawn.
//
//   node test/corpus/trim.mjs <in.snapshot.json> <out.json> [--frames "Name 1,Name 2"] [--max-kb 150]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const args = process.argv.slice(2);
const opt = (name, d) => {
  const i = args.indexOf(name);
  if (i < 0) return d;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const want = opt('--frames', '');
const maxKb = Number(opt('--max-kb', '150'));
const [inPath, outPath] = args;
if (!inPath || !outPath) {
  console.error('usage: node test/corpus/trim.mjs <in> <out> [--frames "A,B"] [--max-kb 150]');
  process.exit(1);
}
const snap = JSON.parse(readFileSync(inPath, 'utf8'));
const names = want ? want.split(',').map((s) => s.trim()) : null;
if (names) snap.frames = snap.frames.filter((f) => names.includes(f.node.name.trim()));
if (!snap.frames.length) throw new Error('no frames left');

// Ids, boxes and image refs used by the kept frames.
const boxes = new Map();
const refs = new Map(); // image ref -> largest box it fills
const walk = (n) => {
  if (n.componentProperties) for (const v of Object.values(n.componentProperties)) delete v.preferredValues;
  if (n.absoluteBoundingBox) boxes.set(n.id, n.absoluteBoundingBox);
  for (const p of n.fills ?? []) {
    if (p.type !== 'IMAGE' || !p.imageRef) continue;
    const b = n.absoluteBoundingBox ?? { width: 0, height: 0 };
    const was = refs.get(p.imageRef);
    if (!was || b.width * b.height > was.width * was.height) refs.set(p.imageRef, b);
  }
  (n.children ?? []).forEach(walk);
};
snap.frames.forEach((f) => walk(f.node));
for (const id of Object.keys(snap.assets.nodes)) if (!boxes.has(id)) delete snap.assets.nodes[id];
for (const ref of Object.keys(snap.assets.imageFills)) if (!refs.has(ref)) delete snap.assets.imageFills[ref];

const browser = await chromium.launch();
const page = await browser.newPage();
// Draws a picture at w x h (2x for pictures shown smaller than 400px) and returns the smaller of PNG and JPEG.
const shrink = (src, w, h) =>
  page.evaluate(
    async ({ src, w, h }) => {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
      const k = Math.max(w, h) < 400 ? 2 : 1;
      // Keep the picture's own proportions (Fill/Fit place it), sized to cover the box.
      const iw = img.naturalWidth || w, ih = img.naturalHeight || h;
      const s = Math.min(1, Math.max((w * k) / iw, (h * k) / ih));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(iw * s));
      c.height = Math.max(1, Math.round(ih * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const png = c.toDataURL('image/png');
      const jpg = c.toDataURL('image/jpeg', 0.82);
      // JPEG has no transparency: only use it when every pixel is opaque.
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let opaque = true;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { opaque = false; break; }
      return opaque && jpg.length < png.length ? jpg : png;
    },
    { src, w, h },
  );

let changed = 0;
for (const [id, src] of Object.entries(snap.assets.nodes)) {
  if (src.length <= maxKb * 1024) continue;
  const b = boxes.get(id);
  const out = await shrink(src, b.width, b.height);
  if (out.length < src.length) { snap.assets.nodes[id] = out; changed++; }
}
for (const [ref, src] of Object.entries(snap.assets.imageFills)) {
  if (src.length <= maxKb * 1024) continue;
  const b = refs.get(ref);
  const out = await shrink(src, b.width, b.height);
  if (out.length < src.length) { snap.assets.imageFills[ref] = out; changed++; }
}
await browser.close();

const text = JSON.stringify(snap);
writeFileSync(outPath, text);
console.log(`${outPath}: ${snap.frames.length} frames, ${changed} pictures made smaller, ${(text.length / 1024 / 1024).toFixed(2)} MB`);
