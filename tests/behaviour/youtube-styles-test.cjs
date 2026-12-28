/**
 * What the app changes in how YouTube draws its own page, against the built
 * bundle: Remove Black Text Boxes (features/app-quality-fix.js) keeps
 * YouTube's low-memory class off <body> while it is on and gives it back when
 * it is turned off, the player's shadow is not kept up once YouTube hides it
 * (#178), the now-playing bars of a playlist row have their animation (#226),
 * and a 4:3 picture is not squashed into a tile of the search results.
 *
 * Run: node tests/behaviour/youtube-styles-test.cjs [bundle] [legacy|modern]
 */
const { createPage } = require('../harness/page.cjs');
const { createReport } = require('../harness/report.cjs');
const { flush, panelCheckbox, showPanel } = require('../harness/fixtures.cjs');

const report = createReport();
const t = report.check;

const LOW_MEMORY = 'app-quality-root';
const bodyHtml = (classes, content) =>
  `<!doctype html><html><body class="${classes}"><ytlr-app>${content || ''}</ytlr-app></body></html>`;

/** Every rule of the app's stylesheets, as the page holds them. */
function rulesOf(win) {
  const out = [];
  for (const sheet of Array.from(win.document.styleSheets)) out.push(...Array.from(sheet.cssRules));
  return out;
}

(async () => {
  // ---- Remove Black Text Boxes: YouTube's low-memory class goes ----
  {
    const page = createPage({ html: bodyHtml('WEB_PAGE_TYPE_BROWSE ' + LOW_MEMORY) });
    const { win } = page;
    const { body, documentElement: root } = win.document;
    await flush();
    t('the class YouTube had put on <body> is taken off', !body.classList.contains(LOW_MEMORY));
    t('the rest of the classes stay', body.classList.contains('WEB_PAGE_TYPE_BROWSE'));
    t(
      '<html> says so, for what else the class switched off',
      root.classList.contains('ytaf-quality-stripped')
    );
    // YouTube writes body.className anew on every navigation.
    body.className = 'WEB_PAGE_TYPE_WATCH ' + LOW_MEMORY;
    await flush();
    t(
      'put back on the next page, it goes again',
      body.className.trim() === 'WEB_PAGE_TYPE_WATCH',
      body.className
    );

    await showPanel(page);
    panelCheckbox(win, 'Remove Black Text Boxes').click();
    await flush();
    t('turned off, YouTube has its class back', body.classList.contains(LOW_MEMORY));
    t('and <html> has nothing left of it', !root.classList.contains('ytaf-quality-stripped'));
    body.className = 'WEB_PAGE_TYPE_BROWSE ' + LOW_MEMORY;
    await flush();
    t('and the class is left alone from then on', body.classList.contains(LOW_MEMORY));
    panelCheckbox(win, 'Remove Black Text Boxes').click();
    await flush();
    t('turned on again, it goes at once', !body.classList.contains(LOW_MEMORY));
  }
  {
    const { win } = createPage({ html: bodyHtml('WEB_PAGE_TYPE_BROWSE') });
    await flush();
    t(
      'a TV without the class: nothing is marked',
      !win.document.documentElement.classList.contains('ytaf-quality-stripped')
    );
  }
  {
    const { win } = createPage({
      html: bodyHtml('WEB_PAGE_TYPE_BROWSE ' + LOW_MEMORY),
      config: { removeLowMemoryStyle: false }
    });
    await flush();
    t('off from the start, the class stays', win.document.body.classList.contains(LOW_MEMORY));
  }

  // ---- the player's shadow: drawn while YouTube shows it, never while it hides it ----
  {
    const { win } = createPage({
      html: bodyHtml(
        'WEB_PAGE_TYPE_WATCH',
        `<div id="shown" idomkey="shadow"></div>
         <div id="hidden" idomkey="shadow" class="zylon-hidden"></div>
         <div id="none" idomkey="shadow" style="display: none"></div>
         <div id="named" class="ytLrWatchDefaultShadow"></div>
         <div id="namedHidden" class="ytLrWatchDefaultShadow zylon-hidden"></div>`
      )
    });
    await flush();
    const tinted = (id) => {
      const css = win.getComputedStyle(win.document.getElementById(id));
      return css.position === 'absolute' && css.height === '100%';
    };
    t('a shadow YouTube shows is laid out over the player', tinted('shown') && tinted('named'));
    t('one it hid with its own class is left hidden', !tinted('hidden') && !tinted('namedHidden'));
    t(
      'and so is one it hid inline',
      !tinted('none') &&
        win.getComputedStyle(win.document.getElementById('none')).display === 'none'
    );
  }

  // ---- the now-playing bars: YouTube's keyframes, which no rule of its own uses ----
  {
    const { win } = createPage();
    await flush();
    const bars = rulesOf(win).filter((r) => /ytlr-equalizer/.test(r.selectorText || ''));
    const names = bars.map((r) => (r.cssText.match(/yt-equalizer-bar\d-scale/) || [''])[0]);
    t(
      'each of the three bars has its animation',
      names.join() === [1, 2, 3].map((n) => `yt-equalizer-bar${n}-scale`).join(),
      names.join()
    );
  }

  // ---- the newer tiles stretch their picture to 16:9: YouTube's 4:3 files keep their shape ----
  {
    const { win } = createPage();
    await flush();
    /** How the picture `file` of a tile (`tag`) is fitted. */
    const fit = (tag, file) => {
      const tile = win.document.createElement(tag);
      const image = win.document.createElement('image');
      image.style.backgroundSize = '100% 100%';
      image.style.backgroundImage = `url("https://i.ytimg.com/vi/abcdefghijk/${file}")`;
      tile.appendChild(image);
      win.document.body.appendChild(tile);
      return win.getComputedStyle(image).backgroundSize;
    };
    const LOCKUP = 'yt-lockup-view-model';
    t(
      'hqdefault and sddefault fill the tile, their black bars cropped off',
      fit(LOCKUP, 'hqdefault.jpg') === 'cover' && fit(LOCKUP, 'sddefault.jpg') === 'cover',
      fit(LOCKUP, 'hqdefault.jpg')
    );
    t(
      "a 16:9 picture, and any other element's, is left as YouTube fits it",
      fit(LOCKUP, 'maxresdefault.jpg') === '100% 100%' &&
        fit('div', 'hqdefault.jpg') === '100% 100%'
    );
  }

  report.finish();
})();
