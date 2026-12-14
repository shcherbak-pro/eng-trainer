// Fixed production assembly. The already-built v3 is at the root with verified
// model assets. v2, v1 and the static v3 compatibility entry have distinct paths.
import { assemblePromotion } from './transition-assets.mjs';
import { PRODUCTION_SITE_DIR, describeAssembly } from './site-assembly.mjs';
import { loadSiteConfig } from './site-config.mjs';

try {
  const site = loadSiteConfig();
  const { assembled, modelAssets } = await assemblePromotion({ site, target: PRODUCTION_SITE_DIR });
  console.log(describeAssembly(site, PRODUCTION_SITE_DIR, assembled, modelAssets));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
