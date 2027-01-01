'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../public/core.js');
const paper = (o = {}) => ({ id: '10.1/a', doi: '10.1/a', title: 'Who Wears the Pants?', url: 'https://doi.org/10.1/a', journal: 'JF', journalFull: 'Journal of Finance', abs: '4*', category: 'finance', names: [['Ke', 'Da']], date: '2026-12-22', kind: 'article', abstract: 'Gender identity norms and intrahousehold financial decision-making.', jel: ['G51', 'J16'], topics: ['family'], householdFinance: true, issue: null, ...o });

test('a watched name is a family name, not a run of letters', () => {
  const yes = (name, who) => C.isPerson(name, C.parseWatch(who)[0]);
  assert.ok(yes(['Ke', 'Da'], 'Ke') && yes(['Ke', 'Da'], 'Da Ke') && yes(['Ke', 'Da'], 'D. Ke') && yes(['Müller', 'Søren'], 'soren muller') && yes(['van Rooij', 'Maarten'], 'Van Rooij'));
  assert.ok(!yes(['Tang', 'Ke'], 'Ke') && !yes(['Kenny', 'Anna'], 'Ke') && !yes(['Ke', 'Shaowei'], 'Da Ke'));
  assert.equal(C.parseWatch('Da Ke， Voena; Guiso').length, 3);
});

test('search understands phrases, fields and exclusions', () => {
  const hit = (q, o) => C.matches(paper(o), C.parseQuery(q));
  assert.ok(hit('gender decision') && hit('"identity norms"') && hit('author:ke') && hit('jel:g51') && hit('journal:jf') && hit('pants -corporate'));
  assert.ok(!hit('"norms identity"') && !hit('author:da') && !hit('jel:D14') && !hit('pants -gender'));
  assert.ok(hit('household', { abstract: 'Household debt' }) && !hit('sure', { abstract: 'Insurance' }), 'words match from their beginning');
  assert.ok(!hit('us', { abstract: 'We use data' }), 'two letters must be a whole word');
  assert.ok(hit('', {}) && hit('"', {}));
});

test('a pasted title finds its paper, even when it is worded a little differently', () => {
  const jpe = paper({ title: 'Expectation and Wealth Heterogeneity in the Macroeconomy' }), other = paper({ title: 'Wealth Taxes and the Macroeconomy' });
  assert.ok(C.matches(jpe, C.parseQuery('“Expectation and wealth heterogeneity in the macroeconomy”.')));
  assert.ok(C.matches(jpe, C.parseQuery('Expectation, and wealth heterogeneity (in the macroeconomy)')));
  const draft = C.parseQuery('Information and Wealth Heterogeneity in the Macroeconomy');
  assert.ok(!C.matches(jpe, draft));
  assert.deepEqual(C.closeTitles([other, jpe], draft), [jpe]);
  assert.deepEqual(C.closeTitles([other, jpe], C.parseQuery('wealth taxes')), [], 'two words are too few to guess from');
});

test('highlighting escapes the text and keeps accents', () => {
  assert.equal(C.mark('Søren <b> & households', C.markRx(['soren', 'household'])), '<mark>Søren</mark> &lt;b&gt; &amp; <mark>household</mark>s');
  assert.equal(C.mark('a.b axb', C.markRx(['a.b'])), '<mark>a.b</mark> axb');
  assert.equal(C.markRx([' ', '']), null);
});

test('BibTeX entries are complete, escaped and have different keys', () => {
  const bib = C.toBibtex([paper(), paper({ id: '10.1/b', title: 'Who Pays 50% & More?' }), paper({ issue: { vol: '81', no: '1', pages: '10-20', when: '2027-02' } })], { '10.1/b': 'use_this' });
  assert.deepEqual([...bib.matchAll(/^@article\{([^,]+),/gm)].map(m => m[1]), ['ke2026wears', 'ke2026pays', 'ke2027wears']);
  assert.match(bib, /author = \{Ke, Da\}/);
  assert.match(bib, /title = \{\{Who Pays 50\\% \\& More\?\}\}/);
  assert.match(bib, /annote = \{use\\_this\}/);
  assert.match(bib, /volume = \{81\},\n {2}number = \{1\},\n {2}pages = \{10--20\},\n {2}doi = \{10\.1\/a\}/);
  const twins = C.toBibtex([paper(), paper()]);
  assert.match(twins, /ke2026wearsa,[\s\S]*ke2026wearsb,/);
  assert.match(C.toBibtex([paper({ category: 'nber', issue: { no: 'w36079' } })]), /@techreport[\s\S]*number = \{36079\}/);
  assert.match(C.toBibtex([paper({ id: 'arxiv:2608.01234', doi: null, category: 'arxiv', subCategory: 'econ.TH' })]), /@misc[\s\S]*eprint = \{2608\.01234\}/);
});

test('CSV survives commas, quotes, line breaks and formulas', () => {
  const csv = C.toCsv([paper({ title: '=SUM(A1), "quoted"', abstract: 'one\ntwo' })], { notes: { '10.1/a': 'n' } });
  assert.ok(csv.startsWith('\ufeffTitle,') && csv.includes(`"'=SUM(A1), ""quoted"""`) && csv.includes('"one\ntwo"') && csv.endsWith('\r\n'));
});

test('a paper is new once, whatever its issue date says', () => {
  const t0 = Date.parse('2026-12-27T09:00:00Z'), H = 36e5, seen = {};
  const first = C.startVisit({ lastVisit: '2026-12-24T08:00:00Z' }, t0);
  C.noteSeen(seen, [paper({ id: 'old', date: '2026-12-20' }), paper({ id: 'fresh', date: '2026-12-26' })], first, true, t0);
  assert.deepEqual(['old', 'fresh'].map(id => C.isNew(seen, { id }, first)), [false, true]);
  const again = C.startVisit({ visit: first }, t0 + 2 * H);
  assert.ok(C.isNew(seen, { id: 'fresh' }, again), 'still the same visit two hours later');
  const evening = C.startVisit({ visit: again }, t0 + 12 * H);
  C.noteSeen(seen, [paper({ id: 'fresh', date: '2026-12-26' }), paper({ id: 'added', date: '2026-12-27' }), paper({ id: 'ancient', date: '2026-09-30' })], evening, false, t0 + 12 * H);
  assert.deepEqual(['fresh', 'added', 'ancient'].map(id => C.isNew(seen, { id }, evening)), [false, true, false]);
});

test('links saved by the first version are recognised', () => {
  assert.equal(C.idFromUrl('https://onlinelibrary.wiley.com/doi/10.1111/jofi.70112?af=R'), '10.1111/jofi.70112');
  assert.equal(C.idFromUrl('https://www.sciencedirect.com/science/article/pii/S0304405X2600173X?dgcid=rss_sd_all'), 'pii:S0304405X2600173X');
  assert.equal(C.idFromUrl('https://www.nber.org/papers/w36079'), '10.3386/w36079');
  assert.equal(C.idFromUrl('https://arxiv.org/abs/2612.41297v1'), 'arxiv:2612.41297');
  assert.equal(C.idFromUrl('https://example.org/x'), null);
});

test('a correction finds its paper by DOI or by title', () => {
  const find = C.noticeIndex([{ kind: 'correction', about: { dois: ['10.1/a'], title: '' } }, { kind: 'retraction', about: { dois: [], title: 'Some “Other” Paper' } }]);
  assert.equal(find(paper()).kind, 'correction');
  assert.equal(find(paper({ doi: '10.1/z', title: 'Some "other" paper' })).kind, 'retraction');
  assert.equal(find(paper({ doi: '10.1/z' })), null);
});
