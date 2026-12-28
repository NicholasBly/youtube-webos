/**
 * The small hooks and fixes against the built bundle, each flavour on the
 * oldest webOS it runs on, the page default (the fetch registry on its own is tests/unit/fetch-registry-test.cjs):
 * the registry cancelling telemetry for Tracking Block, the resolveCommand hook
 * carrying the language fix (PREF cookie plus reload) and passing everything
 * else through, the cast block on webOS 25 (the webOS 22+ bundle only: the
 * legacy one leaves it out; fetch called on another object still works), the
 * legacy fetch polyfill sending a URLSearchParams body urlencoded, Fix Black
 * Tile Previews clearing what covers a playing preview and nothing else (and
 * looking no more often than it has to), and the comments-panel fix deriving its
 * override from YouTube's own stylesheet, undoing what a rule collapses and only
 * for the closing panel: at startup, and through its focus backstop once the
 * startup rescan has stopped.
 *
 * Run: node tests/behaviour/hooks-and-fixes-test.cjs [bundle] [legacy|modern]
 */
const { createPage, flavour } = require('../harness/page.cjs');
const { createReport } = require('../harness/report.cjs');
const {
  wait,
  waitFor,
  rejectsWithTypeError,
  showPanel,
  panelCheckbox,
  press,
  DIGIT
} = require('../harness/fixtures.cjs');

const report = createReport();
const t = report.check;

/** An element's box on the page, as getBoundingClientRect gives it. */
const box = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height
});

// The fetch registry needs the fetch API types, which Chromium 38 (and jsdom)
// lack: these pages are modern ones with Node's Request standing in.
const modern = (w) => {
  w.Request = Request;
  w.Response = Response;
};

/** A fetch stub that records what reached it and answers with an empty JSON body. */
function fetchStub(calls) {
  return (url) => {
    calls.push(String(url));
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  };
}

/**
 * A modern page for the comments fix with no collapsing rule in any
 * stylesheet, the startup rescan (every 1 s) at a hundredth, and a counter
 * of the reads of document.styleSheets: every scan of the stylesheets starts
 * with one, so the count says how often the fix looked.
 */
function commentsFixPage() {
  const reads = { n: 0 };
  const { win } = createPage({
    timers: { scale: 100, from: 1000 },
    setup(w) {
      modern(w);
      let proto = w.document;
      let desc;
      while (proto && !desc) {
        desc = Object.getOwnPropertyDescriptor(proto, 'styleSheets');
        proto = Object.getPrototypeOf(proto);
      }
      const get = desc.get;
      Object.defineProperty(w.document, 'styleSheets', {
        configurable: true,
        get() {
          reads.n++;
          return get.call(this);
        }
      });
    }
  });
  const d = win.document;
  // A side panel the way the overlay hosts it, and a control outside any panel.
  const app = d.querySelector('ytlr-app');
  const panel = d.createElement('div');
  panel.className = 'AmQJbe';
  const inPanel = d.createElement('div');
  inPanel.tabIndex = 0;
  panel.appendChild(inPanel);
  const outside = d.createElement('div');
  outside.tabIndex = 0;
  app.appendChild(panel);
  app.appendChild(outside);
  const fix = () => d.getElementById('ytaf-comments-close-fix');
  return { win, reads, inPanel, outside, fix };
}

