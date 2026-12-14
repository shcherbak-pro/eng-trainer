// Built-in content per product (ENG-V3-01).
//
//   stable-v2        content/catalog.json + content/packs/*   -> public/data/
//   experimental-v3  the same released baseline + content/v3/  -> its own staged public folder
//
// The released sources are the baseline of every product and are never edited for the
// experimental one. Reviewed field corrections belong to content/v3/overlay.json.
// They cannot add/remove entries, rename identifiers or change spoken learning text.
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { assembleContent, buildContent, jsonText, sha256 } from './content-build.mjs';
import { applyContentCorrections } from './content-corrections.mjs';
import { validateContentMirrors } from './content-mirrors.mjs';
import { EXPERIMENTAL_PUBLIC_DIR, removeGeneratedDir } from './generated-dirs.mjs';
import { EXPERIMENTAL_PRODUCT, STABLE_PRODUCT, isAppProduct, repoRoot } from './site-config.mjs';

export const OVERLAY_FILE = 'overlay.json';
export const CONTENT_NOTICES = ['CMUDICT-LICENSE.txt', 'CC-BY-SA-4.0.txt', 'ATTRIBUTION.md', 'pronunciation-review.json', 'index.html'];

/** Validate the actual published local notice targets, including the inventory. */
export async function validateContentNoticeLinks(folder) {
  const html = await readFile(join(folder, 'index.html'), 'utf8');
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  const targets = links.filter(link => !['../../#settings', '../../#pronunciation'].includes(link)).sort();
  const expected = CONTENT_NOTICES.filter(name => name !== 'index.html').sort();
  if (JSON.stringify(targets) !== JSON.stringify(expected)) throw new Error('Invalid content notice links: expected the attribution, inventory and both licence notices');
  for (const name of targets) if (!(await readFile(join(folder, name))).length) throw new Error(`Empty content notice: ${name}`);
  return targets;
}

/**
 * The staged public folder of each product that has one. These are constants of the code
 * (scripts/generated-dirs.mjs). The configuration must name the same folder, but the
 * folder that is deleted is always taken from here, never from the configuration.
 */
const STAGED_PUBLIC_DIRS = { [EXPERIMENTAL_PRODUCT]: EXPERIMENTAL_PUBLIC_DIR };
const OVERLAY_KEYS = ['baseline', 'blocks', 'changes', 'schemaVersion', 'variant'];
const BASELINE_KEYS = ['commit', 'manifestSha256'];

const sameKeys = (value, expected) => {
  const keys = Object.keys(value).sort();
  return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
};

/**
 * Reads a product's overlay folder strictly. Unknown files/keys are rejected; every
 * correction must match its exact old value before any generated content is written.
 */
export async function readOverlay(overlayDir, productId) {
  const where = `content overlay of ${productId}`;
  if (!existsSync(join(overlayDir, OVERLAY_FILE))) throw new Error(`${where}: ${OVERLAY_FILE} is missing`);
  const unexpected = (await readdir(overlayDir)).filter((name) => name !== OVERLAY_FILE);
  if (unexpected.length) {
    throw new Error(`${where}: unexpected ${unexpected.join(', ')}. Only ${OVERLAY_FILE} belongs in this folder.`);
  }

  const overlay = JSON.parse(await readFile(join(overlayDir, OVERLAY_FILE), 'utf8'));
  if (typeof overlay !== 'object' || overlay === null || Array.isArray(overlay) || !sameKeys(overlay, OVERLAY_KEYS)) {
    throw new Error(`${where}: must have exactly the keys ${OVERLAY_KEYS.join(', ')}`);
  }
  if (overlay.schemaVersion !== 1) throw new Error(`${where}: unsupported schemaVersion ${JSON.stringify(overlay.schemaVersion)}`);
  if (overlay.variant !== productId) throw new Error(`${where}: variant ${JSON.stringify(overlay.variant)} does not name this product`);
  const { baseline } = overlay;
  if (typeof baseline !== 'object' || baseline === null || !sameKeys(baseline, BASELINE_KEYS)) {
    throw new Error(`${where}: baseline must have exactly the keys ${BASELINE_KEYS.join(', ')}`);
  }
  if (!/^[0-9a-f]{40}$/.test(String(baseline.commit))) throw new Error(`${where}: baseline.commit must be a full commit id`);
  if (!/^[0-9a-f]{64}$/.test(String(baseline.manifestSha256))) throw new Error(`${where}: baseline.manifestSha256 must be a SHA-256`);
  for (const key of ['blocks', 'changes']) {
    if (!Array.isArray(overlay[key])) throw new Error(`${where}: ${key} must be a list`);
    if (key === 'blocks' && overlay[key].length) {
      throw new Error(`${where}: blocks is not empty. Content corrections cannot change navigation or learning associations.`);
    }
  }
  return overlay;
}

