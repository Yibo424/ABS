'use strict';
const test = require('node:test'), assert = require('node:assert');
const F = require('../lib/fetchers');

// No network here: the fetchers are replaced before the server uses them.
const day = n => F.daysAgo(n);
const paper = (id, date, o = {}) => ({ id, doi: id, title: 'T ' + id, url: 'https://doi.org/' + id, journal: 'JF', journalFull: 'Journal of Finance', abs: '4*', category: 'finance', names: [['A', 'B']], date, kind: 'article', abstract: null, jel: [], issue: null, householdFinance: false, topics: [], why: {}, ...o });
let answer = {};
F.fetchJournals = async days => { if (answer.fail) throw new Error('HTTP 503'); return answer.journals.filter(p => p.date >= day(days)); };
F.fetchReprints = async () => answer.reprints || [];
F.fetchNber = async () => ({ papers: answer.nber || [], addExtra: null });
F.fetchArxiv = async () => [];
const { app, sources, view, refresh, due, keepAwake } = require('../server');

test('the server collects, serves, updates and survives a failure', async t => {
  const server = app.listen(0), base = `http://localhost:${server.address().port}`;
  t.after(() => server.close());
  console.error = () => {};

  assert.equal(view(['journals', 'reprints'], 90).ready, false, 'nothing is ready before the first fetch');
  answer = { journals: [paper('10.1/new', day(1)), paper('10.1/top', day(1), { journal: 'AER' }), paper('10.1/old', day(200))], reprints: [paper('10.1/again', day(30), { firstOnline: day(800) })] };
  await refresh('start');

  let res = await fetch(base + '/api/papers'), body = await res.json();
  assert.deepEqual(body.papers.map(p => p.id), ['10.1/top', '10.1/new', '10.1/again']);
  assert.ok(body.ready && body.hasYear && !body.refreshing && body.lastUpdated && !body.errors.length);
  assert.equal((await fetch(base + '/api/papers', { headers: { 'if-none-match': res.headers.get('etag') } })).status, 304);
  assert.equal((await (await fetch(base + '/api/papers?days=365')).json()).papers.length, 4);

  // A quick refresh adds papers and does not lose older ones.
  answer.journals = [paper('10.1/newer', day(0)), paper('10.1/new', day(1), { title: 'Changed' })];
  res = await fetch(base + '/api/refresh', { method: 'POST' });
  assert.deepEqual(await res.json(), { refreshing: true });
  await refresh();
  body = await (await fetch(base + '/api/papers?days=365')).json();
  assert.deepEqual(body.papers.map(p => p.id), ['10.1/newer', '10.1/top', '10.1/new', '10.1/again', '10.1/old']);
  assert.equal(body.papers.find(p => p.id === '10.1/new').title, 'Changed');
  res = await fetch(base + '/api/refresh', { method: 'POST' });
  assert.equal(res.status, 429);
  assert.ok((await res.json()).retryAfterMs > 0);

  // When Crossref is down the papers stay, the page is told, and the server tries again after ten minutes.
  answer.fail = true;
  await refresh('quick');
  body = await (await fetch(base + '/api/papers')).json();
  assert.equal(body.papers.length, 4);
  assert.equal(body.errors[0].message, 'HTTP 503');
  assert.equal(due(Date.now() + 5 * 6e4), null);
  assert.equal(due(Date.now() + 11 * 6e4), 'quick');
  answer.fail = false;
  await refresh('quick');
  assert.equal(sources.journals.error, null);
  assert.equal(due(Date.now() + 11 * 6e4), null);
  assert.equal(due(Date.now() + 3 * 36e5), 'quick');
  assert.equal(due(Date.now() + 25 * 36e5), 'full');

  // The time shown on the page is that of the hourly check, not of the daily one.
  sources.reprints.at = Date.now() - 20 * 36e5;
  assert.ok(Date.now() - Date.parse(view(['journals', 'reprints'], 90).lastUpdated) < 6e4);

  res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal((await (await fetch(base + '/api/journals')).json()).journals.length, F.JOURNALS.length);
});

test('the site visits itself so that Render does not put it to sleep', async t => {
  let visits = 0;
  const server = require('node:http').createServer((req, res) => { if (req.url === '/healthz') visits++; res.end('ok'); }).listen(0);
  const timer = keepAwake(`http://localhost:${server.address().port}`, 20);
  t.after(() => { clearInterval(timer); server.closeAllConnections(); server.close(); });
  await new Promise(r => setTimeout(r, 200));
  assert.ok(visits >= 3);
  assert.equal(keepAwake(undefined), null, 'nothing happens outside Render');
});
