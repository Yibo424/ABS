// The page itself: loads the papers, filters them, draws the cards and keeps what you save in this browser.
'use strict';
const C = window.Core;
const $ = id => document.getElementById(id);
const HOUR = 36e5;
let toastTimer, storageWarned = false;

// ── What this browser keeps ──────────────────────────────────────────────────

const KEY = { prefs: 'ejt_prefs', visit: 'ejt_visit', seen: 'ejt_seen', saved: 'ejt_saved', read: 'ejt_read_ids', notes: 'ejt_note_ids', oldLinks: 'ejt_old_links' };
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v) ?? fallback; } catch { return fallback; } },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch {
      if (!storageWarned) toast('This browser is not letting the page save anything, so bookmarks and notes will be lost when you close it.');
      storageWarned = true;
      return false;
    }
  },
};

const prefs = Object.assign({ tab: 'published', tags: [], journals: [], cat: 'all', date: '90d', sort: 'date', only: [], keywords: '', watch: '' }, readPrefs(store.get(KEY.prefs, {})));
const saved = store.get(KEY.saved, {});      // id -> the whole paper, so that it stays here after it leaves the lists
const read = store.get(KEY.read, {});        // id -> 1
const notes = store.get(KEY.notes, {});      // id -> text
const seen = store.get(KEY.seen, null) || {};
const firstVisit = store.get(KEY.seen, null) === null;
const visit = C.startVisit({ visit: store.get(KEY.visit, null), lastVisit: store.get('ejt_last_visit', null) });
store.set(KEY.visit, visit);
const savePrefs = () => store.set(KEY.prefs, prefs);

// Settings written by the first version of the site use other names.
function readPrefs(p) {
  if (!('currentTab' in p)) return p;
  return {
    tab: p.currentTab || 'published', tags: p.hfOnly ? ['hf'] : [], journals: p.journalFilter && p.journalFilter !== 'all' ? [p.journalFilter] : [],
    cat: p.arxivCategory || 'all', date: ['7d', '30d'].includes(p.dateFilter) ? p.dateFilter : '90d', sort: p.sortBy || 'date',
    only: p.showWatchedOnly ? ['watched'] : [], keywords: p.keywords || '', watch: p.watchedAuthors || '',
  };
}

// ── Papers ───────────────────────────────────────────────────────────────────

const data = {
  papers: { list: [], days: 0, info: null, failed: null },            // journals
  'working-papers': { list: [], days: 0, info: null, failed: null },  // NBER and arXiv
};
let journals = [], paperSources = [], topics = [
  { key: 'family', label: 'Family decisions' }, { key: 'beliefs', label: 'Beliefs & portfolios' }, { key: 'shocks', label: 'Shocks & resilience' }, { key: 'china', label: 'China' },
];
let noticeFor = () => null;
let query = '', terms = [], watch = C.parseWatch(prefs.watch);
const open = new Set(), noteOpen = new Set();

const hasTag = (p, t) => t === 'hf' ? p.householdFinance : t === 'mine' ? p.householdFinance || p.topics.length > 0 : p.topics.includes(t);
const tagLabel = t => t === 'hf' ? 'Household finance' : t === 'mine' ? 'My topics' : topics.find(x => x.key === t)?.label || t;
const pick = category => data['working-papers'].list.filter(p => p.category === category);
const isNew = p => C.isNew(seen, p, visit);
const isWatched = p => watch.length > 0 && C.watchedIn(p, watch).some(Boolean);

function inTab(tab) {
  if (tab === 'published') return data.papers.list;
  if (tab === 'nber') return pick('nber');
  if (tab === 'arxiv') return pick('arxiv');
  if (tab === 'saved') return Object.values(saved);
  const from = C.daysBefore(6);
  return [...data.papers.list, ...pick('nber'), ...pick('arxiv').filter(p => hasTag(p, 'mine') || isWatched(p))].filter(p => p.date >= from);
}

// Everything except the topic pills, so that their counts say what choosing them would show.
function filtered(tab) {
  let list = inTab(tab);
  if (tab !== 'thisweek' && tab !== 'saved') {
    const days = { '7d': 6, '30d': 29, '90d': 90, '1y': 366 }[prefs.date];
    const from = C.daysBefore(days);
    list = list.filter(p => p.date >= from);
  }
  if (tab === 'published' && prefs.journals.length) list = list.filter(p => prefs.journals.includes(p.journal));
  if (tab === 'arxiv' && prefs.cat !== 'all') list = list.filter(p => p.subCategory === prefs.cat);
  if (prefs.only.includes('fresh')) list = list.filter(isNew);
  if (prefs.only.includes('unread')) list = list.filter(p => !read[p.id]);
  if (prefs.only.includes('watched')) list = list.filter(isWatched);
  if (terms.length) list = list.filter(p => C.matches(p, terms));
  return list;
}

const RANK = { '4*': 0, '4': 1, '3': 2 };
const ORDER = {
  date: (a, b) => b.date.localeCompare(a.date) || (RANK[a.abs] ?? 9) - (RANK[b.abs] ?? 9) || a.journal.localeCompare(b.journal),
  journal: (a, b) => (RANK[a.abs] ?? 9) - (RANK[b.abs] ?? 9) || a.journal.localeCompare(b.journal) || b.date.localeCompare(a.date),
  saved: (a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''),
};
const inOrder = (list, tab) => [...list].sort(tab === 'saved' && prefs.sort === 'date' ? ORDER.saved : ORDER[prefs.sort] || ORDER.date);
const currentList = () => inOrder(filtered(prefs.tab).filter(p => prefs.tags.every(t => hasTag(p, t))), prefs.tab);

