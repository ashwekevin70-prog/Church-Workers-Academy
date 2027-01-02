// Runs: programmes are taught in runs (21 days unless a programme sets its own length), and the school opens six runs a year.
// A student joins one run. Classes, assignments and the exam are open only from the first to the last day of that run.
// The dates are settings an administrator can change (Admin > Settings). Dates here are Academy days: a day opens at 5:00 a.m.
// Lagos time (04:00 UTC) and runs to 5:00 a.m. the next morning, for every student wherever they live.
import {setting} from './core.js';

export const DEFAULT_RUNS = [['02-01', '02-21'], ['04-01', '04-21'], ['06-01', '06-21'], ['08-01', '08-21'], ['10-01', '10-21'], ['12-01', '12-21']];
export const DAY_OPENS = 5; // the hour, Lagos time (UTC+1), at which each day of study opens
const SHIFT = (1 - DAY_OPENS) * 3600e3;
// Until this moment a day ran from midnight to midnight in Lagos. A time saved before it keeps the day it was given then,
// so that no student who had already started loses a day of their study window.
const RULE_FROM = Date.parse('2027-01-02T04:00:00Z');
export const todayISO = () => new Date(Date.now() + SHIFT).toISOString().slice(0, 10);
// The Academy day of a time saved in UTC ("2026-12-29T04:30:00.000Z" or "2026-12-29 04:30:00" is 29 December, and half an hour
// before that is still the 28th), so that a study window is counted by the same clock as the days. '' when it is not a date.
export const dayOf = t => { const m = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d))?/.exec(String(t || '')), d = m ? Date.parse(`${m[1]}T${m[2] || '00:00'}:00Z`) : NaN; return !Number.isFinite(d) ? '' : m[2] ? new Date(d + (d < RULE_FROM ? 3600e3 : SHIFT)).toISOString().slice(0, 10) : m[1]; };
// A run opens at 5:00 a.m. Lagos time on its first day, for everyone. It closes only when its last day has ended
// everywhere on earth (UTC-12), so no student loses the evening of the last day.
export const openFrom = () => todayISO();
export const openUntil = () => new Date(Date.now() - 12 * 3600e3).toISOString().slice(0, 10);
export const runsOn = () => setting('runs_on', '1') === '1';
export const joinDays = () => Math.max(0, Math.min(30, Math.round(Number(setting('run_join_days', '7'))) || 0));
const validMD = s => { const m = /^(\d\d)-(\d\d)$/.exec(String(s)); if (!m) return false; const mo = +m[1], d = +m[2]; return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(2001, mo, 0)).getUTCDate(); };
export const validPattern = a => Array.isArray(a) && a.length >= 1 && a.length <= 12 && a.every(r => Array.isArray(r) && validMD(r[0]) && validMD(r[1]));
export function runPattern() { try { const a = JSON.parse(setting('runs', '')); if (validPattern(a)) return a; } catch {} return DEFAULT_RUNS; }
export function addDays(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// The runs a person can still join, soonest first. A run can be joined until a few days after it starts.
export function upcomingRuns(from = todayISO(), n = 6) {
  const y = Number(from.slice(0, 4)), out = [];
  for (let yr = y - 1; yr <= y + 2; yr++) for (const [s, e] of runPattern()) {
    const start = `${yr}-${s}`, end = `${e < s ? yr + 1 : yr}-${e}`, until = addDays(start, joinDays()) < end ? addDays(start, joinDays()) : end;
    if (until >= from) out.push({start, end, join_until: until, open: start <= from});
  }
  return out.sort((a, b) => a.start.localeCompare(b.start)).slice(0, n);
}
// A programme with its own length (run_days) starts on the intake's first day and ends run_days later; any other uses the intake's dates
export const runFor = (prog, r) => r && prog && Number(prog.run_days) > 0 ? {...r, end: addDays(r.start, Number(prog.run_days) - 1)} : r;
export const findRun = (start, from = todayISO()) => upcomingRuns(from, 12).find(r => r.start === String(start)) || null;
// Where a student is in their run: none (no run set), before, open or ended.
export function runState(e, today) {
  if (!e || !e.run_start || !e.run_end) return {state: 'none'};
  const early = today || openFrom(), late = today || openUntil();
  if (early < e.run_start) return {state: 'before', days_to_start: Math.max(1, Math.round((Date.parse(e.run_start) - Date.parse(today || todayISO())) / 864e5))};
  if (late <= e.run_end) return {state: 'open', days_left: Math.max(1, Math.round((Date.parse(e.run_end) - Date.parse(today || todayISO())) / 864e5) + 1)};
  return {state: 'ended'};
}
export const runLabel = (s, e) => { const f = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'}); return `${f(s)} to ${f(e)}`; };
// An administrator may place a student in any run that has not finished yet, even one that is past its joining days.
export function anyRun(start, from = todayISO()) {
  const y = Number(from.slice(0, 4));
  for (let yr = y - 1; yr <= y + 2; yr++) for (const [s, e] of runPattern()) { const st = `${yr}-${s}`, en = `${e < s ? yr + 1 : yr}-${e}`; if (st === String(start) && en >= from) return {start: st, end: en}; }
  return null;
}
// the true sentence about when classes open, for emails and messages
export const classesLine = e => { const s = runState(e), [a, b] = e.run_start ? runLabel(e.run_start, e.run_end).split(' to ') : []; return !a ? 'Your lessons are open.' : s.state === 'before' ? `Your lessons open on ${a}, the first day of your intake, and close at the end of ${b}.` : `Your lessons are open now, until the end of ${b}.`; };
