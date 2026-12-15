// Should Supabase ask GitHub to start a voice build now? (decision 0102)
// This is the same rule bridge_voice_kick() applies in SQL (supabase/proposed-for-alf/0102-voice-build-kick.sql), written
// here so it can be tested. The workflow still decides everything itself: it checks the queue and the quiet hours again.
export const nzHour = (now = new Date()) => Number(new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', hourCycle: 'h23' }).format(now));
export const quietNow = (now = new Date()) => { const h = nzHour(now); return h >= 1 && h < 8; };   // decision 0065
export const SWEEP_AFTER_MIN = 15;     // the sweep takes a queued request only after it has waited this long
export const ON_ITS_WAY_MIN = 10;      // a request already sent counts as on its way for this long
export const MAX_A_DAY = 40;           // same ceiling as the lane (0095)

// event: 'insert' (a request was just queued) or 'sweep' (the 15-minute check).
// requests: [{ status, created_at }]. lastSentAt / lastStartedAt: Dates or null. sentToday: requests sent this NZ day.
export function voiceKick({ event, now = new Date(), requests = [], lastSentAt = null, lastStartedAt = null, sentToday = 0 }) {
  const queued = requests.filter((r) => r.status === 'queued');
  if (!queued.length) return { kick: false, why: 'nothing queued' };
  if (quietNow(now)) return { kick: false, why: 'quiet hours' };
  if (requests.some((r) => r.status === 'running')) return { kick: false, why: 'a build is running' };
  if (event === 'sweep' && !queued.some((r) => now - new Date(r.created_at) >= SWEEP_AFTER_MIN * 60000)) return { kick: false, why: 'nothing has waited 15 minutes' };
  if (sentToday >= MAX_A_DAY) return { kick: false, why: `${MAX_A_DAY} a day reached` };
  // An earlier request is "on its way" for up to 10 minutes, unless a build has started since it was sent.
  if (lastSentAt) {
    const sent = new Date(lastSentAt).getTime();
    const started = lastStartedAt ? new Date(lastStartedAt).getTime() : -Infinity;
    if (sent > now.getTime() - ON_ITS_WAY_MIN * 60000 && started < sent) return { kick: false, why: 'a run is already on its way' };
  }
  return { kick: true, why: event === 'sweep' ? 'sweep' : 'ready' };
}
