'use strict';
// Turns raw Crossref records into tidy titles, abstracts, author names and dates.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };

function decode(s) {
  // Twice, because some publishers deposit "R&amp;amp;D".
  for (let i = 0; i < 2; i++) {
    s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    });
  }
  return s;
}
const squash = s => s.replace(/[\s\u00a0]+/g, ' ').trim();

function cleanTitle(raw) {
  let s = decode(String(raw || ''))
    .replace(/<sup>\s*(?:[a-z*†‡§¶]|\d{1,2})\s*<\/sup>/gi, '')   // footnote markers
    .replace(/<\/?[a-z][^<>]*>/gi, '');
  s = squash(s)
    .replace(/\s+([:;,.?!])/g, '$1')
    .replace(/([a-z][?!:])(?=[A-Z][a-z])/g, '$1 ')
    .replace(/[,;:]$/, '');
  return s.trim();
}

function cleanAbstract(raw) {
  if (!raw) return { abstract: null, jel: [] };
  let s = String(raw)
    .replace(/<(jats:)?title>\s*(abstract|summary)\s*<\/(jats:)?title>/gi, ' ')
    .replace(/<\/(jats:)?(p|title|sec)>/gi, ' ')
    .replace(/<\/?[a-z][^<>]*>/gi, '');
  s = squash(decode(s).replace(/<\/?[a-z][^<>]*>/gi, '')).replace(/^abstract[:.]?\s+/i, '');
  // AEA and Oxford journals end the abstract with "(JEL G51, J22)" or "JEL: G21, G28".
  let jel = [];
  s = s.replace(/[\s(]*\bJEL(?:\s+(?:codes?|classifications?|numbers?))?\s*:?\s*((?:[A-Z]\d{1,2}\b[\s,;.]*(?:and\s+)?)+)\)?[\s.]*$/, (m, codes) => {
    jel = [...new Set(codes.match(/[A-Z]\d{1,2}/g))];
    return '';
  });
  s = s.trim();
  return { abstract: s.length > 40 ? s : null, jel };
}

// Wiley deposits author names in capitals: "FEDERICO M. BANDI" -> "Federico M. Bandi".
function fixCase(name) {
  if (!/\p{Lu}{2}/u.test(name) || /\p{Ll}/u.test(name)) return name;
  return name.toLowerCase()
    .replace(/(^|[\s\-'’.])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\bMc(\p{Ll})/gu, (m, a) => 'Mc' + a.toUpperCase())
    .replace(/\b(Ii|Iii|Iv)\b/g, m => m.toUpperCase());
}

// [[family, given], ...]; a group author has no given name.
function names(item) {
  return (item.author || []).map(a => {
    if (a.name) return [squash(a.name), ''];
    const tidy = s => squash(fixCase(decode(s || '')).replace(/[ⓡ®*†‡]/g, ''));   // ⓡ marks a randomised author order
    const family = tidy(a.family), given = tidy(a.given);
    return [family + (a.suffix ? ' ' + a.suffix : ''), given];
  }).filter(n => n[0] || n[1]);
}

const NOTICE = [
  ['retraction', /^(retraction|retracted|withdrawal)\b|\bretraction( notice)?$/i],
  ['concern',    /^expression of concern\b/i],
  ['correction', /^(correction|corrigend(um|a)|errat(um|a)|addendum|author requests for removal)\b|[–—-]\s*(corrigendum|erratum|addendum|correction)$/i],
];
const COMMENT = /^(comments?|discussion|reply|response|rejoinder)\b[^:]{0,12}(on|of|to)\b|[:.]\s*(a )?(comment|reply)$/i;
const FRONT_MATTER = new RegExp([
  '^(front|back) ?matter', '^editorial board', '^issue information', '^announcements?$', '^american finance association',
  '^recent referees', 'turnaround times$', '^book reviews$', '^annotated listing', '^jel classification system',
  '^doctoral dissertations in economics', '^journal of economic literature,', 'acknowledge?ment of referees', 'annual reports?\\b',
  '^report of the ', '^report of independent', '^submission of manuscripts', 'election of fellows', '^introduction by the editor',
  "^editor[’']?s[’']? introduction", '^forthcoming (papers|articles)', '^list of ', '^index to ',
].join('|'), 'i');

// null means "not a paper": front matter, reports, and unsigned items that are not notices.
function kindOf(title, hasAuthors, journalKey, pages) {
  if (!title || FRONT_MATTER.test(title)) return null;
  for (const [kind, re] of NOTICE) if (re.test(title)) return kind;
  if (!hasAuthors) return null;
  if (COMMENT.test(title)) return 'comment';
  if (journalKey === 'jel') {
    // Reviews are titled "Surname, First. Book title" and run to a few pages.
    const [a, b] = String(pages || '').split('-').map(Number);
    if (/^[^.:]+, .+?\. \S/.test(title) && b - a <= 5) return 'review';
  }
  return 'article';
}

// The title of the paper a notice is about: "Corrigendum to ‘X’ [J. Dev. Econ. 171 (2024)]" -> "X".
function noticeSubject(title) {
  const quoted = title.match(/[“‘"]\s*(.+)\s*[”’"](?=\s*(?:\[|\(|by\b|$))/);
  const s = quoted ? quoted[1] : title
    .replace(/^(?:retraction|retracted|withdrawal|expression of concern|correction|corrigend(?:um|a)|errat(?:um|a)|addendum)(?:\s+notice)?(?:\s+(?:to|of|for))?\s*:?\s*/i, '')
    .replace(/\s*[–—-]\s*(?:corrigendum|erratum|addendum|correction)$/i, '');
  return s.replace(/[,.;:\s]+$/, '');
}

const isoOf = parts => (parts && parts.length === 3 && parts.every(Boolean)) ? parts.map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-') : null;
const dayDiff = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5;

// The day a paper first appeared online. Crossref's `created` (the day its DOI was registered) is that day to within
// a day or two for every publisher here, and it never lies in the future, unlike the issue date.
// The exception is a DOI registered again long after publication (Review of Finance did this in 2026): then use the publisher's date.
function onlineDate(item) {
  const created = item.created['date-time'].slice(0, 10);
  const online = isoOf(item['published-online']?.['date-parts']?.[0]);
  return online && dayDiff(created, online) > 14 ? online : created;
}

function issueOf(item) {
  if (!item.volume && !item.issue) return null;
  const d = (item['published-print'] || item.published)?.['date-parts']?.[0] || [];
  return {
    vol: item.volume || null,
    no: item.issue || null,
    pages: item.page || item['article-number'] || null,
    when: d[0] ? d.slice(0, 2).map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-') : null,
  };
}

module.exports = { decode, squash, cleanTitle, cleanAbstract, fixCase, names, kindOf, noticeSubject, onlineDate, issueOf };
