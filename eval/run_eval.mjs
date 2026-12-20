// Accuracy test on real data: did Recall Watch flag the supplier's recall, how early, and how much other noise per part?
import { readFileSync, writeFileSync } from 'node:fs';
import { parseParts, matchRecalls, normName } from '../app/src/engine/match.js';

const here = new URL('.', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, here), 'utf8'));
const recalls = [...load('recalls_2025.json'), ...load('recalls_2026.json')];
const gt = JSON.parse(readFileSync(new URL('ground_truth.json', here), 'utf8')).cases;
const byEvent = ev => recalls.filter(r => r.res_event_number === ev);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

const rows = [];
let hits = 0, totalOther = 0;
for (const c of gt) {
  const parts = parseParts([{ our_product: `${c.kit_maker} kit`, part_description: c.part, supplier: c.supplier }]);
  const own = normName(c.kit_maker);
  const pool = recalls.filter(r => !normName(r.recalling_firm).includes(own.split(' ')[0]));
  const m = matchRecalls(pool, parts).filter(x => x.kind !== 'near-miss');
  const events = new Map();
  for (const x of m) if (!events.has(x.event)) events.set(x.event, x);
  const up = events.get(c.upstream_event);
  const upRec = byEvent(c.upstream_event)[0];
  const down = byEvent(c.downstream_event)[0];
  if (up) hits++;
  const other = [...events.values()].filter(x => x.event !== c.upstream_event);
  totalOther += other.length;
  rows.push({
    case: `${c.supplier} ${c.part} -> ${c.kit_maker}`,
    flagged: !!up, level: up?.level, confidence: up?.confidence, reason: up?.reasons[0],
    upstream_posted: upRec?.event_date_posted, downstream_initiated: down?.event_date_initiated, downstream_posted: down?.event_date_posted,
    days_before_kit_recall_initiated: upRec && down ? days(upRec.event_date_posted, down.event_date_initiated) : null,
    days_before_kit_recall_posted: upRec && down ? days(upRec.event_date_posted, down.event_date_posted) : null,
    other_alerts: other.length,
    other_sample: other.slice(0, 8).map(x => `${x.event} ${x.level} ${x.firm} | ${x.title.slice(0, 70)}`),
  });
}
const out = { recalls_scanned: recalls.length, cases: gt.length, flagged: hits, avg_other_alerts_per_part_2yrs: +(totalOther / gt.length).toFixed(1), rows };
writeFileSync(new URL('results.json', here), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
