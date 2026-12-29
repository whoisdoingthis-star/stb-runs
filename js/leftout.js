// Mornings left out of the analysis (Mike, 30 Dec 2026; decision 0116). Some mornings aren't a fair picture: fixes going in
// mid-run, stops ticked for someone else. Their runs, ticks and proof stay exactly as recorded; they just aren't learned from.
// The list is the 'left_out_days' setting: { 'YYYY-MM-DD': { why, by, at } }. Pure.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The delivery days on the list. Anything that isn't a date is ignored; no list means nothing is left out. */
export const leftOutDays = (setting) => new Set(setting && typeof setting === 'object' && !Array.isArray(setting) ? Object.keys(setting).filter((d) => DAY.test(d)) : []);
/**
 * The runs to learn from. Only runs are dropped, never ticks: everything timed goes by run, while a complaint report
 * still needs that day's ticks as proof. keep: a day to leave in anyway (today, for the end-of-shift card).
 */
export const learnFrom = (runs = [], setting, keep = null) => { const out = leftOutDays(setting); return out.size ? runs.filter((r) => r.delivery_date === keep || !out.has(r.delivery_date)) : runs; };
/** The left-out days between two dates, oldest first: [{ date, why }]. */
export const leftOutBetween = (setting, from, to) => [...leftOutDays(setting)].filter((d) => (!from || d >= from) && (!to || d <= to)).sort().map((date) => ({ date, why: setting[date]?.why || '' }));
