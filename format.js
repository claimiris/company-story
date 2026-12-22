// Formatting helpers. Every amount inside the app is in rupees.
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const LAKH = 1e5;
export const CRORE = 1e7;

const trim = (n, d = 2) => n.toLocaleString('en-IN', { maximumFractionDigits: d });

export function money(rupees) {
  const a = Math.abs(rupees);
  const sign = rupees < 0 ? '−' : '';
  if (a >= CRORE) return `${sign}₹${trim(a / CRORE)}\u00a0crore`;
  if (a >= LAKH) return `${sign}₹${trim(a / LAKH)}\u00a0lakh`;
  return `${sign}₹${trim(a, 0)}`;
}
export const percent = (n) => `${trim(n, Math.abs(n) < 10 ? 1 : 0).replace('-', '−')}%`;
export const count = (n) => n.toLocaleString('en-IN');

// Dates are plain "YYYY-MM-DD" strings, so time zones can never shift them.
export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
export function list(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
export const plural = (n, one, many = one + 's') => `${count(n)} ${n === 1 ? one : many}`;
