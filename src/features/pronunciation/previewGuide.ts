/**
 * Facts of the published test preview that the screen states (ENG-V3-PREVIEW-01).
 *
 * The licence notices are files of this application: the build gives them an address on
 * its own origin, like its other assets. The model's notice is also published next to
 * the model files (scripts/model-assets.mjs).
 */
import modelLicenceUrl from './licences/moonshine-LICENSE.txt?url&no-inline';
import runtimeLicenceUrl from './licences/onnxruntime-LICENSE.txt?url&no-inline';
import runtimeNoticesUrl from './licences/onnxruntime-ThirdPartyNotices.txt?url&no-inline';

/**
 * Where a tester reports a problem. This is the one address of another site in the whole
 * feature. It is a link that the tester follows, never a request of the page: the page
 * policy allows requests to this origin only.
 */
export const REPORT_ADDRESS = 'https://github.com/shcherbak-pro/eng-trainer/issues';

/** Offline content notices, separate from the downloadable model/runtime licences. */
export const CONTENT_LICENCES_URL = `${import.meta.env.BASE_URL}licenses/content/`;

/** The browsers in which the first-use flow of the preview was run. Nothing else is claimed. */
export const TESTED_BROWSERS = 'Chromium 159 and Firefox 159 on a Windows 11 desktop, with synthetic speech';

/** The licence notices of what a download brings into the browser: the model and the runtime that runs it. */
export const LICENCE_NOTICES: readonly { id: string; label: string; href: string }[] = [
  { id: 'model', label: 'Moonshine model: MIT licence', href: modelLicenceUrl },
  { id: 'runtime', label: 'ONNX Runtime: MIT licence', href: runtimeLicenceUrl },
  { id: 'runtime-third-party', label: 'ONNX Runtime: third-party notices', href: runtimeNoticesUrl }
];
