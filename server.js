'use strict';
// Keeps the last year of papers in memory, refreshes them in the background and serves the page.
// There is no database: after a restart everything is fetched again (the last three months arrive in a few seconds).
const express = require('express');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { JOURNALS, WORKING_PAPERS } = require('./lib/sources');
const { TOPICS } = require('./lib/tags');
const F = require('./lib/fetchers');

const YEAR = 370, RECENT = 95;                 // days fetched by a full and by a quick refresh
const QUICK_EVERY = 36e5, FULL_EVERY = 24 * 36e5, RETRY = 10 * 6e4, MIN_GAP = 5 * 6e4;

const source = label => ({ label, papers: [], at: 0, days: 0, error: null });
const sources = {
  journals: source('Journals'),
  reprints: source('Older papers in new issues'),
  nber: source('NBER'),
  arxiv: source('arXiv'),
};
let running = null, lastQuick = 0, lastFull = 0, lastRun = 0, lastAsked = 0;
const views = new Map();

function keep(name, papers, days) {
  const s = sources[name];
  if (days >= s.days) s.papers = papers;
  else {                                       // a quick refresh updates the recent papers and leaves the others alone
    const fresh = new Set(papers.map(p => p.id));
    s.papers = s.papers.filter(p => !fresh.has(p.id)).concat(papers);
  }
  s.days = Math.max(s.days, days);
  s.at = Date.now();
  s.error = null;
  views.clear();
}

async function load(name, days, fetchPapers) {
  try {
    keep(name, await fetchPapers(), days);
  } catch (e) {
    sources[name].error = e.message;           // the papers fetched earlier stay on the site
    console.error(`${new Date().toISOString()} ${sources[name].label}: ${e.message}`);
  }
}

async function loadNber(days) {
  let more = null;
  await load('nber', days, async () => { const r = await F.fetchNber(days); more = r.addExtra; return r.papers; });
  if (more) await load('nber', days, more);    // abstracts and JEL codes follow a few seconds later
}

const quick = () => Promise.all([
  load('journals', RECENT, () => F.fetchJournals(RECENT)),
  loadNber(RECENT),
  load('arxiv', 30, () => F.fetchArxiv(30)),
]).then(() => { lastQuick = Date.now(); });

const full = () => Promise.all([
  load('journals', YEAR, () => F.fetchJournals(YEAR)).then(() => load('reprints', YEAR, () => F.fetchReprints(YEAR))),
  loadNber(YEAR),
  load('arxiv', YEAR, () => F.fetchArxiv(YEAR)),
]).then(() => { lastQuick = lastFull = Date.now(); });

function refresh(kind) {
  if (running) return running;
  views.clear();
  running = (kind === 'full' ? full() : kind === 'start' ? quick().then(full) : quick()).finally(() => { running = null; lastRun = Date.now(); views.clear(); });
  return running;
}

// What is due now: a full refresh once a day, a quick one every hour, and another try ten minutes after a failure.
function due(now = Date.now()) {
  if (running || now - lastRun < RETRY) return null;
  const all = Object.values(sources);
  if (now - lastFull > FULL_EVERY || all.some(s => s.days < YEAR)) return 'full';
  if (now - lastQuick > QUICK_EVERY || all.some(s => s.error)) return 'quick';
  return null;
}

// ── What the page asks for ───────────────────────────────────────────────────

const RANK = { '4*': 0, '4': 1, '3': 2 };
const newestFirst = (a, b) => b.date.localeCompare(a.date) || (RANK[a.abs] ?? 9) - (RANK[b.abs] ?? 9) || a.journal.localeCompare(b.journal) || a.title.localeCompare(b.title);

