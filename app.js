// Draws the story. All text goes in through textContent, so a file can never inject markup.
import { parseInput, buildStory, StoryError } from './story.js';
import { money, percent, longDate, count, plural, LAKH, CRORE } from './format.js';
import { samples } from './samples.js';

const main = document.querySelector('#main');
const MAX_FILE = 5 * 1024 * 1024;
const MANY_YEARS = 14, YEARS_FIRST = 10, ROWS_FIRST = 50;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [event, fn] of Object.entries(v)) node.addEventListener(event, fn);
    else if (k === 'style') node.style.cssText = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    // Keep "2016-17" on one line.
    .map((c) => (typeof c === 'string' ? c.replace(/\b(\d{4})-(\d{2})\b/g, '$1-\u2060$2') : c)));
  return node;
}
const noteLink = (n) => el('a', { class: 'ref', href: `#note-${n}`, 'aria-label': `Note ${n}` }, String(n));

/* ---------- sections ---------- */

function opening(s) {
  const changing = s.notes.filter((n) => n.changes).length;
  return el('section', { class: 'opening' },
    el('div', {},
      el('p', { class: 'company' }, s.company),
      el('h1', { class: s.headline.length > 110 && 'long' }, s.headline),
      el('p', { class: 'summary' }, s.summary),
      el('p', { class: 'found' }, ...(s.notes.length
        ? [`We found ${plural(s.notes.length, 'problem')} in the filings${changing ? `, and ${count(changing)} ${changing === 1 ? 'changes' : 'change'} the story` : ''}. `, el('a', { href: '#notes' }, 'See how we handled them')]
        : ['We found no problems in the filings.']))),
    s.facts.length ? el('dl', { class: 'facts' }, s.facts.map((f) => el('div', {}, el('dt', {}, f.label), el('dd', {}, f.value, f.note ? ' ' : null, f.note ? noteLink(f.note) : null)))) : null);
}

function chart(s) {
  const years = s.years.filter((y) => y.missing || y.revenue !== undefined);
  const known = years.filter((y) => !y.missing);
  if (!known.length) return null;
  const top = Math.max(...known.map((y) => y.revenue), 1);
  const high = Math.max(...known.map((y) => y.profit), 0), low = Math.min(...known.map((y) => y.profit), 0);
  const [unit, name] = top >= 100 * CRORE ? [CRORE, '₹ crore'] : top >= LAKH ? [LAKH, '₹ lakh'] : [1, '₹'];
  const short = (n) => { const v = n / unit, a = Math.abs(v); return v.toLocaleString('en-IN', { maximumFractionDigits: a < 100 && a % 1 ? 1 : 0 }).replace('-', '−'); };
  const REV = 170, PRO = 92, PAD = 20; // drawing heights in px
  const range = high - low || 1, zero = PAD + (high / range) * PRO;

  const readout = el('div', { class: 'readout', 'aria-live': 'polite' });
  const cols = years.map((y) => {
    const label = [el('b', {}, y.label.slice(0, 2)), y.label.slice(2)];
    const mark = el('span', { class: 'mark' }, y.notes.length ? (y.notes.length > 2 ? `${y.notes.length} notes` : [y.notes.length === 1 && el('b', {}, 'Note '), y.notes.join(', ')]) : '');
    const props = { type: 'button', on: { click: () => select(y) } };
    if (y.missing) {
      return el('button', { ...props, class: 'col', 'aria-label': `${y.label}, no accounts on file` },
        el('span', { class: 'rev' }, el('span', { class: 'none' }, el('span', {}, 'Not on file'))),
        el('span', { class: 'pro' }, el('i', { style: `top:${zero}px` })), el('span', { class: 'yr' }, label), mark);
    }
    const h = (Math.abs(y.profit) / range) * PRO, neg = y.profit < 0;
    return el('button', { ...props, class: `col${y.corrected ? ' fixed' : ''}`, 'aria-label': `${y.label}, revenue ${money(y.revenue)}, ${neg ? 'loss' : 'profit'} ${money(Math.abs(y.profit))}` },
      el('span', { class: 'rev' }, el('span', { class: 'val' }, short(y.revenue)), el('span', { class: 'bar', style: `height:${Math.max((y.revenue / top) * REV, 2)}px` })),
      el('span', { class: 'pro' }, el('i', { style: `top:${zero}px` }),
        el('span', { class: `bar${neg ? ' neg' : ''}`, style: `height:${Math.max(h, 2)}px;top:${neg ? zero : zero - Math.max(h, 2)}px` }),
        el('span', { class: 'val', style: `top:${neg ? zero + h + 1 : zero - h - 20}px` }, short(y.profit))),
      el('span', { class: 'yr' }, label), mark);
  });
  function select(y) {
    cols.forEach((c, i) => c.setAttribute('aria-pressed', String(years[i] === y)));
    readout.replaceChildren(el('h2', {}, `${y.label}: ${y.title}`),
      el('p', {}, y.text, ...(y.notes.length ? [y.notes.length === 1 ? ' See note ' : ' See notes ', ...y.notes.flatMap((n) => [noteLink(n), ' '])] : [])));
  }
  select(known.at(-1));
  const many = years.length > MANY_YEARS;
  const scroller = el('div', { class: 'plot-scroll', ...(many ? { tabindex: '0', role: 'group', 'aria-label': 'Chart, scrolls sideways' } : {}) }, el('div', { class: `plot${many ? ' many' : ''}` }, cols));
  if (many) requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
  return el('section', { class: 'chart', 'aria-label': 'Revenue and profit by year' }, readout,
    el('div', { class: 'titles' }, el('span', { class: 'plot-title' }, `Revenue, in ${name}`), el('span', { class: 'plot-title b' }, `Profit or loss, in ${name}`)),
    scroller,
    el('p', { class: 'legend' }, el('span', { style: '--c:var(--brand)' }, 'Revenue'), high > 0 && el('span', { style: '--c:var(--profit)' }, 'Profit'), low < 0 && el('span', { style: '--c:var(--loss)' }, 'Loss'),
      known.some((y) => y.corrected) && el('span', { class: 'hatch' }, 'Unit corrected by us'), known.length < years.length && el('span', { class: 'gap' }, 'Not on file'),
      el('b', { style: 'font-weight:400;color:var(--quiet)' }, 'Select a year to read about it.')));
}

