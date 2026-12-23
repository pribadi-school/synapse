'use strict';
/* Builds public/data/quran-data.js from two published packages, without touching a single letter.
   It stops with an error unless every count agrees. Run:  node scripts/quran-build.js */
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');

function build() {
  const surahs = require(path.join(root, 'node_modules/quran-json/dist/quran.json'));
  const meta = require(path.join(root, 'node_modules/quran-meta/dist/hafs.js'));
  const real = list => list.filter(v => v >= 1 && v <= 6236);
  const pages = real(meta.PageList), juz = real(meta.JuzList);
  assert.equal(surahs.length, 114, '114 surahs');
  assert.equal(surahs.reduce((n, s) => n + s.verses.length, 0), 6236, '6,236 ayat');
  surahs.forEach((s, i) => assert.equal(s.verses.length, meta.getAyahCountInSurah(i + 1), `ayah count of surah ${i + 1}`));
  assert.equal(pages.length, 604, '604 pages');
  assert.equal(juz.length, 30, '30 juz');
  assert.equal(pages[0], 1);
  assert.equal(juz[0], 1);
  return `/* Uthmani text: The Noble Qur'an Encyclopedia (quranenc.com) via quran-json 3.1.2, CC BY-SA 4.0, unmodified.
   Page and juz boundaries (Madani mushaf, Hafs): quran-meta 7.1.0, MIT.  Built by scripts/quran-build.js; do not edit. */
const QS=${JSON.stringify(surahs.map(s => [s.transliteration, s.name, s.verses.map(v => v.text)]))};
const QPAGE=${JSON.stringify(pages)};
const QJUZ=${JSON.stringify(juz)};
`;
}
const OUT = path.join(root, 'public/data/quran-data.js');
if (require.main === module) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, build()); console.log('Qur’an data built and checked'); }
module.exports = { build, OUT };
