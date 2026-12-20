import { readFileSync } from 'node:fs';
import { matchRecalls, parseParts } from '../app/src/engine/match.js';
import { parseCsv } from '../app/src/engine/csv.js';
import { SAMPLE_BOM_CSV } from '../app/src/sample/sampleBom.js';
const root=new URL('../data/', import.meta.url);
const R=[...JSON.parse(readFileSync(new URL('recalls_2025.json', root))),...JSON.parse(readFileSync(new URL('recalls_2026.json', root)))].flat();
const since=process.argv[2]||'2025-12-20';
const recent=R.filter(r=>r.event_date_posted>=since);
const rows=parseCsv(SAMPLE_BOM_CSV);
const parts=parseParts(rows);
const t=Date.now();
const m=matchRecalls(recent, parts);
console.log('recalls',recent.length,'parts',parts.length,'ms',Date.now()-t);
const by={}; for(const x of m){by[x.kind+'/'+x.level]=(by[x.kind+'/'+x.level]||0)+1}
console.log(by);
for(const x of m.filter(x=>x.level!=="cleared")) console.log(x.level, x.confidence, x.kind, x.event, x.posted, x.recordCount+"rec", "|", x.firm.slice(0,26),"|", x.title.slice(0,50),"|", x.products.join("+").slice(0,40), "|", x.reasons[0].slice(0,120));
