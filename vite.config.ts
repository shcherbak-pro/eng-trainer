import { resolve } from 'node:path';
import { defineConfig, normalizePath, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { assertBuildDestinations } from './scripts/generated-dirs.mjs';
import { inlineScriptHashes, pagePolicy } from './scripts/pronunciation-policy.mjs';
import { EXPERIMENTAL_PRODUCT, STABLE_PRODUCT, loadSiteConfig, productBuild, versionLinks } from './scripts/site-config.mjs';

// One source tree builds two products (ENG-V3-01). The product is chosen at build time:
//
// Product IDs and storage/backup formats are permanent. Only their addresses change.
const site = loadSiteConfig();
const product = productBuild(site, process.env.ENG_PRODUCT ?? STABLE_PRODUCT);

/** Visible on direct links, before startup, and even if an asset is unavailable. */
function versionNavigation(): Plugin {
  const current = product.id === EXPERIMENTAL_PRODUCT;
  const links = versionLinks(site, product.id);
  const link = (id: string) => links.find(item => item.product === id)!.href;
  const title = current ? 'Eng Trainer v3' : 'Eng Trainer v2 archive';
  let base = product.base;
  const navigation = () => [
    '<p class="version-bar" data-version-banner>',
    current
      ? `<strong>Eng Trainer v3</strong> · <a data-continue href="${link(STABLE_PRODUCT)}">Continue in v2</a> (separate history)`
      : `<strong>Archived v2</strong> · Your v2 history stays here. <a href="${link(EXPERIMENTAL_PRODUCT)}">Open v3</a>`,
    ` · <a href="${link('legacy-v1')}">Legacy v1</a>`,
    current ? ' · <a href="#backup">Backup</a> · <a href="#pronunciation">Speech practice</a>' : '',
    current ? ` · <a href="${base}licenses/content/">Content sources and licences</a>` : '',
    '</p>'
  ].join('');
  return {
    name: 'eng-trainer:version-navigation',
    configResolved(config) { base = config.base; },
    transformIndexHtml(html) {
      const root = '<div id="app"></div>';
      const original = '<title>English Assessment Trainer</title>';
      if (!html.includes(root) || !html.includes(original)) throw new Error('Missing application entry or title');
      return {
        html: html.replace(original, `<title>${title}</title>`).replace(root, `${navigation()}\n    ${root}`),
        tags: [
          { tag: 'meta', attrs: { name: 'eng-trainer-product', content: product.id }, injectTo: 'head' },
          { tag: 'style', children: '.version-bar{margin:0;padding:.45rem 1rem;text-align:center;font:.875rem/1.6 system-ui,sans-serif;color:var(--color-text);background:var(--color-surface);border-bottom:1px solid var(--color-divider)}.version-bar a{color:inherit;text-underline-offset:.18em}.version-bar [data-continue]{font-weight:700}', injectTo: 'head' }
        ]
      };
    }
  };
}

/**
 * Gives the built entry page of the experimental product its Content-Security-Policy
 * (ENG-V3-02, stage A), as a meta element right after the charset. GitHub Pages cannot
 * send the policy as a header.
 *
 * The policy governs the page, and the recognizer's Worker because that Worker is started
 * from a blob: address and so inherits it (src/features/pronunciation/recognition/bootstrap.ts).
 * It allows this origin and nothing else: no other host for requests, scripts or
 * Workers. The one inline script of index.html, which sets the theme, is allowed by its
 * hash. scripts/pronunciation-policy.mjs holds the text; the product gates compare the
 * built page with it.
 *
 * Build only: the development server needs inline scripts and a WebSocket of its own.
 */
function experimentalPagePolicy(): Plugin {
  const charset = '<meta charset="UTF-8" />';
  return {
    name: 'eng-trainer:experimental-page-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!html.includes(charset)) throw new Error('index.html: the charset element was not found');
        const policy = pagePolicy(inlineScriptHashes(html));
        return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      }
    }
  };
}

/**
 * Source folders that only the experimental product is built from: the speech feature
 * (ENG-V3-02, stage A), and backup and recovery (ENG-V3-R1A).
 */
const EXPERIMENTAL_ONLY_SOURCES = ['src/features/pronunciation', 'src/features/backup', 'src/features/challenges'];

/**
 * Builds a product that is not the experimental one without the experimental-only
 * source folders (ENG-V3-02, stage A): an import that leads into one of them gets an
 * empty module in its place.
 *
 * The compile-time guard in App.svelte already removes the feature's code from the
 * stable build. It does not stop the bundler from reading the guarded module first, and
 * files that a module emits while it is read (a Worker, a WebAssembly binary) would
 * land in the stable build folder although nothing refers to them. With this plugin the
 * stable build never reads those sources at all. The released-site lock still decides:
 * the stable output must be the released files and nothing else.
 *
 * Build only. Tests import the feature's modules directly, for either product.
 */
function withoutExperimentalSources(): Plugin {
  let folders: string[] = [];
  const empty = '\0eng-trainer:experimental-only';
  return {
    name: 'eng-trainer:without-experimental-sources',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      // From the root Vite resolved, so the folders are spelled exactly like the module addresses.
      folders = EXPERIMENTAL_ONLY_SOURCES.map((folder) => `${normalizePath(resolve(config.root, folder))}/`);
    },
    async resolveId(source, importer, options) {
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved) return null;
      const file = normalizePath(resolved.id).split('?')[0];
      return folders.some((folder) => file.startsWith(folder)) ? empty : null;
    },
    load(id) {
      return id === empty ? 'export default null;' : null;
    }
  };
}

/**
 * Vite empties its output folder before it writes a build. This stops a build unless that
 * folder is one this repository generates (scripts/generated-dirs.mjs): a product build
 * folder or a work area of the checks, and on disk a real folder, not a file, a link or
 * another spelling of a source folder. A Rollup output option would give Vite further
 * folders to empty, so none is accepted. Assets go to "assets", no manifest is written,
 * and the folder may hold no ".git" entry, which Vite would keep and could write through.
 * The check sees the options from every source (this file, the JavaScript API, the
 * command line), runs before Vite empties or writes an output folder and adds nothing to
 * the build output.
 */
function ownedOutputFolder(): Plugin {
  return {
    name: 'eng-trainer:owned-output-folder',
    apply: 'build',
    configResolved(config) {
      assertBuildDestinations(config);
    }
  };
}

export default defineConfig({
  base: product.base,
  publicDir: product.publicDir,
  plugins: [svelte(), ownedOutputFolder(), versionNavigation(), ...(product.id === EXPERIMENTAL_PRODUCT ? [experimentalPagePolicy()] : [withoutExperimentalSources()])],
  define: product.define,
  build: {
    target: 'es2020',
    outDir: product.outDir
  },
  // The recognizer's Worker of the experimental product is an ES module, started from a
  // blob: address (bootstrap.ts). The stable product has no Worker, so this changes nothing there.
  worker: {
    format: 'es'
  },
  // Keep the dev server away from the other application and from build output.
  optimizeDeps: {
    entries: ['index.html']
  },
  server: {
    watch: {
      ignored: ['**/v1/**', '**/site-dist/**', '**/dist-v3/**', '**/.variant/**', '**/.site-test/**', '**/.rehearsal/**', '**/.local/**']
    }
  }
});
