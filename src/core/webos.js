// The platform: which webOS version this is (from the user agent, cached),
// whether it is the simulator, and the engine features the modules branch on.
// Read by the features that differ between webOS 3 and 4, webOS 5 and 6, and
// webOS 22 onward.
import { createLogger } from './log.js';

const log = createLogger('WebOS');

// AbortController is Chrome 66: webOS 3 and 4 (Chromium 38 and 53) have none, and
// fetch-timeout.js races the request against its deadline instead.
export const HAS_ABORT_CONTROLLER = typeof AbortController !== 'undefined';

export let simulatorMode = false;
let cachedWebOSVersion = undefined;

// From 2022 the version is the two-digit year; before that the platform
// years map to the versions below.
const WEBOS_YEAR_MAP = {
  2016: 3,
  2017: 3,
  2018: 4,
  2019: 4,
  2020: 5,
  2021: 6
};

/**
 * The TV's webOS version from the user agent: the newer of the platform year and the firmware
 * (33.x webOS 25, 43.x webOS 26), else the Chromium version (the simulators); 6 when nothing
 * matches. Cached.
 */
export function getWebOSVersion() {
  if (cachedWebOSVersion !== undefined) {
    return cachedWebOSVersion;
  }
  const ua = window.navigator.userAgent;
  // 1. The platform year (from 2022 the version itself, before that the table).
  const platformMatch = ua.match(/webOS\.TV-(\d{4})/);
  const year = platformMatch ? parseInt(platformMatch[1], 10) : 0;
  const byYear = year >= 2022 ? year - 2000 : WEBOS_YEAR_MAP[year];
  // 2. The firmware: 33.x is webOS 25, 43.x webOS 26. It follows the webOS
  // installed, while a TV upgraded through webOS Re:New (a 2023 G3 on webOS
  // 26, NicholasBly/youtube-webos#236) keeps the year it was made in the
  // platform token, and was taken for webOS 23: no webOS 25+ code. Below 33
  // the major number does not tell the version. (foxi69/youtube-webos e59cd58)
  const firmwareMatch = ua.match(/_TV_O18\/((\d+)\.\d+\.\d+)/);
  const major = firmwareMatch ? parseInt(firmwareMatch[2], 10) : 0;
  const byFirmware = major >= 33 ? 22 + Math.floor(major / 10) : 0;
  if (byYear || byFirmware) {
    if (byFirmware > (byYear || 0)) {
      cachedWebOSVersion = byFirmware;
      log.info(`Detected webOS ${byFirmware} via firmware version: ${firmwareMatch[1]}`);
    } else {
      cachedWebOSVersion = byYear;
      log.info(`Detected webOS ${byYear} via platform year: ${year}`);
    }
    return cachedWebOSVersion;
  }
  // 3. Fallback: Chrome version detection (for simulator environments)
  const chromeMatch = ua.match(/Chrome\/(\d+)/);
  if (chromeMatch) {
    const chromeVersion = parseInt(chromeMatch[1], 10);
    log.info(`Detected Chrome version: ${chromeVersion} (simulator mode)`);
    simulatorMode = true;

    if (chromeVersion >= 120) {
      cachedWebOSVersion = 25;
    } else if (chromeVersion >= 87) {
      // webOS 22 to 24 (Chrome 87, 94, 108): every check here asks for <= 4,
      // <= 6 or >= 25, which 22 answers right for all three.
      cachedWebOSVersion = 22;
    } else if (chromeVersion <= 53) {
      // webOS 4
      cachedWebOSVersion = 4;
    } else {
      cachedWebOSVersion = 6;
    }
    return cachedWebOSVersion;
  }

  log.warn('Could not detect webOS version from user agent. Defaulting to 6.');
  return (cachedWebOSVersion = 6);
}

/** Whether the TV runs webOS 25 or later. */
export function isWebOS25() {
  return getWebOSVersion() >= 25;
}

/** Whether the TV runs webOS 6 or older (the legacy build's platforms). */
export function isLegacyWebOS() {
  return getWebOSVersion() <= 6;
}
