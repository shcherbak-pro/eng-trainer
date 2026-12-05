// Assembles the GitHub Pages site from the product builds that are published:
//
//   dist/      (stable-v2, built by `npm run build`)          -> site-dist/
//   v1/dist/   (legacy-v1, built by `npm run build:v1`)       -> site-dist/v1/
//   dist-v3/   (experimental-v3, built by `npm run build:v3`) -> site-dist/v3/
//   .local/models/<model id>/ (`npm run prototype:model`)     -> site-dist/v3/models/<model id>/
//
// Which products are published is the committed `publish` flag of each route in
// site.config.json. This script takes no argument and reads no environment variable,
// so nothing but a reviewed change of that file can add a product to the site.
// A product whose route says `"publish": false` is never copied here.
//
// The experimental route is published as a test preview (ENG-V3-PREVIEW-01). Its speech
// model is not in Git and not in a build: the pinned files are downloaded to a local
// folder, proved by size and SHA-256, and copied into the one declared directory below
// the route (scripts/model-assets.mjs). Without them the assembly refuses to start.
//
// The script only copies files. It never builds, and it never touches the build directories.
import { PRODUCTION_SITE_DIR, assemblePublishedSite, describeAssembly } from './site-assembly.mjs';
import { loadSiteConfig } from './site-config.mjs';

try {
  const site = loadSiteConfig();
  const { assembled, modelAssets } = await assemblePublishedSite({ site, target: PRODUCTION_SITE_DIR });
  console.log(describeAssembly(site, PRODUCTION_SITE_DIR, assembled, modelAssets));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
