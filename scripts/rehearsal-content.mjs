// Source-derived expectations and focused checks shared by the rehearsal and its tests.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { jsonText, sha256 } from './content-build.mjs';
import { buildProductContent, CONTENT_NOTICES, validateContentNoticeLinks } from './product-content.mjs';
import { compareInventory, SPEECH_SCREEN } from './product-gates.mjs';
import { EXPERIMENTAL_PRODUCT, repoRoot } from './site-config.mjs';

const describe = (path, bytes) => ({ path, bytes: Buffer.byteLength(bytes), sha256: sha256(bytes) });

/** Prepare before building: neither promoted output nor its manifest supplies expected values. */
export async function prepareV3RehearsalContent() {
  const { manifest, assets } = await buildProductContent(EXPERIMENTAL_PRODUCT);
  const noticesDir = join(repoRoot, 'docs/content-quality');
  await validateContentNoticeLinks(noticesDir);
  const notices = await Promise.all(CONTENT_NOTICES.map(async name => describe(`licenses/content/${name}`, await readFile(join(noticesDir, name)))));
  const speechNotices = await Promise.all(['moonshine-LICENSE', 'onnxruntime-LICENSE', 'onnxruntime-ThirdPartyNotices'].map(async name => ({
    name, ...describe(`${name}.txt`, await readFile(join(repoRoot, 'src/features/pronunciation/licences', `${name}.txt`)))
  })));
  return {
    catalog: [describe('data/manifest.json', jsonText(manifest)), ...assets.map(asset => describe(`data/${asset.url}`, asset.text))],
    notices, speechNotices
  };
}

export function checkV3RehearsalCatalog(files, expected, folder = 'data') {
  return compareInventory(files.filter(file => file.path.startsWith(folder + '/')),
    expected.catalog.map(file => ({ ...file, path: folder + file.path.slice(4) })));
}

/** Both entry points must use the arrangement's base and lead to the unchanged source notices. */
export async function checkV3RehearsalAttribution({ dir, files, base, expected }) {
  const problems = compareInventory(files.filter(file => file.path.startsWith('licenses/content/')), expected.notices);
  try { await validateContentNoticeLinks(join(dir, 'licenses/content')); }
  catch (error) { problems.push(`content notice targets: ${error.message}`); }

  const html = await readFile(join(dir, 'index.html'), 'utf8');
  const banner = html.match(/<p\b[^>]*\bdata-(?:preview|version)-banner\b[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
  const links = [...banner.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>Content sources and licences<\/a>/g)].map(match => match[1]);
  const destination = `${base}licenses/content/`;
  if (links.length !== 1 || links[0] !== destination) problems.push(`banner content attribution must link once to ${destination}`);

  const scripts = await Promise.all(files.filter(file => file.path.endsWith('.js')).map(async file => ({ path: file.path, text: await readFile(join(dir, file.path), 'utf8') })));
  const speech = scripts.filter(file => file.text.includes(SPEECH_SCREEN));
  if (speech.length !== 1 || !speech[0].text.includes(JSON.stringify(destination)) || !speech[0].text.includes('data-content-licences')) {
    problems.push(`Pronunciation content attribution must link to ${destination} in its own screen`);
  }
  for (const notice of expected.speechNotices) {
    const matches = files.filter(file => new RegExp(`^assets/${notice.name}-[\\w-]+\\.txt$`).test(file.path));
    if (matches.length !== 1 || matches[0].bytes !== notice.bytes || matches[0].sha256 !== notice.sha256) {
      problems.push(`model/runtime notice differs from its source: ${notice.name}`);
    }
  }
  return problems;
}
