// Regenerates docs/permissions-matrix.md from the permission map in src/lib/accessPolicy.ts.
// usage: npm run docs:permissions
import fs from 'node:fs';
import path from 'node:path';
import { createJiti } from 'jiti';

const ROOT = path.resolve(import.meta.dirname, '..');
const jiti = createJiti(import.meta.url);
const { renderPermissionsMatrix } = await jiti.import(path.join(ROOT, 'src/lib/accessPolicy.ts'));
fs.writeFileSync(path.join(ROOT, 'docs/permissions-matrix.md'), `${renderPermissionsMatrix()}\n`);
console.log('docs/permissions-matrix.md updated');
