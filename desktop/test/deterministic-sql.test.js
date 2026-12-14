'use strict';
// b104: the phone app replays its change journal (the SQL and parameters of every committed write) over the last
// full copy. That gives the same database only if no SQL statement makes up a value of its own: ids and times are
// always parameters. This test fails if any source file of the records engine puts a clock or a random number in SQL.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOTS = [path.join(__dirname, '..', 'src', 'main'), path.join(__dirname, '..', 'src', 'shared'), path.join(__dirname, '..', '..', 'offline', 'src')];
const BAD = [
  /\brandom\s*\(\s*\)/i, /\brandomblob\s*\(/i, /\bdatetime\s*\(/i, /\bdate\s*\(\s*'now'/i, /\btime\s*\(\s*'now'/i,
  /\bjulianday\s*\(\s*'now'/i, /\bunixepoch\s*\(/i, /\bstrftime\s*\([^)]*'now'/i, /\bCURRENT_(TIMESTAMP|DATE|TIME)\b/i,
];

test('no SQL makes up a time or a random value (the journal replays exactly)', () => {
  const hits = [];
  for (const root of ROOTS) {
    for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js'))) {
      const lines = fs.readFileSync(path.join(root, f), 'utf8').split('\n');
      lines.forEach((l, i) => {
        // only text inside quotes or template strings (SQL), not JavaScript such as Math.random()
        const strs = l.match(/(['"`])(?:\\.|(?!\1).)*\1/g) || [];
        for (const s of strs) for (const re of BAD) if (re.test(s)) hits.push(`${f}:${i + 1}: ${s.slice(0, 120)}`);
      });
    }
  }
  assert.deepStrictEqual(hits, []);
});
