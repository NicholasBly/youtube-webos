// Fix Black Tile Previews (webOS 22 and newer; the legacy build has
// preview-cover-absent.js). A tile preview does not play inside the tile:
// YouTube's one shared player is scaled down onto it, *behind* the browse
// page. webOS puts decoded video on a hardware plane under the page, so
// anything the page paints over that spot covers the picture while the sound
// plays: on some TVs (an LG C2, C4 and CS among them) a preview was sound over
// a black tile (NicholasBly/youtube-webos#221).
//
// While a preview plays, the elements of YouTube's page stacked over the
// middle of its video that paint a background or are an image, and cover most
// of it, lose that paint (a class, see preview-cover.css), and get it back when
// it stops, the page changes or the setting goes off. Layout and the focus
// ring's shadow are untouched.
//
// A look-up restyles the whole page twice (previewStack), so there are few: when
// the preview starts, when a transition around the video ends or the window
// resizes (once per frame however many events), and once the focus has stayed
// put after a move, which most often has stopped the preview by then. Every
// RESCAN_MS while it plays, for layers YouTube recycles, but only if YouTube's
// page changed or the video moved since the last one. A TV whose previews
// already show finds nothing to clear.
//
// From foxi69/youtube-webos#156 (diagnosed on a TV in foxi69/youtube-webos#67),
// ported in NicholasBly/youtube-webos#229 by valentinBoch, who confirmed the
// picture on an affected TV; when to look and what to leave alone follow foxi69's
// later versions of it. GPL-3.0, as this project.
import { configAddChangeListener, configRead } from '../core/config.js';
import { isWatchPage, isShortsPage } from '../core/page-state.js';
import { getWebOSVersion } from '../core/webos.js';
import { SELECTORS } from '../core/selectors.js';
import './preview-cover.css';

const CLEAR = 'ytaf-preview-cover';
const RESCAN_MS = 5000;
// A re-check that finds nothing changed looks all the same every this many times.
const FULL_EVERY = 5;
// How long the focus has to stay put before a move of it is looked up: a held
// arrow key is one look-up, and a preview the move stops is none.
const FOCUS_SETTLE_MS = 200;
// How much of the video a layer must cover to be cleared. The page and the
// tile's own picture cover all of it; the thumbnail of another row, which only
// lies over its middle, keeps its picture.
const MIN_COVER = 0.5;

let active = null;
let timer = null;
let frame = null;
let settle = null;
let cleared = [];
// Since the last look-up: whether YouTube's page changed, where the video was
// then, and the re-checks skipped.
let pageChanged = true;
let lastPlace = '';
let skipped = 0;

// The first change to YouTube's page since the last look-up is noted and ends
// the watch: one call, however busy the page is.
const pageWatch = new MutationObserver(() => {
  pageChanged = true;
  pageWatch.disconnect();
});

/** Restore the elements that are no longer above the current preview. */
function updateCover(next) {
  for (const el of cleared) if (!next.includes(el)) el.classList.remove(CLEAR);
  for (const el of next) if (!el.classList.contains(CLEAR)) el.classList.add(CLEAR);
  cleared = next;
}

/** Stop sampling when playback stops, the element is removed, or the page changes. */
function stop() {
  clearInterval(timer);
  timer = null;
  clearTimeout(settle);
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  active = null;
  pageWatch.disconnect();
  updateCover([]);
}

/** Whether the followed video still plays as a preview. */
const isPreviewPlaying = () =>
  !!active?.isConnected &&
  !active.paused &&
  !active.ended &&
  !active.error &&
  !isWatchPage() &&
  !isShortsPage();

/** Can this element's own paint cover a hardware video plane? */
function paints(el) {
  if (el.classList.contains(CLEAR) || el.matches('img, canvas, svg')) return true;
  const style = getComputedStyle(el);
  const bg = style.backgroundColor;
  return (
    (bg && bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) ||
    (style.backgroundImage && style.backgroundImage !== 'none')
  );
}

/** Hit-test decoration too, without changing the pointer target of any user event. */
function previewStack(x, y) {
  const probe = document.createElement('style');
  probe.textContent = '* { pointer-events: auto !important; }';
  document.head.appendChild(probe);
  try {
    return document.elementsFromPoint(x, y);
  } finally {
    probe.remove();
  }
}