// ── Drawing ──────────────────────────────────────────────────────────────────

const plural = (n, one, many = one + 's') => `<b>${n.toLocaleString('en-GB')}</b> ${n === 1 ? one : many}`;
const pressed = (el, on) => el.setAttribute('aria-pressed', String(!!on));
const KIND = { retraction: 'Retraction', correction: 'Correction', concern: 'Expression of concern', comment: 'Comment', review: 'Book review' };
const NOTICE = { retraction: 'Retracted', correction: 'Corrected', concern: 'Expression of concern' };
const ARXIV = { 'econ.EM': 'Econometrics', 'econ.GN': 'General economics', 'econ.TH': 'Theory' };

let markRx = null, shown = [], drawn = 0;

function card(p) {
  const isSaved = !!saved[p.id], isRead = !!read[p.id], note = notes[p.id] || '', watching = watch.length ? C.watchedIn(p, watch) : [];
  const notice = noticeFor(p) || saved[p.id]?.notice;
  const badge = (cls, text, title) => `<span class="badge badge-${cls}"${title ? ` title="${C.esc(title)}"` : ''}>${text}</span>`;
  const badges = [
    badge(p.category, C.esc(p.journal), p.journalFull),
    p.abs && badge('abs', `ABS ${C.esc(p.abs)}`),
    p.category === 'arxiv' && p.subCategory && badge('arxiv', C.esc(ARXIV[p.subCategory] || p.subCategory)),
    KIND[p.kind] && badge(p.kind === 'comment' || p.kind === 'review' ? 'kind' : 'alert', KIND[p.kind]),
    notice && `<a class="badge badge-alert" href="${C.esc(notice.url)}" target="_blank" rel="noopener" title="${C.esc(notice.title)}">${NOTICE[notice.kind]} ↗</a>`,
    p.householdFinance && badge('hf', '🏠 HF', 'Household finance. ' + (p.why?.hf || '')),
    ...p.topics.map(t => badge(t, C.esc(tagLabel(t)), 'Found: ' + (p.why?.[t] || ''))),
    isNew(p) && badge('new', '🆕 New', 'Appeared since your last visit'),
  ].filter(Boolean).join('');

  const authors = p.names.map((n, i) => watching[i] ? `<span class="is-watched">${C.mark(C.personText(n), markRx)}</span>` : C.mark(C.personText(n), markRx)).join(', ');
  const line = [
    C.esc(C.issueLine(p)),
    p.firstOnline && `first online ${C.shortDate(p.firstOnline)}`,
    p.jel?.length && `JEL ${C.esc(p.jel.slice(0, 8).join(', '))}${p.jel.length > 8 ? '…' : ''}`,
    p.doi && `<a href="https://doi.org/${C.esc(p.doi)}" target="_blank" rel="noopener">${C.esc(p.doi)}</a>`,
  ].filter(Boolean).join(' · ');
  const act = (name, on, icon, label) => `<button class="act act-${name}" type="button" data-act="${name}"${on === null ? '' : ` aria-pressed="${on}"`} title="${label}" aria-label="${label}">${icon}</button>`;

  return `<article class="paper-card${p.householdFinance ? ' hf' : p.topics.length ? ' tagged' : ''}${watching.some(Boolean) ? ' watched' : ''}${isRead ? ' is-read' : ''}" data-id="${C.esc(p.id)}">
    <div class="card-meta">
      <div class="card-left">${badges}</div>
      <div class="card-right">
        ${act('save', isSaved, '🔖', isSaved ? 'Remove from Saved' : 'Save')}
        ${act('read', isRead, '✓', isRead ? 'Mark as unread' : 'Mark as read')}
        ${act('note', !!note, '📝', 'Note')}
        ${act('cite', null, 'Cite', 'Copy the BibTeX entry')}
        <time class="card-date" datetime="${p.date}">${C.shortDate(p.date)}</time>
      </div>
    </div>
    <h3 class="card-title"><a href="${C.esc(p.url)}" target="_blank" rel="noopener">${C.mark(p.title, markRx)}</a></h3>
    ${authors ? `<div class="card-authors">${authors}</div>` : ''}
    ${line ? `<div class="card-line">${line}</div>` : ''}
    ${notice && isSaved ? `<div class="saved-warning">${notice.kind === 'retraction' ? 'This paper has been retracted.' : notice.kind === 'concern' ? 'The journal has published an expression of concern about this paper.' : 'This paper has been corrected.'} <a href="${C.esc(notice.url)}" target="_blank" rel="noopener">Read the notice (${C.shortDate(notice.date)})</a></div>` : ''}
    ${p.abstract ? `<p class="card-abstract${open.has(p.id) ? ' open' : ''}">${C.mark(p.abstract, markRx)}</p>${p.abstract.length > 240 ? `<button class="more-btn" type="button" data-act="more">${open.has(p.id) ? 'Show less' : 'Show more'}</button>` : ''}` : ''}
    ${note || noteOpen.has(p.id) ? noteBox(note) : ''}
  </article>`;
}
const noteBox = text => `<div class="card-note"><textarea class="note-input" aria-label="Your note" placeholder="Your note">${C.esc(text)}</textarea></div>`;

