// The TV's own word before a screensaver: its power service tells the clients
// registered for it that one is about to start, and an answer of `ack: false`
// holds it off, as Kodi does on webOS. For the TVs that ignore the yellow key
// of shorts-keep-alive.js, where a longer Short ended in the screensaver
// (NicholasBly/youtube-webos#46). Best effort: without the service bridge (a
// browser), or on a TV that refuses the call to this app, nothing changes.
// From foxi69's fork.
import { isWatchPage, isShortsPage } from '../../core/page-state.js';
import { getVideo } from '../../core/dom.js';
import { log } from './log.js';

const POWER_SERVICE = 'luna://com.webos.service.tvpower/power/';
const CLIENT_NAME = 'youtube-webos';

// The bridges in use, which nothing else holds on to: a subscription lasts as
// long as its own (the first), a call until it is answered (the last one made).
const bridges = [];

/** Calls a method of the TV's power service; `onAnswer` gets each of its answers, parsed. */
function callPowerService(method, params, onAnswer) {
  const bridge = new window.PalmServiceBridge();
  /** One answer of the service, as JSON text. */
  bridge.onservicecallback = (text) => {
    let answer = null;
    try {
      answer = JSON.parse(text);
    } catch {
      /* not JSON: no answer */
    }
    if (answer && onAnswer) onAnswer(answer);
  };
  bridge.call(POWER_SERVICE + method, JSON.stringify(params));
  bridges[bridges.length ? 1 : 0] = bridge;
}

/** Whether a video plays on its own page: a preview on Home does not keep the TV awake. */
function isVideoPlaying() {
  if (!isWatchPage() && !isShortsPage()) return false;
  const video = getVideo();
  return !!video && !video.paused && !video.ended;
}

/**
 * An answer of the subscription: the first only confirms it (or refuses), one with a timestamp
 * announces a screensaver and is answered under it.
 */
function onPowerAnswer({ timestamp }) {
  if (timestamp === undefined) return;
  const playing = isVideoPlaying();
  log.debug('The TV is about to start its screensaver:', playing ? 'held off' : 'let');
  callPowerService('responseScreenSaverRequest', {
    clientName: CLIENT_NAME,
    ack: !playing,
    timestamp
  });
}

/** Registers the app with the power service, once, for the life of the page. */
function register() {
  if (typeof window.PalmServiceBridge !== 'function') return;
  const params = { subscribe: true, clientName: CLIENT_NAME };
  try {
    callPowerService('registerScreenSaverRequest', params, onPowerAnswer);
  } catch (e) {
    log.debug('No power service:', e);
  }
}

register();
