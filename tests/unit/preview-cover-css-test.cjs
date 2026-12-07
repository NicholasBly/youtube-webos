/**
 * features/preview-cover.css against OLED-Care Mode's rules (ui/styles/global.css):
 * both set backgrounds with !important, so where they meet on one element the
 * more specific selector wins. The fix runs with OLED-Care Mode on
 * (NicholasBly/youtube-webos#231), and whichever OLED-painted element sits over
 * the preview, its clearing has to win, the ID rule (#container) included.
 * jsdom ignores specificity (the last rule wins), so it is counted here.
 *
 * Run: node tests/unit/preview-cover-css-test.cjs
 */
const { createReport } = require('../harness/report.cjs');
const { SRC } = require('../harness/stubs.cjs');
const fs = require('fs');
const path = require('path');

const report = createReport();
const t = report.check;

/**
 * The specificity [ids, classes, elements] of a selector made of IDs, classes,
 * element names, descendant combinators and :not() (whose argument counts):
 * all these stylesheets use.
 */
function specificity(selector) {
  const s = selector.replace(/:not\(([^)]*)\)/g, ' $1');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/:[\w-]+/g) || []).length;
  const elements = (s.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, elements];
}

/** Whether specificity `a` is higher than `b`. */
function beats(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** The selectors of every rule in `css` whose body sets `property` with !important. */
function importantSelectors(css, property) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /([^{}]+)\{([^}]*)\}/g;
  let m;
  while ((m = rule.exec(plain))) {
    const body = m[2];
    if (!new RegExp(property + '\\s*:[^;]*!important').test(body)) continue;
    for (const sel of m[1].split(',')) out.push(sel.trim());
  }
  return out;
}

// ---- the counter itself ----
t('counter: an ID rule', specificity('html.ytaf-oled #container').join() === '1,1,1');
t('counter: classes', specificity('html.ytaf-oled .qRdzpd.stQChb .TYE3Ed').join() === '0,4,1');
t('counter: elements', specificity('html.ytaf-oled ytlr-surface-page').join() === '0,1,2');
t('counter: :not() counts its argument', specificity('a.b:not(#c)').join() === '1,1,1');

const global = fs.readFileSync(path.join(SRC, 'ui/styles/global.css'), 'utf8');
const cover = fs.readFileSync(path.join(SRC, 'features/preview-cover.css'), 'utf8');

for (const property of ['background-color', 'background-image']) {
  const oled = importantSelectors(global, property).filter((s) => /^html\.ytaf-oled\b/.test(s));
  const clear = importantSelectors(cover, property);
  t(`setup: OLED-Care rules that set ${property}`, oled.length > 0, String(oled.length));
  t(`setup: the clearing rule for ${property}`, clear.length === 1, clear.join(' | '));
  const losers = oled.filter((s) => !beats(specificity(clear[0]), specificity(s)));
  t(
    `the clearing of ${property} outranks every OLED-Care rule`,
    losers.length === 0,
    `${clear[0]} [${specificity(clear[0])}] loses to: ${losers
      .map((s) => `${s} [${specificity(s)}]`)
      .join(' | ')}`
  );
}

report.finish();