// Cards are added as you scroll, so a year of papers opens as fast as a week.
function drawMore(count = 40) {
  const upto = Math.min(shown.length, drawn + count);
  if (drawn >= upto) return;
  let html = '', target = $('list').querySelector('.papers-list:last-of-type');
  for (; drawn < upto; drawn++) {
    const item = shown[drawn];
    if (item.heading) {
      if (html) target.insertAdjacentHTML('beforeend', html);
      html = '';
      $('list').insertAdjacentHTML('beforeend', `<h2 class="section-title">${item.heading} <span>${item.detail}</span></h2><div class="papers-list"></div>`);
      target = $('list').querySelector('.papers-list:last-of-type');
    } else html += card(item);
  }
  if (html) target.insertAdjacentHTML('beforeend', html);
}
new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { drawMore(); if (drawn < shown.length) requestAnimationFrame(nearEnd); } }, { rootMargin: '900px' }).observe($('sentinel'));
function nearEnd() { if ($('sentinel').getBoundingClientRect().top < innerHeight + 900 && drawn < shown.length) { drawMore(); requestAnimationFrame(nearEnd); } }

const PERIOD = { '7d': 'the last 7 days', '30d': 'the last 30 days', '90d': 'the last 90 days', '1y': 'the last year' };
const activeFilters = () => [
  prefs.tags.length && prefs.tab, prefs.tab === 'published' && prefs.journals.length, prefs.tab === 'arxiv' && prefs.cat !== 'all', prefs.only.length, terms.length,
].filter(Boolean).length;

function drawStats(list) {
  const tab = prefs.tab, bits = [];
  const fresh = list.filter(isNew).length;
  let what = plural(list.length, 'paper');
  if (prefs.tags.length) what += prefs.tags[0] === 'mine' ? ' on your topics' : ` tagged ${prefs.tags.map(t => C.esc(tagLabel(t))).join(' and ')}`;
  if (tab === 'published' && prefs.journals.length) what += ` in ${C.esc(prefs.journals.length > 3 ? `${prefs.journals.length} journals` : prefs.journals.join(', '))}`;
  bits.push(`<span>${what}${tab === 'saved' ? ' saved in this browser' : ` from ${tab === 'thisweek' ? PERIOD['7d'] : PERIOD[prefs.date]}`}</span>`);
  if (fresh && tab !== 'saved') bits.push(`<span>${plural(fresh, 'new', 'new')} ${visit.before ? 'since your last visit' : 'in the last 7 days'}</span>`);
  if (activeFilters()) bits.push('<button class="link-btn" type="button" data-do="clear">Clear filters</button>');
  if (tab === 'saved') bits.push('<button class="link-btn" type="button" data-do="backup">Back up</button>', '<button class="link-btn" type="button" data-do="restore">Restore</button>');
  const waiting = prefs.date === '1y' && !['saved', 'thisweek'].includes(tab) && !yearLoaded(tab);
  if (waiting) bits.push('<span><span class="spinner spinner-small"></span> Loading the whole year…</span>');
  else if (terms.length && list.length && prefs.date !== '1y' && !['saved', 'thisweek'].includes(tab)) bits.push('<button class="link-btn" type="button" data-do="year">Search the whole year</button>');
  if (terms.length && list.length) {
    const also = Object.keys(LIST).filter(t => t !== tab).map(t => [t, filtered(t).filter(p => prefs.tags.every(x => hasTag(p, x))).length]).filter(x => x[1]);
    if (also.length) bits.push(`<span>Also ${also.map(([t, n]) => `<button class="link-btn" type="button" data-go="${t}">${n} in ${LIST[t]}</button>`).join(', ')}</span>`);
  }
  $('stats').innerHTML = bits.join('');
}

const LIST = { published: 'Published', nber: 'NBER', arxiv: 'arXiv' };
const sourceOf = tab => tab === 'published' ? ['papers'] : tab === 'thisweek' ? ['papers', 'working-papers'] : tab === 'saved' ? [] : ['working-papers'];
const yearLoaded = tab => sourceOf(tab).every(s => data[s].info?.hasYear && data[s].days >= 365);

function drawPills() {
  const base = filtered(prefs.tab), n = t => base.filter(p => hasTag(p, t)).length;
  const pill = (attr, value, on, text, cls = '', title = '') => `<button class="pill ${cls}" type="button" data-${attr}="${C.esc(value)}" aria-pressed="${on}"${title ? ` title="${C.esc(title)}"` : ''}>${text}</button>`;
  $('tagRow').innerHTML = pill('tag', '', !prefs.tags.length, 'All papers') +
    pill('tag', 'mine', prefs.tags.includes('mine'), `★ My topics <span class="n">${n('mine')}</span>`, 't-mine', 'Household finance or any of the four topics') +
    pill('tag', 'hf', prefs.tags.includes('hf'), `🏠 Household finance <span class="n">${n('hf')}</span>`, 't-hf', 'Choose a second topic to see the papers that are about both') +
    topics.map(t => pill('tag', t.key, prefs.tags.includes(t.key), `${C.esc(t.label)} <span class="n">${n(t.key)}</span>`, 't-' + t.key, t.about)).join('');

  let html = '';
  if (prefs.tab === 'published') {
    html = pill('journal', '', !prefs.journals.length, 'All journals');
    for (const [cat, label] of [['economics', 'Economics'], ['finance', 'Finance']]) {
      const list = journals.filter(j => j.category === cat).sort((a, b) => (RANK[a.abs] ?? 9) - (RANK[b.abs] ?? 9) || a.journal.localeCompare(b.journal));
      if (list.length) html += `<button class="group-label" type="button" data-group="${cat}" title="Choose all ${label.toLowerCase()} journals">${label}</button>` +
        list.map(j => pill('journal', j.journal, prefs.journals.includes(j.journal), C.esc(j.journal), '', `${j.journalFull} · ABS ${j.abs}`)).join('');
    }
  } else if (prefs.tab === 'arxiv') {
    const cats = [...new Set(pick('arxiv').map(p => p.subCategory))].filter(c => ARXIV[c]).sort();
    html = pill('cat', 'all', prefs.cat === 'all', 'All fields') + cats.map(c => pill('cat', c, prefs.cat === c, ARXIV[c])).join('');
  }
  const row = $('sourceRow'), at = row.scrollLeft;
  row.innerHTML = html;
  row.hidden = !html;
  row.scrollLeft = at;
}

