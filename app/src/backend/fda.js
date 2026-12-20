// openFDA device recall API (public, no key). One page of 1000 records can be 30 MB because code_info lists every
// lot number, so records are slimmed as each page arrives and only identifier tokens we care about are kept.
import api from '@forge/api';

const BASE = 'https://api.fda.gov/device/recall.json';
const PAGE = 500;
const KEEP = ['cfres_id', 'product_res_number', 'res_event_number', 'event_date_posted', 'event_date_initiated',
  'recall_status', 'recalling_firm', 'product_code', 'k_numbers', 'product_description', 'reason_for_recall',
  'root_cause_description', 'action', 'product_quantity'];

const day = d => d.toISOString().slice(0, 10);

export function windowFor(lookbackDays, now = new Date()) {
  const from = new Date(now.getTime() - lookbackDays * 86400000);
  return { from: day(from), to: day(now) };
}

// Keep only code_info tokens that equal one of our supplier part numbers (squashed), so identifier matching still works.
export function slim(r, wantedIds) {
  const o = {};
  for (const k of KEEP) if (r[k] !== undefined) o[k] = r[k];
  o.product_description = String(o.product_description || '').slice(0, 4000);
  o.reason_for_recall = String(o.reason_for_recall || '').slice(0, 3000);
  if (wantedIds.size && r.code_info) {
    const hits = String(r.code_info).split(/[\s,;:()[\]"'/]+/).filter(t => wantedIds.has(t.toUpperCase().replace(/[^A-Z0-9]/g, '')));
    if (hits.length) o.code_info = [...new Set(hits)].join(' ');
  }
  return o;
}

async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    const res = await api.fetch(url);
    if (res.status === 404) return { meta: { results: { total: 0 } }, results: [] }; // openFDA: no matches
    if (res.ok) return res.json();
    if (i >= tries) throw new Error(`openFDA returned ${res.status}`);
    await new Promise(r => setTimeout(r, 2000 * i));
  }
}

// Fetch every recall posted in the window. Returns slimmed records and the total openFDA reported.
export async function fetchRecalls({ from, to }, wantedIds = new Set(), onPage = () => {}) {
  const search = `event_date_posted:[${from}+TO+${to}]`;
  const out = [];
  let total = Infinity;
  for (let skip = 0; skip < total && skip <= 25000; skip += PAGE) {
    const json = await getJson(`${BASE}?search=${search}&limit=${PAGE}&skip=${skip}`);
    total = json.meta?.results?.total ?? 0;
    for (const r of json.results || []) out.push(slim(r, wantedIds));
    await onPage(out.length, total);
  }
  return { records: out, total: total === Infinity ? 0 : total };
}
