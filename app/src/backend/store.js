// Forge KVS helpers. KVS values cap at 240 KiB, so lists are stored in chunks under one prefix.
import { kvs, WhereConditions } from '@forge/kvs';

const CHUNK_CHARS = 150_000; // leaves headroom for multi-byte characters under the 240 KiB value limit

export const DEFAULT_SETTINGS = { capaProject: '', capaIssueType: '', lookbackDays: 365, gateSigners: 'edit' };
export const GATE_SIGNERS = ['edit', 'projectAdmin'];
export const LOOKBACK_OPTIONS = [90, 180, 365, 730];

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...((await kvs.get('settings')) || {}) };
}

export async function saveSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await kvs.set('settings', next);
  return next;
}

// `meta` is stored next to the chunks; pass a function to work it out from the chunks themselves.
export async function putChunked(prefix, items, meta = {}) {
  const chunks = [];
  let cur = [], size = 2;
  for (const it of items) {
    const n = JSON.stringify(it).length + 1;
    if (cur.length && size + n > CHUNK_CHARS) { chunks.push(cur); cur = []; size = 2; }
    cur.push(it); size += n;
  }
  if (cur.length) chunks.push(cur);
  const old = await kvs.get(`${prefix}:meta`);
  for (let i = 0; i < chunks.length; i++) await kvs.set(`${prefix}:${i}`, chunks[i]);
  for (let i = chunks.length; i < (old?.chunks || 0); i++) await kvs.delete(`${prefix}:${i}`);
  const m = { ...(typeof meta === 'function' ? meta(chunks) : meta), count: items.length, chunks: chunks.length, savedAt: new Date().toISOString() };
  await kvs.set(`${prefix}:meta`, m);
  return m;
}

export async function getChunked(prefix) {
  const meta = await kvs.get(`${prefix}:meta`);
  if (!meta) return { meta: null, items: [] };
  const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => kvs.get(`${prefix}:${i}`)));
  return { meta, items: parts.flat().filter(Boolean) };
}

export const getMeta = prefix => kvs.get(`${prefix}:meta`);

// Review state per recall event: status, Jira link, dismissal reason and an append-only history.
export async function getState(id) {
  return (await kvs.get(`state:${id}`)) || { status: 'new', history: [] };
}

export async function updateState(id, change, entry) {
  const cur = await getState(id);
  const next = { ...cur, ...change, history: [...(cur.history || []), entry].slice(-50) };
  await kvs.set(`state:${id}`, next);
  return next;
}

export async function allStates() {
  const out = {};
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('state:')).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) out[r.key.slice(6)] = r.value;
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export const getSync = async () => (await kvs.get('sync')) || { state: 'never' };
export const setSync = async patch => {
  const next = { ...(await getSync()), ...patch };
  await kvs.set('sync', next);
  return next;
};