function view(names, days) {
  const from = F.daysAgo(days), byId = new Map();
  for (const n of names) for (const p of sources[n].papers) if (p.date >= from) byId.set(p.id, p);
  const papers = [...byId.values()].sort(newestFirst);
  const checked = names.filter(n => n !== 'reprints').map(n => sources[n].at).filter(Boolean);   // reprints are only looked up once a day
  const body = {
    papers, days,
    lastUpdated: checked.length ? new Date(Math.min(...checked)).toISOString() : null,
    refreshing: !!running,
    ready: names.every(n => sources[n].at || sources[n].error),
    hasYear: names.every(n => sources[n].days >= YEAR || sources[n].error),
    errors: names.filter(n => sources[n].error).map(n => ({ source: sources[n].label, message: sources[n].error, since: sources[n].at ? new Date(sources[n].at).toISOString() : null })),
  };
  // Corrections, retractions and expressions of concern from the whole year, so that a saved paper can be flagged.
  if (names[0] === 'journals') body.notices = sources.journals.papers.filter(p => p.about).map(p => ({ kind: p.kind, date: p.date, url: p.url, title: p.title, about: p.about }));
  return body;
}

function send(req, res, key, build) {
  let v = views.get(key);
  if (!v) {
    const raw = Buffer.from(JSON.stringify(build()));
    v = { raw, gz: zlib.gzipSync(raw, { level: 6 }), tag: `"${crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 20)}"` };
    views.set(key, v);
  }
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ETag: v.tag, Vary: 'Accept-Encoding' });
  if (req.get('if-none-match')?.includes(v.tag)) return res.status(304).end();
  if (/\bgzip\b/.test(req.get('accept-encoding') || '')) return res.set('Content-Encoding', 'gzip').end(v.gz);
  res.end(v.raw);
}

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });
app.use(express.static(path.join(__dirname, 'public'), { setHeaders: res => res.set('Cache-Control', 'no-cache') }));

const daysOf = req => (Number(req.query.days) > 90 ? 365 : 90);
app.get('/api/papers', (req, res) => send(req, res, 'papers' + daysOf(req), () => view(['journals', 'reprints'], daysOf(req))));
app.get('/api/working-papers', (req, res) => send(req, res, 'wp' + daysOf(req), () => view(['nber', 'arxiv'], daysOf(req))));

app.get('/api/journals', (req, res) => send(req, res, 'journals', () => {
  const about = (list, name) => list.map(j => {
    const mine = sources[name(j)].papers.filter(p => p.journal === j.journal);
    return { ...j, count: mine.length, newest: mine.reduce((d, p) => (p.date > d ? p.date : d), '') || null };
  });
  return { journals: about(JOURNALS, () => 'journals'), workingPaperSources: about(WORKING_PAPERS, j => j.key), topics: TOPICS };
}));

app.all('/api/refresh', (req, res) => {
  const wait = lastAsked + MIN_GAP - Date.now();
  if (wait > 0 && !running) return res.status(429).json({ retryAfterMs: wait });
  if (!running) { lastAsked = Date.now(); refresh('quick'); }
  res.json({ refreshing: true });
});

app.get('/healthz', (req, res) => res.json({ ok: true, papers: Object.fromEntries(Object.entries(sources).map(([k, s]) => [k, s.papers.length])), refreshing: !!running }));

// Render's free plan puts a site to sleep after 15 minutes without visitors, so the site visits itself every ten.
// Render sets RENDER_EXTERNAL_URL; without it, as on your own computer, nothing happens.
function keepAwake(url = process.env.RENDER_EXTERNAL_URL, every = 10 * 6e4) {
  if (!url) return null;
  return setInterval(() => {
    fetch(`${url}/healthz`, { signal: AbortSignal.timeout(10000) }).then(r => r.text()).catch(e => console.warn(`Keep-awake visit failed: ${e.message}`));
  }, every);
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, '0.0.0.0', () => {
    const lan = Object.values(os.networkInterfaces()).flat().find(n => n.family === 'IPv4' && !n.internal)?.address;
    console.log(`Running at http://localhost:${port}${lan ? `, and for other devices on this network at http://${lan}:${port}` : ''}`);
    refresh('start');
    setInterval(() => { const kind = due(); if (kind) refresh(kind); }, 6e4);
    keepAwake();
  });
}

module.exports = { app, sources, keep, view, refresh, due, keepAwake };
