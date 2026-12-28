// Black boxes behind text. When YouTube's server sends the TV
// force_memory_saving_mode, YouTube puts `app-quality-root` on <body>, and its
// own stylesheet then swaps the soft text shadows for solid black boxes behind
// the player's title, channel line and timestamps. The flag is pushed from the
// server, so it can appear months after install and survives a reinstall.
//
// Taking the class off <body> brings back the normal styling. Only the CSS
// changes: the rest of YouTube's memory saving is decided in its own code and
// stays as it is. YouTube rewrites body.className on navigation, so an
// observer on <body>'s class attribute takes it off again each time.
//
// The class also switched some things off: they stay off through
// html.ytaf-quality-stripped (ui/styles/yt-fixes.css).
//
// From Shantil-K (NicholasBly/youtube-webos PR #216), checked there on an LG C2;
// the last part from foxi69's fork.
import { configRead, configAddChangeListener } from '../core/config.js';
import { pollUntil } from '../core/dom.js';

const QUALITY_CLASS = 'app-quality-root';
const STRIPPED_CLASS = 'ytaf-quality-stripped';
const CONFIG_KEY = 'removeLowMemoryStyle';

let observer = null;

/** Takes the class off <body> if YouTube has put it there, and notes on <html> that it did. */
function strip() {
  const body = document.body;
  if (!body.classList.contains(QUALITY_CLASS)) return;
  body.classList.remove(QUALITY_CLASS);
  document.documentElement.classList.add(STRIPPED_CLASS);
}

/** Starts stripping the class and watching <body> for it; false while there is no <body> yet. */
function start() {
  if (!document.body) return false;
  if (observer) return true;
  strip();
  observer = new MutationObserver(strip);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  return true;
}

/** Stops watching and gives YouTube its class back if it had it. */
function stop() {
  if (!observer) return;
  observer.disconnect();
  observer = null;
  const root = document.documentElement.classList;
  if (root.contains(STRIPPED_CLASS)) document.body.classList.add(QUALITY_CLASS);
  root.remove(STRIPPED_CLASS);
}

/** Follows the setting: on starts the watch (waiting for <body> if needed), off stops it. */
function sync() {
  if (!configRead(CONFIG_KEY)) stop();
  else if (!start()) {
    pollUntil(() => !configRead(CONFIG_KEY) || start(), 100, { maxAttempts: 300 });
  }
}

sync();
configAddChangeListener(CONFIG_KEY, sync);
