// The first home screen. YouTube's page asks for it from an inline script of
// its own, before webOS injects this one: window.pendingEarlyBrowse is set
// about 0.5 s after the page starts and settles about 2.5 s in, parsed before
// the JSON.parse hook exists; the app takes it about 4 s in. So after a fresh
// start Home kept its ads, its Shorts and YouTube's own thumbnails until the
// next page (#166). Only a fresh start does this, a TV that keeps the app
// loaded does not, which is why the ads came back only sometimes.
//
// Choosing another account loads the page again, from the cache: the app has
// then drawn Home before this script comes, and Home is asked for once more.
//
// From aktiwers' fix (webosbrew/youtube-webos PR #488) and foxi69's follow-up;
// the times are theirs, measured on webOS 25 and 26 TVs.
import { SELECTORS } from '../../core/selectors.js';
import { ResolveCommandRegistry } from '../../hooks/resolve-command.ts';
import { filterState } from './flags.js';
import { log } from './log.js';

const BROWSE_PATH = '/youtubei/v1/browse';

/**
 * Puts the response through the JSON.parse hook like any other, by writing it out and parsing it
 * again, and the result back into the object the app is about to read.
 */
function refilter(early) {
  const response = early && early.response;
  if (!response || typeof response !== 'object') return;
  const filtered = JSON.parse(JSON.stringify(response));
  const keys = Object.keys(filtered);
  for (let i = 0; i < keys.length; i++) response[keys[i]] = filtered[keys[i]];
  log.debug('Filtered the first home screen');
}

/** Whether a browse answer was there before this script (only finished requests are listed). */
function homeCameFirst() {
  const perf = window.performance;
  if (!perf || !perf.getEntriesByType) return false;
  return perf.getEntriesByType('resource').some((entry) => entry.name.indexOf(BROWSE_PATH) !== -1);
}

/**
 * Has YouTube load Home again, once, as soon as a page is drawn. Only when that page is a browse
 * page: from any other YouTube asks for Home itself, with the hook in place by then.
 */
function askAgain(registry) {
  const body = document.body;
  /** Settles it at the first page the body names; whether it did. */
  const settle = () => {
    const page = /WEB_PAGE_TYPE_\w+/.exec(body.className);
    if (!page) return false;
    if (page[0] === SELECTORS.BROWSE_PAGE_CLASS) {
      log.info('Home was drawn before the filters: asking for it again');
      registry.dispatch({ signalAction: { signal: 'SOFT_RELOAD_PAGE' } });
    }
    return true;
  };
  if (settle()) return;
  const observer = new MutationObserver(() => {
    if (settle()) observer.disconnect();
  });
  observer.observe(body, { attributes: true, attributeFilter: ['class'] });
}

/** Filters the home screen that was asked for before this script. Called once, with the hook in. */
export function filterEarlyBrowse() {
  const pending = window.pendingEarlyBrowse;
  let done;
  if (pending && typeof pending.then === 'function') done = pending.then(refilter);
  else if (filterState.anyFilterEnabled && homeCameFirst()) {
    done = ResolveCommandRegistry.getInstance().then(askAgain);
  }
  // The page handles its own failed request; here it only means nothing to filter.
  if (done) done.then(null, (e) => log.info('The first home screen stays as it came:', e));
}
