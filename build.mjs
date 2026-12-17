// Builds the Figma plugin, the CLI and the core library for tests.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist/plugin', { recursive: true });
await build({ entryPoints: ['src/plugin/code.ts'], bundle: true, outfile: 'dist/plugin/code.js', target: 'es2017', format: 'iife', logLevel: 'warning' });
copyFileSync('src/plugin/ui.html', 'dist/plugin/ui.html');
await build({ entryPoints: ['src/cli/index.ts'], bundle: true, outfile: 'dist/cli/figma2pa.mjs', platform: 'node', format: 'esm', target: 'node18', logLevel: 'warning', banner: { js: '#!/usr/bin/env node' } });
await build({ entryPoints: ['src/core/index.ts'], bundle: true, outfile: 'dist/core.mjs', platform: 'neutral', format: 'esm', logLevel: 'warning' });
console.log('built dist/plugin, dist/cli/figma2pa.mjs, dist/core.mjs');
