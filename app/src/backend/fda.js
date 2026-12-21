// openFDA recalls (public, no key), from both feeds: devices, and drugs, because kits also carry lidocaine, saline and
// prep pads. One page of 1000 records can be 30 MB because code_info lists every lot number, so records are slimmed as
// each page arrives and only identifier tokens we care about are kept.
import api from '@forge/api';
import { fromDrug } from '../engine/drug.js';

const DEVICE = 'https://api.fda.gov/device/recall.json';
const DRUG = 'https://api.fda.gov/drug/enforcement.json';
const PAGE = 500;
const KEEP = ['cfres_id', 'product_res_number', 'res_event_number', 'event_date_posted', 'event_date_initiated',
  'recall_status', 'recalling_firm', 'product_code', 'k_numbers', 'product_description', 'reason_for_recall',
  'root_cause_description', 'action', 'product_quantity', 'source'];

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

// Fetch every recall posted in the window, devices then drugs. Returns slimmed records and the totals openFDA reported.
export async function fetchRecalls({ from, to }, wantedIds = new Set(), onPage = () => {}) {
  const out = [];
  const totals = [];
  for (const [base, field, read] of [[DEVICE, 'event_date_posted', r => r], [DRUG, 'report_date', fromDrug]]) {
    const before = totals.reduce((a, b) => a + b, 0);
    let total = Infinity;
    for (let skip = 0; skip < total && skip <= 25000; skip += PAGE) {
      const json = await getJson(`${base}?search=${field}:[${from}+TO+${to}]&limit=${PAGE}&skip=${skip}`);
      total = json.meta?.results?.total ?? 0;
      for (const r of json.results || []) out.push(slim(read(r), wantedIds));
      await onPage(out.length, before + total);
    }
    totals.push(total === Infinity ? 0 : total);
  }
  return { records: out, total: totals[0] + totals[1], drugTotal: totals[1] };
}

// The full lot text of one recall event, which the main fetch drops. Up to 1,000 records a feed; `partial` says if that cut
// it short. FDA numbers device and drug events from one sequence, and one event can have records in both feeds.
export async function fetchCodeInfo(eventId) {
  const texts = [];
  let partial = false;
  for (const [base, field, read] of [[DEVICE, 'res_event_number', r => r], [DRUG, 'event_id', fromDrug]]) {
    let total = Infinity;
    for (let skip = 0; skip < total && skip < 1000; skip += 100) {
      const json = await getJson(`${base}?search=${field}:%22${encodeURIComponent(eventId)}%22&limit=100&skip=${skip}`);
      total = json.meta?.results?.total ?? 0;
      for (const r of json.results || []) texts.push(String(read(r).code_info || ''));
    }
    if (total > 1000) partial = true;
  }
  return { texts, partial };
}
