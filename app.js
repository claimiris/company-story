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
  const changed = known.filter((y) => y.raw.differs);
  // Both views share one scale, so switching between them is a fair comparison.
  const all = [...known, ...known.map((y) => y.raw)];
  const top = Math.max(...all.map((y) => y.revenue), 1);
  const high = Math.max(...all.map((y) => y.profit), 0), low = Math.min(...all.map((y) => y.profit), 0);
  const [unit, name] = top >= 100 * CRORE ? [CRORE, '₹ crore'] : top >= LAKH ? [LAKH, '₹ lakh'] : [1, '₹'];
  const short = (n) => { const v = n / unit, a = Math.abs(v); return v.toLocaleString('en-IN', { maximumFractionDigits: a < 100 && a % 1 ? 1 : 0 }).replace('-', '−'); };
  const REV = 170, PRO = 92, PAD = 20; // drawing heights in px
  const range = high - low || 1, zero = PAD + (high / range) * PRO;
  let rawView = false, selected = known.at(-1);

  const readout = el('div', { class: 'readout', 'aria-live': 'polite' });
  const cols = years.map((y) => {
    const label = el('span', { class: 'yr' }, el('b', {}, y.label.slice(0, 2)), y.label.slice(2));
    const mark = el('span', { class: 'mark' });
    const line = el('i', { style: `top:${zero}px` });
    const on = { click: () => { selected = y; draw(); } };
    if (y.missing) {
      const node = el('button', { type: 'button', on, class: 'col', 'aria-label': `${y.label}, no accounts on file` },
        el('span', { class: 'rev' }, el('span', { class: 'none' }, el('span', {}, 'Not on file'))), el('span', { class: 'pro' }, line), label, mark);
      return { y, node, mark };
    }
    const revenue = el('span', { class: 'bar' }), revenueText = el('span', { class: 'val' });
    const profit = el('span', { class: 'bar' }), profitText = el('span', { class: 'val' });
    const node = el('button', { type: 'button', on, class: 'col' }, el('span', { class: 'rev' }, revenueText, revenue), el('span', { class: 'pro' }, line, profit, profitText), label, mark);
    return { y, node, mark, revenue, revenueText, profit, profitText };
  });

  const legend = el('p', { class: 'legend' }, el('span', { style: '--c:var(--brand)' }, 'Revenue'), high > 0 && el('span', { style: '--c:var(--profit)' }, 'Profit'), low < 0 && el('span', { style: '--c:var(--loss)' }, 'Loss'),
    known.some((y) => y.corrected) && el('span', { class: 'hatch' }, 'Unit corrected by us'), el('span', { class: 'outline' }, 'Wrong if you add up the rows'), known.length < years.length && el('span', { class: 'gap' }, 'Not on file'),
    el('b', { style: 'font-weight:400;color:var(--quiet)' }, 'Select a year to read about it.'));

  function draw() {
    legend.classList.toggle('raw', rawView);
    for (const c of cols) {
      const { y } = c;
      const wrong = rawView && !y.missing && y.raw.differs;
      c.node.setAttribute('aria-pressed', String(y === selected));
      c.node.classList.toggle('wrong', wrong);
      c.mark.replaceChildren(...(wrong ? ['Wrong'] : !y.notes.length ? [] : y.notes.length > 2 ? [`${y.notes.length} notes`] : [y.notes.length === 1 ? el('b', {}, 'Note ') : '', y.notes.join(', ')]));
      if (y.missing) continue;
      const v = rawView ? y.raw : y, neg = v.profit < 0;
      const h = Math.max((Math.abs(v.profit) / range) * PRO, wrong ? 4 : 2); // an outlined bar needs 4px for its borders
      c.node.classList.toggle('fixed', !rawView && y.corrected);
      c.node.setAttribute('aria-label', `${y.label}, revenue ${money(v.revenue)}, ${neg ? 'loss' : 'profit'} ${money(Math.abs(v.profit))}${wrong ? ', wrong in the raw filings' : ''}`);
      c.revenue.style.height = `${Math.max((v.revenue / top) * REV, 2)}px`;
      c.revenueText.textContent = short(v.revenue);
      c.profit.classList.toggle('neg', neg);
      c.profit.style.height = `${h}px`;
      c.profit.style.top = `${neg ? zero : zero - h}px`;
      c.profitText.style.top = `${neg ? zero + h + 1 : zero - h - 20}px`;
      c.profitText.textContent = short(v.profit);
    }
    const y = selected;
    const refs = y.notes.length ? [' See ', el('span', { class: 'keep' }, y.notes.length === 1 ? 'note ' : 'notes ', y.notes.flatMap((n) => [noteLink(n), ' ']))] : [];
    if (!rawView || y.missing) readout.replaceChildren(el('h2', {}, `${y.label}: ${y.title}`), el('p', {}, y.text, ...refs));
    else if (y.raw.differs) readout.replaceChildren(el('h2', {}, `${y.label}: the raw rows give the wrong answer`), el('p', {}, `Added up as they stand, they give revenue of ${money(y.raw.revenue)}. We read it as ${money(y.revenue)}.`, ...refs));
    else readout.replaceChildren(el('h2', {}, `${y.label}: the raw rows are right`), el('p', {}, `Revenue is ${money(y.revenue)} either way.`));
  }

  // The switch appears only when the raw rows would mislead someone.
  const worst = [...changed].sort((a, b) => Math.abs(Math.log((b.raw.revenue || 1) / (b.revenue || 1))) - Math.abs(Math.log((a.raw.revenue || 1) / (a.revenue || 1))))[0];
  const option = (text, raw) => el('label', {}, el('input', { type: 'radio', name: 'view', checked: !raw, on: { change: () => { rawView = raw; if (raw) selected = worst; draw(); } } }), el('span', {}, text));
  const toggle = changed.length > 0 && el('div', { class: 'compare' },
    el('fieldset', { class: 'switch' }, el('legend', { class: 'sr' }, 'Which figures to show'), option('Our reading', false), option('Raw filings', true)),
    el('p', {}, `Switch to see what you would believe if you just added up the rows. ${changed.length === 1 ? 'One year comes' : `${count(changed.length)} years come`} out wrong.`));

  draw();
  const many = years.length > MANY_YEARS;
  const scroller = el('div', { class: 'plot-scroll', ...(many ? { tabindex: '0', role: 'group', 'aria-label': 'Chart, scrolls sideways' } : {}) }, el('div', { class: `plot${many ? ' many' : ''}` }, cols.map((c) => c.node)));
  if (many) requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
  return el('section', { class: 'chart', 'aria-label': 'Revenue and profit by year' }, toggle, readout,
    el('div', { class: 'titles' }, el('span', { class: 'plot-title' }, `Revenue, in ${name}`), el('span', { class: 'plot-title b' }, `Profit or loss, in ${name}`)),
    scroller, legend);
}