/**
 * The effective catalog of a product: the released baseline plus that product's overlay.
 * The stable product ignores content/v3/ entirely.
 */
export async function buildProductContent(productId, contentDir = join(repoRoot, 'content')) {
  if (!isAppProduct(productId)) throw new Error(`No built-in content is generated for "${productId}"`);
  const baseline = await buildContent(contentDir);
  if (productId === STABLE_PRODUCT) return baseline;
  if (productId !== EXPERIMENTAL_PRODUCT) throw new Error(`No content rules for the product "${productId}"`);

  const overlay = await readOverlay(join(contentDir, 'v3'), productId);
  const manifestSha256 = sha256(jsonText(baseline.manifest));
  if (overlay.baseline.manifestSha256 !== manifestSha256) {
    throw new Error(`content overlay of ${productId}: its baseline is ${overlay.baseline.manifestSha256}, but the released sources now build ${manifestSha256}. The released content must not change under an overlay.`);
  }
  if (!overlay.changes.length) return baseline;
  const packs = applyContentCorrections(baseline.assets.map(asset => asset.pack), overlay.changes);
  const exceptions = JSON.parse(await readFile(join(repoRoot, 'docs/content-quality/mirror-exceptions.json'), 'utf8'));
  validateContentMirrors(packs, exceptions);
  return assembleContent(baseline.manifest, packs);
}

/**
 * Writes a product's staged public folder: the static files of public/ and the product's
 * own generated data. The folder is rebuilt from nothing on every run, so a file of an
 * earlier run or of another product cannot stay in it. The stable folder public/ is
 * only read here; scripts/generate-content.mjs keeps writing public/data/ as before.
 *
 * This function deletes a folder, so it does not trust its caller. Whatever `site` says,
 * validated or not, the only folder it can remove is the product's own staged folder,
 * and only while that is a real folder inside the repository (see removeGeneratedDir).
 * A refusal happens before anything is removed or written.
 */
export async function stageProductPublic(site, productId) {
  const product = site.products[productId];
  if (!product || !isAppProduct(productId)) throw new Error(`"${productId}" has no staged public folder`);
  if (productId === STABLE_PRODUCT) throw new Error('The stable product uses public/ directly and is never staged');
  if (!Object.hasOwn(STAGED_PUBLIC_DIRS, productId)) throw new Error(`"${productId}" has no staged public folder`);
  const stagedDir = STAGED_PUBLIC_DIRS[productId];
  if (product.publicDir !== stagedDir) {
    throw new Error(`"${productId}" is staged in "${stagedDir}" and nowhere else, but its publicDir is ${JSON.stringify(product.publicDir)}. Nothing was removed or written.`);
  }

  const { manifest, assets } = await buildProductContent(productId);
  const stablePublic = join(repoRoot, site.products[STABLE_PRODUCT].publicDir);

  // The one removal of this module, checked on disk immediately before it happens.
  const target = await removeGeneratedDir(repoRoot, stagedDir, ['staged-public']);
  await mkdir(join(target, 'data-v3', 'packs'), { recursive: true });
  for (const name of await readdir(stablePublic)) {
    // public/data/ holds the stable product's generated catalog. It never enters another product.
    if (name !== 'data') await cp(join(stablePublic, name), join(target, name), { recursive: true });
  }
  for (const asset of assets) await writeFile(join(target, 'data-v3', asset.url), asset.text);
  await writeFile(join(target, 'data-v3', 'manifest.json'), jsonText(manifest));
  // Attribution and the per-form source inventory travel with derived v3 data.
  // Missing notices fail the build; they cannot silently disappear on distribution.
  await mkdir(join(target, 'licenses/content'), { recursive: true });
  for (const name of CONTENT_NOTICES) await cp(join(repoRoot, 'docs/content-quality', name), join(target, 'licenses/content', name));
  await validateContentNoticeLinks(join(target, 'licenses/content'));
  return { manifest, assets, target };
}
