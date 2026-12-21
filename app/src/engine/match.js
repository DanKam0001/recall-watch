// Recall Watch matching engine: pure functions, no Forge imports, so it runs in tests and in Forge alike.
// Input: openFDA device recall records + the customer's parts list (one row per part per product).
// Output: matches with a kind, a confidence and plain-English reasons, plus near-misses we checked and cleared.
import { IDF_N, DF } from './idf.js';

const GENERIC = new Set(('inc incorporated llc ltd limited corp corporation co company gmbh plc sa sarl ag bv lp ' +
  'kg srl spa pty holdings holding group international intl usa us the of and a an de medical healthcare health ' +
  'technologies technology systems system products devices device industries manufacturing mfg global worldwide ' +
  'america americas north solutions labs laboratories').split(' '));

// Well-known corporate families. Users add their own aliases per supplier; these are defaults.
export const BUILTIN_ALIASES = {
  bd: ['becton dickinson', 'carefusion', 'bd switzerland', 'c r bard', 'bard access', 'bard peripheral'],
  medtronic: ['covidien', 'medtronic minimed'],
  'boston scientific': ['boston sci'],
  'cardinal health': ['cardinal'],
  'b braun': ['b braun medical', 'braun melsungen'],
  'icu medical': ['smiths medical'],
  baxter: ['hillrom', 'hill rom'],
  'zimmer biomet': ['zimmer', 'biomet'],
};

const STOP = new Set(('with without for from used use using into onto that this these those which were was are ' +
  'has have been being may might could would should will lot lots number numbers model models part parts code ' +
  'catalog cat ref item items unit units each pack box case kit kits set sets product products device devices ' +
  'labeled label labeling containing contain contains included include includes affected recall recalled ' +
  'due potential following other only also').split(' '));

export function normName(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/).filter(t => t && !GENERIC.has(t) && !/^\d+$/.test(t)).join(' ');
}

const stem = t => (t.length > 4 && t.endsWith('s') && !/(ss|is|us)$/.test(t) ? t.slice(0, -1) : t);

export function terms(s) {
  return [...new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter(t => t.length >= 4 && !STOP.has(t) && !/^\d+$/.test(t)).map(stem))];
}

const squash = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Whole-word phrase test on normalised text (both sides are space-separated lowercase tokens).
const hasWord = (text, phrase) => !!phrase && ` ${text} `.includes(` ${phrase} `);

// All names a supplier may appear under, normalised.
export function supplierNames(name, aliases = []) {
  const base = normName(name);
  const out = new Set([base, ...aliases.map(normName)]);
  for (const [k, v] of Object.entries(BUILTIN_ALIASES)) {
    const fam = [k, ...v].map(normName);
    if (fam.includes(base) || aliases.map(normName).some(a => fam.includes(a))) fam.forEach(f => out.add(f));
  }
  out.delete('');
  return [...out];
}

// Is the recalling firm one of this supplier's names? Compares distinctive words only ("CareFusion 303, Inc." -> "carefusion").
export function firmMatches(firm, names) {
  return names_match(normName(firm), names);
}
function names_match(f, names) {
  return names.find(n => f === n || hasWord(f, n) || (f && hasWord(n, f))) || null;
}

export function parseParts(rows) {
  return rows.filter(r => r.part_description || r.part_number).map((r, i) => ({
    id: r.part_number || `row${i + 1}`,
    product: r.our_product || '',
    productCode: (r.our_product_code || '').toUpperCase().trim(),
    jiraKey: (r.jira_key || '').trim(),
    description: r.part_description || '',
    supplier: r.supplier || '',
    names: supplierNames(r.supplier, String(r.supplier_aliases || '').split(/[;|]/).filter(Boolean)),
    ownAliases: String(r.supplier_aliases || '').split(/[;|]/).map(normName).filter(Boolean),
    supplierPart: squash(r.supplier_part_number),
    kNumber: squash(r.k_number),
    componentCode: (r.component_product_code || '').toUpperCase().trim(),
    terms: terms(r.part_description),
  }));
}

// Rare words carry more weight: sharing "veress" means far more than sharing "needle".
export const weight = t => Math.log((IDF_N + 1) / ((DF[t] || 1) + 1));

