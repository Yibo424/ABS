'use strict';
const test = require('node:test'), assert = require('node:assert');
const F = require('../lib/fetchers');
const jde = F.JOURNALS.find(j => j.key === 'jde');

test('a Crossref record becomes a paper', () => {
  const p = F.journalPaper({
    DOI: '10.1016/J.JDEVECO.2026.103998', ISSN: ['0304-3878'], title: ['Household Savings &amp; Risk'], subtitle: ['Evidence from China'],
    author: [{ given: 'LI', family: 'WANG' }], created: { 'date-time': '2026-12-26T01:00:00Z' }, 'published-print': { 'date-parts': [[2027, 3]] },
    volume: '180', 'article-number': '103998', 'alternative-id': ['S0304387826001234'],
  }, jde);
  assert.equal(p.id, '10.1016/j.jdeveco.2026.103998');
  assert.equal(p.title, 'Household Savings & Risk: Evidence from China');
  assert.equal(p.date, '2026-12-26');
  assert.deepEqual(p.names, [['Wang', 'Li']]);
  assert.deepEqual(p.issue, { vol: '180', no: null, pages: '103998', when: '2027-03' });
  assert.equal(p.pii, 'S0304387826001234');
  assert.ok(p.householdFinance && p.topics.includes('china'));
});

test('a paper listed again keeps the day it was first online', () => {
  const p = F.journalPaper({ DOI: '10.1162/x', title: ['Debt Relief'], author: [{ given: 'A', family: 'B' }], created: { 'date-time': '2024-11-05T00:00:00Z' }, 'published-online': { 'date-parts': [[2026, 10, 13]] } }, jde, '2026-10-13');
  assert.equal(p.date, '2026-10-13');
  assert.equal(p.firstOnline, '2024-11-05');
});

test('a correction names the paper it corrects', () => {
  const p = F.journalPaper({ DOI: '10.1/c', title: ['Erratum: Is Murder Bad for Business?'], created: { 'date-time': '2026-05-26T00:00:00Z' }, 'update-to': [{ DOI: '10.1/ORIGINAL' }] }, jde);
  assert.deepEqual(p.about, { dois: ['10.1/original'], title: 'Is Murder Bad for Business?' });
});

test('an arXiv entry becomes a paper', () => {
  const p = F.arxivPaper(`<id>http://arxiv.org/abs/2608.01234v2</id><published>2026-08-11T10:00:00Z</published><title>Portfolio Choice of
    Spouses &amp; Risk</title><summary> Household risk-taking and
    household wealth. </summary><author><name>Maarten van Rooij</name></author><author><name>Da Ke</name></author><arxiv:primary_category xmlns:arxiv="x" term="econ.TH" scheme="y"/>`);
  assert.equal(p.id, 'arxiv:2608.01234');
  assert.equal(p.title, 'Portfolio Choice of Spouses & Risk');
  assert.deepEqual(p.names, [['van Rooij', 'Maarten'], ['Ke', 'Da']]);
  assert.equal(p.subCategory, 'econ.TH');
  assert.ok(p.topics.includes('family') && p.topics.includes('beliefs'));
});
