/* lib/dates.js: Pacific-time date helpers. Dates are 'YYYY-MM-DD' strings;
   arithmetic is done in UTC on the string so the server timezone never matters. */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function pacificParts(d) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(d || new Date());
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: g('year') + '-' + g('month') + '-' + g('day'), hour: parseInt(g('hour'), 10) };
}
function todayPacific(d) { return pacificParts(d).date; }
function pacificDateOf(unixSeconds) { return todayPacific(new Date(unixSeconds * 1000)); }

function isValidISO(s) {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function dow(s) { return new Date(s + 'T12:00:00Z').getUTCDay(); }
function addDays(s, n) {
  const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/* first date >= s that falls on weekday idx (0..6) */
function onOrAfterWeekday(s, idx) { return addDays(s, (idx - dow(s) + 7) % 7); }

module.exports = { WEEKDAYS, ISO, pacificParts, todayPacific, pacificDateOf, isValidISO, dow, addDays, onOrAfterWeekday };
