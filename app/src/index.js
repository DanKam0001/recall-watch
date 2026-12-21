// Entry points named in manifest.yml.
import { requestSync, runSync } from './backend/sync';
import { badgeFor } from './backend/gate';
import { BADGE } from './engine/gate.js';

export { handler } from './resolvers';
export { listMatches, getMatch, supplierExposure, createCapa, checkLotRelease } from './backend/actions';
export { validateRelease as releaseGate } from './backend/gate';

// Daily scheduled trigger: just enqueue; the consumer does the long work.
export async function scheduledSync() {
  await requestSync('schedule');
  return { statusCode: 204 };
}

// Queue consumer (timeoutSeconds 900).
export async function syncWorker(event) {
  await runSync(event?.body?.reason || 'queue');
}

// The coloured label next to "Recall Watch" on a work item, before anyone opens the panel.
export async function gateBadge(payload, context) {
  const key = payload?.extension?.issue?.key || payload?.context?.extension?.issue?.key || context?.extension?.issue?.key;
  if (!key) { console.warn('gate badge: no issue key', Object.keys(payload || {})); return {}; }
  const { label, type } = BADGE[await badgeFor(key)];
  return { status: { type: 'lozenge', value: { label, type } } };
}
