// Fails when en and ar differ, or when a component contains text outside the translation files.
// usage: node scripts/check-i18n.mjs
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const SCAN = ['src/components', 'src/features'];
/** Text that is the same in every language: the product name, file formats and tax terms. */
const ALLOWED = new Set(['Esc', 'v', 'PDF', 'CSV', 'Excel', 'VAT', 'QR', '⌘K', 'K', 'EN', 'AR', '—', '·', '%']);
const ATTRIBUTES = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'description', 'hint']);
const LETTERS = /[A-Za-z؀-ۿ]/;

function collectKeys(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const keys = new Map();
  const nameOf = (p) => (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : '');
  const read = (object, prefix) => {
    object.properties.forEach((p) => {
      if (!ts.isPropertyAssignment(p)) return;
      const key = prefix ? `${prefix}.${nameOf(p)}` : nameOf(p);
      if (ts.isObjectLiteralExpression(p.initializer)) read(p.initializer, key);
      else keys.set(key, p.initializer.getText());
    });
  };
  ts.forEachChild(source, function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      read(node.initializer, '');
      return;
    }
    ts.forEachChild(node, visit);
  });
  return keys;
}

function walk(dir, files = []) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) files.push(full);
  });
  return files;
}

function hardcoded(file) {
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const report = (node, value) => {
    const clean = value.trim();
    if (!LETTERS.test(clean) || ALLOWED.has(clean)) return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    found.push(`${path.relative(ROOT, file)}:${line + 1}  ${clean.slice(0, 60)}`);
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) report(node, node.text);
    if (ts.isJsxAttribute(node) && ATTRIBUTES.has(node.name.getText()) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) report(node, node.initializer.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** en.ts and ar.ts, plus the module files they spread in (contracting.*.ts, site.*.ts). */
const MODULE_LOCALES = ['contracting', 'site'];
const collectAll = (lang) =>
  new Map(
    [`src/lib/locales/${lang}.ts`, ...MODULE_LOCALES.map((m) => `src/lib/locales/${m}.${lang}.ts`)].flatMap((file) => [
      ...collectKeys(path.join(ROOT, file))
    ])
  );
const en = collectAll('en');
const ar = collectAll('ar');
const missingAr = [...en.keys()].filter((k) => !ar.has(k));
const missingEn = [...ar.keys()].filter((k) => !en.has(k));
const strings = SCAN.flatMap((dir) => walk(path.join(ROOT, dir))).flatMap(hardcoded);

const report = (title, rows) => {
  if (rows.length === 0) return;
  console.error(`\n${title} (${rows.length}):`);
  rows.slice(0, 40).forEach((r) => console.error(`  ${r}`));
};
report('Missing from ar.ts', missingAr);
report('Missing from en.ts', missingEn);
report('Text outside the translation files', strings);

const failed = missingAr.length + missingEn.length + strings.length > 0;
console.log(failed ? 'check:i18n failed' : `check:i18n passed: ${en.size} keys in each language, no hardcoded text`);
process.exitCode = failed ? 1 : 0;
