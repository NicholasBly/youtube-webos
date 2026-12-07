/**
 * features/math-letters.js as a unit: the "fancy" letters of channel names
 * and titles (Mathematical Alphanumeric Symbols, U+1D400-1D7FF), which no
 * webOS font draws, become their plain letters, and every text keeps its
 * length so the offsets YouTube gives into it (links, mentions, timestamps)
 * still point where they did (NicholasBly/youtube-webos#122).
 *
 * Run: node tests/unit/math-letters-test.cjs
 */
const { createReport } = require('../harness/report.cjs');
const { loadSources } = require('../harness/sandbox.cjs');
const { SRC } = require('../harness/stubs.cjs');
const path = require('path');

const report = createReport();
const t = report.check;
const eq = (name, actual, expected) =>
  t(name, actual === expected, JSON.stringify(actual) + ' !== ' + JSON.stringify(expected));

const load = (version) =>
  loadSources([path.join(SRC, 'features/math-letters.js')], {
    getWebOSVersion: () => version
  });

(async () => {
  const { get } = load(22);
  const plain = get('plainMathLetters');
  const ZW = '​';

  // ---- what changes ----
  // Bold B, o, l, d (U+1D401, 1D428, 1D425, 1D41D).
  const bold = '𝐁𝐨𝐥𝐝';
  eq(
    'bold letters become plain ones, each with a zero-width space after it',
    plain(bold),
    'B' + ZW + 'o' + ZW + 'l' + ZW + 'd' + ZW
  );
  eq('a text keeps its length', plain('x ' + bold + ' y').length, ('x ' + bold + ' y').length);
  // Script S (U+1D4E2), double-struck one (U+1D7D9), bold small alpha (U+1D6C2).
  eq('script, double-struck digits and Greek too', plain('𝓢𝟙𝛂'), 'S' + ZW + '1' + ZW + 'α' + ZW);
  eq(
    'in a JSON text, between the quotes',
    plain('{"t":"' + bold + '"}'),
    '{"t":"B' + ZW + 'o' + ZW + 'l' + ZW + 'd' + ZW + '"}'
  );

  // ---- what does not ----
  const ascii = '{"title":"plain text"}';
  t('a text without one is returned as it is (the same string)', plain(ascii) === ascii);
  eq('a lone lead surrogate is left alone', plain('a\uD835b'), 'a\uD835b');
  // U+1D455 is a hole in the block (the italic h is U+210E).
  eq('a reserved code point of the block is left alone', plain('𝑕'), '𝑕');
  eq('emoji are not this block', plain('😀'), '😀');

  // ---- the whole block ----
  let changed = 0;
  let wrongLength = 0;
  let unsafe = 0;
  for (let cp = 0x1d400; cp <= 0x1d7ff; cp++) {
    const ch = String.fromCodePoint(cp);
    const out = plain(ch);
    if (out !== ch) changed++;
    if (out.length !== 2) wrongLength++;
    // Nothing a JSON string could not hold raw, and no surrogate left (a box).
    if (out === ch) continue;
    for (let i = 0; i < out.length; i++) {
      const c = out.charCodeAt(i);
      if (c < 0x20 || c === 0x22 || c === 0x5c || (c >= 0xd800 && c <= 0xdfff)) unsafe++;
    }
  }
  t(
    'nearly the whole block has a plain form (about 1000 characters)',
    changed > 990,
    String(changed)
  );
  eq('every character of the block comes out two UTF-16 units long', wrongLength, 0);
  eq('no output holds a quote, a backslash, a control character or a surrogate', unsafe, 0);

  // ---- where it applies ----
  t('webOS 22 and newer: on', get('MATH_LETTERS_APPLY') === true);
  t(
    'webOS 5 and 6: on (no font of theirs draws them either)',
    load(5).get('MATH_LETTERS_APPLY') === true
  );
  t(
    'webOS 3 and 4: off (the Emoji + Characters Fix draws them with its font, and a zero-width space can show as a box there)',
    load(4).get('MATH_LETTERS_APPLY') === false
  );

  report.finish();
})();
