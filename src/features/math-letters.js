// Fancy "font" letters in channel names and titles (bold, italic, script,
// double-struck...) are Mathematical Alphanumeric Symbols, U+1D400 to 1D7FF,
// and no webOS font from 5 on has them: they showed as empty boxes where the
// official app shows letters (NicholasBly/youtube-webos#122). On webOS 3 and 4
// the Emoji + Characters Fix draws them with its font, so they are left alone
// there.
//
// Each one becomes its plain letter or digit (its NFKC form: bold B to B),
// in the JSON text before it is parsed, by the JSON.parse hook: one native
// scan of a text without them, which is nearly every text. A character of the
// block is two UTF-16 units and its plain letter one, so a zero-width space
// follows the letter: YouTube's attributed texts point into their content by
// UTF-16 offsets (links, mentions, timestamps), and a shorter text would move
// every one after a fancy letter. Only this block is touched: a whole-text
// NFKC would also rewrite full-width letters, superscripts, ligatures and the
// like, which do show. foxi69/youtube-webos fixes the same issue in the page
// instead, with an observer of every text change.
import { getWebOSVersion } from '../core/webos.js';

// Every character of the block is a surrogate pair led by this unit.
const LEAD = '\uD835';

/** Whether the TV gets the plain letters: webOS 5 and newer, where normalize() exists. */
export const MATH_LETTERS_APPLY =
  getWebOSVersion() >= 5 && typeof String.prototype.normalize === 'function';

/** The plain form of one character of the block, two UTF-16 units long; a reserved one as it is. */
function toPlain(ch) {
  const plain = ch.normalize('NFKC');
  if (plain === ch) return ch;
  return plain.length === 1 ? plain + '\u200B' : plain;
}

/**
 * `text` with every character of the block as its plain letter, or `text` itself when it has none.
 * It hops from one lead unit to the next with indexOf: a regular expression would read the whole
 * text again (about half a parse for one fancy name in a browse response).
 */
export function plainMathLetters(text) {
  let at = text.indexOf(LEAD);
  if (at === -1) return text;
  let out = '';
  let last = 0;
  while (at !== -1) {
    const low = text.charCodeAt(at + 1);
    if (low >= 0xdc00 && low <= 0xdfff) {
      out += text.slice(last, at) + toPlain(text.substr(at, 2));
      last = at + 2;
    }
    at = text.indexOf(LEAD, at + 1);
  }
  return last === 0 ? text : out + text.slice(last);
}