function drawTabs() {
  document.querySelectorAll('[data-tab]').forEach(b => {
    const on = b.dataset.tab === prefs.tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    const chip = b.querySelector('.tab-new');
    if (chip) { const n = inTab(b.dataset.tab).filter(isNew).length; chip.textContent = n ? `${n} new` : ''; }
  });
  const n = Object.keys(saved).length;
  $('savedCount').textContent = n || '';
}

function render({ keepScroll = false } = {}) {
  const tab = prefs.tab, y = scrollY;
  markRx = C.markRx([...prefs.keywords.split(/[,，]+/), ...terms.filter(t => !t.not && !t.field).map(t => t.text)]);
  drawTabs();
  drawPills();
  document.querySelectorAll('[data-date]').forEach(b => pressed(b, b.dataset.date === prefs.date));
  document.querySelectorAll('[data-sort]').forEach(b => pressed(b, b.dataset.sort === prefs.sort));
  document.querySelectorAll('[data-only]').forEach(b => pressed(b, prefs.only.includes(b.dataset.only)));
  $('dateGroup').hidden = tab === 'thisweek' || tab === 'saved';
  document.querySelector('[data-sort="date"]').textContent = tab === 'saved' ? 'Last saved first' : 'Newest first';
  $('filterCount').textContent = [tab === 'published' && prefs.journals.length, prefs.only.length].filter(Boolean).length ? '•' : '';
  drawBanner();

  const list = currentList();
  drawStats(list);
  shown = tab === 'thisweek' ? bySource(list) : list;
  if (!list.length && terms.length) shown = searchEverywhere();
  drawn = 0;
  $('list').innerHTML = !shown.length ? emptyMessage() : shown[0].heading ? '' : '<div class="papers-list"></div>';
  drawMore(keepScroll ? Math.max(40, Math.ceil(y / 90)) : 40);
  if (keepScroll) scrollTo(0, y);
  if (tab === 'saved') oldLinks();
}

// When a search finds nothing in the open list, look in all lists and the whole year before giving up.
function searchEverywhere() {
  const all = [...new Map([...Object.values(saved), ...Object.values(data).flatMap(d => d.list)].map(p => [p.id, p])).values()];
  const exact = all.filter(p => C.matches(p, terms));
  lookFurther();
  if (exact.length) return [{ heading: 'Not in this list, but on the site', detail: `${exact.length} from all lists and dates` }, ...exact.sort(ORDER[prefs.sort] || ORDER.date)];
  const close = everythingLoaded() ? C.closeTitles(all, terms) : [];
  return close.length ? [{ heading: 'No exact match', detail: 'similar titles from all lists and dates' }, ...close] : [];
}
const everythingLoaded = () => Object.values(data).every(d => d.failed || (d.info?.hasYear && d.days >= 365));

let looking = false;
async function lookFurther() {
  if (looking || Object.values(data).every(d => d.failed || d.days >= 365)) return;      // already asked for; follow() waits for it
  looking = true;
  await Promise.all(Object.keys(data).map(w => load(w, 365)));
  looking = false;
  render({ keepScroll: true });
  follow();
}

function bySource(list) {
  const groups = [
    ['Journals', list.filter(p => p.category === 'economics' || p.category === 'finance'), ''],
    ['NBER working papers', list.filter(p => p.category === 'nber'), ''],
    ['arXiv', list.filter(p => p.category === 'arxiv'), 'only papers on your topics or by authors you watch'],
  ];
  return groups.filter(g => g[1].length).flatMap(([heading, papers, more]) => [{ heading, detail: `${papers.length}${more ? ` · ${more}` : ''}` }, ...papers]);
}

function emptyMessage() {
  const needed = sourceOf(prefs.tab);
  if (needed.some(s => data[s].failed && !data[s].list.length)) return '<div class="empty-state"><p>The papers could not be loaded.</p><p><button class="link-btn" type="button" data-do="reload">Try again</button></p></div>';
  if (needed.some(s => !data[s].info || (!data[s].info.ready && !data[s].list.length))) return '<div class="spinner-wrap"><div class="spinner"></div><span>Collecting papers from the journals. After a restart this takes a few seconds.</span></div>';
  if (terms.length && !everythingLoaded()) return '<div class="spinner-wrap"><div class="spinner"></div><span>Nothing in this list matches. Looking in the other lists and the whole year…</span></div>';
  if (terms.length) return `<div class="empty-state"><p>No paper from the last year matches, in any list.</p><p>The site covers ${journals.length || 23} journals, NBER and arXiv. Papers from other journals or from earlier years are not here.</p><p><button class="link-btn" type="button" data-do="clear">Clear filters</button></p></div>`;
  if (prefs.tab === 'saved' && !Object.keys(saved).length) return '<div class="empty-state"><p>Nothing saved yet. Press 🔖 on a paper to keep it here, even after it has left the lists.</p></div>';
  return '<div class="empty-state"><p>No papers match.</p><p><button class="link-btn" type="button" data-do="clear">Clear filters</button></p></div>';
}