function yearItem(y) {
  const has = y.revenue !== undefined;
  return el('li', { class: `year${y.missing ? ' gap' : ''}` },
    el('div', { class: 'when' }, y.label),
    el('div', {}, el('h3', {}, y.title), y.text && !has ? el('p', {}, y.text) : null,
      y.events.length ? el('ul', {}, y.events.map((e) => el('li', {}, e.text, e.date ? ' ' : null, e.date ? el('time', { datetime: e.date }, `Filed ${longDate(e.date)}`) : null))) : null,
      y.notes.length ? el('p', { class: 'seen' }, y.notes.length === 1 ? 'See note' : 'See notes', y.notes.map(noteLink)) : null),
    has ? el('dl', { class: 'figures' },
      el('div', {}, el('dt', {}, 'Revenue'), el('dd', {}, money(y.revenue))),
      el('div', {}, el('dt', {}, y.profit < 0 ? 'Loss' : 'Profit'), el('dd', { class: y.profit < 0 && 'neg' }, money(y.profit))),
      y.margin !== null ? el('div', {}, el('dt', {}, 'Margin'), el('dd', { class: y.profit < 0 && 'neg' }, percent(y.margin))) : null) : null);
}

function yearByYear(s) {
  const long = s.years.length > MANY_YEARS;
  const ol = el('ol', { class: 'years' }, (long ? s.years.slice(-YEARS_FIRST) : s.years).map(yearItem));
  const button = long && el('button', { class: 'more', type: 'button', on: { click: () => { ol.replaceChildren(...s.years.map(yearItem)); button.remove(); } } }, `Show all ${count(s.years.length)} years`);
  return el('section', { class: 'block', id: 'years' }, el('h2', {}, 'Year by year'),
    el('p', { class: 'intro' }, `A financial year runs from April to March. ${long ? `These are the latest ${YEARS_FIRST}.` : 'The oldest comes first.'}`), button, ol);
}

const STATUS_CLASS = { 'Still open': 'open', 'Needs checking': 'open', Corrected: 'fixed-by-us' };
function noteItem(n) {
  return el('li', { class: 'note', id: `note-${n.number}` }, el('div', {}, el('span', { class: 'ref' }, String(n.number))),
    el('div', {}, el('header', {}, el('h3', {}, n.title), el('span', { class: `status ${STATUS_CLASS[n.status] ?? ''}` }, n.status)),
      el('dl', {}, el('div', {}, el('dt', {}, 'What the filings say'), el('dd', {}, n.filed)), el('div', {}, el('dt', {}, 'What we did'), el('dd', {}, n.did)),
        n.ask ? el('div', {}, el('dt', {}, 'What to ask the company for'), el('dd', {}, n.ask)) : null)));
}
function notesSection(s) {
  const groups = [['These change the story', s.notes.filter((n) => n.changes)], ['These do not change the figures', s.notes.filter((n) => !n.changes)]].filter(([, l]) => l.length);
  return el('section', { class: 'block', id: 'notes' }, el('h2', {}, 'Notes on the filings'),
    el('p', { class: 'intro' }, s.notes.length ? 'Every problem we found, what we did about it, and what is still worth checking.' : 'We checked units, dates, repeats and missing years, and found nothing wrong.'),
    groups.map(([title, l]) => [el('p', { class: 'group' }, title), el('ol', { class: 'notes' }, l.map(noteItem))]));
}

