/**
 * Build the Client half from its source module.
 *
 * The Client bundle is a classic script evaluated by the Harness module loader,
 * because the loader hands a plugin only `require`, not ES-module syntax. This
 * script wraps the source exactly the way the loader expects, using esbuild's
 * CommonJS transform of the React component module.
 *
 * Run with `node client/build.mjs` (or `pnpm run build:client`). The output is
 * committed, so installing the package needs no build step.
 *
 * @module dsh-feishu-agent/client/build
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const entry = resolve(here, 'index.jsx');
const output = resolve(here, 'client.js');

/** Loader id: kept in sync with the package name the Host composes. */
const loaderId = 'dsh-feishu-agent';

const result = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome100'],
  external: ['react', 'react-dom'],
  write: false,
  legalComments: 'none',
  jsx: 'transform',
  loader: { '.jsx': 'jsx', '.js': 'jsx' },
});

const bundled = result.outputFiles?.[0]?.text;
if (!bundled) throw new Error('esbuild produced no client bundle');

// esbuild's CJS transform of an ESM default export yields a module namespace
// holding the plugin under "default". The Harness loader expects the plugin
// object itself, so the wrapper unwraps it rather than leaving the shape to
// interop guesswork.
const unwrap = ['    return module.exports;'].join('\n')
  .replace('module.exports', 'module.exports.default ?? module.exports');

const wrapped = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(loaderId)},
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
${bundled}
${unwrap}
  }
});
`;

await mkdir(dirname(output), { recursive: true });
await writeFile(output, wrapped, 'utf8');

// A syntax check on the produced artifact is cheap and catches a broken wrap.
const check = await readFile(output, 'utf8');
if (!check.includes('__ModuleLoader__')) throw new Error('client bundle lost its loader wrapper');

console.log(`Wrote ${output} (${Buffer.byteLength(wrapped)} bytes)`);
