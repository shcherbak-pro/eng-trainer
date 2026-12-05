// The model-assets directory of a published experimental route (ENG-V3-PREVIEW-01).
//
// The speech model is not in Git and not in any build. When the experimental route is
// published, the production assembly adds the model below that route, in one declared
// directory and nowhere else:
//
//   <route>models/<model id>/<pinned path>   the pinned files, byte for byte
//   <route>models/<model id>/LICENSE.txt     the model's licence notice (a committed file)
//
// That is the address the application asks for after the learner's confirmation
// (src/features/pronunciation/recognition/localMl.ts): the site's own origin, so the
// page policy stays `connect-src 'self'` and a browser never contacts the model hub.
//
// The files come from the local folder that `npm run prototype:model` fills from the hub
// at the pinned commit (scripts/prototype/fetch-model.mjs). Each one is compared with the
// pinned size and SHA-256 before anything is written, and again after it was written.
// The product gates then compare the directory in the assembled site with the same list
// (scripts/product-gates.mjs), so a missing, changed or extra file stops the upload.
//
// Nothing in this module reads an environment variable or a command-line argument.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assertGeneratedDir } from './generated-dirs.mjs';
import { localModelDir, mismatch, readPinned, sha256 } from './prototype/model-files.mjs';
import { EXPERIMENTAL_PRODUCT, repoRoot, routeOf } from './site-config.mjs';

/** The one folder below the experimental route that may hold model files. A build never has it. */
export const MODEL_ASSETS_FOLDER = 'models';
/** The licence notice of the model, as it is published next to the model files. No pinned path can have this name: pinned paths are lower-case. */
export const MODEL_LICENCE_NAME = 'LICENSE.txt';
/** The committed notice. The application links to the same file (PronunciationPage.svelte). */
export const MODEL_LICENCE_SOURCE = 'src/features/pronunciation/licences/moonshine-LICENSE.txt';

/** The model-assets directory, relative to the experimental route, with a trailing "/". */
export const modelAssetsDir = (pinned) => `${MODEL_ASSETS_FOLDER}/${pinned.model.id}/`;

/**
 * The declared files of the model-assets directory: path relative to the experimental
 * route, size and SHA-256. The model files are the pinned list. The notice is the
 * committed file of the checked-out sources.
 */
export function declaredModelAssets(pinned, root = repoRoot) {
  const dir = modelAssetsDir(pinned);
  const notice = readFileSync(join(root, ...MODEL_LICENCE_SOURCE.split('/')));
  return [
    ...pinned.model.files.map((file) => ({ path: `${dir}${file.path}`, bytes: file.bytes, sha256: file.sha256 })),
    { path: `${dir}${MODEL_LICENCE_NAME}`, bytes: notice.length, sha256: sha256(notice) }
  ];
}

/**
 * Reads the model files from the local folder and the notice from the sources, and
 * proves each one before it is returned. A missing file or a file that is not the
 * pinned one is an error: nothing is repaired or downloaded here.
 */
export function readModelAssets(sourceRoot = repoRoot) {
  const pinned = readPinned(sourceRoot);
  const local = localModelDir(pinned);
  const dir = modelAssetsDir(pinned);
  const assets = [];
  for (const file of pinned.model.files) {
    const path = join(sourceRoot, ...local.split('/'), ...file.path.split('/'));
    if (!existsSync(path)) {
      throw new Error(`Missing ${local}/${file.path}. The experimental route is published with its speech model. Download the pinned files first: npm run prototype:model`);
    }
    const bytes = readFileSync(path);
    const problem = mismatch(file, bytes);
    if (problem) throw new Error(`${local}: ${problem}. Nothing was copied. Download the pinned files again: npm run prototype:model`);
    assets.push({ path: `${dir}${file.path}`, bytes });
  }
  assets.push({ path: `${dir}${MODEL_LICENCE_NAME}`, bytes: readFileSync(join(sourceRoot, ...MODEL_LICENCE_SOURCE.split('/'))) });
  return { pinned, assets };
}

/**
 * Writes the model-assets directory below the experimental route of an assembled site.
 *
 * `target` is an assembly folder or a folder in a work area of the checks, relative to
 * `root`. `assets` is the result of `readModelAssets`. Refused, before anything is written:
 * a target that is not such a folder, a site without the experimental product at its
 * route, and a route that already holds a folder named "models".
 *
 * Returns the written files as an inventory: path relative to the site, size, SHA-256.
 */
export async function writeModelAssets({ site, target, assets, root = repoRoot }) {
  const { path: siteDir } = assertGeneratedDir(root, target, ['site', 'work']);
  const route = routeOf(site, EXPERIMENTAL_PRODUCT);
  const routeDir = join(siteDir, ...route.path.split('/').filter(Boolean));
  if (!existsSync(join(routeDir, 'index.html'))) throw new Error(`"${target}/${route.path}" holds no assembled ${EXPERIMENTAL_PRODUCT}. The model files are added to an assembled route only.`);
  if (existsSync(join(routeDir, MODEL_ASSETS_FOLDER))) throw new Error(`"${target}/${route.path}${MODEL_ASSETS_FOLDER}" exists already. A build must not bring a folder with this name, and the model files are written once.`);

  const written = [];
  for (const asset of assets) {
    const path = join(routeDir, ...asset.path.split('/'));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, asset.bytes);
    // Read back from the disk: what is uploaded is the file, not the buffer.
    const stored = readFileSync(path);
    if (stored.length !== asset.bytes.length || sha256(stored) !== sha256(asset.bytes)) throw new Error(`${target}/${route.path}${asset.path} was not written completely.`);
    written.push({ path: `${route.path}${asset.path}`, bytes: stored.length, sha256: sha256(stored) });
  }
  return written;
}
