/**
 * The first home screen (features/adblock/early-browse.js) against the built
 * bundle. YouTube's page asks for it before the script is injected, so it never
 * goes through the JSON.parse hook: one still on its way
 * (window.pendingEarlyBrowse) is filtered before the app takes it, and one
 * already drawn is asked for once more.
 *
 * Run: node tests/behaviour/early-browse-test.cjs [bundle] [legacy|modern]
 */
const { createPage } = require('../harness/page.cjs');
const { createReport } = require('../harness/report.cjs');
const { wait, flush } = require('../harness/fixtures.cjs');
const { browseResponse, shelfOf, sectionsOf, shelfItemsOf } = require('../harness/gen-payload.cjs');

const report = createReport();
const t = report.check;
const eq = report.eq;

const BROWSE = 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false';
const GUIDE = 'https://www.youtube.com/youtubei/v1/guide?prettyPrint=false';

const video = (id) => ({
  tileRenderer: {
    style: 'TILE_STYLE_YTLR_DEFAULT',
    contentType: 'TILE_CONTENT_TYPE_VIDEO',
    contentId: id,
    trackingParams: 'tp-' + id,
    header: {
      tileHeaderRenderer: {
        thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }] }
      }
    }
  }
});

/** The first home screen as YouTube sends it: an ad first, a Shorts row, more rows to load. */
function firstHome() {
  const home = browseResponse([
    shelfOf([{ adSlotRenderer: {} }, video('firstvideo1'), video('firstvideo2')], 'Recommended'),
    shelfOf([video('shortvideo1')], 'Shorts')
  ]);
  home.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content.sectionListRenderer.continuations =
    [{ nextContinuationData: { continuation: 'next' } }];
  return home;
}

/**
 * A page whose first home screen is on its way when the script loads. The
 * page's own promise is settled by the test, and `app` is what the app is given
 * once it takes the response, after the script.
 */
async function pendingHome({ config, settle }) {
  let settled;
  const page = createPage({
    config,
    raf: 'timeout',
    setup(w) {
      w.pendingEarlyBrowse = new w.Promise((resolve, reject) => {
        settled = { resolve, reject };
      });
    }
  });
  const { win } = page;
  const app = win.pendingEarlyBrowse.then(
    (early) => ({ early, seen: page.NP(page.NS((early && early.response) || null)) }),
    (error) => ({ error })
  );
  settle(settled, win);
  return { page, app: await app };
}

/**
 * A page that loads with `listed` requests already finished and nothing
 * pending, then shows the page types in `pages` one after another. Resolves to
 * how often Home had been asked for again after each.
 */
async function reloads({ listed, pages, config, pending }) {
  const sent = [];
  const bodyClass = (page) => (page ? 'WEB_PAGE_TYPE_' + page : 'landscape');
  const { win } = createPage({
    html: `<!doctype html><html><body class="${bodyClass(pages[0])}"><ytlr-app></ytlr-app></body></html>`,
    config,
    raf: 'timeout',
    setup(w) {
      const Resolver = function () {};
      Resolver.instance = {
        resolveCommand(command) {
          sent.push(command);
        }
      };
      w._yttv = { resolver: Resolver };
      w.performance.getEntriesByType = (type) =>
        type === 'resource' ? listed.map((name) => ({ name })) : [];
      if (pending) w.pendingEarlyBrowse = w.Promise.resolve({ response: firstHome() });
    }
  });
  const counts = [];
  for (let i = 0; i < pages.length; i++) {
    if (i > 0) win.document.body.className = bodyClass(pages[i]);
    await flush();
    await wait(30);
    counts.push(
      sent.filter((c) => c.signalAction && c.signalAction.signal === 'SOFT_RELOAD_PAGE').length
    );
  }
  return counts.join();
}

(async () => {
  // ---- still on its way: filtered before the app takes it ----
  {
    const response = firstHome();
    const { app } = await pendingHome({
      config: { removeGlobalShorts: true, enableTrackingBlock: true, upgradeThumbnails: true },
      settle: ({ resolve }) => resolve({ response })
    });
    t('the app gets the response object the page made', app.early.response === response);
    const sections = sectionsOf(app.seen);
    eq('the Shorts row is gone', sections.length, 1);
    t(
      'the ad in front of the first video is gone',
      sections.length > 0 &&
        shelfItemsOf(app.seen)
          .map((i) => i.tileRenderer && i.tileRenderer.contentId)
          .join() === 'firstvideo1,firstvideo2',
      JSON.stringify(sections).slice(0, 200)
    );
    eq(
      'trackingParams is blanked as in any other response',
      shelfItemsOf(app.seen).find((i) => i.tileRenderer).tileRenderer.trackingParams,
      ''
    );
    eq(
      'its next rows are asked for four rows ahead',
      app.seen.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content
        .sectionListRenderer.continuations[0].nextContinuationData.autoloadThresholdItemsFromEnd,
      4
    );
  }
  {
    const { app } = await pendingHome({
      config: { enableAdBlock: false, enableRowsAhead: false },
      settle: ({ resolve }) => resolve({ response: firstHome() })
    });
    t(
      'with nothing switched on it is left as sent',
      JSON.stringify(app.seen) === JSON.stringify(firstHome())
    );
  }
  for (const [label, value] of [
    ['nothing', undefined],
    ['no response', {}],
    ['a response of another shape', { response: { error: { code: 500 } } }]
  ]) {
    const { app } = await pendingHome({ settle: ({ resolve }) => resolve(value) });
    t(`${label} in it: the app gets it as it is`, app.early === value);
  }
  {
    let failure;
    const { app } = await pendingHome({
      settle({ reject }, win) {
        failure = new win.Error('offline');
        reject(failure);
      }
    });
    t("a request that failed stays the app's to handle", app.error === failure);
  }

  // ---- drawn before the script came: asked for once more ----
  eq(
    'Home drawn before the script is asked for again, once',
    await reloads({ listed: [BROWSE], pages: ['BROWSE', 'WATCH', 'BROWSE'] }),
    '1,1,1'
  );
  eq(
    'one not drawn yet, when it is drawn',
    await reloads({ listed: [BROWSE], pages: ['', 'BROWSE', 'BROWSE focused'] }),
    '0,1,1'
  );
  eq(
    'an open video is left alone, and Home after it, which YouTube asks for itself',
    await reloads({ listed: [BROWSE], pages: ['WATCH', 'WATCH focused', 'BROWSE'] }),
    '0,0,0'
  );
  eq(
    'one still on its way is filtered in place, not asked for again',
    await reloads({ listed: [BROWSE], pages: ['BROWSE'], pending: true }),
    '0'
  );
  eq(
    'with Home not asked for yet, the hook will see it: nothing is sent',
    await reloads({ listed: [GUIDE], pages: ['BROWSE'] }),
    '0'
  );
  eq(
    'with no filter on there is nothing to ask it again for',
    await reloads({ listed: [BROWSE], pages: ['BROWSE'], config: { enableAdBlock: false } }),
    '0'
  );
  report.finish();
})();