function drawBanner() {
  const needed = sourceOf(prefs.tab), messages = [];
  for (const s of needed) {
    if (data[s].failed && data[s].list.length) messages.push('The server is not answering, so this list may be out of date.');
    for (const e of data[s].info?.errors || []) {
      if (prefs.tab === 'nber' && e.source !== 'NBER') continue;
      if (prefs.tab === 'arxiv' && e.source !== 'arXiv') continue;
      messages.push(`${e.source} could not be updated (${e.message}). ${e.since ? `Showing papers fetched on ${clock(e.since)}.` : 'Nothing has been loaded from it yet.'}`);
    }
  }
  $('banner').hidden = !messages.length;
  $('banner').textContent = [...new Set(messages)].join(' ');
}

const clock = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function toast(text, action, run) {
  $('toast').innerHTML = `<span>${C.esc(text)}</span>${action ? `<button type="button">${C.esc(action)}</button>` : ''}`;
  $('toast').hidden = false;
  if (action) $('toast').querySelector('button').onclick = () => { $('toast').hidden = true; run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 8000 : 4500);
}

// ── Loading ──────────────────────────────────────────────────────────────────

async function load(which, days = data[which].days || 90) {
  const d = data[which];
  try {
    const res = await fetch(`/api/${which}?days=${days}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    if (info.days < d.days) return;                 // a slower answer for a shorter period
    Object.assign(d, { list: info.papers, days: info.days, failed: null, info: { ...info, papers: undefined } });
    if (which === 'papers') {
      noticeFor = C.noticeIndex(info.notices);
      $('lastUpdated').textContent = info.refreshing ? 'Checking for new papers…' : info.lastUpdated ? `Updated ${clock(info.lastUpdated)}` : '';
    }
    if (C.noteSeen(seen, info.papers, visit, firstVisit)) store.set(KEY.seen, seen);
    updateSaved(info.papers);
  } catch (e) {
    d.failed = e.message;
  }
}

// A saved paper keeps its own copy. When the journal adds a volume, a correction and so on, the copy follows.
function updateSaved(papers) {
  let changed = false;
  for (const p of papers) {
    const s = saved[p.id];
    if (!s) continue;
    const next = { ...p, savedAt: s.savedAt, notice: s.notice };
    if (JSON.stringify(next) !== JSON.stringify(s)) { saved[p.id] = next; changed = true; }
  }
  for (const s of Object.values(saved)) {
    const n = noticeFor(s);
    if (n && s.notice?.url !== n.url) { s.notice = { kind: n.kind, url: n.url, title: n.title, date: n.date }; changed = true; }
  }
  if (changed) store.set(KEY.saved, saved);
}

let loadedAt = 0, polling = false;
async function loadAll(days) {
  await Promise.all(Object.keys(data).map(async w => { await load(w, days); render({ keepScroll: true }); }));
  loadedAt = Date.now();
  follow();
}

// While the server is still collecting papers, look again every few seconds, and less often after a minute.
async function follow() {
  if (polling) return;
  polling = true;
  for (let i = 0; i < 100; i++) {
    const busy = Object.keys(data).filter(w => data[w].failed || !data[w].info?.ready || (data[w].info.errors.length && !data[w].list.length) || data[w].info.refreshing || (data[w].days >= 365 && !data[w].info.hasYear));
    if (!busy.length || (i > 4 && busy.every(w => data[w].failed))) break;
    await new Promise(r => setTimeout(r, i < 5 ? 1500 : i < 20 ? 3000 : 15000));
    const before = busy.map(w => data[w].list.length + data[w].list.filter(p => p.abstract).length).join();
    await Promise.all(busy.map(w => load(w)));
    if (before !== busy.map(w => data[w].list.length + data[w].list.filter(p => p.abstract).length).join() || i === 0 || !data.papers.list.length) render({ keepScroll: true });
    else drawStats(currentList());
  }
  polling = false;
  if (terms.length) render({ keepScroll: true });
  loadAbout();
}

async function loadAbout() {
  try {
    const res = await fetch('/api/journals');
    if (!res.ok) return;
    const j = await res.json();
    journals = j.journals; paperSources = j.workingPaperSources; topics = j.topics || topics;
    prefs.journals = prefs.journals.filter(x => journals.some(y => y.journal === x));   // a journal may have been dropped or renamed
    drawPills();
    drawAbout();
  } catch { /* the pills stay as they are */ }
}

function drawAbout() {
  const row = s => `<tr><td>${C.esc(s.journalFull)}</td><td>${s.abs ? C.esc(s.abs) : ''}</td><td>${C.esc(s.schedule)}</td><td class="num">${s.newest ? C.shortDate(s.newest) : ''}</td><td class="num">${s.count.toLocaleString('en-GB')}</td></tr>`;
  $('about').innerHTML = `<h2>About the data</h2>
    <h3>Dates</h3><p>The date on a paper is the day it first went online. Journals print issue dates up to a few months ahead, so the issue is shown separately. Some journals finish a paper more than a year after it went online (mostly ReStat, JMCB, JLE and RFS). It then appears a second time, on the day its issue or final version comes out.</p>
    <h3>Tags</h3><p>Rules read the title, the abstract and the authors’ JEL codes. Point at a tag to see what it is based on. In a check against about 2,000 papers from 2025, about 9 in 10 household finance tags were right and about 1 in 6 household finance papers was missed. Elsevier and Chicago journals (JFE, JME, JDE, JCF, JFI, JPE, JLE) do not share abstracts, so for them only the title counts. Choosing two topics shows the papers that are about both.</p>
    <h3>New</h3><p>A paper is new until your next visit. A visit ends when the page has been closed for six hours.</p>
    <h3>Search</h3><p>Quotes keep a phrase together: <code>"bargaining power"</code>. You can also type <code>author:ke</code>, <code>jel:D14</code>, <code>journal:jfe</code>, or <code>-tax</code> to leave a word out. When the open list has no match, the page looks in all lists over the last year.</p>
    <h3>Saved papers, notes and read marks</h3><p>They stay in this browser. To move them to another computer, use Back up on the Saved tab there and Restore here.</p>
    <h3>Sources</h3><p>Crossref for the journals, NBER’s public data files, and arXiv (econometrics, general economics and theory). arXiv papers older than 30 days are kept only when they are on one of your topics.</p>
    <div class="table-wrap"><table><thead><tr><th>Source</th><th>ABS</th><th>When papers appear</th><th class="num">Newest paper</th><th class="num">Papers, last year</th></tr></thead><tbody>${[...journals, ...paperSources].map(row).join('')}</tbody></table></div>`;
}

async function refresh() {
  const btn = $('btnRefresh');
  btn.disabled = true;
  btn.classList.add('spinning');
  // Only the last 90 days are compared, because the rest of the year may arrive in the meantime.
  const recent = () => Object.values(data).flatMap(d => d.list).filter(p => p.date >= C.daysBefore(90)).map(p => p.id);
  const before = new Set(recent());
  try {
    const res = await fetch('/api/refresh', { method: 'POST' });
    if (res.status === 429) {
      const minutes = Math.ceil((await res.json()).retryAfterMs / 60000);
      toast(`Already checked a few minutes ago. You can check again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    $('lastUpdated').textContent = 'Checking for new papers…';
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 2500));
      await Promise.all(Object.keys(data).map(w => load(w)));
      if (Object.values(data).every(d => d.failed || !d.info.refreshing)) break;
    }
    render({ keepScroll: true });
    const added = recent().filter(id => !before.has(id)).length;
    toast(Object.values(data).some(d => d.failed) ? 'The server did not answer. Please try again in a minute.'
      : !before.size ? 'The list is up to date' : added ? `${added} new paper${added === 1 ? '' : 's'}` : 'No new papers');
  } catch {
    toast('The server did not answer. Please try again in a minute.');
  } finally {
    btn.disabled = false;
    btn.classList.remove('spinning');
  }
}

