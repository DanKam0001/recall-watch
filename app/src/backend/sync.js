// Sync job: fetch recent FDA recalls, run them against the parts list, store matches. Runs in a queue consumer
// (up to 15 minutes) so the UI only enqueues it and polls the status.
import { Queue } from '@forge/events';
import { fetchRecalls, windowFor } from './fda';
import { getChunked, putChunked, getSettings, getSync, setSync } from './store';
import { matchRecalls } from '../engine/match';

const queue = new Queue({ key: 'recall-sync-queue' });

export async function requestSync(reason, accountId) {
  const cur = await getSync();
  // A sync queued or running in the last 15 minutes is still alive: don't stack another one.
  const busy = ['queued', 'running'].includes(cur.state) && Date.now() - Date.parse(cur.requestedAt || 0) < 15 * 60000;
  if (busy) return cur;
  // "Check now" at most every 2 minutes: openFDA without a key allows ~1,000 calls a day per IP, and a sync uses ~7.
  if (reason === 'manual' && cur.state === 'done' && Date.now() - Date.parse(cur.finishedAt || 0) < 2 * 60000) return cur;
  const next = await setSync({ state: 'queued', reason, requestedBy: accountId || null, requestedAt: new Date().toISOString(),
    error: null, progress: null });
  await queue.push([{ body: { reason } }]);
  return next;
}

const compactCleared = m => ({ id: m.id, posted: m.posted, firm: m.firm, title: m.title, productCode: m.productCode,
  reason: (m.reasons[0] || '').slice(0, 300) });

export async function runSync(reason = 'manual') {
  const started = Date.now();
  await setSync({ state: 'running', startedAt: new Date().toISOString(), reason });
  try {
    const [{ items: parts, meta: partsMeta }, settings, prev] = await Promise.all([
      getChunked('parts'), getSettings(), getChunked('matches')]);
    if (!parts.length) {
      return setSync({ state: 'done', finishedAt: new Date().toISOString(), note: 'No parts list yet', scanned: 0, matched: 0 });
    }
    const window = windowFor(settings.lookbackDays);
    const wanted = new Set(parts.map(p => p.supplierPart).filter(x => x && x.length >= 5));
    const { records, total } = await fetchRecalls(window, wanted, (done, tot) =>
      setSync({ progress: { done, total: tot } }));

    const all = matchRecalls(records, parts);
    const firstSeen = Object.fromEntries(prev.items.map(m => [m.id, m.firstSeen]));
    const now = new Date().toISOString();
    const matches = all.filter(m => m.level !== 'cleared').map(m => ({ ...m, firstSeen: firstSeen[m.id] || now }));
    const cleared = all.filter(m => m.level === 'cleared').map(compactCleared);
    const newCount = matches.filter(m => !firstSeen[m.id]).length;

    await putChunked('matches', matches, { window, partsSavedAt: partsMeta?.savedAt });
    await putChunked('cleared', cleared, { window });
    return setSync({
      state: 'done', finishedAt: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000),
      window, scanned: records.length, fdaTotal: total, matched: matches.length, newMatches: newCount,
      high: matches.filter(m => m.level === 'high').length, review: matches.filter(m => m.level === 'review').length,
      cleared: cleared.length, progress: null, note: null,
    });
  } catch (e) {
    console.error('sync failed', e);
    return setSync({ state: 'error', finishedAt: new Date().toISOString(), error: String(e.message || e).slice(0, 300) });
  }
}
