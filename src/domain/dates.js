// Date helpers. Dates are plain 'YYYY-MM-DD' strings so they compare with < and >
// and never suffer timezone shifts. `schedule` = { workweek: [1..5], holidays: ['YYYY-MM-DD'] }.

const pad = (n) => String(n).padStart(2, '0');

export const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => fmt(new Date());

export const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return fmt(d);
};
export const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);

export function isWorkday(s, schedule) {
  return schedule.workweek.includes(parse(s).getDay()) && !schedule.holidays.includes(s);
}

/** First workday on or after `s`. */
export function nextWorkday(s, schedule) {
  let x = s;
  for (let i = 0; i < 400 && !isWorkday(x, schedule); i++) x = addDays(x, 1);
  return x;
}

/** Move forward `n` workdays from `s`. */
export function addWorkdays(s, n, schedule) {
  let x = s;
  let left = n;
  while (left > 0) {
    x = addDays(x, 1);
    if (isWorkday(x, schedule)) left--;
  }
  return x;
}

/** Last day of a task that starts on/after `start` and takes `workDays` workdays (min 1). */
export function endDate(start, workDays, schedule) {
  return addWorkdays(nextWorkday(start, schedule), Math.max(workDays, 1) - 1, schedule);
}

/** Workdays from a to b, both inclusive. */
export function workdaysBetween(a, b, schedule) {
  let n = 0;
  for (let x = a; x <= b; x = addDays(x, 1)) if (isWorkday(x, schedule)) n++;
  return n;
}

export const fmtShort = (s) =>
  s ? parse(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';
export const fmtLong = (s) =>
  s ? parse(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '—';
