// Downloads the openFDA recalls used by the accuracy tests: devices into ../data/recalls_<year>.json and drugs into
// ../data/drugs_<year>.json. Usage: node eval/fetch_data.mjs 2025 2026   (public API, no key)
import { mkdirSync, writeFileSync } from 'node:fs';
import { fromDrug } from '../app/src/engine/drug.js';

const FEEDS = [
  { file: 'recalls', base: 'https://api.fda.gov/device/recall.json', field: 'event_date_posted', read: r => slim(r) },
  { file: 'drugs', base: 'https://api.fda.gov/drug/enforcement.json', field: 'report_date', read: fromDrug },
];
const KEEP = ['cfres_id', 'product_res_number', 'res_event_number', 'event_date_posted', 'event_date_initiated',
  'recall_status', 'recalling_firm', 'product_code', 'k_numbers', 'product_description', 'reason_for_recall',
  'root_cause_description', 'action', 'product_quantity', 'code_info'];
const slim = r => Object.fromEntries(KEEP.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
const pad = n => String(n).padStart(2, '0');

async function getPage({ base, field }, from, to, skip) {
  const url = `${base}?search=${field}:[${from}+TO+${to}]&limit=1000&skip=${skip}`;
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
for (const year of process.argv.slice(2)) for (const feed of FEEDS) {
  const all = [];
  // One month at a time keeps every query well under openFDA's skip limit.
  for (let m = 1; m <= 12; m++) {
    const from = `${year}-${pad(m)}-01`;
    const to = `${year}-${pad(m)}-${new Date(Date.UTC(+year, m, 0)).getUTCDate()}`;
    for (let skip = 0; ; skip += 1000) {
      const { total, results } = await getPage(feed, from.replaceAll('-', ''), to.replaceAll('-', ''), skip);
      all.push(...results.map(feed.read));
      if (skip + 1000 >= total) break;
    }
  }
  writeFileSync(new URL(`${feed.file}_${year}.json`, out), JSON.stringify(all));
  console.log(year, feed.file, all.length);
}
