'use strict';
// Fetches papers from Crossref (journals, NBER list), NBER's public data files (abstracts, JEL codes) and arXiv.
const readline = require('readline');
const { Readable } = require('stream');
const { JOURNALS, WORKING_PAPERS } = require('./sources');
const { decode, squash, cleanTitle, cleanAbstract, names, kindOf, noticeSubject, onlineDate, issueOf } = require('./clean');
const { tag } = require('./tags');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const daysAgo = n => isoDay(Date.now() - n * 864e5);

// Set CROSSREF_MAILTO to your e-mail address to use Crossref's faster "polite" queue. The site works without it.
const MAILTO = process.env.CROSSREF_MAILTO || '';
const AGENT = 'econ-finance-tracker/2.0' + (MAILTO ? ` (mailto:${MAILTO})` : '');

// ── Plumbing ─────────────────────────────────────────────────────────────────

async function get(url, { timeout = 60000, tries = 5, as = 'json' } = {}) {
  for (let i = 1; ; i++) {
    let wait = Math.min(30000, 1500 * 2 ** (i - 1)) * (0.8 + 0.4 * Math.random());
    let problem;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(timeout) });
      if (res.ok) return as === 'stream' ? res.body : as === 'text' ? await res.text() : await res.json();
      problem = new Error(`HTTP ${res.status}`);
      if (res.status !== 429 && res.status < 500) throw Object.assign(problem, { final: true });
      const after = Number(res.headers.get('retry-after'));
      if (after > 0) wait = Math.max(wait, Math.min(after, 60) * 1000);
    } catch (e) {
      if (e.final) throw e;
      problem = e.name === 'TimeoutError' ? new Error(`no answer in ${timeout / 1000} s`) : (e.cause?.code ? new Error(e.cause.code) : e);
    }
    if (i >= tries) throw problem;
    await sleep(wait);
  }
}

// Crossref allows one request at a time in its public queue and three in the polite one.
const queue = { free: MAILTO ? 3 : 1, waiting: [] };
async function crossref(path, params) {
  if (queue.free > 0) queue.free--;
  else await new Promise(go => queue.waiting.push(go));
  try {
    const q = new URLSearchParams({ ...params, ...(MAILTO && { mailto: MAILTO }) });
    return (await get(`https://api.crossref.org/${path}?${q}`)).message;
  } finally {
    setTimeout(() => { const next = queue.waiting.shift(); if (next) next(); else queue.free++; }, MAILTO ? 120 : 250);
  }
}

const FIELDS = 'DOI,ISSN,title,subtitle,author,created,published,published-online,published-print,volume,issue,page,article-number,abstract,alternative-id,type,update-to';

// ── Journals ─────────────────────────────────────────────────────────────────

function journalPaper(item, j, date) {
  let title = cleanTitle(item.title?.[0]);
  const sub = cleanTitle(item.subtitle?.[0]);
  if (sub && !title.toLowerCase().includes(sub.toLowerCase())) title += (/[?!:]$/.test(title) ? ' ' : ': ') + sub;
  const people = names(item);
  const kind = kindOf(title, people.length > 0, j.key, item.page);
  if (!kind) return null;
  const { abstract, jel } = cleanAbstract(item.abstract);
  const doi = item.DOI.toLowerCase();
  const online = onlineDate(item);
  const updates = (item['update-to'] || []).map(u => u.DOI?.toLowerCase()).filter(Boolean);
  const paper = {
    id: doi, doi, title, url: `https://doi.org/${doi}`,
    journal: j.journal, journalFull: j.journalFull, abs: j.abs, category: j.category,
    names: people, date: date || online, kind, abstract, jel, issue: issueOf(item),
  };
  if (date) paper.firstOnline = [online, item.created['date-time'].slice(0, 10)].sort()[0];
  const pii = (item['alternative-id'] || []).find(x => /^S\d{7}[\dX]\d{7}[\dX]$/i.test(x));
  if (pii) paper.pii = pii.toUpperCase();        // links saved by the first version of the site used this number
  if (['retraction', 'correction', 'concern'].includes(kind)) paper.about = { dois: updates, title: noticeSubject(title) };
  return Object.assign(paper, tag(paper));
}

