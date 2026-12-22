// Turns a raw list of filings into a story: years, events and numbered notes.
// No DOM here, so every rule can be tested with `npm test`.
import { LAKH, CRORE, money, percent, longDate, list, plural, count } from './format.js';

const UNITS = { rupees: 1, rupee: 1, inr: 1, lakhs: LAKH, lakh: LAKH, crores: CRORE, crore: CRORE };
const UNIT_NAME = { 1: 'rupees', [LAKH]: 'lakhs', [CRORE]: 'crores' };
const EVENTS = ['Incorporation', 'Share allotment', 'Loan registered', 'Loan repaid', 'Director left', 'Director joined'];
const KNOWN = ['Accounts', 'Annual return', ...EVENTS];

export class StoryError extends Error {
  constructor(kind, title, detail) { super(title); this.kind = kind; this.detail = detail; }
}

/* ---------- reading ---------- */

export function parseInput(text) {
  if (!text.trim()) throw new StoryError('empty', 'This file is empty', 'Choose a JSON file that has a company name and a list of filings.');
  let json;
  try { json = JSON.parse(text); } catch {
    throw new StoryError('wrong', 'This file isn’t valid JSON', 'It may be cut off, or it may be another kind of file. Download it again, then try once more.');
  }
  const filings = Array.isArray(json) ? json : json?.filings;
  if (!Array.isArray(filings)) throw new StoryError('wrong', 'There is no list of filings in this file', 'The file needs a “filings” list, like the one in our example.');
  if (!filings.length) throw new StoryError('empty', 'No filings yet', 'The file was read correctly, but its list of filings is empty. A story needs at least one filing.');
  const company = typeof json.company === 'string' && json.company.trim() ? json.company.trim() : 'Unnamed company';
  return { company, filings };
}

export function parseDate(raw) {
  if (typeof raw !== 'string') return null;
  let y, m, d, slash = false;
  let hit = raw.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (hit) [, y, m, d] = hit.map(Number);
  else {
    hit = raw.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // Indian order: day first
    if (!hit) return null;
    [, d, m, y] = hit.map(Number);
    slash = true;
  }
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return { iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, slash };
}

// "2016-17" -> 2016
export function parseYear(raw) {
  const hit = typeof raw === 'string' && raw.trim().match(/^(\d{4})-(\d{2})$/);
  return hit && (Number(hit[1]) + 1) % 100 === Number(hit[2]) ? Number(hit[1]) : null;
}
export const yearLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
const yearOfDate = (iso) => { const [y, m] = iso.split('-').map(Number); return m >= 4 ? y : y - 1; };
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const sameContent = (a, b) => {
  const key = (f) => JSON.stringify(Object.entries(f.raw).filter(([k]) => k !== 'filed').sort()) + f.date;
  return key(a) === key(b);
};

/* ---------- the story ---------- */

