// DeArrow (https://dearrow.ajay.app): crowdsourced titles and thumbnails in
// place of clickbait ones, on the tiles of shelves and grids. Off by default;
// its own page in the options panel.
//
// A branding lookup takes a request per video, which the JSON.parse hook
// cannot wait for, so it works in two halves:
//   1. applyDeArrow() runs in the parse hook (adblock/parse-hook.js) and
//      writes what is already decided into every tile of the response, so
//      those render right the first time; videos not seen before are queued
//      for a lookup (lookup.js).
//   2. When a lookup lands, the tiles already on screen are patched
//      (sweep.js). Tiles are rebuilt as the user moves around, so the sweep
//      also follows every parse and key press.
// What is shown follows the extension: the top title or thumbnail unless it
// is the original or voted below zero (a locked one always wins), with the
// extension's own title formatter (src/vendor/dearrow).
import { configRead, configAddChangeListener } from '../../core/config.js';
import { CACHE_LIMIT, DEARROW_CONFIG_KEYS, KEPT_ON_SCREEN, SWEEP_DELAY } from './constants.js';
import { videos, nextGeneration } from './state.js';
import { forgetThumbs, thumbsFull } from './thumbs.js';
import { patchResponseTiles, unpatchResponses, applyToVideo } from './tiles.js';
import { sweepTiles } from './sweep.js';
import { queueLookups, clearQueue, setChangeHandler } from './lookup.js';
import { log } from './log.js';

export { titleFormattingSupported } from './titles.js';

let sweepTimer = null;

/** Drops the sweep waiting for its moment. */
function cancelSweep() {
  clearTimeout(sweepTimer);
  sweepTimer = null;
}

/** Sweeps the rendered tiles SWEEP_DELAY from now, once however often it is asked. */
function scheduleSweep() {
  if (sweepTimer || !configRead('enableDeArrow')) return;
  sweepTimer = setTimeout(() => {
    sweepTimer = null;
    sweepTiles(false);
  }, SWEEP_DELAY);
}

/**
 * Forgets everything (too many videos remembered, or DeArrow switched off):
 * originals back on screen and in the stored responses while they are still
 * known, then the videos, the queue and the thumbnails, whose blobs are freed.
 * Returns the videos that have a tile on screen.
 */
function wipe() {
  log.debug('Forgetting', videos.size, 'videos');
  // A pending sweep would undo the originals on screen.
  cancelSweep();
  const rendered = sweepTiles(true);
  unpatchResponses();
  nextGeneration();
  videos.clear();
  clearQueue();
  forgetThumbs();
  return rendered;
}

/**
 * Remembers `rendered` again after a wipe, with the answers they had, and decides what they show:
 * no response to come names the tiles already on screen, which would keep YouTube's originals.
 */
function keepOnScreen(rendered) {
  const ids = [];
  for (let i = 0; i < rendered.length && i < KEPT_ON_SCREEN; i++) {
    const video = rendered[i];
    video.title = video.thumb = video.shownTitle = video.shownThumb = null;
    video.crowdTitle = video.crowdThumb = video.resolved = false;
    videos.set(video.id, video);
    ids.push(video.id);
  }
  queueLookups(ids);
}

// The keys a video tile sits under, as they stand in a response's JSON text. The
// end of the second is looked for first: a scan runs up to thirty times as fast
// for a text that starts with a rare letter, and most texts without tiles stop there.
const TILE_KEY = '"tileRenderer"';
const LOCKUP_KEY = '"lockupViewModel"';
const LOCKUP_KEY_END = 'ViewModel"';

/** Whether a response's JSON text holds a video tile's key. */
const namesTiles = (text) =>
  text.indexOf(TILE_KEY) !== -1 ||
  (text.indexOf(LOCKUP_KEY_END) !== -1 && text.indexOf(LOCKUP_KEY) !== -1);

// How many responses were walked for tiles, and how many were not because
// their text names none. Read on the TV from the web inspector as
// window.__ytafDeArrowStats; the DeArrow test reads it too.
const dearrowStats = { walks: 0, skipped: 0 };
window.__ytafDeArrowStats = dearrowStats;

/**
 * The parse hook's step (adblock/parse-hook.js) for an InnerTube response:
 * its video tiles get what is decided, new videos are queued for a lookup,
 * and the rendered tiles are swept a moment later. Player responses carry no
 * tiles and are skipped, and so is the walk of a response whose JSON `text`
 * holds no tile key: comments, live chat, the guide and the settings pages
 * are thousands of nodes with nothing in them to find, and a native scan of
 * the text for each key says so (a key quoted inside a string value has its
 * quotes escaped there, so it is not taken for one).
 */
export function applyDeArrow(data, responseType, text) {
  if (!data || typeof data !== 'object' || responseType === 'PLAYER') return;
  // Before any patching: a wipe in the middle of a response would free blobs
  // this same response was just given.
  if (videos.size >= CACHE_LIMIT || thumbsFull()) keepOnScreen(wipe());
  if (namesTiles(text)) {
    dearrowStats.walks++;
    const found = patchResponseTiles(data);
    if (found.length) queueLookups(found);
  } else {
    dearrowStats.skipped++;
  }
  // Tiles are rebuilt as the user moves around: the sweep follows every parse.
  scheduleSweep();
}

/**
 * A DeArrow setting changed: everything is decided again (answers already
 * fetched are reused), newest first, since those are the videos likely on
 * screen. Turned off, YouTube's own come back everywhere and everything
 * DeArrow kept goes with them: up to BLOB_BUDGET of thumbnail copies would
 * otherwise stay in memory for the rest of the session.
 */
function onSettingsChange() {
  if (!configRead('enableDeArrow')) {
    wipe();
    return;
  }
  nextGeneration();
  // Stored responses get the new output as they are parsed again.
  unpatchResponses();
  clearQueue();
  const ids = [];
  videos.forEach((video, videoId) => {
    ids.push(videoId);
  });
  queueLookups(ids.reverse());
}

// A video decided: the tiles of the stored responses get it now, for the next
// time YouTube draws them, and the ones on screen with the sweep.
setChangeHandler((video) => {
  applyToVideo(video);
  scheduleSweep();
});
DEARROW_CONFIG_KEYS.forEach((key) => {
  configAddChangeListener(key, onSettingsChange);
});

// Moving around is what makes the app build new tiles, so a key press is the
// cheapest sign that tiles may need patching again.
document.addEventListener(
  'keydown',
  () => {
    if (videos.size) scheduleSweep();
  },
  true
);