// Weighted share of the part's words that the recall also uses (0..1).
export function overlap(partTerms, termSet) {
  if (!partTerms.length) return { ratio: 0, hit: [] };
  const hit = partTerms.filter(x => termSet.has(x));
  const total = partTerms.reduce((a, t) => a + weight(t), 0);
  return { ratio: total ? hit.reduce((a, t) => a + weight(t), 0) / total : 0, hit };
}

// Per-recall features, computed once. Some records carry 100 KB+ of lot numbers in code_info, so never redo this per part.
const FEATURES = new WeakMap();
export function features(r) {
  let f = FEATURES.get(r);
  if (f) return f;
  // Words come from the description and reason only; code_info is lot/serial lists, used for identifier matching.
  const words = `${r.product_description || ''} ${r.reason_for_recall || ''}`;
  f = {
    firm: normName(r.recalling_firm),
    textNorm: ` ${normName(words)} `,
    termSet: new Set(terms(words)),
    // Identifier tokens (catalogue, REF, lot); compared whole, never as substrings of long number runs.
    idTokens: new Set(`${r.code_info || ''} ${r.product_description || ''}`.split(/[\s,;:()[\]"'/]+/).map(squash).filter(t => t.length >= 4)),
    kNums: (r.k_numbers || []).map(squash),
  };
  FEATURES.set(r, f);
  return f;
}

// Score one recall against one part. Returns null when nothing links them.
export function scorePart(recall, part) {
  const reasons = [];
  let score = 0, kind = null;
  const F = features(recall);
  const { kNums, idTokens } = F;
  const firmHit = names_match(F.firm, part.names);
  const mentionHit = firmHit ? null : part.names.find(n => n.length >= 2 && F.textNorm.includes(` ${n} `));
  const ov = overlap(part.terms, F.termSet);

  if (part.kNumber && kNums.includes(part.kNumber)) {
    score = 0.95; kind = 'direct';
    reasons.push(`Same FDA clearance number (${part.kNumber}) as your part ${part.id}`);
  }
  // A part number only counts when the supplier is also linked: bare numbers collide with lot and UDI codes.
  if (part.supplierPart.length >= 5 && (firmHit || mentionHit) && idTokens.has(part.supplierPart)) {
    score = Math.max(score, 0.97); kind = 'direct';
    reasons.push(`Your supplier part number ${part.supplierPart} is listed in the recall`);
  }
  if (firmHit) {
    const s = ov.ratio >= 0.5 ? 0.85 : ov.ratio >= 0.3 ? 0.6 : 0.35;
    if (s > score) { score = s; kind = kind || (s >= 0.6 ? 'supplier' : 'near-miss'); }
    // Say "part of the same company" when the match came through a corporate-family alias, not the supplier's own name.
    const own = [normName(part.supplier), ...part.ownAliases].includes(firmHit);
    reasons.push((own ? `Recalled by your supplier ${part.supplier} (FDA lists the firm as "${recall.recalling_firm}")`
      : `Recalled by ${recall.recalling_firm}, part of the same company group as your supplier ${part.supplier}`) +
      (ov.ratio >= 0.3 ? `; recall describes the same kind of item (${ov.hit.join(', ')})` : '; but a different product than the one you buy'));
  } else if (mentionHit && ov.ratio >= 0.5) {
    const s = 0.75;
    if (s > score) { score = s; kind = kind || 'supplier'; }
    reasons.push(`Recall names your supplier ${part.supplier} and the same kind of item (${ov.hit.join(', ')}); ` +
      `recalled by ${recall.recalling_firm}, which used it too`);
  }
  if (!kind && part.componentCode && recall.product_code === part.componentCode && ov.ratio >= 0.34) {
    score = 0.3; kind = 'near-miss';
    reasons.push(`Same type of component (FDA code ${part.componentCode}) from a different maker`);
  }
  return kind ? { kind, score, reasons, part } : null;
}

// Lookalike: a device of the same FDA type as one of our products was recalled.
export function scoreLookalike(recall, products) {
  const p = products.find(x => x.code && x.code === recall.product_code);
  if (!p) return null;
  return {
    kind: 'lookalike', score: 0.6, product: p,
    reasons: [`A device of the same type as your ${p.name} (FDA code ${p.code}) was recalled: check your risk file covers this failure`],
  };
}

export function productsOf(parts) {
  const m = new Map();
  for (const p of parts) if (p.product && !m.has(p.product)) m.set(p.product, { name: p.product, code: p.productCode, jiraKey: p.jiraKey });
  return [...m.values()];
}

export const LEVEL = s => (s >= 0.8 ? 'high' : s >= 0.55 ? 'review' : 'low');

// Match every recall against every part, then fold the per-product FDA records into one entry per recall event
// (one event often lists a dozen catalogue numbers). The strongest hit decides the kind; its reasons come first.
const RANK = { direct: 0, supplier: 1, lookalike: 2, 'near-miss': 3 };
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// A readable one-line title from FDA's free-text product description: first line, without "Brand Name:" or a
// trailing "labeled as follows:", and with the next line added when the first is too generic ("Procedure packs:").
const cleanLine = s => String(s || '').trim().replace(/^\s*(\(?\d+[).]\s*)/, '').replace(/^\s*brand names?:\s*/i, '')
  .replace(/[,;]?\s*(labell?ed|listed)?\s*(as follows|as)?\s*:\s*$/i, '').replace(/[,;]\s*$/, '').trim();
export function titleOf(desc) {
  const lines = String(desc || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  let t = lines[0] || '';
  if (t.split(/\s+/).length < 3 && lines[1]) t = `${t}: ${lines[1]}`;
  if ((t.match(/"/g) || []).length % 2) t = t.replace(/"/g, '');
  return clip(t, 160);
}

export function matchRecalls(recalls, parts) {
  const products = productsOf(parts);
  const events = new Map();
  for (const r of recalls) {
    const hits = parts.map(p => scorePart(r, p)).filter(Boolean);
    const look = scoreLookalike(r, products);
    if (look) hits.push(look);
    if (!hits.length) continue;
    const key = r.res_event_number || r.product_res_number || r.cfres_id;
    let e = events.get(key);
    if (!e) {
      e = { id: String(key), event: r.res_event_number, posted: r.event_date_posted, initiated: r.event_date_initiated,
        firm: r.recalling_firm, productCode: r.product_code, title: titleOf(r.product_description),
        reason: clip(r.reason_for_recall, 1200), rootCause: r.root_cause_description || '', action: clip(r.action, 600),
        status: r.recall_status, cfresId: r.cfres_id, ...(r.source ? { source: r.source } : {}), records: [], hits: [] };
      events.set(key, e);
    }
    if (e.records.length < 25) e.records.push({ res: r.product_res_number, cfresId: r.cfres_id, code: r.product_code,
      title: clip(r.product_description, 140), quantity: clip(r.product_quantity, 60) });
    e.recordCount = (e.recordCount || 0) + 1;
    e.hits.push(...hits);
  }
  const out = [];
  for (const e of events.values()) {
    const hits = e.hits.sort((a, b) => b.score - a.score || RANK[a.kind] - RANK[b.kind]);
    const top = hits[0];
    const real = hits.filter(h => h.kind !== 'near-miss');
    const shown = real.length ? real : hits;
    const partHits = real.filter(h => h.part);
    const lookHits = real.filter(h => h.kind === 'lookalike');
    const affected = new Map();
    for (const h of partHits) if (!affected.has(h.part.id)) affected.set(h.part.id, { ...h.part, level: LEVEL(h.score) });
    const prodNames = [...new Set([...partHits.map(h => h.part.product), ...lookHits.map(h => h.product.name)])].filter(Boolean);
    delete e.hits;
    out.push({
      ...e,
      kind: top.kind,
      confidence: Math.round(top.score * 100) / 100,
      level: top.kind === 'near-miss' ? 'cleared' : LEVEL(top.score),
      reasons: [...new Set(shown.flatMap(h => h.reasons))].slice(0, 8),
      parts: [...affected.values()].map(p => ({ id: p.id, description: p.description, supplier: p.supplier, product: p.product, level: p.level })),
      products: prodNames,
      jiraKeys: [...new Set(parts.filter(p => prodNames.includes(p.product)).map(p => p.jiraKey).filter(Boolean))],
    });
  }
  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.confidence - a.confidence || (b.posted > a.posted ? 1 : -1));
}