export function buildStory({ company, filings }, today = new Date().toISOString().slice(0, 10)) {
  const notes = [];
  const note = (n) => notes.push({ years: [], filings: [], changes: false, ...n });
  const skipped = [];

  // 1. Read each row; set aside the ones we cannot use.
  let rows = [];
  filings.forEach((raw, index) => {
    const where = `Row ${index + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return skipped.push(`${where} is not a filing`);
    if (!KNOWN.includes(raw.form)) return skipped.push(`${where} has an unknown form type`);
    const id = String(raw.id ?? where);
    const parsed = parseDate(raw.filed);
    const row = { raw, index, id, form: raw.form, date: parsed?.iso ?? null, slash: parsed?.slash ?? false, fy: parseYear(raw.financial_year) };
    if (raw.form === 'Accounts') {
      row.unit = UNITS[String(raw.unit).toLowerCase()];
      if (row.fy === null) return skipped.push(`${id} has no valid financial year`);
      if (!row.unit) return skipped.push(`${id} does not say whether it is in rupees, lakhs or crores`);
      if (!isNum(raw.revenue) || raw.revenue < 0 || !isNum(raw.profit)) return skipped.push(`${id} has revenue or profit that is not a number`);
      row.revenue = raw.revenue * row.unit;
      row.profit = raw.profit * row.unit;
    } else if (raw.form === 'Annual return') {
      if (row.fy === null) return skipped.push(`${id} has no valid financial year`);
    } else if (!row.date) return skipped.push(`${id} has no readable date`);
    rows.push(row);
  });
  if (!rows.length) throw new StoryError('wrong', 'None of these filings could be read', `${skipped.slice(0, 3).join('. ')}.`);

  // What a reader gets by adding up the rows as they stand: units taken as
  // marked, with repeats and older versions counted too.
  const raw = new Map();
  for (const r of rows.filter((x) => x.form === 'Accounts')) {
    const t = raw.get(r.fy) ?? { revenue: 0, profit: 0 };
    raw.set(r.fy, { revenue: t.revenue + r.revenue, profit: t.profit + r.profit });
  }

  // 2. Dates in more than one style.
  const slashed = rows.filter((r) => r.slash);
  if (slashed.length) {
    const s = slashed[0];
    note({
      kind: 'dates', status: 'Tidied', filings: slashed.map((r) => r.id), title: 'Dates are written in two styles',
      filed: `${slashed.length === 1 ? 'One copy of filing ' + s.id : plural(slashed.length, 'filing')} uses day/month/year, such as ${s.raw.filed}. The rest use year-month-day.`,
      did: `We read it day first, as is usual in India: ${longDate(s.date)}.`,
    });
  }

  // 3. The same filing listed twice.
  const byId = new Map();
  const repeats = [], clashes = [];
  rows = rows.filter((r) => {
    const first = byId.get(r.id);
    if (!first) { byId.set(r.id, r); return true; }
    (sameContent(first, r) ? repeats : clashes).push(r);
    return !sameContent(first, r);
  });
  if (repeats.length) note({
    kind: 'duplicate', status: 'Tidied', filings: [...new Set(repeats.map((r) => r.id))],
    years: [...new Set(repeats.map((r) => r.fy).filter((y) => y !== null))],
    title: repeats.length === 1 ? 'One filing is listed twice' : `${count(repeats.length)} filings are repeats`,
    filed: `${list([...new Set(repeats.map((r) => r.id))].slice(0, 5))} ${repeats.length === 1 ? 'appears' : 'appear'} more than once with the same details.`,
    did: 'We counted it once.',
  });
  if (clashes.length) note({
    kind: 'clash', status: 'Needs checking', filings: clashes.map((r) => r.id), title: 'Different filings share one number',
    filed: `${list([...new Set(clashes.map((r) => r.id))].slice(0, 5))} is used for filings that do not match.`, did: 'We kept them as separate filings.',
  });

  // 4. Rows out of date order.
  const dated = rows.filter((r) => r.date);
  const backwards = dated.filter((r, i) => i && r.date < dated[i - 1].date);
  if (backwards.length) note({
    kind: 'order', status: 'Tidied', filings: backwards.map((r) => r.id), title: 'The list is not in date order',
    filed: `${list(backwards.slice(0, 5).map((r) => r.id))} ${backwards.length === 1 ? 'is' : 'are'} dated earlier than the filing listed before ${backwards.length === 1 ? 'it' : 'them'}.`,
    did: 'We sorted everything by date before telling the story.',
  });

  // 5. One set of accounts per year. A later version replaces an earlier one.
  const accounts = new Map();
  for (const r of rows.filter((x) => x.form === 'Accounts')) {
    const old = accounts.get(r.fy);
    if (!old) { accounts.set(r.fy, r); continue; }
    const newer = isRevised(r) !== isRevised(old) ? isRevised(r) : (r.date ?? '') >= (old.date ?? '');
    const [kept, dropped] = newer ? [r, old] : [old, r];
    accounts.set(r.fy, kept);
    note({
      kind: 'revised', status: 'Corrected', changes: true, years: [r.fy], filings: [dropped.id, kept.id],
      title: `Accounts for ${yearLabel(r.fy)} were filed twice, with different figures`,
      filed: `${dropped.id} says revenue of ${money(dropped.revenue)} and ${result(dropped.profit)}. ${kept.id}${isRevised(kept) ? ', marked “Revised”,' : ''} says ${money(kept.revenue)} and ${result(kept.profit)}.`,
      did: `We used ${kept.id}, the later version. Adding both together would double the year.`,
    });
  }
  const years = [...accounts.keys()].sort((a, b) => a - b);

  // 6. Mixed units.
  const units = [...new Set(years.map((y) => accounts.get(y).unit))].sort((a, b) => a - b);
  if (units.length > 1) note({
    kind: 'units', status: 'Tidied', title: `Accounts are in ${units.length === 2 ? 'two' : 'three'} different units`,
    filings: years.map((y) => accounts.get(y)).filter((a) => a.unit !== LAKH).map((a) => a.id),
    filed: `Figures come in ${list(units.map((u) => UNIT_NAME[u]))}, depending on the year.`,
    did: 'We converted them all before comparing any two years. One crore is 100 lakh.',
  });

  // 7. Units that cannot be right. We look for a run of one or more years that
  //    is wildly out of line with the years on both sides of it, where changing
  //    only the unit puts every year in the run back in line.
  const revenueOf = (i) => accounts.get(years[i])?.revenue || 0;
  const farApart = (x, y) => x / y >= 20 || y / x >= 20;
  const unitThatFits = (a, expected) => [1, LAKH, CRORE].find((u) => u !== a.unit && Math.abs(Math.log2((a.raw.revenue * u) / expected)) < 1);

  for (let i = 1; i < years.length - 1; i++) {
    const before = accounts.get(years[i - 1]);
    if (!before.revenue || !revenueOf(i) || !farApart(revenueOf(i), before.revenue)) continue;
    // Grow the run one year at a time. It must stay shorter than the rest of
    // the history, or we could not tell which side is the wrong one.
    for (let j = i; j < years.length - 1 && j - i + 1 < years.length / 2; j++) {
      const after = accounts.get(years[j + 1]);
      if (!after.revenue) break;
      const fixes = [];
      for (let k = i; k <= j; k++) {
        const a = accounts.get(years[k]);
        // What steady growth between the two good years would give.
        const share = (years[k] - before.fy) / (after.fy - before.fy);
        const expected = before.revenue * (after.revenue / before.revenue) ** share;
        const unit = a.revenue && farApart(a.revenue, expected) ? unitThatFits(a, expected) : undefined;
        if (unit) fixes.push({ a, unit });
      }
      if (fixes.length !== j - i + 1) continue;
      for (const { a, unit } of fixes) {
        const now = { ...a, corrected: true, revenue: a.raw.revenue * unit, profit: a.raw.profit * unit };
        accounts.set(a.fy, now);
        note({
          kind: 'wrong-unit', status: 'Corrected', changes: true, years: [a.fy], filings: [a.id],
          title: `Figures for ${yearLabel(a.fy)} are marked ${UNIT_NAME[a.unit]} but look like ${UNIT_NAME[unit]}`,
          filed: `${a.id} says ${a.raw.revenue} ${UNIT_NAME[a.unit]}. Taken literally, revenue was ${money(before.revenue)} in ${yearLabel(before.fy)}, ${money(a.revenue)} in ${yearLabel(a.fy)} and ${money(after.revenue)} in ${yearLabel(after.fy)}.`,
          did: `We read it as ${money(now.revenue)}, which fits the years on both sides. Profit is then ${percent((now.profit / now.revenue) * 100)} of revenue, against ${percent((before.profit / before.revenue) * 100)} in ${yearLabel(before.fy)}.`,
          ask: `The signed accounts for ${yearLabel(a.fy)}, to confirm the unit.`,
        });
      }
      i = j;
      break;
    }
  }

  // A jump that is still there has good years on one side only. That is too
  // little proof to change a figure, so we warn about the shorter side.
  for (let i = 1; i < years.length; i++) {
    const x = revenueOf(i - 1), y = revenueOf(i);
    if (!x || !y || !farApart(x, y)) continue;
    const early = i < years.length - i;
    const a = accounts.get(years[early ? i - 1 : i]), near = accounts.get(years[early ? i : i - 1]);
    const unit = unitThatFits(a, near.revenue);
    if (!unit) continue;
    const doubtful = early ? years.slice(0, i) : years.slice(i);
    note({
      kind: 'maybe-unit', status: 'Needs checking', changes: true, years: doubtful, filings: doubtful.map((d) => accounts.get(d).id),
      title: `Figures for ${someYears(doubtful)} may be in the wrong unit`,
      filed: `${a.id} says ${a.raw.revenue} ${UNIT_NAME[a.unit]} for ${yearLabel(a.fy)}, which is ${money(a.revenue)}. The accounts for ${yearLabel(near.fy)} show ${money(near.revenue)}.`,
      did: `We kept ${doubtful.length === 1 ? 'the figure' : 'the figures'} as filed. Another unit would fit better, but there are good years on only one side to compare with.`,
      ask: `The signed accounts for ${someYears(doubtful)}, to confirm the unit.`,
    });
  }

  // 8. Years with no accounts at all.
  const missing = [];
  if (years.length) for (let y = years[0]; y <= years.at(-1) && missing.length < 200; y++) if (!accounts.has(y)) missing.push(y);
  if (missing.length) note({
    kind: 'missing', status: 'Still open', changes: true, years: missing,
    title: missing.length === 1 ? `Accounts for ${yearLabel(missing[0])} are missing` : `Accounts are missing for ${plural(missing.length, 'year')}`,
    filed: `The list has no accounts for ${someYears(missing)}.`,
    did: `We left ${missing.length === 1 ? 'the year' : 'those years'} blank instead of estimating. Growth after a gap is measured from the last accounts on file.`,
    ask: `Form AOC-4 for ${someYears(missing)}.`,
  });

  // 9. A loan repaid before it was taken.
  const loans = rows.filter((r) => r.form === 'Loan registered');
  for (const r of rows.filter((x) => x.form === 'Loan repaid')) {
    const same = loans.filter((l) => l.raw.lender === r.raw.lender && l.raw.amount_inr === r.raw.amount_inr);
    if (!same.length || same.some((l) => l.date <= r.date)) continue;
    r.badDate = true;
    r.loan = same[0];
    const range = numberRange(rows, r);
    note({
      kind: 'loan-date', status: 'Still open', changes: true, years: [yearOfDate(same[0].date)], filings: [same[0].id, r.id],
      title: 'A loan is shown as repaid before it was taken',
      filed: `${r.id} dates the repayment ${longDate(r.date)}. The loan itself, ${same[0].id}, was registered on ${longDate(same[0].date)}.`,
      did: `We say the loan was repaid, but give no date.${range ? ` The filing number sits between filings from ${range}, so the real date may fall there. That is a clue, not proof.` : ''}`,
      ask: 'Form CHG-4 or the bank’s no-dues letter, for the true repayment date.',
    });
  }

  // 10. A short first year.
  const birth = rows.find((r) => r.form === 'Incorporation');
  if (birth && accounts.has(yearOfDate(birth.date))) {
    const y = yearOfDate(birth.date);
    const length = days(birth.date, `${y + 1}-03-31`) + 1;
    if (length < 335) note({
      kind: 'short-year', status: 'Keep in mind', years: [y], filings: [birth.id], title: `${yearLabel(y)} was not a full year`,
      filed: `The company was incorporated on ${longDate(birth.date)}, so its first accounts cover at most ${plural(Math.round(length / 30.4), 'month')}.`,
      did: 'We show the figures as filed. Growth into the second year looks larger than it really was.',
    });
  }

  // 11. Annual returns that are not there.
  const returns = rows.filter((r) => r.form === 'Annual return').sort((a, b) => a.fy - b.fy);
  if (returns.length && years.length) {
    const has = new Set(returns.map((r) => r.fy));
    const gaps = [];
    for (let y = years[0]; y <= years.at(-1) && gaps.length < 200; y++) if (!has.has(y)) gaps.push(y);
    if (gaps.length) note({
      kind: 'returns', status: 'Still open', title: `Annual returns are missing for ${plural(gaps.length, 'year')}`,
      filed: `There is no annual return for ${someYears(gaps)}.`,
      did: 'We only state the number of shareholders for years that have a return. We cannot say when it changed.',
      ask: `Form MGT-7 or MGT-7A for ${someYears(gaps)}.`,
    });
  }

  // 12. Accounts filed long after the usual end-October deadline.
  const late = years.map((y) => accounts.get(y)).filter((a) => a.date && days(`${a.fy + 1}-10-30`, a.date) > 60 && !isRevised(a));
  if (late.length) {
    const a = late[0];
    const jumped = rows.filter((r) => r.date && idNumber(r) > idNumber(a) && r.date < a.date && !r.badDate);
    note({
      kind: 'late', status: 'Keep in mind', years: late.map((x) => x.fy), filings: late.map((x) => x.id),
      title: late.length === 1 ? `Accounts for ${yearLabel(a.fy)} were filed later than usual` : `${plural(late.length, 'set')} of accounts were filed late`,
      filed: `${a.id} is dated ${longDate(a.date)}. Accounts are normally due by the end of October.${jumped.length ? ` Its number also comes before ${list(jumped.slice(0, 3).map((r) => r.id))}, which ${jumped.length === 1 ? 'is' : 'are'} dated earlier.` : ''}`,
      did: `We kept the date as filed. It does not affect the figures.${a.fy === 2019 ? ' Deadlines were extended that year because of Covid, so this may not be a default.' : ''}`,
    });
  }

  if (skipped.length) note({
    kind: 'skipped', status: 'Still open', changes: true,
    title: skipped.length === 1 ? 'One row could not be read' : `${count(skipped.length)} rows could not be read`,
    filed: `${skipped.slice(0, 5).join('. ')}.${skipped.length > 5 ? ` And ${count(skipped.length - 5)} more.` : ''}`,
    did: 'We left them out of the story.',
  });

  // Number the notes: the ones that change the story come first.
  const rank = ['wrong-unit', 'maybe-unit', 'missing', 'revised', 'loan-date', 'skipped', 'clash', 'short-year', 'returns', 'late', 'units', 'duplicate', 'dates', 'order'];
  notes.sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || (a.years[0] ?? 0) - (b.years[0] ?? 0));
  notes.forEach((n, i) => { n.number = i + 1; });

  const timeline = buildYears({ rows, accounts, years, returns, notes });
  for (const y of timeline.filter((x) => x.revenue !== undefined)) {
    const t = raw.get(y.start);
    y.raw = { ...t, differs: Math.abs(t.revenue - y.revenue) > 1 || Math.abs(t.profit - y.profit) > 1 };
  }
  return {
    company, short: shortName(company), notes, years: timeline,
    headline: headline(shortName(company), timeline, rows), summary: summary(timeline, notes), recency: recency(rows, years, today),
    facts: facts(rows, returns, notes),
    filings: [...rows].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9')).map((r) => ({
      id: r.id, form: r.form, date: r.date, badDate: r.badDate, fy: r.fy === null ? null : yearLabel(r.fy),
      details: details(r), notes: notes.filter((n) => n.filings.includes(r.id)).map((n) => n.number),
    })),
    totalRows: filings.length,
  };
}

const isRevised = (r) => /revis/i.test(String(r.raw.note ?? ''));
const result = (p) => (p < 0 ? `a loss of ${money(-p)}` : `a profit of ${money(p)}`);
const idNumber = (r) => Number(r.id.match(/\d+/)?.[0] ?? NaN);
export const shortName = (n) => n.replace(/\s+(private limited|pvt\.? ltd\.?|limited|ltd\.?|llp)$/i, '');

function someYears(ys) {
  const runs = [];
  for (const y of ys) {
    const last = runs.at(-1);
    if (last && last[1] === y - 1) last[1] = y; else runs.push([y, y]);
  }
  const text = runs.map(([a, b]) => (a === b ? yearLabel(a) : `${yearLabel(a)} to ${yearLabel(b)}`));
  return text.length > 6 ? `${text.slice(0, 5).join(', ')} and other years` : list(text);
}

// Filing numbers roughly follow time, so neighbours hint at a wrong date.
function numberRange(rows, r) {
  const n = idNumber(r);
  const others = rows.filter((x) => x !== r && x.date && !x.badDate && Number.isFinite(idNumber(x))).sort((a, b) => idNumber(a) - idNumber(b));
  const before = others.filter((x) => idNumber(x) < n).at(-1), after = others.find((x) => idNumber(x) > n);
  if (!before || !after || before.date > after.date) return null;
  const monthYear = (iso) => longDate(iso).replace(/^\d+ /, '');
  return `${monthYear(before.date)} and ${monthYear(after.date)}`;
}

function buildYears({ rows, accounts, years, returns, notes }) {
  const span = new Set(years);
  const events = new Map();
  const add = (y, e) => { span.add(y); if (!events.has(y)) events.set(y, []); events.get(y).push(e); };
  const sorted = [...rows].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  for (const r of sorted) {
    if (!EVENTS.includes(r.form) || r.badDate) continue;
    add(yearOfDate(r.date), { date: r.date, text: eventText(r) });
  }
  // A repayment with an impossible date is told next to its loan, without a date.
  for (const r of sorted.filter((x) => x.badDate)) add(yearOfDate(r.loan.date), { date: null, text: 'A repayment of this loan is on file, but its date cannot be right.' });
  let holders = null;
  for (const r of returns) {
    if (!isNum(r.raw.shareholders) || r.raw.shareholders === holders) continue;
    add(r.fy, { date: r.date, text: holders === null ? `The annual return lists ${plural(r.raw.shareholders, 'shareholder')}.` : `The annual return lists ${plural(r.raw.shareholders, 'shareholder')}, where the last one on file had ${count(holders)}.` });
    holders = r.raw.shareholders;
  }
  for (const n of notes.filter((x) => x.kind === 'missing')) n.years.forEach((y) => span.add(y));

  let prev = null;
  return [...span].sort((a, b) => a - b).map((start) => {
    const a = accounts.get(start);
    const year = { start, label: yearLabel(start), events: events.get(start) ?? [], notes: notes.filter((n) => n.years.includes(start)).map((n) => n.number) };
    if (!a) {
      const gap = years.length && start > years[0] && start < years.at(-1);
      return { ...year, missing: Boolean(gap), title: gap ? 'No accounts on file' : year.events.length ? 'Before any accounts' : 'Nothing on file', text: gap ? 'We do not know what the company earned this year.' : '' };
    }
    // Put a loan and a loss side by side, without claiming one caused the other.
    const loan = rows.find((r) => r.form === 'Loan registered' && yearOfDate(r.date) === start && isNum(r.raw.amount_inr));
    if (loan && a.profit < 0) year.remark = `The company took on a loan of ${money(loan.raw.amount_inr)} in a year it lost ${money(-a.profit)}. The filings do not say whether the two are linked.`;
    const out = { ...year, revenue: a.revenue, profit: a.profit, margin: a.revenue ? (a.profit / a.revenue) * 100 : null, corrected: Boolean(a.corrected), ...yearWords(a, prev) };
    prev = a;
    return out;
  });
}

const FOLD = ['', '', '', 'threefold', 'fourfold', 'fivefold', 'sixfold', 'sevenfold', 'eightfold', 'ninefold', 'tenfold'];
function growth(ratio) {
  if (ratio >= 11) return `grew ${count(Math.floor(ratio))} times over`;
  if (ratio >= 3) return `grew more than ${FOLD[Math.floor(ratio)]}`;
  if (ratio >= 2) return 'more than doubled';
  if (ratio >= 1.01) return `grew ${percent((ratio - 1) * 100)}`;
  if (ratio > 0.99) return 'held steady';
  return `fell ${percent((1 - ratio) * 100)}`;
}

function yearWords(a, prev) {
  const profit = a.profit < 0 ? `It lost ${money(-a.profit)}.` : `It made a profit of ${money(a.profit)}${a.revenue ? `, or ${percent((a.profit / a.revenue) * 100)} of revenue` : ''}.`;
  if (!prev || !prev.revenue) return { title: a.profit < 0 ? 'The first accounts show a loss' : 'The first accounts show a profit', text: `Revenue was ${money(a.revenue)}. ${profit}` };
  const gap = a.fy - prev.fy > 1;
  const ratio = a.revenue / prev.revenue;
  let turn = '';
  if (a.profit >= 0 && prev.profit < 0) turn = gap ? ', and the company is back in profit' : ', and the company moved into profit';
  else if (a.profit < 0 && prev.profit >= 0) turn = ', and profit turned to loss';
  else if (a.profit < 0) turn = ', with another loss';
  const from = `${ratio >= 1 ? 'up' : 'down'} from ${money(prev.revenue)}${gap ? ` in ${yearLabel(prev.fy)}, the last accounts on file` : ''}`;
  return {
    title: gap ? `Revenue ${growth(ratio)} since ${yearLabel(prev.fy)}${turn}` : `Revenue ${growth(ratio)}${turn}`,
    text: `Revenue was ${money(a.revenue)}, ${from}. ${profit}`, change: gap ? null : (ratio - 1) * 100,
  };
}

function eventText(r) {
  const f = r.raw;
  const name = typeof f.name === 'string' && f.name ? f.name : 'A director';
  const lender = typeof f.lender === 'string' && f.lender ? f.lender : 'a lender';
  const amount = isNum(f.amount_inr) ? ` of ${money(f.amount_inr)}` : '';
  switch (r.form) {
    case 'Incorporation': {
      const who = Array.isArray(f.directors) && f.directors.length ? ` with ${list(f.directors.map(String))} as ${f.directors.length === 1 ? 'director' : 'directors'}` : '';
      return `The company was incorporated${who}${isNum(f.capital_inr) ? `${who ? ', and' : ' with'} share capital of ${money(f.capital_inr)}` : ''}.`;
    }
    case 'Share allotment': {
      if (!isNum(f.raised_inr)) return 'It issued new shares.';
      return `It raised ${money(f.raised_inr)}${isNum(f.shares) && f.shares > 0 ? ` by issuing ${count(f.shares)} new shares at ${money(f.raised_inr / f.shares)} each` : ' by issuing new shares'}.`;
    }
    case 'Loan registered': return `A loan${amount} from ${lender} was registered.`;
    case 'Loan repaid': return `The loan${amount} from ${lender} was repaid.`;
    case 'Director left': return `${name} left the board.`;
    default: return `${name} joined the board.`;
  }
}

function details(r) {
  if (r.form === 'Accounts') return `Revenue ${count(r.raw.revenue)}, profit ${count(r.raw.profit).replace('-', '−')}, in ${UNIT_NAME[r.unit]}${isRevised(r) ? ' (revised)' : ''}`;
  if (r.form === 'Annual return') return isNum(r.raw.shareholders) ? plural(r.raw.shareholders, 'shareholder') : '';
  return eventText(r);
}

function headline(name, timeline, rows) {
  const known = timeline.filter((y) => y.revenue !== undefined);
  if (!known.length) return `${name} has no accounts on file yet`;
  const a = known[0], b = known.at(-1);
  if (a === b) return `${name} earned ${money(a.revenue)} in ${a.label}`;
  const verb = b.revenue > a.revenue * 1.01 ? 'grew' : b.revenue < a.revenue * 0.99 ? 'fell' : 'stayed level';
  return `${name}’${/s$/i.test(name) ? '' : 's'} revenue ${verb} from ${money(a.revenue)} to ${money(b.revenue)}`;
}

// How fresh is this file, and what should have been filed since?
function recency(rows, years, today) {
  const last = rows.filter((r) => r.date && !r.badDate).map((r) => r.date).sort().at(-1);
  if (!last) return '';
  const next = years.length ? years.at(-1) + 1 : null;
  const due = next !== null && today > `${next + 1}-10-31`;
  return `The latest filing in this file is dated ${longDate(last)}.${due ? ` Accounts for ${yearLabel(next)} would normally have been due by the end of October ${next + 1}, and are not here.` : ''}`;
}

function summary(timeline, notes) {
  const known = timeline.filter((y) => y.revenue !== undefined);
  if (!known.length) return 'We can show what else happened, but not how it performed.';
  const b = known.at(-1), losses = known.filter((y) => y.profit < 0), gaps = timeline.filter((y) => y.missing);
  const parts = [];
  if (known.length > 1) parts.push(`That took ${plural(b.start - known[0].start, 'year')}, from ${known[0].label} to ${b.label}.`);
  const short = notes.find((n) => n.kind === 'short-year' && n.years[0] === known[0].start);
  if (short && known.length > 1) parts.push('The first year was not a full one, so growth looks larger than it was.');
  if (!losses.length) parts.push('It made a profit in every year with accounts.');
  else if (losses.length === known.length) parts.push('It made a loss in every year with accounts.');
  else parts.push(`It lost money in ${losses.length > 4 ? plural(losses.length, 'year') : list(losses.map((y) => y.label))}${b.profit >= 0 ? `, and earned a profit of ${money(b.profit)} in ${b.label}` : ''}.`);
  if (gaps.length) parts.push(gaps.length === 1 ? `Accounts for ${gaps[0].label} are missing.` : `Accounts for ${plural(gaps.length, 'year')} are missing.`);
  return parts.join(' ');
}

function facts(rows, returns, notes) {
  const out = [];
  const sorted = [...rows].filter((r) => r.date).sort((a, b) => a.date.localeCompare(b.date));
  const birth = sorted.find((r) => r.form === 'Incorporation');
  if (birth) out.push({ label: 'Incorporated', value: longDate(birth.date) });
  const board = new Set();
  for (const r of sorted) {
    if (r.form === 'Incorporation' && Array.isArray(r.raw.directors)) r.raw.directors.forEach((d) => board.add(String(d)));
    if (r.form === 'Director joined' && r.raw.name) board.add(String(r.raw.name));
    if (r.form === 'Director left') board.delete(String(r.raw.name));
  }
  const boardDate = sorted.filter((r) => ['Incorporation', 'Director joined', 'Director left'].includes(r.form)).at(-1)?.date;
  if (board.size) out.push({ label: 'Directors', value: `${board.size > 4 ? `${list([...board].slice(0, 3))}, plus ${board.size - 3} more` : list([...board])}, as of ${longDate(boardDate).replace(/^\d+ /, '')}` });
  const last = returns.filter((r) => isNum(r.raw.shareholders)).at(-1);
  if (last) out.push({ label: 'Shareholders', value: `${count(last.raw.shareholders)}, as of the ${yearLabel(last.fy)} return` });
  const raised = sorted.filter((r) => r.form === 'Share allotment' && isNum(r.raw.raised_inr));
  if (raised.length) out.push({ label: 'Raised from shares', value: money(raised.reduce((s, r) => s + r.raw.raised_inr, 0)) });
  const sum = (form) => sorted.filter((r) => r.form === form && isNum(r.raw.amount_inr)).reduce((s, r) => s + r.raw.amount_inr, 0);
  const taken = sum('Loan registered'), repaid = sum('Loan repaid');
  if (taken) {
    const bad = notes.find((n) => n.kind === 'loan-date');
    out.push({ label: 'Bank loans', value: repaid >= taken ? `${money(taken)}, repaid${bad ? ' (date unclear)' : ''}` : `${money(taken)} taken${repaid ? `, ${money(repaid)} repaid` : ', no repayment on file'}`, note: bad?.number });
  }
  return out;
}
