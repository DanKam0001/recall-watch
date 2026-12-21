// FDA's lot lists for the recalls that touch the parts list, kept so a lot can be checked in well under a second.
// A list can hold 200,000 numbers, so it is stored sorted in chunks with the first number of each chunk in the meta:
// looking up one lot reads one chunk.
import { fetchCodeInfo } from './fda';
import { getMeta, putChunked } from './store';
import { kvs } from '@forge/kvs';
import { compactCodes, lotForms } from '../engine/lots.js';

const prefix = id => `codes:${id}`;
const FRESH_MS = 20 * 3600000;
const WORKERS = 4;

export const codesInfo = id => getMeta(prefix(id));

async function refresh(id) {
  const { texts, partial } = await fetchCodeInfo(id);
  if (!texts.length) throw new Error('FDA returned no records');
  const { tokens, ranges, all, open, by } = compactCodes(texts);
  return putChunked(prefix(id), tokens, chunks => ({ ranges, all, open: open || partial, by, first: chunks.map(c => c[0]) }));
}

// Read the lot lists of these recalls. One that fails keeps its old copy if it has one; with no copy at all the gate
// treats the recall as "can't tell" and asks a person.
export async function refreshCodes(ids, { force = false } = {}) {
  const todo = [...ids];
  const failed = [];
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    for (let id = todo.shift(); id; id = todo.shift()) {
      try {
        const have = force ? null : await codesInfo(id);
        if (!have || Date.now() - Date.parse(have.savedAt) > FRESH_MS) await refresh(id);
      } catch (e) { console.warn('lot list', id, String(e.message || e)); failed.push(id); }
    }
  }));
  return { read: ids.length - failed.length, failed };
}

// Which of these recorded lots are in the stored list?
export async function lotsFound(id, info, lots) {
  const found = new Set();
  if (!info?.first?.length) return found;
  const cache = new Map();
  const chunkFor = token => { let i = info.first.length - 1; while (i > 0 && info.first[i] > token) i--; return i; };
  for (const lot of lots) {
    for (const form of lotForms(lot)) {
      const i = chunkFor(form);
      if (!cache.has(i)) cache.set(i, new Set((await kvs.get(`${prefix(id)}:${i}`)) || []));
      if (cache.get(i).has(form)) { found.add(lot); break; }
    }
  }
  return found;
}
