#!/usr/bin/env node
// Packages dist/ as a DHIS2-installable zip (manifest.webapp at the zip root).
// Output: <namespace>-<version>.zip in the project root.
// Older zips matching the same namespace are removed first so the root only
// holds the latest installable artefact.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');
const distDir = resolve(projectRoot, 'dist');
const manifestPath = resolve(distDir, 'manifest.webapp');

if (!existsSync(manifestPath)) {
  console.error(
    `[zip-dist] dist/manifest.webapp not found. Run "npm run build" first.`
  );
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.error(`[zip-dist] Could not parse dist/manifest.webapp: ${err.message}`);
  process.exit(1);
}

const namespace = String(manifest.namespace || 'app').trim();
const version = String(manifest.version || '0.0.0').trim();
const zipName = `${namespace}-${version}.zip`;
const zipPath = resolve(projectRoot, zipName);

// Drop any prior zip for this namespace so the root never accumulates old builds.
for (const entry of readdirSync(projectRoot)) {
  if (
    entry.startsWith(`${namespace}-`) &&
    entry.endsWith('.zip') &&
    statSync(resolve(projectRoot, entry)).isFile()
  ) {
    rmSync(resolve(projectRoot, entry), { force: true });
  }
}

try {
  // -r recurse, -q quiet, -X strip extra OS metadata, -x exclude patterns.
  // Run from inside dist/ so manifest.webapp lands at the zip root.
  execFileSync(
    'zip',
    [
      '-rqX',
      zipPath,
      '.',
      '-x',
      '.DS_Store',
      '-x',
      '*/.DS_Store',
    ],
    { cwd: distDir, stdio: 'inherit' }
  );
} catch (err) {
  console.error(
    `[zip-dist] Failed to create zip. Is the "zip" command installed?\n${err.message}`
  );
  process.exit(1);
}

console.log(`[zip-dist] Created ${zipName} (DHIS2 app bundle)`);
