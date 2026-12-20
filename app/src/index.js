// Entry points named in manifest.yml.
import { requestSync, runSync } from './backend/sync';

export { handler } from './resolvers';
export { listMatches, getMatch, supplierExposure, createCapa } from './backend/actions';

// Daily scheduled trigger: just enqueue; the consumer does the long work.
export async function scheduledSync() {
  await requestSync('schedule');
  return { statusCode: 204 };
}

// Queue consumer (timeoutSeconds 900).
export async function syncWorker(event) {
  await runSync(event?.body?.reason || 'queue');
}