/** Whether an element covers at least MIN_COVER of the box `rect`. */
function coversMost(el, rect) {
  const own = el.getBoundingClientRect();
  const width = Math.min(rect.right, own.right) - Math.max(rect.left, own.left);
  const height = Math.min(rect.bottom, own.bottom) - Math.max(rect.top, own.top);
  return width > 0 && height > 0 && width * height >= MIN_COVER * rect.width * rect.height;
}

/** Where a box is, as one string to compare. */
const placeOf = (rect) => [rect.left, rect.top, rect.width, rect.height].join();

/** Follow tile recycling, clearing only layers in front of the playing video. */
function refresh() {
  if (!isPreviewPlaying()) {
    stop();
    return;
  }
  const rect = active.getBoundingClientRect();
  const app = document.querySelector(SELECTORS.APP_ROOT) || document.body;
  const next = [];
  if (rect.width && rect.height && (rect.width < innerWidth || rect.height < innerHeight)) {
    const stack = previewStack(rect.left + rect.width / 2, rect.top + rect.height / 2);
    for (const el of stack) {
      if (el.contains(active)) break;
      // The app's own layers (the settings panel, the black screen, the toasts)
      // sit on <body> beside YouTube's page, and stay as they are.
      if (app.contains(el) && paints(el) && coversMost(el, rect)) next.push(el);
    }
  }
  updateCover(next);
  lastPlace = placeOf(rect);
  skipped = 0;
  pageChanged = false;
  // Anew, so the classes just set are not among the changes it sees.
  pageWatch.disconnect();
  pageWatch.observe(app, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden']
  });
}

/** Coalesce navigation events into one hit-test after the layout settles. */
function queueRefresh() {
  if (!active || frame !== null) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    refresh();
  });
}

/** The timed re-check: a look-up when anything can have changed since the last one. */
function recheck() {
  if (
    isPreviewPlaying() &&
    !pageChanged &&
    ++skipped < FULL_EVERY &&
    placeOf(active.getBoundingClientRect()) === lastPlace
  ) {
    return;
  }
  queueRefresh();
}

/** The focus moved while a preview plays: a look-up once it stays put (FOCUS_SETTLE_MS). */
function onFocusIn() {
  if (!active) return;
  clearTimeout(settle);
  settle = setTimeout(queueRefresh, FOCUS_SETTLE_MS);
}

/**
 * Whether the fix runs: its switch, or OLED-Care Mode, whose true-black browse page is drawn over
 * every preview on every TV (NicholasBly/youtube-webos#231; foxi69/youtube-webos 2216457).
 */
function wanted() {
  return configRead('clearPreviewCover') || configRead('enableOledCareMode');
}

/** Start following an already-playing inline video or the one that just started. */
function follow(video) {
  if (isWatchPage() || isShortsPage() || !wanted()) return;
  active = video;
  refresh();
  // Catch recycled layers even if YouTube did not move focus or restart playback.
  if (active && timer === null) timer = setInterval(recheck, RESCAN_MS);
}

/** Handle changes of page or setting without requiring a new playing event. */
function sync() {
  stop();
  if (!wanted() || isWatchPage() || isShortsPage()) return;
  for (const video of document.querySelectorAll('video')) {
    // A media error leaves paused and ended false: a failed video is not playing.
    if (!video.paused && !video.ended && !video.error) {
      follow(video);
      break;
    }
  }
}

// The settings page shows the switch only where this is true. (The legacy
// build has preview-cover-absent.js in place of this module.)
export const previewCoverAvailable =
  getWebOSVersion() >= 22 && typeof document.elementsFromPoint === 'function';

if (previewCoverAvailable) {
  document.addEventListener('focusin', onFocusIn, true);
  window.addEventListener('resize', queueRefresh);
  document.addEventListener('transitionend', ({ target }) => {
    if (active && target.contains(active)) queueRefresh();
  });
  document.addEventListener(
    'playing',
    ({ target }) => {
      if (target instanceof HTMLVideoElement) follow(target);
    },
    true
  );
  for (const event of ['pause', 'ended', 'emptied', 'error']) {
    document.addEventListener(
      event,
      ({ target }) => {
        if (target === active) stop();
      },
      true
    );
  }
  window.addEventListener('ytaf-page-update', sync);
  configAddChangeListener('clearPreviewCover', sync);
  configAddChangeListener('enableOledCareMode', sync);
  sync();
}
