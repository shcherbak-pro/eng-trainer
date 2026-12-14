// Only the stable entry can offer a new public installation. The compatibility
// page and archives are outside this policy. Keep loopback for development.
export const APPROVED_DEPLOYMENT = Object.freeze({ protocol: 'https:', hostname: 'shcherbak-pro.github.io', path: '/eng-trainer/' });

/** The parts of a page's address that decide. `window.location` has them all. */
export type PageLocation = { protocol: string; hostname: string; port: string; pathname: string };

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/** Whether the page is one of the approved deployment: exactly that scheme, host and default port, at either exact entry path. */
export function isApprovedDeployment(location: PageLocation): boolean {
  return (
    location.protocol === APPROVED_DEPLOYMENT.protocol &&
    location.hostname === APPROVED_DEPLOYMENT.hostname &&
    location.port === '' &&
    (location.pathname === APPROVED_DEPLOYMENT.path || location.pathname === APPROVED_DEPLOYMENT.path + 'index.html')
  );
}

/** Whether a page at this address may offer the download of the speech model. */
export function mayOfferDownload(location: PageLocation): boolean {
  return ((location.protocol === 'http:' || location.protocol === 'https:') && isLoopbackHost(location.hostname)) || isApprovedDeployment(location);
}
