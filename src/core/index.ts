export * from './ir';
export * from './classify';
export * from './assets';
export * from './convert';
export * from './yaml';
export * from './rest';
export * from './variables';
export * from './context';
export * from './components';
export * from './modern';

import type { Assets, IRNode } from './ir';
import { Converter, defaultOptions, type ConvertOptions, type ScreenResult, type MediaFile } from './convert';
import { toYaml } from './yaml';

export interface ConversionOutput {
  result: ScreenResult;
  yaml: string;
}

/** Converts one frame. Pass the same `usedNames` set across frames to keep control names unique app-wide. */
export function convertFrame(
  root: IRNode,
  assets: Assets,
  options: Partial<ConvertOptions> = {},
  usedNames?: Set<string>,
  mediaPool?: Map<string, MediaFile>,
): ConversionOutput {
  const o = { ...defaultOptions, ...options };
  const result = new Converter(assets, o, usedNames, mediaPool).convertFrame(root);
  return { result, yaml: toYaml(result) };
}
export * from './formulas';
export * from './breakpoints';
export * from './msapp';
export * from './applayout';
export * from './snapshot';
export * from './designcheck';
export * from './checklist';
export * from './databind';
export * from './a11y';
export * from './appsettings';
export * from './sharepoint';
export * from './forms';
export * from './icons';
export * from './charts';
export * from './tables';
export * from './logic';
export * from './flows';
export * from './solution';