function yearItem(y) {
  const has = y.revenue !== undefined;
  return el('li', { class: `year${y.missing ? ' gap' : ''}` },
    el('div', { class: 'when' }, y.label),
    el('div', {}, el('h3', {}, y.title), y.text && !has ? el('p', {}, y.text) : null, y.remark ? el('p', {}, y.remark) : null,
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
    el('p', { class: 'intro' }, `A financial year runs from April to March. ${long ? `These are the latest ${YEARS_FIRST}.` : 'The oldest comes first.'}`), button, ol, s.recency ? el('p', { class: 'recency' }, s.recency) : null);
}

const STATUS_CLASS = { 'Still open': 'open', 'Needs checking': 'open', Corrected: 'fixed-by-us' };
function noteItem(n) {
  // Notes that change the story stay open. The rest open on request.
  const heading = [el('h3', {}, n.title), el('span', { class: `status ${STATUS_CLASS[n.status] ?? ''}` }, n.status)];
  return el('li', { class: 'note', id: `note-${n.number}` }, el('div', {}, el('span', { class: 'ref' }, String(n.number))),
    el(n.changes ? 'div' : 'details', {}, el(n.changes ? 'header' : 'summary', {}, heading),
      el('dl', {}, el('div', {}, el('dt', {}, 'What the filings say'), el('dd', {}, n.filed)), el('div', {}, el('dt', {}, 'What we did'), el('dd', {}, n.did)),
        n.ask ? el('div', {}, el('dt', {}, 'What to ask the company for'), el('dd', {}, n.ask)) : null)));
}
// A ready-to-send list of the documents that would settle the open notes.
function askList(s) {
  const asks = s.notes.filter((n) => n.ask);
  if (!asks.length) return null;
  const text = [`Documents needed for ${s.company}`, '', ...asks.map((n, i) => `${i + 1}. ${n.ask}\n   Why: ${n.title}.`)].join('\n').replaceAll('\u00a0', ' ');
  const said = el('span', { role: 'status' });
  const button = el('button', { class: 'more', type: 'button', on: { click: async () => {
    try { await navigator.clipboard.writeText(text); said.textContent = 'Copied. Paste it into an email or WhatsApp.'; }
    catch { said.replaceChildren(el('textarea', { readonly: true, rows: 8, 'aria-label': 'Document list to copy' }, text)); }
  } } }, 'Copy the document list');
  return el('div', { class: 'asks' }, el('p', {}, `${plural(asks.length, 'document request')} would settle the open questions.`), button, said);
}
function notesSection(s) {
  const groups = [['These change the story', s.notes.filter((n) => n.changes)], ['These do not change the figures. Select one to read more.', s.notes.filter((n) => !n.changes)]].filter(([, l]) => l.length);
  return el('section', { class: 'block', id: 'notes' }, el('h2', {}, 'Notes on the filings'),
    el('p', { class: 'intro' }, s.notes.length ? 'Every problem we found, what we did about it, and what is still worth checking.' : 'We checked units, dates, repeats and missing years, and found nothing wrong.'),
    askList(s),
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

// Following a link to a closed note opens it.
function openNote(hash) {
  const details = /^#note-\d+$/.test(hash) && document.querySelector(`${hash} details`);
  if (details) details.open = true;
}
document.addEventListener('click', (e) => { const a = e.target.closest?.('a.ref'); if (a) openNote(a.getAttribute('href')); });
addEventListener('hashchange', () => openNote(location.hash));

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
    openNote(location.hash);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    console.error(error);
    message('The filings did not load', 'Check your internet connection, then try again.', el('a', { class: 'button', href: location.pathname }, 'Try again'));
  }
}
