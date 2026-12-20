// Downloads the openFDA device recalls used by the accuracy test into ../data/recalls_<year>.json.
// Usage: node eval/fetch_data.mjs 2025 2026   (public API, no key; about 6,000 records for the two years)
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = 'https://api.fda.gov/device/recall.json';
const KEEP = ['cfres_id', 'product_res_number', 'res_event_number', 'event_date_posted', 'event_date_initiated',
  'recall_status', 'recalling_firm', 'product_code', 'k_numbers', 'product_description', 'reason_for_recall',
  'root_cause_description', 'action', 'product_quantity'];
const slim = r => Object.fromEntries(KEEP.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
const pad = n => String(n).padStart(2, '0');

async function getPage(from, to, skip) {
  const url = `${BASE}?search=event_date_posted:[${from}+TO+${to}]&limit=1000&skip=${skip}`;
  for (let i = 1; ; i++) {
    const res = await fetch(url);
    if (res.status === 404) return { total: 0, results: [] };
    if (res.ok) { const j = await res.json(); return { total: j.meta.results.total, results: j.results }; }
    if (i >= 3) throw new Error(`openFDA ${res.status} for ${url}`);
    await new Promise(r => setTimeout(r, 2000 * i));
  }
}

const out = new URL('../data/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const year of process.argv.slice(2)) {
  const all = [];
  // One month at a time keeps every query well under openFDA's skip limit.
  for (let m = 1; m <= 12; m++) {
    const from = `${year}-${pad(m)}-01`;
    const to = `${year}-${pad(m)}-${new Date(Date.UTC(+year, m, 0)).getUTCDate()}`;
    for (let skip = 0; ; skip += 1000) {
      const { total, results } = await getPage(from.replaceAll('-', ''), to.replaceAll('-', ''), skip);
      all.push(...results.map(slim));
      if (skip + 1000 >= total) break;
    }
  }
  writeFileSync(new URL(`recalls_${year}.json`, out), JSON.stringify(all));
  console.log(year, all.length, 'recalls');
}
