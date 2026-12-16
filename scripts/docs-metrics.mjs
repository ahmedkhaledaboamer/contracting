// Regenerates docs/metric-dictionary.md from src/features/dashboard/metricDictionary.ts (FIN-01).
// usage: npm run docs:metrics
import fs from 'node:fs';
import path from 'node:path';
import { createJiti } from 'jiti';

const ROOT = path.resolve(import.meta.dirname, '..');
const jiti = createJiti(import.meta.url);
const { renderMetricDictionary } = await jiti.import(path.join(ROOT, 'src/features/dashboard/metricDictionary.ts'));
fs.writeFileSync(path.join(ROOT, 'docs/metric-dictionary.md'), `${renderMetricDictionary()}\n`);
console.log('docs/metric-dictionary.md updated');
