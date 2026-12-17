// A fidelity snapshot: everything needed to convert some Figma frames offline and compare the
// result with what Figma draws. The plugin saves one ("Save test snapshot"); the fidelity tests
// (test/fidelity.mjs) read it. A Figma REST file response (GET /v1/files/:key) works as input too.

import type { Assets, VariablesMeta } from './ir';
import { emptyAssets } from './ir';
import { fromRest, topFrames } from './rest';
import { buildVariables } from './variables';
import { toYaml } from './yaml';
import { Converter, defaultOptions, type ConvertOptions, type ScreenResult, type MediaFile } from './convert';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

export const SNAPSHOT_FORMAT = 'figma2pa-snapshot';

export interface SnapshotFrame {
  /** The frame in the Figma REST node shape (what the plugin serialises). */
  node: J;
  /** Figma's own PNG export of the frame at 1x, as a data URI. */
  png?: string;
}

export interface Snapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: 1;
  /** Figma file name. */
  file: string;
  created: string;
  frames: SnapshotFrame[];
  variables: VariablesMeta | null;
  /** Exported vector layers (node id -> SVG data URI) and image fills (ref -> data URI). */
  assets: { nodes: Record<string, string>; imageFills: Record<string, string> };
}

export function isSnapshot(x: J): x is Snapshot {
  return !!x && x.format === SNAPSHOT_FORMAT && Array.isArray(x.frames);
}

/** Wraps a Figma REST file response as a snapshot (no PNGs or exported assets). */
export function snapshotFromRest(doc: J, variables: VariablesMeta | null = null): Snapshot {
  return {
    format: SNAPSHOT_FORMAT,
    version: 1,
    file: doc?.name ?? 'Figma file',
    created: doc?.lastModified ?? '',
    frames: topFrames(doc).map((f) => ({ node: f.node })),
    variables: variables ?? doc?.variables ?? null,
    assets: { nodes: {}, imageFills: {} },
  };
}

export interface SnapshotScreen {
  frame: SnapshotFrame;
  result: ScreenResult;
  yaml: string;
}

/** Converts every frame of a snapshot to its own screen, with the snapshot's assets and variables. */
export function convertSnapshot(snap: Snapshot, options: Partial<ConvertOptions> = {}): { screens: SnapshotScreen[]; formulas: string } {
  const o: ConvertOptions = { ...defaultOptions, output: 'screen', mergeBreakpoints: false, ...options };
  const table = snap.variables ? buildVariables(snap.variables) : null;
  if (table?.count) o.variables = table;
  const assets: Assets = emptyAssets();
  for (const [k, v] of Object.entries(snap.assets?.nodes ?? {})) assets.nodes.set(k, v);
  for (const [k, v] of Object.entries(snap.assets?.imageFills ?? {})) assets.imageFills.set(k, v);
  const used = new Set<string>();
  const media = new Map<string, MediaFile>();
  const screens = snap.frames.map((frame) => {
    const ir = fromRest(frame.node);
    const result = new Converter(assets, o, used, media).convertFrame(ir);
    return { frame, result, yaml: toYaml(result) };
  });
  return { screens, formulas: table?.count ? table.formulas : '' };
}
