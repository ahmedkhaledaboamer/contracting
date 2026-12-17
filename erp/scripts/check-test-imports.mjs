// Fails when a browser test imports app source at runtime.
// Once a file changes, Vite serves the app a `?t=` copy of it, so such an import reads a second, freshly seeded module.
// Read records from the page or from the query cache instead.
// usage: node scripts/check-test-imports.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIRS = ['e2e'];
const PATTERN = /\bimport\(\s*['"`]\/src/;

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === 'out' || entry.name === 'node_modules') return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(mjs|js|ts|tsx)$/.test(entry.name)) files.push(full);
  });
  return files;
}

const found = DIRS.flatMap((dir) => walk(path.join(ROOT, dir))).flatMap((file) =>
  fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, i) =>
      PATTERN.test(line) ? [`${path.relative(ROOT, file)}:${i + 1}  ${line.trim().slice(0, 70)}`] : []
    )
);

if (found.length > 0) {
  console.error(`Tests must not import app source at runtime (${found.length}):`);
  found.forEach((row) => console.error(`  ${row}`));
  console.error('Read records from the page or with cached() instead.');
}
console.log(found.length ? 'check:test-imports failed' : 'check:test-imports passed');
process.exitCode = found.length ? 1 : 0;