// ── Bookmarks from the first version of the site ─────────────────────────────

// It stored only links. Turn them into full records once the whole year is loaded; keep the rest as plain links.
async function moveOldRecords() {
  const old = { saved: store.get('ejt_bookmarks', []), read: store.get('ejt_read', []), notes: store.get('ejt_notes', {}) };
  if (store.get(KEY.oldLinks, null) !== null) return;
  if (!old.saved.length && !old.read.length && !Object.keys(old.notes).length) { store.set(KEY.oldLinks, []); return; }
  await Promise.all(Object.keys(data).map(w => load(w, 365)));
  for (let i = 0; i < 30 && Object.values(data).some(d => !d.failed && !d.info.hasYear); i++) {
    await new Promise(r => setTimeout(r, 3000));
    await Promise.all(Object.keys(data).map(w => load(w, 365)));
  }
  if (Object.values(data).some(d => d.failed || !d.info.hasYear)) return;        // try again on the next visit
  const all = [...data.papers.list, ...data['working-papers'].list];
  const byId = new Map(all.map(p => [p.id, p])), byPii = new Map(all.filter(p => p.pii).map(p => ['pii:' + p.pii, p]));
  const find = url => { const id = C.idFromUrl(url); return byId.get(id) || byPii.get(id) || null; };
  const left = [];
  for (const url of old.saved) { const p = find(url); if (p) saved[p.id] ||= { ...p, savedAt: C.isoDay(Date.now()) }; else left.push({ url, note: old.notes[url] || '' }); }
  for (const url of old.read) { const id = find(url)?.id || C.idFromUrl(url); if (id) read[id] = 1; }
  for (const [url, text] of Object.entries(old.notes)) {
    const p = find(url);
    if (p) notes[p.id] ||= text;
    else if (!left.some(l => l.url === url)) left.push({ url, note: text });
  }
  store.set(KEY.saved, saved); store.set(KEY.read, read); store.set(KEY.notes, notes); store.set(KEY.oldLinks, left);
  render({ keepScroll: true });
}

function oldLinks() {
  const left = store.get(KEY.oldLinks, []);
  if (!left.length) return;
  $('list').insertAdjacentHTML('beforeend', `<h2 class="section-title">Older links <span>saved before the site kept full records</span></h2><div class="papers-list">${left.map((l, i) =>
    `<article class="paper-card"><h3 class="card-title"><a href="${/^https?:/.test(l.url) ? C.esc(l.url) : '#'}" target="_blank" rel="noopener">${C.esc(l.url)}</a></h3>${l.note ? `<p class="card-line">${C.esc(l.note)}</p>` : ''}<button class="more-btn" type="button" data-old="${i}">Remove</button></article>`).join('')}</div>`);
}

