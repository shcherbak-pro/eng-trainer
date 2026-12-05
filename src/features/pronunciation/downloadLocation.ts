/**
 * Where this application may download a speech model (ENG-V3-02, stage A; ENG-V3-PREVIEW-01).
 *
 * A download is offered in two places, and each is named here:
 *
 * 1. A page of this computer's own loopback address, where the local prototype server
 *    runs (scripts/prototype/server.mjs).
 * 2. The one approved deployment of the experimental product: the test preview that the
 *    owner approved for publication. It is named by its scheme, its host and its path.
 *    A copy of the build on any other host, on another path of that host, or over plain
 *    HTTP offers no download.
 *
 * Everything else about a download is unchanged and does not depend on the place: the
 * learner's confirmation, the room that the browser must report, the lock of the model
 * cache, and the size and SHA-256 of every file (models/install.ts). The files are asked
 * from the page's own origin, never from another host.
 *
 * The application cannot tell a browser profile made for testing from a personal one.
 * Choosing the profile, and saving a backup file first, is the tester's part; the screen
 * says so.
 */

/**
 * The approved deployment. The host is written without a scheme on purpose: no source
 * file of the feature holds an address that could be requested.
 */
export const APPROVED_DEPLOYMENT = Object.freeze({ protocol: 'https:', hostname: 'shcherbak-pro.github.io', path: '/eng-trainer/v3/' });

/** The parts of a page's address that decide. `window.location` has them all. */
export type PageLocation = { protocol: string; hostname: string; port: string; pathname: string };

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/** Whether the page is one of the approved deployment: exactly that scheme, host and default port, below that path. */
export function isApprovedDeployment(location: PageLocation): boolean {
  return (
    location.protocol === APPROVED_DEPLOYMENT.protocol &&
    location.hostname === APPROVED_DEPLOYMENT.hostname &&
    location.port === '' &&
    location.pathname.startsWith(APPROVED_DEPLOYMENT.path)
  );
}

/** Whether a page at this address may offer the download of the speech model. */
export function mayOfferDownload(location: PageLocation): boolean {
  return isLoopbackHost(location.hostname) || isApprovedDeployment(location);
}