(async () => {
  // ---- fetch registry in the bundle: Tracking Block cancels telemetry -------------
  {
    const calls = [];
    const { win } = createPage({
      config: { enableTrackingBlock: true },
      fetch: fetchStub(calls),
      setup: modern
    });
    const blocked = await rejectsWithTypeError(
      win.fetch('https://www.youtube.com/api/stats/qoe?ns=yt')
    );
    t('a telemetry request is cancelled as a failed fetch', blocked);
    t(
      'the cancelled request never reaches the network',
      !calls.some((u) => /api\/stats/.test(u)),
      calls.join(' | ')
    );
    const res = await win.fetch('https://www.youtube.com/youtubei/v1/browse?key=x');
    t(
      'an ordinary request passes through to the original fetch',
      res && res.ok === true && calls.some((u) => /youtubei\/v1\/browse/.test(u)),
      calls.join(' | ')
    );
    const req = new win.Request('https://www.youtube.com/youtubei/v1/log_event?alt=json');
    t('a Request object is matched on its url too', await rejectsWithTypeError(win.fetch(req)));
    // Deliberately not blocked: it registers the view for the creator.
    const watch = await win.fetch('https://www.youtube.com/api/stats/watchtime?x=1');
    t(
      'the watchtime ping is left alone',
      watch && watch.ok === true && calls.some((u) => u.indexOf('/api/stats/watchtime') !== -1),
      calls.join(' | ')
    );
  }
  {
    const calls = [];
    const { win } = createPage({
      config: { enableTrackingBlock: false },
      fetch: fetchStub(calls),
      setup: modern
    });
    const res = await win.fetch('https://www.youtube.com/api/stats/qoe?ns=yt');
    t(
      'without Tracking Block the fast path hands telemetry straight through',
      res && res.ok === true && calls.length === 1,
      calls.join(' | ')
    );
  }

  // ---- resolveCommand hook and the language fix -----------------------------------
  {
    const original = [];
    let instance;
    const { win } = createPage({
      setup(w) {
        modern(w);
        instance = {
          resolveCommand(command, extra) {
            original.push({ command, extra });
            return 'original-result';
          }
        };
        const Target = function () {};
        Target.instance = instance;
        w._yttv = { Decoy: 42, Target };
      }
    });
    // The poll for the hook target finds it on its first rounds.
    await waitFor(() => instance.resolveCommand.toString().indexOf('original-result') === -1);
    t(
      'the hook replaces resolveCommand on the found instance',
      typeof instance.resolveCommand === 'function' &&
        instance.resolveCommand.toString().indexOf('original-result') === -1
    );

    const passthrough = instance.resolveCommand({ openPopupAction: { a: 1 } }, 'extra');
    t(
      'other commands reach the original with their arguments',
      passthrough === 'original-result' &&
        original.length === 1 &&
        original[0].command.openPopupAction.a === 1 &&
        original[0].extra === 'extra'
    );

    const handled = instance.resolveCommand({
      setClientSettingEndpoint: {
        settingDatas: [
          { clientSettingEnum: { item: 'AUTOPLAY' }, boolValue: true },
          { clientSettingEnum: { item: 'I18N_LANGUAGE' }, stringValue: 'de' }
        ]
      }
    });
    t('a language change is handled by the fix', handled === true);
    t(
      'the PREF cookie carries the new language',
      /(?:^|; )PREF=[^;]*hl=de/.test(win.document.cookie),
      win.document.cookie
    );
    t(
      'the app is asked to reload instead of applying the setting',
      original.length === 2 &&
        original[1].command.signalAction &&
        original[1].command.signalAction.signal === 'RELOAD_PAGE',
      JSON.stringify(original[1] && original[1].command)
    );

    const other = instance.resolveCommand({
      setClientSettingEndpoint: { settingDatas: [{ clientSettingEnum: { item: 'AUTOPLAY' } }] }
    });
    t(
      'a settings change without a language goes to the original',
      other === 'original-result' && original.length === 3
    );

    // A language entry without a value: nothing to write, the command goes on as sent.
    const cookieBefore = win.document.cookie;
    const noValue = instance.resolveCommand({
      setClientSettingEndpoint: {
        settingDatas: [
          { clientSettingEnum: { item: 'AUTOPLAY' }, boolValue: false },
          { clientSettingEnum: { item: 'I18N_LANGUAGE' } }
        ]
      }
    });
    t(
      'a language entry without a value is passed on whole, no hl=undefined',
      noValue === 'original-result' &&
        original.length === 4 &&
        original[3].command.setClientSettingEndpoint.settingDatas.length === 2 &&
        win.document.cookie === cookieBefore &&
        win.document.cookie.indexOf('undefined') === -1,
      win.document.cookie
    );
  }

  // ---- resolveCommand hook: no target at load, one that appears later ------------
  {
    const original = [];
    // Every look at the one key there: once per round of the poll.
    let looks = 0;
    // The poll for the target backs off from 16 ms to 1 s, at a tenth here.
    const { win } = createPage({
      timers: { scale: 10, from: 100 },
      setup(w) {
        modern(w);
        w._yttv = {};
        Object.defineProperty(w._yttv, 'Decoy', {
          enumerable: true,
          get: () => {
            looks++;
            return 42;
          }
        });
      }
    });
    // The first look at load, then the rounds at 16 and 48 ms.
    await waitFor(() => looks >= 3);
    t('without a hook target the page loads and keeps polling', looks >= 3, `${looks} looks`);
    const instance = {
      resolveCommand(command, extra) {
        original.push({ command, extra });
        return 'original-result';
      }
    };
    const Target = function () {};
    Target.instance = instance;
    win._yttv.Target = Target;
    await waitFor(() => instance.resolveCommand.toString().indexOf('original-result') === -1);
    t(
      'a hook target built after load is found by the poll and hooked',
      instance.resolveCommand.toString().indexOf('original-result') === -1
    );
    const handled = instance.resolveCommand({
      setClientSettingEndpoint: {
        settingDatas: [{ clientSettingEnum: { item: 'I18N_LANGUAGE' }, stringValue: 'fr' }]
      }
    });
    t(
      'and the language fix works through it',
      handled === true && /(?:^|; )PREF=[^;]*hl=fr/.test(win.document.cookie),
      win.document.cookie
    );
  }

  // ---- webOS 25: the cast wake-up is blocked --------------------------------------
  if (flavour === 'modern') {
    const calls = [];
    const { win } = createPage({ ua: 'webos25', fetch: fetchStub(calls), setup: modern });
    t(
      'webOS 25: /wake_cast_core is cancelled',
      await rejectsWithTypeError(win.fetch('https://www.youtube.com/wake_cast_core'))
    );
    const res = await win.fetch('https://www.youtube.com/youtubei/v1/next');
    t('webOS 25: other requests pass', res && res.ok === true);
    t(
      'webOS 25: the wake-up given as a URL object is cancelled too',
      await rejectsWithTypeError(win.fetch(new win.URL('https://www.youtube.com/wake_cast_core')))
    );
  }
  if (flavour === 'modern') {
    // fetch called as a method of another object: the native one throws
    // "Illegal invocation" for any receiver but the window.
    const calls = [];
    // Called only after the page exists.
    const strictFetch = function (url) {
      if (this != null && this !== win) {
        return Promise.reject(new TypeError('Illegal invocation'));
      }
      calls.push(String(url));
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    };
    const { win } = createPage({ ua: 'webos25', fetch: strictFetch, setup: modern });
    const holder = { fetch: win.fetch };
    const res = await holder.fetch('https://www.youtube.com/youtubei/v1/next').catch((e) => e);
    t(
      'webOS 25: fetch called on another object still reaches the native one with the window',
      !!res && res.ok === true && calls.length === 1,
      String(res && (res.message || res.ok))
    );
  }
  if (flavour === 'modern') {
    const calls = [];
    const { win } = createPage({ ua: 'webos23', fetch: fetchStub(calls), setup: modern });
    const res = await win.fetch('https://www.youtube.com/wake_cast_core');
    t('webOS 23: the cast wake-up is left alone', res && res.ok === true && calls.length === 1);
  }

  // ---- webOS 3: the bundle's fetch polyfill sends a URLSearchParams body urlencoded ----
  if (flavour === 'legacy') {
    const { win } = createPage({ fetch: false });
    const req = new win.Request('https://www.youtube.com/x', {
      method: 'POST',
      body: new win.URLSearchParams('a=1&b=two words')
    });
    const body = await req.text();
    t(
      'a URLSearchParams body is sent urlencoded, with its content type',
      body === 'a=1&b=two+words' &&
        /application\/x-www-form-urlencoded/.test(req.headers.get('content-type') || ''),
      JSON.stringify(body) + ' ' + req.headers.get('content-type')
    );
  }

  // The native player is beneath the browse page; only the painting element
  // in front of the playing video should lose its background.
  if (flavour === 'modern') {
    let hitTests = 0;
    const { win } = createPage({
      raf: 'timeout',
      html: `<body class="WEB_PAGE_TYPE_BROWSE"><ytlr-app>
        <video></video>
        <ytlr-thumbnail-details style="background: black; box-shadow: 0 0 0 3px white"></ytlr-thumbnail-details>
        <img>
      </ytlr-app></body>`,
      setup(w) {
        const d = w.document;
        d.elementsFromPoint = () => {
          hitTests++;
          return [
            d.querySelector('ytlr-thumbnail-details'),
            d.querySelector('video'),
            d.querySelector('img')
          ];
        };
      }
    });
    const d = win.document;
    const video = d.querySelector('video');
    const tile = d.querySelector('ytlr-thumbnail-details');
    video.getBoundingClientRect = tile.getBoundingClientRect = () => box(10, 40, 720, 405);
    Object.defineProperty(video, 'paused', { value: false });
    video.dispatchEvent(new win.Event('playing'));
    t(
      'a playing preview clears the thumbnail above the video',
      tile.classList.contains('ytaf-preview-cover')
    );
    t(
      'a layer behind the video is untouched',
      !d.querySelector('img').classList.contains('ytaf-preview-cover')
    );
    t(
      'the cleared thumbnail keeps its focus shadow',
      win.getComputedStyle(tile).boxShadow === '0 0 0 3px white'
    );
    const initialHits = hitTests;
    for (let i = 0; i < 3; i++) tile.dispatchEvent(new win.Event('focusin', { bubbles: true }));
    // A look-up restyles the whole page twice: not in the frames of a move.
    await wait(60);
    t('a move of the focus is not looked up in its own frame', hitTests === initialHits);
    await waitFor(() => hitTests > initialHits);
    await wait(60);
    t(
      'a burst of focus events triggers only one hit-test, once the focus stays put',
      hitTests === initialHits + 1
    );

    tile.dispatchEvent(new win.Event('focusin', { bubbles: true }));
    video.dispatchEvent(new win.Event('pause'));
    await wait(300);
    t('the thumbnail is restored on pause', !tile.classList.contains('ytaf-preview-cover'));
    t('pausing cancels a queued hit-test', hitTests === initialHits + 1);
  }

  // ---- Fix Black Tile Previews: the switch, the panel, a full-screen video ----
  {
    /**
     * A browse page with a playing-ready video, a black layer over it, a thumbnail of another row
     * over its middle, and the app's own layers (the panel, the black screen).
     */
    const previewPage = (config, more) => {
      const counts = { hitTests: 0 };
      const page = createPage({
        raf: 'timeout',
        config,
        html: `<body class="WEB_PAGE_TYPE_BROWSE"><ytlr-app>
          <video></video>
          <ytlr-surface-page style="background: black"></ytlr-surface-page>
          <ytlr-thumbnail-details style="background: red"></ytlr-thumbnail-details>
        </ytlr-app></body>`,
        ...more,
        setup(w) {
          const d = w.document;
          d.elementsFromPoint = () => {
            counts.hitTests++;
            return [
              '.ytaf-ui-container',
              '#ytaf-oled-overlay',
              'ytlr-thumbnail-details',
              'ytlr-surface-page',
              'video'
            ]
              .map((selector) => d.querySelector(selector))
              .filter(Boolean);
          };
        }
      });
      const d = page.win.document;
      const video = d.querySelector('video');
      const layer = d.querySelector('ytlr-surface-page');
      const other = d.querySelector('ytlr-thumbnail-details');
      video.getBoundingClientRect = () => box(10, 40, 720, 405);
      layer.getBoundingClientRect = () => box(0, 0, page.win.innerWidth, page.win.innerHeight);
      other.getBoundingClientRect = () => box(320, 200, 160, 90);
      return { win: page.win, d, video, layer, other, counts };
    };
    const play = (p) => {
      Object.defineProperty(p.video, 'paused', { value: false, configurable: true });
      p.video.dispatchEvent(new p.win.Event('playing'));
    };
    const cleared = (el) => el.classList.contains('ytaf-preview-cover');

    if (flavour === 'modern') {
      // Off: no lookup at all, nothing cleared.
      const off = previewPage({ clearPreviewCover: false });
      play(off);
      await wait(30);
      t(
        'switched off: a playing preview is left alone, with no lookup',
        !cleared(off.layer) && off.counts.hitTests === 0,
        off.counts.hitTests + ' lookups'
      );
      // Switched on in the panel while the preview plays: cleared at once.
      await showPanel(off.win);
      const switchBox = panelCheckbox(off.win, 'Fix Black Tile Previews');
      t('the switch is on the panel, off', !!switchBox && switchBox.checked === false);
      switchBox.click();
      await wait(30);
      t('switched on while a preview plays: cleared at once', cleared(off.layer));
      t(
        'the settings panel over the preview is never cleared',
        !cleared(off.d.querySelector('.ytaf-ui-container'))
      );
      t(
        "a thumbnail that covers only a part of the video, another row's, keeps its picture",
        !cleared(off.other)
      );
      switchBox.click();
      await wait(30);
      t('switched off again: the layer gets its look back', !cleared(off.layer));

      // The app's black screen (the OLED shortcut) goes up while a preview plays.
      const dark = previewPage({ shortcut_key_5: 'oled_toggle' });
      press(dark.win, DIGIT(5), dark.d.body);
      const overlay = dark.d.getElementById('ytaf-oled-overlay');
      if (overlay) {
        overlay.getBoundingClientRect = dark.layer.getBoundingClientRect;
        // jsdom gives no background-color for the `background: #000` of oled.css.
        overlay.style.backgroundColor = '#000';
      }
      play(dark);
      await wait(30);
      t(
        "the app's black screen stays black over a playing preview",
        !!overlay && !cleared(overlay) && cleared(dark.layer)
      );

      // The re-check for layers YouTube recycles, every 5 s (100 ms here).
      const still = previewPage({}, { timers: { scale: 50, from: 5000 } });
      play(still);
      const once = still.counts.hitTests;
      await wait(330);
      t(
        'a page that holds still is not looked up again and again',
        once === 1 && still.counts.hitTests === 1,
        still.counts.hitTests + ' look-ups'
      );
      still.layer.className = 'recycled';
      await waitFor(() => still.counts.hitTests === 2, 1000);
      t(
        'a change in it is, at the next re-check',
        still.counts.hitTests === 2 && cleared(still.layer),
        still.counts.hitTests + ' look-ups'
      );

      // OLED-Care Mode paints the browse page true black over every preview,
      // on every TV: the fix runs while it is on, whatever its own switch says
      // (NicholasBly/youtube-webos#231; foxi69/youtube-webos 2216457).
      const oled = previewPage({ clearPreviewCover: false, enableOledCareMode: true });
      play(oled);
      await wait(30);
      t('OLED-Care Mode on, the switch off: the preview is cleared anyway', cleared(oled.layer));
      await showPanel(oled.win);
      const oledBox = panelCheckbox(oled.win, 'OLED-Care Mode (True Black UI)');
      t('setup: OLED-Care Mode on the panel, on', !!oledBox && oledBox.checked === true);
      oledBox.click();
      await wait(30);
      t(
        'OLED-Care Mode turned off, the switch off: the layer gets its look back',
        !cleared(oled.layer)
      );

      // A video as big as the screen is the watch page's, not a preview.
      const full = previewPage({});
      full.video.getBoundingClientRect = full.layer.getBoundingClientRect;
      play(full);
      await wait(30);
      t('a full-screen video clears nothing', !cleared(full.layer));

      // The watch page: nothing, whatever plays.
      const watch = previewPage({});
      watch.d.body.className = 'WEB_PAGE_TYPE_WATCH';
      await wait(30);
      play(watch);
      await wait(30);
      t('on the watch page nothing is cleared', !cleared(watch.layer));
    } else {
      // The legacy build has neither the listeners nor the switch.
      const legacy = previewPage({});
      play(legacy);
      await wait(30);
      t(
        'legacy build: a playing preview is left alone, with no lookup',
        !cleared(legacy.layer) && legacy.counts.hitTests === 0
      );
      await showPanel(legacy.win);
      t(
        'legacy build: no Fix Black Tile Previews switch on the panel',
        panelCheckbox(legacy.win, 'Fix Black Tile Previews') === null
      );
    }
  }

  // ---- comments-panel fix: the override follows YouTube's stylesheet ----------------
  {
    const { win } = createPage({
      html: `<!doctype html><html><head><style>
          .unrelated { height: 0px; }
          ytlr-animated-overlay.frHKed .RowList { height: 0px; }
          @media (min-width: 1px) { .frHKed .Panel { display: none; } }
          .frHKed .Keep { color: red; }
          /* A minified sheet merges rules of the same body, whatever they are for. */
          .hiddenAnywhere, .frHKed .Merged:not(.a, .b), .frHKedToo .Other { display: none; }
          .Collapsed:not(.frHKed) { height: 0px; }
          .frHKed .Em { height: 0em; }
        </style></head><body class="WEB_PAGE_TYPE_WATCH"><ytlr-app></ytlr-app></body></html>`
    });
    await waitFor(() => win.document.getElementById('ytaf-comments-close-fix'));
    const fix = win.document.getElementById('ytaf-comments-close-fix');
    t('an override stylesheet is added', !!fix);
    const css = fix ? fix.textContent : '';
    t(
      'every collapsing rule on the closing class is overridden, nested ones too',
      css.indexOf('ytlr-animated-overlay.frHKed .RowList {') !== -1 &&
        css.indexOf('.frHKed .Panel {') !== -1,
      css.slice(0, 160)
    );
    t(
      'of a list of selectors only those of the closing panel are',
      css.indexOf('.frHKed .Merged:not(.a, .b) {') !== -1 &&
        !/hiddenAnywhere|frHKedToo|Collapsed/.test(css),
      css
    );
    t(
      'only what a rule collapses is undone: the rest of the element stays as YouTube has it',
      /\.frHKed \.Panel \{ display: block !important; visibility: hidden !important; \}/.test(
        css
      ) && /\.frHKed \.Em \{ height: auto !important; visibility: hidden !important; \}/.test(css),
      css
    );
    t(
      'the override keeps the element laid out but invisible',
      /height: auto !important/.test(css) && /visibility: hidden !important/.test(css)
    );
    t(
      'rules that do not collapse, or do not use the closing class, are left alone',
      css.indexOf('.Keep') === -1 && css.indexOf('.unrelated') === -1
    );
  }
  {
    const { win } = createPage();
    await waitFor(() => win.document.getElementById('ytaf-comments-close-fix'));
    const fix = win.document.getElementById('ytaf-comments-close-fix');
    t(
      'without a matching YouTube rule the broad fallback is used, with a block value before the revert the legacy engines cannot read',
      !!fix && /display: block !important; display: revert !important/.test(fix.textContent),
      fix && fix.textContent.slice(0, 120)
    );
  }

  // ---- comments-panel fix: the startup rescan stops, the focus backstop takes over ----
  {
    const { win, reads, inPanel, outside, fix } = commentsFixPage();
    await wait(300);
    t(
      'setup: the fallback is in place while no rule matches',
      !!fix() && /display: revert/.test(fix().textContent)
    );
    const settled = reads.n;
    await wait(200);
    t(
      'the startup rescan stops once the stylesheet set has been stable for two scans',
      reads.n === settled && settled < 60,
      `${settled} then ${reads.n} reads of document.styleSheets (30 tries would be 60)`
    );
    t('setup: it did rescan before stopping', settled > 2, String(settled));

    // A rule that appears after the rescan stopped is not found on its own.
    const style = win.document.createElement('style');
    style.textContent = 'ytlr-animated-overlay.frHKed .RowList { height: 0px; }';
    win.document.head.appendChild(style);
    await wait(100);
    t(
      'a collapsing rule that appears after the rescan stopped is not picked up by itself',
      fix().textContent.indexOf('.RowList') === -1 && reads.n === settled,
      fix().textContent.slice(0, 120)
    );

    // The backstop: focus landing inside a side panel scans once more.
    outside.focus();
    t('focus outside a side panel does not rescan', reads.n === settled, String(reads.n));
    inPanel.focus();
    t(
      'focus inside a side panel rescans the stylesheets and finds the rule',
      reads.n === settled + 1 &&
        fix().textContent.indexOf('ytlr-animated-overlay.frHKed .RowList {') !== -1,
      `${reads.n} reads; ` + fix().textContent.slice(0, 120)
    );
    const found = reads.n;
    outside.focus();
    inPanel.focus();
    t(
      'once the rule is found, a later focus inside a panel scans no more',
      reads.n === found,
      String(reads.n)
    );
  }
  {
    // No rule ever: the backstop gives up after three scans and keeps the fallback.
    const { reads, inPanel, outside, fix } = commentsFixPage();
    await wait(300);
    const settled = reads.n;
    for (let i = 0; i < 3; i++) {
      inPanel.focus();
      outside.focus();
    }
    t(
      'without a matching rule the focus backstop scans on each of three panel focuses',
      reads.n === settled + 3,
      `${reads.n - settled} scans`
    );
    inPanel.focus();
    outside.focus();
    inPanel.focus();
    t('and stops after the third', reads.n === settled + 3, `${reads.n - settled} scans`);
    t('the fallback stays in place', /display: revert/.test(fix().textContent));
  }

  // ---- playlist pages: the rows carry no preview (NicholasBly/youtube-webos#227) ----
  // YouTube sends a preview command for each row of a playlist page (Watch
  // Later and every other VL... list), but the TV does not put the player on
  // the row there: the preview played full screen behind the page, heard and
  // not seen, and opened the video by itself. The shapes are a webOS 25 TV's
  // (foxi69/youtube-webos 94efeb3). No setting: Ad Blocking on or off.
  for (const adblock of [true, false]) {
    const { win } = createPage({ raf: 'timeout', config: { enableAdBlock: adblock } });
    const P = win.JSON.parse;
    const S = win.JSON.stringify;
    const pad = 'x'.repeat(600);
    const preview = (id) => ({
      startInlinePlaybackCommand: {
        videoId: id,
        autotransitionDelayMs: 39000,
        startDelayMs: 3000
      }
    });
    const row = (id) => ({
      tileRenderer: {
        contentId: id,
        onFocusCommand: preview(id),
        onSelectCommand: { watchEndpoint: { videoId: id } }
      }
    });
    const mixed = row('wwwwwwwwww3');
    mixed.tileRenderer.onFocusCommand.logFocusCommand = { kept: true };
    // What else a command carries is for YouTube's logging: alone, it is no command.
    const logged = row('wwwwwwwwww2');
    logged.tileRenderer.onFocusCommand.clickTrackingParams = 'CAAQ';
    logged.tileRenderer.onFocusCommand.commandMetadata = { interactionLoggingCommandMetadata: {} };
    const list = (rows) => ({ playlistId: 'WL', contents: rows });
    const page = {
      responseContext: { _pad: pad },
      contents: {
        tvBrowseRenderer: {
          content: {
            tvSurfaceContentRenderer: {
              content: {
                twoColumnRenderer: {
                  leftColumn: { entityMetadataRenderer: { title: 'Watch later' } },
                  rightColumn: {
                    playlistVideoListRenderer: list([row('wwwwwwwwww1'), logged, mixed])
                  }
                }
              }
            }
          }
        }
      }
    };
    const on = adblock ? 'Ad Blocking on' : 'Ad Blocking off';
    const rows = P(S(page)).contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content
      .twoColumnRenderer.rightColumn.playlistVideoListRenderer.contents;
    t(
      `${on}: a playlist row whose focus command was only the preview has none`,
      !('onFocusCommand' in rows[0].tileRenderer) && !('onFocusCommand' in rows[1].tileRenderer),
      S(rows[0].tileRenderer)
    );
    t(
      `${on}: a focus command with more in it keeps the rest`,
      S(rows[2].tileRenderer.onFocusCommand) === '{"logFocusCommand":{"kept":true}}',
      S(rows[2].tileRenderer.onFocusCommand)
    );
    t(
      `${on}: every row still opens its video`,
      rows.every(
        (r, i) => r.tileRenderer.onSelectCommand.watchEndpoint.videoId === 'wwwwwwwwww' + (i + 1)
      )
    );
    const more = P(
      S({
        responseContext: { _pad: pad },
        continuationContents: { playlistVideoListContinuation: list([row('wwwwwwwwww4')]) }
      })
    ).continuationContents.playlistVideoListContinuation.contents;
    t(
      `${on}: the rows of a playlist continuation lose it too`,
      !('onFocusCommand' in more[0].tileRenderer),
      S(more[0])
    );
    // Home, search and Subscriptions keep their previews: only playlist rows go.
    const shelf = {
      responseContext: { _pad: pad },
      contents: {
        tvBrowseRenderer: {
          content: {
            tvSurfaceContentRenderer: {
              content: {
                sectionListRenderer: {
                  contents: [
                    {
                      shelfRenderer: {
                        content: { horizontalListRenderer: { items: [row('hhhhhhhhhh1')] } }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    };
    const home = P(S(shelf)).contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content
      .sectionListRenderer.contents[0].shelfRenderer.content.horizontalListRenderer.items[0];
    t(
      `${on}: a Home tile keeps its preview`,
      !!(
        home.tileRenderer.onFocusCommand &&
        home.tileRenderer.onFocusCommand.startInlinePlaybackCommand
      ),
      S(home)
    );
  }

  // ---- fancy letters in names and titles: plain ones (NicholasBly/youtube-webos#122) ----
  {
    const bold = '𝐁𝐨𝐥𝐝'; // bold "Bold"
    const ZW = '​';
    const response = () =>
      JSON.stringify({
        responseContext: { _pad: 'x'.repeat(600) },
        contents: {
          channel: { title: { runs: [{ text: bold + ' Channel' }] } },
          // An attributed text: the link's offsets count UTF-16 units of `content`.
          description: {
            content: bold + ' see example.com now',
            commandRuns: [{ startIndex: 13, length: 11, onTap: {} }]
          }
        }
      });
    const engines = flavour === 'modern' ? ['webos22'] : ['webos3', 'webos6'];
    for (const ua of engines) {
      const { win } = createPage({ raf: 'timeout', ua });
      const out = win.JSON.parse(response());
      const name = out.contents.channel.title.runs[0].text;
      const desc = out.contents.description;
      const link = desc.content.substr(desc.commandRuns[0].startIndex, desc.commandRuns[0].length);
      if (ua === 'webos3') {
        t(
          'webOS 3/4: left to the Emoji + Characters Fix, untouched',
          name === bold + ' Channel',
          JSON.stringify(name)
        );
      } else {
        t(
          `${ua}: a fancy channel name reads in plain letters`,
          name === 'B' + ZW + 'o' + ZW + 'l' + ZW + 'd' + ZW + ' Channel',
          JSON.stringify(name)
        );
        t(
          `${ua}: a link after fancy letters still covers its own text`,
          link === 'example.com',
          JSON.stringify(link)
        );
      }
    }
  }

  report.finish();
})();