function filingsSection(s) {
  const row = (f) => el('tr', {}, el('td', {}, f.id), el('td', {}, f.date ? longDate(f.date) : 'No readable date', f.badDate ? ' (cannot be right)' : ''), el('td', {}, `${f.form}${f.fy ? `, ${f.fy}` : ''}`), el('td', {}, f.details), el('td', {}, f.notes.map(noteLink)));
  const body = el('tbody', {}, s.filings.slice(0, ROWS_FIRST).map(row));
  const button = s.filings.length > ROWS_FIRST && el('button', { class: 'more', type: 'button', on: { click: () => { body.append(...s.filings.slice(ROWS_FIRST).map(row)); button.remove(); } } }, `Show all ${count(s.filings.length)} filings`);
  return el('section', { class: 'block', id: 'filings' }, el('h2', {}, 'The filings behind this story'),
    el('p', { class: 'intro' }, `The figures here are exactly as filed, before any correction.${s.totalRows > s.filings.length ? ` The file has ${count(s.totalRows)} rows. ${plural(s.totalRows - s.filings.length, 'row')} ${s.totalRows - s.filings.length === 1 ? 'is' : 'are'} left out as repeated or unreadable.` : ''}`),
    el('details', {}, el('summary', {}, `Show the list (${plural(s.filings.length, 'filing')})`),
      el('table', {}, el('thead', {}, el('tr', {}, ['Number', 'Date filed', 'Form', 'What it says', 'Notes'].map((h) => el('th', { scope: 'col' }, h)))), body), button));
}

/* ---------- states ---------- */

const nav = document.querySelector('#nav'), viewing = document.querySelector('#viewing');
function show(text, own) {
  viewing.hidden = own || !text;
  try {
    const s = buildStory(parseInput(text));
    main.replaceChildren(...[opening(s), chart(s), yearByYear(s), notesSection(s), filingsSection(s)].filter(Boolean));
    document.title = `${s.short}: a company’s story`;
    nav.hidden = false;
    viewing.replaceChildren('This is not the original company. ', el('a', { href: './' }, 'Back to Tarangini Packaging'));
  } catch (error) {
    if (!(error instanceof StoryError)) console.error(error);
    const known = error instanceof StoryError;
    message(known ? error.message : 'This file could not be turned into a story', known ? error.detail : 'Something in it is not what we expect. Check that it matches the format of our example.');
  }
}
function message(title, detail, action = el('a', { class: 'button', href: './' }, 'Back to Tarangini Packaging')) {
  viewing.hidden = true; nav.hidden = true;
  document.title = title;
  main.replaceChildren(el('section', { class: 'message', role: 'alert' }, el('h1', {}, title), el('p', {}, detail), action));
}

async function readFile(file) {
  if (!file) return;
  if (file.size > MAX_FILE) message('This file is too big', 'Choose a file smaller than 5 MB. A company’s filings are usually far smaller.');
  else show(await file.text(), false);
  scrollTo({ top: 0 });
  main.focus({ preventScroll: true });
}
const input = document.querySelector('#file'), drop = document.querySelector('#drop');
input.addEventListener('change', () => { readFile(input.files[0]); input.value = ''; });
for (const type of ['dragover', 'dragleave', 'drop']) drop.addEventListener(type, (e) => {
  e.preventDefault();
  drop.classList.toggle('over', type === 'dragover');
  if (type === 'drop') readFile(e.dataTransfer.files[0]);
});
const sample = new URLSearchParams(location.search).get('sample');
if (Object.hasOwn(samples, sample ?? '')) show(samples[sample](), false);
else {
  try {
    const response = await fetch('data/filings.json');
    if (!response.ok) throw new Error(String(response.status));
    show(await response.text(), true);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    console.error(error);
    message('The filings did not load', 'Check your internet connection, then try again.', el('a', { class: 'button', href: location.pathname }, 'Try again'));
  }
}
