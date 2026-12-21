// Replay every supplier-to-kit-maker cascade we could find in two years of FDA data: would Recall Watch have flagged the
// supplier's own recall before the kit maker recalled its kits, and does the matching beat a plain name search?
import { readFileSync, writeFileSync } from 'node:fs';
import { parseParts, matchRecalls, normName } from '../app/src/engine/match.js';

const here = new URL('.', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, here), 'utf8'));
const feeds = { device: [...load('recalls_2025.json'), ...load('recalls_2026.json')], drug: [...load('drugs_2025.json'), ...load('drugs_2026.json')] };
const recalls = [...feeds.device, ...feeds.drug];
const all = JSON.parse(readFileSync(new URL('cascades.json', here), 'utf8'));
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const first = ev => recalls.find(r => r.res_event_number === ev);
const isOwn = (firm, maker) => normName(firm).startsWith(normName(maker).split(' ').slice(0, 2).join(' '));

const rows = [];
for (const c of all.filter(c => c.supplier_events.length)) {
  const pool = recalls.filter(r => !isOwn(r.recalling_firm, c.kit_maker));
  const events = new Map();
  for (const m of matchRecalls(pool, parseParts([{ our_product: `${c.kit_maker} kit`, part_description: c.part, supplier: c.supplier }])))
    if (m.kind !== 'near-miss' && !events.has(m.event)) events.set(m.event, m);
  const hit = c.supplier_events.map(e => events.get(e)).find(Boolean);
  // Ablation: the same matcher without its table of who owns whom.
  const bare = parseParts([{ our_product: `${c.kit_maker} kit`, part_description: c.part, supplier: c.supplier }]).map(p => ({ ...p, names: [normName(c.supplier)] }));
  const noFamily = matchRecalls(pool.filter(r => c.supplier_events.includes(r.res_event_number)), bare).some(m => m.kind !== 'near-miss');
  // Baseline: search FDA for the supplier's name as it is written on the parts list.
  const key = normName(c.supplier);
  const named = new Set(pool.filter(r => ` ${normName(r.recalling_firm)} `.includes(` ${key} `)).map(r => r.res_event_number));
  const up = first(hit?.event || c.supplier_events[0]), down = first(c.kit_event);
  rows.push({
    case: `${c.supplier} ${c.part} -> ${c.kit_maker}`, kit_event: c.kit_event, feed: c.feed, supplier_event: hit?.event || c.supplier_events[0], fda_firm: up.recalling_firm,
    seen_while_building: !!c.seen_while_building, flagged: !!hit, without_company_families: noFamily, level: hit?.level || null, name_search_finds_it: c.supplier_events.some(e => named.has(e)),
    days_before_kit_recall_started: days(up.event_date_posted, down.event_date_initiated), days_before_kit_recall_posted: days(up.event_date_posted, down.event_date_posted),
    other_alerts: [...events.keys()].filter(e => !c.supplier_events.includes(e)).length,
    other_high: [...events.values()].filter(m => m.level === 'high' && !c.supplier_events.includes(m.event)).length,
    name_search_alerts: named.size,
  });
}
const hits = rows.filter(r => r.flagged);
const avg = k => +(rows.reduce((s, r) => s + r[k], 0) / rows.length).toFixed(1);
const out = {
  recalls_replayed: recalls.length, device_recalls: feeds.device.length, drug_recalls: feeds.drug.length,
  cascades_found: all.length, supplier_recall_in_fda_data: rows.length,
  flagged: hits.length, flagged_device: hits.filter(r => r.feed === 'device').length, flagged_drug: hits.filter(r => r.feed === 'drug').length,
  unseen_cases: rows.filter(r => !r.seen_while_building).length, unseen_flagged: hits.filter(r => !r.seen_while_building).length,
  flagged_without_company_families: rows.filter(r => r.without_company_families).length, flagged_high: hits.filter(r => r.level === 'high').length, name_search_flagged: rows.filter(r => r.name_search_finds_it).length,
  median_days_before_kit_recall_posted: median(hits.map(r => r.days_before_kit_recall_posted)),
  median_days_before_kit_recall_started: median(hits.map(r => r.days_before_kit_recall_started)),
  flagged_before_kit_recall_started: hits.filter(r => r.days_before_kit_recall_started > 0).length,
  other_alerts_per_part_2yrs: avg('other_alerts'), other_high_per_part_2yrs: avg('other_high'), name_search_alerts_per_part_2yrs: avg('name_search_alerts'),
  rows,
};
writeFileSync(new URL('cascade_results.json', here), JSON.stringify(out, null, 1));
const { rows: _, ...head } = out;
console.log(head);
for (const r of rows.filter(r => !r.flagged)) console.log('MISSED', r.feed, r.case, '|', r.supplier_event, r.fda_firm);
