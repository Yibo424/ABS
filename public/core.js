// Functions without any page code: searching, matching authors, citations, exports. The tests load this file in Node.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Text ───────────────────────────────────────────────────────────────────

  const LETTERS = { 'ø': 'o', 'ł': 'l', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i' };
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[øłßæœđðþı]/g, c => LETTERS[c]).replace(/[‘’ʼ′]/g, "'").replace(/[“”]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-');
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const literal = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const plainTitle = s => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Words match from their beginning, so "saving" finds "savings". One or two letters must be a whole word: "AI", "UK".
  const wordRx = t => `(?<![\\p{L}\\p{N}])${literal(t)}${t.length <= 2 ? '(?![\\p{L}\\p{N}])' : ''}`;

  // One pattern for highlighting several words or phrases, or null.
  function markRx(words) {
    const list = [...new Set(words.map(w => fold(w).trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
    return list.length ? new RegExp(list.map(wordRx).join('|'), 'gu') : null;
  }

  // Escaped HTML with the matches wrapped in <mark>. Matching ignores accents and capitals; the text keeps them.
  function mark(text, rx) {
    text = String(text || '');
    if (!rx || !text) return esc(text);
    let folded = '';
    const at = [];
    for (let i = 0; i < text.length;) {
      const ch = String.fromCodePoint(text.codePointAt(i));
      for (const f of fold(ch).split('')) { folded += f; at.push(i); }
      i += ch.length;
    }
    at.push(text.length);
    let out = '', done = 0;
    for (const m of folded.matchAll(rx)) {
      if (!m[0]) continue;
      const a = at[m.index], b = at[m.index + m[0].length];
      out += esc(text.slice(done, a)) + '<mark>' + esc(text.slice(a, b)) + '</mark>';
      done = b;
    }
    return out + esc(text.slice(done));
  }

  // ── People ─────────────────────────────────────────────────────────────────

  const nameWords = s => fold(s).split(/[^\p{L}\p{N}']+/u).filter(Boolean);

  // "Ke" means the family name Ke. "Da Ke", "D. Ke" and "Ke Da" also work. "Kenneth" does not match "Ke".
  function isPerson([family, given], words) {
    const f = nameWords(family), g = nameWords(given);
    let named = false;
    return words.length > 0 && words.every(w => {
      if (f.includes(w)) return named = true;
      return w.length === 1 ? g.some(x => x[0] === w) : g.includes(w);
    }) && named;
  }
  const parseWatch = text => String(text || '').split(/[,，;；\n]+/).map(nameWords).filter(w => w.length);
  const watchedIn = (p, watch) => p.names.map(n => watch.some(w => isPerson(n, w)));

  const personText = ([family, given]) => (given ? given + ' ' : '') + family;
  const authorsText = p => p.names.map(personText).join(', ');

  // ── Search ─────────────────────────────────────────────────────────────────

  // household "bargaining power" author:ke jel:D14 -corporate
  function parseQuery(q) {
    const terms = [];
    for (const m of String(q || '').matchAll(/(-)?(?:(author|au|jel|journal):)?(?:["“”]([^"“”]+)["“”]?|(\S+))/gi)) {
      // Punctuation around a word is dropped, so that a pasted title finds its paper.
      const text = fold(m[3] ?? m[4]).replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (!text) continue;                                // a quote or a minus sign that is still being typed
      const field = (m[2] || '').toLowerCase().replace(/^au$/, 'author');
      terms.push({ not: !!m[1], field, text, rx: field ? null : new RegExp(wordRx(text), 'u'), words: field === 'author' ? nameWords(text) : null });
    }
    return terms;
  }

  const hay = new WeakMap();
  function matches(p, terms) {
    if (!terms.length) return true;
    let h = hay.get(p);
    if (!h) hay.set(p, h = fold([p.title, authorsText(p), p.abstract, p.journalFull].filter(Boolean).join(' \n ')));
    return terms.every(t => {
      const hit = t.field === 'author' ? p.names.some(n => isPerson(n, t.words))
        : t.field === 'jel' ? (p.jel || []).some(c => c.toLowerCase().startsWith(t.text))
        : t.field === 'journal' ? fold(p.journal).replace(/\W/g, '') === t.text.replace(/\W/g, '') || fold(p.journalFull).includes(t.text)
        : t.rx.test(h);
      return hit !== t.not;
    });
  }

  // A title may be worded a little differently here, as working papers often are: the titles that share most of its words.
  function closeTitles(papers, terms, most = 5) {
    const words = [...new Set(terms.filter(t => !t.not && !t.field).flatMap(t => t.text.split(' ')).filter(w => w.length > 3))].map(w => new RegExp(wordRx(w), 'u'));
    if (words.length < 3) return [];
    return papers.map(p => { const title = fold(p.title); return [words.filter(rx => rx.test(title)).length / words.length, p]; })
      .filter(x => x[0] >= 0.6).sort((a, b) => b[0] - a[0] || b[1].date.localeCompare(a[1].date)).slice(0, most).map(x => x[1]);
  }

  // ── Dates ──────────────────────────────────────────────────────────────────

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const isoDay = t => new Date(t).toISOString().slice(0, 10);
  const daysBefore = (n, now = Date.now()) => isoDay(now - n * 864e5);
  const longDate = iso => iso ? `${Number(iso.slice(8, 10))} ${MONTHS[iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '';
  const shortDate = iso => iso ? `${Number(iso.slice(8, 10))} ${MONTHS[iso.slice(5, 7) - 1].slice(0, 3)} ${iso.slice(0, 4)}` : '';

  function issueLine(p) {
    const i = p.issue;
    if (!i) return '';
    if (p.category === 'nber') return `Working Paper ${i.no.replace(/^w/, '')}`;
    const when = i.when ? (i.when.length > 4 ? `${MONTHS[i.when.slice(5, 7) - 1].slice(0, 3)} ` : '') + i.when.slice(0, 4) : '';
    return [(i.vol ? `Vol. ${i.vol}` : '') + (i.no ? (i.vol ? `(${i.no})` : `Issue ${i.no}`) : '') + (when ? `, ${when}` : ''), i.pages && !/^\d+-?$/.test(i.pages) ? `pp. ${i.pages.replace(/-/g, '–')}` : i.pages].filter(Boolean).join(', ');
  }

  // ── Which papers are new to this browser ───────────────────────────────────

  // A visit lasts until the page has been closed for six hours. A paper is new when it first turned up in this visit.
  // `seen` maps paper ids to the time they first turned up here. Issue dates play no part, so nothing is new twice.
  function startVisit({ visit, lastVisit }, now = Date.now()) {
    if (visit && now - visit.active < 6 * 36e5) return { ...visit, active: now };
    return { start: now, active: now, before: visit ? visit.active : (lastVisit ? Date.parse(lastVisit) : null) };
  }
  function noteSeen(seen, papers, visit, first, now = Date.now()) {
    const horizon = daysBefore(120, now);
    // On the very first visit only the papers dated after the last visit to the old page, or the last 7 days, count as new.
    const from = first ? (visit.before ? isoDay(visit.before) : daysBefore(7, now)) : daysBefore(21, Math.min(now, visit.before || now));
    let changed = false;
    for (const p of papers) {
      if (seen[p.id] || p.date < horizon) continue;
      seen[p.id] = p.date > from ? now : 1;
      changed = true;
    }
    return changed;
  }
  const isNew = (seen, p, visit) => (seen[p.id] || 0) >= visit.start;

  // ── Links saved by the first version of the site ───────────────────────────

  function idFromUrl(url) {
    let u = String(url || ''), m;
    try { u = decodeURIComponent(u); } catch { /* keep it as it is */ }
    if ((m = u.match(/nber\.org\/papers\/(w\d+)/i))) return '10.3386/' + m[1].toLowerCase();
    if ((m = u.match(/arxiv\.org\/(?:abs|pdf)\/([^?#\s]+?)(?:v\d+)?(?:\.pdf)?(?:[?#]|$)/i))) return 'arxiv:' + m[1];
    if ((m = u.match(/\b(10\.\d{4,9}\/[^?#\s&]+)/))) return m[1].toLowerCase();
    if ((m = u.match(/\/pii\/(S[\dX]+)/i))) return 'pii:' + m[1].toUpperCase();
    return null;
  }

  // ── Notices: corrections, retractions, expressions of concern ──────────────

  function noticeIndex(notices) {
    const byDoi = new Map(), byTitle = new Map();
    for (const n of notices || []) {
      for (const d of n.about.dois) byDoi.set(d, n);
      if (n.about.title) byTitle.set(plainTitle(n.about.title), n);
    }
    return p => p.kind === 'article' ? byDoi.get(p.doi) || byTitle.get(plainTitle(p.title)) || null : null;
  }

  // ── Citations and exports ──────────────────────────────────────────────────

  const TEX = { '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', '$': '\\$', '#': '\\#', '_': '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
  const tex = s => String(s ?? '').replace(/[\\&%$#_{}~^]/g, c => TEX[c]);
  const SKIP = new Set('a an the on in of and or for to from with by at is are do does did how what when where who why can'.split(' '));
  const yearOf = p => (p.issue?.when || p.date || '').slice(0, 4);

  function bibKey(p) {
    const letters = s => fold(s).replace(/[^a-z0-9]/g, '');
    const word = fold(p.title).split(/[^a-z0-9]+/).find(w => w.length > 1 && !SKIP.has(w)) || '';
    return (letters(p.names[0]?.[0]) || letters(p.journal)) + yearOf(p) + word;
  }

  function bibEntry(p, key, note) {
    const author = p.names.map(([f, g]) => (g ? `${tex(f)}, ${tex(g)}` : `{${tex(f)}}`)).join(' and ');
    const i = p.issue || {};
    const common = [['author', author], ['title', `{${tex(p.title)}}`]];
    let type = 'article', rows;
    if (p.category === 'nber') {
      type = 'techreport';
      rows = [...common, ['institution', 'National Bureau of Economic Research'], ['type', 'NBER Working Paper'], ['number', i.no?.replace(/^w/, '')], ['year', yearOf(p)], ['doi', p.doi]];
    } else if (p.category === 'arxiv') {
      type = 'misc';
      rows = [...common, ['year', yearOf(p)], ['eprint', p.id.replace(/^arxiv:/, '')], ['archivePrefix', 'arXiv'], ['primaryClass', p.subCategory], ['url', p.url]];
    } else {
      rows = [...common, ['journal', tex(p.journalFull)], ['year', yearOf(p)], ['volume', i.vol], ['number', i.no], ['pages', i.pages?.replace(/[-–]+/g, '--')], ['doi', p.doi],
        ['note', i.vol ? null : `Published online ${longDate(p.firstOnline || p.date)}`]];
    }
    if (note) rows.push(['annote', tex(note)]);
    return `@${type}{${key},\n${rows.filter(r => r[1]).map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
  }

  function toBibtex(papers, notes = {}) {
    const used = new Map();
    const keys = papers.map(bibKey);
    const total = keys.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
    return papers.map((p, i) => {
      const n = used.get(keys[i]) || 0;
      used.set(keys[i], n + 1);
      // Two papers with the same key become ke2026beliefsa and ke2026beliefsb.
      const suffix = total.get(keys[i]) > 1 ? (n < 26 ? String.fromCharCode(97 + n) : `-${n + 1}`) : '';
      return bibEntry(p, keys[i] + suffix, notes[p.id]);
    }).join('\n\n') + '\n';
  }

  function toCsv(papers, { notes = {}, saved = {}, read = {}, topicLabels = {} } = {}) {
    const cell = v => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // keeps Excel from running a title as a formula
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [['Title', 'Authors', 'Journal', 'ABS', 'Date', 'First online', 'Volume', 'Issue', 'Pages', 'Issue date', 'DOI', 'Link', 'Type', 'Household finance', 'Topics', 'JEL', 'Saved', 'Read', 'Notes', 'Abstract']];
    for (const p of papers) {
      const i = p.issue || {};
      rows.push([p.title, authorsText(p), p.journalFull, p.abs, p.date, p.firstOnline || p.date, i.vol, i.no, i.pages, i.when, p.doi, p.url, p.kind, p.householdFinance ? 'yes' : 'no',
        p.topics.map(t => topicLabels[t] || t).join('; '), (p.jel || []).join('; '), saved[p.id] ? 'yes' : 'no', read[p.id] ? 'yes' : 'no', notes[p.id], p.abstract]);
    }
    return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  return { fold, esc, mark, markRx, plainTitle, nameWords, isPerson, parseWatch, watchedIn, personText, authorsText, parseQuery, matches, closeTitles, isoDay, daysBefore, longDate, shortDate, issueLine,
    startVisit, noteSeen, isNew, idFromUrl, noticeIndex, bibKey, bibEntry, toBibtex, toCsv, yearOf };
});
