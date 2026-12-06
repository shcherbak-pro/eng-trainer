import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildProductContent } from './product-content.mjs';
import { auditContent } from './content-quality.mjs';
import { repoRoot } from './site-config.mjs';
const args = process.argv.slice(2);
const value = flag => { const at = args.indexOf(flag); return at < 0 ? undefined : args[at + 1]; };
const product = value('--product') ?? 'experimental-v3';
// Editorial findings are part of the audit inputs, not an optional best-effort overlay.
// Resolve from the checked-out source so another working directory cannot silently omit them.
const editorial = JSON.parse(await readFile(join(repoRoot, 'docs/content-quality/assessments.json'), 'utf8'));
if (editorial.schemaVersion !== 1 || !Array.isArray(editorial.entries)) throw new Error('Invalid editorial assessment inventory.');
const assessments = editorial.entries;
const built = await buildProductContent(product);
const report = { product, ...auditContent(built, { assessments }) };
const output = value('--out');
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ product, scope: report.scope, byType: report.byType, transcriptionByType: report.transcriptionByType, categories: report.categories, definiteErrors: report.definiteErrors, warnings: report.warnings }, null, 2));
if (args.includes('--check') && report.definiteErrors) process.exitCode = 1;