// 'published-print' is the day an issue came out; journals that give only a month count from its first day.
function dayOf(item, field) {
  const d = item[field]?.['date-parts']?.[0];
  return d && d[0] ? [d[0], d[1] || 1, d[2] || 1].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-') : null;
}

const BY_ISSN = new Map(JOURNALS.map(j => [j.issn, j]));
const journalOf = item => BY_ISSN.get((item.ISSN || []).find(i => BY_ISSN.has(i)));

// Every page of one Crossref query covering several journals at once.
async function worksIn(journals, filter) {
  const items = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const page = await crossref('works', {
      filter: journals.map(j => `issn:${j.issn}`).join(',') + `,${filter},type:journal-article`,
      rows: 1000, offset, sort: 'created', order: 'desc', select: FIELDS,
    });
    items.push(...page.items);
    if (page.items.length < 1000) break;
  }
  return items;
}

async function fetchJournals(days) {
  const from = daysAgo(days), today = isoDay(Date.now());
  const items = await worksIn(JOURNALS, `from-created-date:${from}`);
  if (!items.length) throw new Error('Crossref returned no papers');
  return items.map(x => { const j = journalOf(x); return j && journalPaper(x, j); }).filter(p => p && p.date >= from && p.date <= today);
}

// Papers first posted more than a year before their issue came out, or before their final version was posted (ReStat
// does this). They are listed again on that day, with the day they were first online shown next to it.
async function fetchReprints(days) {
  const from = daysAgo(days), today = isoDay(Date.now()), slow = JOURNALS.filter(j => j.slowPrint), before = `until-created-date:${daysAgo(days + 1)}`;
  const items = await worksIn(slow, `from-print-pub-date:${from},${before}`);
  items.push(...await worksIn(slow, `from-online-pub-date:${from},${before}`));
  const papers = new Map();
  for (const x of items) {
    const j = journalOf(x), first = x.created['date-time'].slice(0, 10);
    const day = [dayOf(x, 'published-print'), dayOf(x, 'published-online')].find(d => d && d >= from && d <= today && (Date.parse(d) - Date.parse(first)) / 864e5 > 365);
    const p = j && day && journalPaper(x, j, day);
    if (p) papers.set(p.id, p);
  }
  return [...papers.values()];
}

// ── NBER ─────────────────────────────────────────────────────────────────────

const NBER = WORKING_PAPERS.find(w => w.key === 'nber');
const nberExtra = new Map();     // 36079 -> { abstract, jel }
let nberRead = { at: 0, newest: 0 };

// NBER publishes the abstracts and JEL codes of all its working papers as two tab-separated files, refreshed daily.
// They are large (about 70 MB), so they are read line by line and only the latest 2,500 papers are kept.
async function readNberFiles(newest) {
  const each = async (file, use) => {
    const body = await get(`https://data.nber.org/nber_paper_chapter_metadata/tsv/${file}.tsv`, { timeout: 180000, tries: 3, as: 'stream' });
    for await (const line of readline.createInterface({ input: Readable.fromWeb(body), crlfDelay: Infinity })) {
      const m = /^w(\d+)\t/.exec(line);
      if (m && Number(m[1]) > newest - 2500) use(Number(m[1]), line.slice(m[0].length));
    }
  };
  const abstracts = new Map(), codes = new Map();
  await each('abs', (n, text) => { if (text !== 'NULL') abstracts.set(n, squash(decode(text.replace(/\\[nrt]/g, ' ').replace(/<\/?[a-z][^<>]*>/gi, '')))); });
  await each('jel', (n, code) => { code = code.trim(); if (/^[A-Z]\d*$/.test(code)) codes.set(n, [...(codes.get(n) || []), code]); });
  nberExtra.clear();
  for (const n of new Set([...abstracts.keys(), ...codes.keys()])) nberExtra.set(n, { abstract: abstracts.get(n) || null, jel: codes.get(n) || [] });
  nberRead = { at: Date.now(), newest };
}

function nberPaper(item) {
  const doi = item.DOI.toLowerCase(), number = doi.split('/')[1];
  const title = cleanTitle(item.title?.[0]);
  if (!/^w\d+$/.test(number) || !title) return null;
  const extra = nberExtra.get(Number(number.slice(1))) || { abstract: null, jel: [] };
  const paper = {
    id: doi, doi, title, url: `https://www.nber.org/papers/${number}`,
    journal: NBER.journal, journalFull: NBER.journalFull, abs: null, category: 'nber',
    names: names(item), date: item.created['date-time'].slice(0, 10), kind: 'article',
    abstract: extra.abstract, jel: extra.jel, issue: { vol: null, no: number, pages: null, when: null },
  };
  return Object.assign(paper, tag(paper));
}

