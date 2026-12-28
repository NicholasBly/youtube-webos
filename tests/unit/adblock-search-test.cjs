/**
 * adblock/search.js as a unit: the bounded search the filters fall back on when
 * a schema path misses (the first object under every needle, nulls and inherited
 * methods passed over, the depth bound) and atPathOrSearch around it.
 *
 * Run: node tests/unit/adblock-search-test.cjs
 */
'use strict';

const path = require('path');
const { createReport } = require('../harness/report.cjs');
const { SRC, CORE } = require('../harness/stubs.cjs');
const { loadSources } = require('../harness/sandbox.cjs');

const report = createReport();
const t = report.check;
const eq = report.eq;

const SOURCE = path.join(SRC, 'features', 'adblock', 'search.js');
const getByPath = (obj, parts) => {
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
};
const { sandbox } = loadSources([CORE('bounded-search.js'), SOURCE], {
  getByPath,
  log: { debug() {} }
});
const { findObjects, atPathOrSearch } = sandbox;

// ---- findObjects ----
{
  const guide = { items: [1] };
  const tabs = [1];
  const found = findObjects(
    { a: { tabs: null }, b: { c: { tabs } }, c: { d: { guideRenderer: guide } } },
    ['tabs', 'guideRenderer']
  );
  t(
    'a null is passed over: the real value further down is found, and the other needle too',
    found.tabs === tabs && found.guideRenderer === guide,
    JSON.stringify(found)
  );

  const entries = [{ x: 1 }];
  t(
    "a list's own entries() method is not taken for an `entries` field",
    findObjects({ list: [1, 2], deeper: { entries } }, ['entries']).entries === entries
  );

  const one = { n: 1 };
  const both = findObjects({ x: { a: one }, y: { b: { a: { n: 2 } } } }, ['a', 'b']);
  t('each needle takes its first match, breadth first', both.a === one && both.b.a.n === 2);

  const wanted = {};
  const deep = { l1: { l2: { l3: { wanted } } } };
  eq(
    'a match past the depth bound is not found',
    findObjects(deep, ['wanted'], 2).wanted,
    undefined
  );
  eq('within it, it is', findObjects(deep, ['wanted'], 3).wanted, wanted);
  t('no haystack: nothing', Object.keys(findObjects(null, ['a'])).length === 0);
}

// ---- atPathOrSearch ----
{
  const list = { contents: [] };
  const data = { a: { b: list }, elsewhere: { sectionListRenderer: list } };
  t(
    'the path when it holds',
    atPathOrSearch(data, ['a', 'b'], 'sectionListRenderer', 5, 'x') === list
  );
  t(
    'the search when the path misses',
    atPathOrSearch(data, ['a', 'missing'], 'sectionListRenderer', 5, 'x') === list
  );
  t(
    'through fromFound when the needle is not the object wanted',
    atPathOrSearch(
      { w: { sectionListRenderer: list } },
      ['n'],
      'sectionListRenderer',
      5,
      'x',
      (f) => f.contents
    ) === list.contents
  );
}

report.finish();