// ── Backup ───────────────────────────────────────────────────────────────────

function download(text, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function backup() {
  download(JSON.stringify({ app: 'abs-journal-tracker', version: 2, date: new Date().toISOString(), saved, notes, read, oldLinks: store.get(KEY.oldLinks, []), keywords: prefs.keywords, watch: prefs.watch }), `journal-tracker-backup-${C.isoDay(Date.now())}.json`, 'application/json');
}

async function restore(file) {
  let b;
  try { b = JSON.parse(await file.text()); } catch { /* handled below */ }
  if (!b || b.app !== 'abs-journal-tracker' || typeof b.saved !== 'object') { toast('That file is not a backup from this site.'); return; }
  const before = Object.keys(saved).length;
  for (const [id, p] of Object.entries(b.saved)) if (p && p.title && Array.isArray(p.names) && Array.isArray(p.topics) && /^https?:/.test(p.url)) saved[id] ||= p;
  for (const [id, text] of Object.entries(b.notes || {})) {
    if (!notes[id]) notes[id] = String(text);
    else if (notes[id] !== text && !notes[id].includes(text)) notes[id] += `\n\n${text}`;      // keep both
  }
  for (const id of Object.keys(b.read || {})) read[id] = 1;
  const left = store.get(KEY.oldLinks, []) || [];
  store.set(KEY.oldLinks, [...left, ...(b.oldLinks || []).filter(l => l?.url && !left.some(x => x.url === l.url))]);
  const join = (a, c) => [...new Set([...String(a || '').split(/[,，]+/), ...String(c || '').split(/[,，]+/)].map(s => s.trim()).filter(Boolean))].join(', ');
  prefs.keywords = join(prefs.keywords, b.keywords);
  prefs.watch = join(prefs.watch, b.watch);
  $('keywords').value = prefs.keywords;
  $('watch').value = prefs.watch;
  watch = C.parseWatch(prefs.watch);
  store.set(KEY.saved, saved); store.set(KEY.notes, notes); store.set(KEY.read, read); savePrefs();
  render();
  const added = Object.keys(saved).length - before;
  toast(`Restored. ${added} saved paper${added === 1 ? '' : 's'} added.`);
}

// ── Clicks and typing ────────────────────────────────────────────────────────

const later = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const find = id => saved[id] || data.papers.list.find(p => p.id === id) || data['working-papers'].list.find(p => p.id === id);

function change(fn) { fn(); savePrefs(); render(); if (scrollY > $('filters').offsetTop) scrollTo(0, $('filters').offsetTop); }
const toggle = (list, x) => list.includes(x) ? list.filter(y => y !== x) : [...list, x];

$('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) change(() => { prefs.tab = b.dataset.tab; if (prefs.date === '1y') wantYear(); }); });

$('filters').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if ('tag' in d) change(() => { prefs.tags = !d.tag ? [] : d.tag === 'mine' ? toggle(prefs.tags.filter(t => t === 'mine'), 'mine') : toggle(prefs.tags.filter(t => t !== 'mine'), d.tag); });
  else if ('journal' in d) change(() => { prefs.journals = d.journal ? toggle(prefs.journals, d.journal) : []; });
  else if (d.group) change(() => { const g = journals.filter(j => j.category === d.group).map(j => j.journal); prefs.journals = prefs.journals.length === g.length && g.every(j => prefs.journals.includes(j)) ? [] : g; });
  else if (d.cat) change(() => { prefs.cat = d.cat; });
  else if (d.date) change(() => { prefs.date = d.date; if (d.date === '1y') wantYear(); });
  else if (d.sort) change(() => { prefs.sort = d.sort; });
  else if (d.only) {
    if (d.only === 'watched' && !watch.length && !prefs.only.includes('watched')) { toast('Type the names of the authors to watch first.'); $('watch').focus(); return; }
    change(() => { prefs.only = toggle(prefs.only, d.only); });
  }
  else if (b.id === 'btnFilters') { const on = $('moreFilters').classList.toggle('open'); b.setAttribute('aria-expanded', on); }
  else if (b.id === 'btnCsv') exportList('csv');
  else if (b.id === 'btnBib') exportList('bib');
});

async function wantYear() {
  const need = sourceOf(prefs.tab).filter(s => data[s].days < 365 || !data[s].info?.hasYear);
  if (!need.length) return;
  await Promise.all(need.map(s => load(s, 365)));
  render({ keepScroll: true });
  follow();
}

function exportList(kind) {
  const list = currentList();
  if (!list.length) { toast('There are no papers in this list.'); return; }
  const name = `papers-${prefs.tab}-${C.isoDay(Date.now())}`;
  if (kind === 'csv') download(C.toCsv(list, { notes, saved, read, topicLabels: Object.fromEntries(topics.map(t => [t.key, t.label])) }), name + '.csv', 'text/csv;charset=utf-8');
  else download(C.toBibtex(list, notes), name + '.bib', 'application/x-bibtex;charset=utf-8');
  toast(`${list.length} paper${list.length === 1 ? '' : 's'} downloaded`);
}

