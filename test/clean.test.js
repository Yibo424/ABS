'use strict';
const test = require('node:test'), assert = require('node:assert');
const c = require('../lib/clean');

test('titles lose markup, entities and footnote marks', () => {
  assert.equal(c.cleanTitle('The Returns to Government R&amp;amp;D<sup>*</sup>'), 'The Returns to Government R&D');
  assert.equal(c.cleanTitle('<i>Journal</i> of   Economic\n Literature :  A View'), 'Journal of Economic Literature: A View');
});

test('JEL codes are taken out of the abstract', () => {
  const a = c.cleanAbstract('<jats:p>We study the savings of couples in detail over time. (JEL D14, G51, J12)</jats:p>');
  assert.deepEqual(a.jel, ['D14', 'G51', 'J12']);
  assert.equal(a.abstract, 'We study the savings of couples in detail over time.');
  assert.deepEqual(c.cleanAbstract(null), { abstract: null, jel: [] });
});

test('names in capitals are put right, others are left alone', () => {
  assert.equal(c.fixCase("FEDERICO M. O'BRIEN-MCDONALD"), "Federico M. O'Brien-McDonald");
  assert.equal(c.fixCase('van Rooij'), 'van Rooij');
  assert.deepEqual(c.names({ author: [{ given: 'Dmitry', family: 'Taubinsky ⓡ' }, { name: 'The Study Group' }] }), [['Taubinsky', 'Dmitry'], ['The Study Group', '']]);
});

test('front matter is dropped, notices and reviews are recognised', () => {
  assert.equal(c.kindOf('Front Matter', true, 'jf'), null);
  assert.equal(c.kindOf('Recent Referees', false, 'jpe'), null);
  assert.equal(c.kindOf('Retraction of “A Paper”', false, 'aer'), 'retraction');
  assert.equal(c.kindOf('A Paper – CORRIGENDUM', true, 'jfqa'), 'correction');
  assert.equal(c.kindOf('Development Effects of Electrification: Reply', true, 'aejapp'), 'comment');
  assert.equal(c.kindOf('Smith, Jane. The Family Firm', true, 'jel', '900-903'), 'review');
  assert.equal(c.kindOf('Correcting Market Failures', true, 'aer'), 'article');
});

test('the notice says which paper it is about', () => {
  assert.equal(c.noticeSubject('Corrigendum to ‘The Costs of Corporate Debt Overhang’ [J. Financ. Intermed. 60 (2024)]'), 'The Costs of Corporate Debt Overhang');
  assert.equal(c.noticeSubject('Correction to: Tax Policy and Lumpy Investment Behaviour'), 'Tax Policy and Lumpy Investment Behaviour');
  assert.equal(c.noticeSubject('Swimming Against the Current: Contrarian Retail Trading – CORRIGENDUM'), 'Swimming Against the Current: Contrarian Retail Trading');
});

test('the date is the day a paper went online, never the issue date', () => {
  const created = d => ({ 'date-time': `${d}T10:00:00Z` }), parts = (...p) => ({ 'date-parts': [p] });
  assert.equal(c.onlineDate({ created: created('2026-12-22'), 'published-print': parts(2027, 1) }), '2026-12-22');
  assert.equal(c.onlineDate({ created: created('2026-12-22'), 'published-online': parts(2026, 12, 20) }), '2026-12-22');
  assert.equal(c.onlineDate({ created: created('2026-09-30'), 'published-online': parts(2026, 2, 3) }), '2026-02-03', 'a DOI registered again later');
});
