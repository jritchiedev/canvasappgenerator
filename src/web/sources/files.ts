import { emptyAssets, isSnapshot } from '../../core';
import { fromExcalidraw, isExcalidraw } from './excalidraw';
import { fromSketch } from './sketch';
import { inMemory, type Design, type J } from './shapes';

export const ACCEPT = '.sketch,.excalidraw,.json';

export async function openFile(f: File): Promise<Design> {
  const lower = f.name.toLowerCase();
  if (lower.endsWith('.sketch')) return fromSketch(new Uint8Array(await f.arrayBuffer()), f.name);
  let json: J;
  try {
    json = JSON.parse(await f.text());
  } catch {
    throw new Error(`${f.name} could not be read. Open a .sketch, .excalidraw or .json file.`);
  }
  if (isExcalidraw(json)) return fromExcalidraw(json, f.name);
  if (isSnapshot(json)) {
    const assets = emptyAssets();
    for (const [k, v] of Object.entries(json.assets?.nodes ?? {})) assets.nodes.set(k, v);
    for (const [k, v] of Object.entries(json.assets?.imageFills ?? {})) assets.imageFills.set(k, v);
    const page = 'Snapshot';
    const file = { name: json.file, document: { children: [{ name: page, type: 'CANVAS', children: json.frames.map((x) => x.node) }] }, components: {}, componentSets: {} };
    const thumbs = Object.fromEntries(json.frames.filter((x) => x.png).map((x) => [x.node.id, x.png!]));
    const d = inMemory('snapshot', json.file || f.name, file, assets, json.variables ?? null, thumbs);
    d.detail = 'Plugin snapshot';
    return d;
  }
  if (json?.document?.children) {
    const name = json.name ?? f.name.replace(/\.json$/i, '');
    const d = inMemory('figma-json', name, json, emptyAssets(), json.variables?.meta ?? json.variables ?? null, {}, 'This file came from a saved Figma JSON, which has no pictures or icons, so they show as grey boxes. Open the file from Figma to bring them along.');
    d.detail = 'Saved Figma JSON';
    return d;
  }
  throw new Error(`${f.name} is not a design file this app can open. Open a .sketch file, an .excalidraw file, a plugin snapshot or a saved Figma JSON.`);
}