$('search').addEventListener('input', later(e => { query = e.target.value; terms = C.parseQuery(query); render(); }, 180));
$('keywords').addEventListener('input', later(e => { prefs.keywords = e.target.value; savePrefs(); render({ keepScroll: true }); }, 250));
$('watch').addEventListener('input', later(e => { prefs.watch = e.target.value; watch = C.parseWatch(prefs.watch); savePrefs(); render({ keepScroll: true }); }, 250));

function clearFilters() {
  query = ''; terms = []; $('search').value = '';
  change(() => { Object.assign(prefs, { tags: [], journals: [], cat: 'all', only: [] }); });
}

document.querySelector('.main').addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { change(() => { prefs.tab = go.dataset.go; }); if (prefs.date === '1y') wantYear(); return; }
  const b = e.target.closest('[data-do]');
  if (!b) return;
  ({
    clear: clearFilters,
    year: () => change(() => { prefs.date = '1y'; wantYear(); }),
    reload: () => { loadAll(); render(); },
    backup, restore: () => $('restoreFile').click(),
  })[b.dataset.do]();
});
$('restoreFile').addEventListener('change', e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; });

$('list').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.old) { const left = store.get(KEY.oldLinks, []); left.splice(Number(b.dataset.old), 1); store.set(KEY.oldLinks, left); render({ keepScroll: true }); return; }
  const el = b.closest('.paper-card'), id = el?.dataset.id, act = b.dataset.act, p = id && find(id);
  if (!p) return;
  const redraw = () => { const box = document.createElement('div'); box.innerHTML = card(find(id) || p); el.replaceWith(box.firstElementChild); };
  if (act === 'save') {
    if (saved[id]) {
      const gone = saved[id];
      delete saved[id];
      toast('Removed from Saved', 'Undo', () => { saved[id] = gone; store.set(KEY.saved, saved); render({ keepScroll: true }); });
    } else {
      const n = noticeFor(p);
      saved[id] = { ...p, savedAt: new Date().toISOString(), ...(n && { notice: { kind: n.kind, url: n.url, title: n.title, date: n.date } }) };
    }
    store.set(KEY.saved, saved);
    if (prefs.tab === 'saved') render({ keepScroll: true }); else { redraw(); drawTabs(); }
  } else if (act === 'read') {
    if (read[id]) delete read[id]; else read[id] = 1;
    store.set(KEY.read, read);
    redraw();
  } else if (act === 'note') {
    const box = el.querySelector('.card-note');
    if (box && !notes[id]) { noteOpen.delete(id); box.remove(); }
    else { if (!box) { noteOpen.add(id); el.insertAdjacentHTML('beforeend', noteBox(notes[id] || '')); } el.querySelector('.note-input').focus(); }
  } else if (act === 'cite') {
    const text = C.toBibtex([p], notes);
    try { await navigator.clipboard.writeText(text); toast('BibTeX entry copied'); }
    catch { download(text, C.bibKey(p) + '.bib', 'application/x-bibtex;charset=utf-8'); }
  } else if (act === 'more') {
    const on = el.querySelector('.card-abstract').classList.toggle('open');
    if (on) open.add(id); else open.delete(id);
    b.textContent = on ? 'Show less' : 'Show more';
  }
});

const keepNotes = later(() => store.set(KEY.notes, notes), 300);
$('list').addEventListener('input', e => {
  if (!e.target.classList.contains('note-input')) return;
  const el = e.target.closest('.paper-card'), id = el.dataset.id;
  if (e.target.value.trim()) notes[id] = e.target.value; else delete notes[id];
  noteOpen.add(id);
  pressed(el.querySelector('.act-note'), !!notes[id]);
  // A note on a paper you have not saved would disappear with the paper, so save it too.
  if (notes[id] && !saved[id]) {
    saved[id] = { ...find(id), savedAt: new Date().toISOString() };
    store.set(KEY.saved, saved);
    pressed(el.querySelector('.act-save'), true);
    drawTabs();
    toast('Saved together with your note');
  }
  keepNotes();
});
addEventListener('pagehide', () => { store.set(KEY.notes, notes); store.set(KEY.visit, { ...visit, active: Date.now() }); });

$('btnRefresh').addEventListener('click', refresh);
$('btnAbout').addEventListener('click', () => {
  const show = $('about').hidden;
  $('about').hidden = !show;
  $('btnAbout').setAttribute('aria-expanded', show);
  if (show) $('about').scrollIntoView({ block: 'nearest' });
});

// Another tab of this site may have saved, read or noted something.
addEventListener('storage', e => {
  const target = { [KEY.saved]: saved, [KEY.read]: read, [KEY.notes]: notes }[e.key];
  if (!target) return;
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, store.get(e.key, {}));
  if (!document.activeElement?.classList.contains('note-input')) render({ keepScroll: true });
});

// A page left open looks for new papers when you come back to it, at most once an hour.
async function checkAgain() {
  if (document.hidden || Date.now() - loadedAt < HOUR) return;
  visit.active = Date.now();
  store.set(KEY.visit, visit);
  await loadAll();
}
document.addEventListener('visibilitychange', checkAgain);
setInterval(checkAgain, 5 * 60000);

// ── Start ────────────────────────────────────────────────────────────────────

if (!document.querySelector(`[data-tab="${prefs.tab}"]`)) prefs.tab = 'published';
$('keywords').value = prefs.keywords;
$('watch').value = prefs.watch;
render();
loadAbout();
loadAll(90).then(() => { if (prefs.date === '1y') wantYear(); moveOldRecords(); });