async function fetchNber(days) {
  const items = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await crossref('prefixes/10.3386/works', { filter: `from-created-date:${daysAgo(days)}`, rows: 1000, offset, sort: 'created', order: 'desc', select: 'DOI,title,author,created' });
    items.push(...page.items);
    if (page.items.length < 1000 || offset >= 4000) break;
  }
  const papers = () => items.map(nberPaper).filter(Boolean);
  const numbers = items.map(x => /\/w(\d+)$/i.exec(x.DOI)?.[1]).filter(Boolean).map(Number);
  const newest = Math.max(0, ...numbers), age = (Date.now() - nberRead.at) / 36e5;
  // Read the files again when there are new papers, once a day anyway, and after six hours if an abstract is still missing.
  const stale = newest > nberRead.newest || age > 24 || (age > 6 && numbers.some(n => !nberExtra.has(n)));
  return { papers: papers(), addExtra: stale ? async () => { await readNberFiles(newest); return papers(); } : null };
}

// ── arXiv ────────────────────────────────────────────────────────────────────

const ARXIV = WORKING_PAPERS.find(w => w.key === 'arxiv');

function arxivPaper(entry) {
  const pick = re => decode(entry.match(re)?.[1] || '');
  const id = pick(/<id>https?:\/\/arxiv\.org\/abs\/([^<]+?)(?:v\d+)?<\/id>/);
  const title = squash(pick(/<title>([\s\S]*?)<\/title>/));
  if (!id || !title) return null;
  const people = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map(m => {
    const parts = squash(decode(m[1])).split(' ');
    let i = parts.length - 1;
    if (/^(jr|sr|ii|iii|iv)\.?$/i.test(parts[i]) && i > 1) i--;
    while (i > 1 && /^(van|von|de|der|den|del|della|di|da|dos|du|la|le|ter|ten|al|el|bin|ben)$/i.test(parts[i - 1])) i--;
    return [parts.slice(i).join(' '), parts.slice(0, i).join(' ')];
  });
  const paper = {
    id: 'arxiv:' + id, doi: null, title, url: `https://arxiv.org/abs/${id}`,
    journal: ARXIV.journal, journalFull: ARXIV.journalFull, abs: null, category: 'arxiv',
    subCategory: pick(/<arxiv:primary_category[^>]*term="([^"]+)"/) || null,
    names: people, date: pick(/<published>([^<]+)<\/published>/).slice(0, 10), kind: 'article',
    abstract: squash(pick(/<summary>([\s\S]*?)<\/summary>/)) || null, jel: [], issue: null,
  };
  return Object.assign(paper, tag(paper));
}

// Every paper from the last 30 days; older ones only when they carry a tag, because arXiv adds about 15 a day.
async function fetchArxiv(days) {
  const from = daysAgo(days), recent = daysAgo(30), kept = [];
  for (let start = 0; start < 10000; start += 1000) {
    if (start) await sleep(3000);              // arXiv asks for three seconds between requests
    const q = new URLSearchParams({ search_query: 'cat:econ.EM OR cat:econ.GN OR cat:econ.TH', sortBy: 'submittedDate', sortOrder: 'descending', start, max_results: 1000 });
    let page = [];
    for (let i = 0; i < 3 && !page.length; i++) {   // arXiv now and then answers with an empty page
      if (i) await sleep(5000);
      page = (await get(`https://export.arxiv.org/api/query?${q}`, { timeout: 90000, as: 'text' })).split('<entry>').slice(1).map(arxivPaper).filter(Boolean);
    }
    if (!page.length) { if (start) break; throw new Error('empty answer'); }
    kept.push(...page.filter(p => p.date >= from && (p.date >= recent || p.householdFinance || p.topics.length)));
    if (page[page.length - 1].date < from) break;
  }
  return kept;
}

module.exports = { JOURNALS, WORKING_PAPERS, fetchJournals, fetchReprints, fetchNber, fetchArxiv, journalPaper, nberPaper, arxivPaper, dayOf, daysAgo, isoDay };
