// Release gate rules: may this lot of finished product be released, given the component lots written on its ticket and
// the FDA recalls that match our parts list? Pure functions: the caller loads the data, this decides.
//
// Two kinds of hold. HARD: a component lot is on FDA's recalled list. Nobody can sign that away; the lot has to come out.
// SOFT: we can't tell (FDA says "all lots", lists no lots, or the ticket has no lot for that part). A named person can
// sign with a reason, and the signature only covers exactly what they were shown.
import { adfLines, componentLots, judgeLot, lotForms } from './lots.js';

export const MAX_AGE_DAYS = 3;
const DAY = 86400000;
const LOT_WORDS = /\b(?:lots?|batch(?:es)?|release|disposition)\b/i;
const LOT_RELEASE = /\b(?:release|ship|disposition)\b.*\b(?:lot|batch)\b|\b(?:lot|batch)\b.*\b(?:release|disposition)\b/i;

const up = s => String(s || '').trim().toUpperCase();
const squash = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const has = (hay, needle) => needle.length > 3 && ` ${hay} `.includes(` ${needle} `);

// Jira issue JSON -> the few things the gate reads. `description` may be newer than the issue (a transition screen).
export function readIssue(issue, description) {
  const f = issue?.fields || {};
  const near = [...(f.issuelinks || []).map(l => (l?.outwardIssue || l?.inwardIssue)?.key), f.parent?.key, ...(f.subtasks || []).map(s => s?.key)];
  return {
    key: up(issue?.key), summary: f.summary || '', labels: f.labels || [], neighbours: near.filter(Boolean).map(up),
    status: f.status?.name || '', done: f.status?.statusCategory?.key === 'done', lines: adfLines(description ?? f.description),
  };
}

// What is this ticket? 'exempt' (a CAPA or a product record), 'out' (nothing to do with our parts), 'lot' (check it),
// or 'untied' (it says it releases a lot but we can't tell what's in it).
export function scopeIssue(issue, parts) {
  if (issue.labels.includes('recall-watch')) return { kind: 'exempt', why: 'This is a recall CAPA, not a lot.' };
  if (parts.some(p => up(p.jiraKey) === issue.key)) return { kind: 'exempt', why: 'This is a product record, not a lot.' };
  const summary = squash(issue.summary);
  const linked = new Set(), named = new Set();
  for (const p of parts) {
    if (p.jiraKey && issue.neighbours.includes(up(p.jiraKey))) linked.add(p.product);
    else if (has(summary, squash(p.product))) named.add(p.product);
  }
  const products = [...(linked.size ? linked : named)];
  const lots = componentLots(issue.lines, parts.map(p => p.id));
  if (!products.length && !lots.size) {
    return LOT_RELEASE.test(issue.summary) ? { kind: 'untied', products, lots, why: 'This looks like a lot release, but it isn\'t tied to a product.' }
      : { kind: 'out', products, lots, why: 'Nothing on this ticket ties it to your parts list.' };
  }
  if (!lots.size && !LOT_WORDS.test(issue.summary)) return { kind: 'out', products, lots, why: 'Linked to a product, but it doesn\'t release a lot.' };
  // The product's own parts, plus any part number written on the ticket that belongs to something else.
  const mine = parts.filter(p => products.includes(p.product));
  const have = new Set(mine.map(p => p.id));
  const extra = parts.filter(p => lots.has(p.id) && !have.has(p.id));
  return { kind: 'lot', products, lots, parts: [...mine, ...extra].filter((p, i, a) => a.findIndex(x => x.id === p.id) === i) };
}

// Every (recall, part) pair worth checking on this ticket. `matches` are the recalls from the last FDA check.
export function planChecks(scope, matches) {
  if (scope.kind !== 'lot') return [];
  const wanted = new Map(scope.parts.map(p => [p.id, p]));
  const out = [];
  for (const m of matches) {
    if (m.level !== 'high' && m.level !== 'review') continue;
    const seen = new Set();
    for (const mp of m.parts || []) {
      const p = wanted.get(mp.id);
      if (!p || seen.has(mp.id)) continue;
      seen.add(mp.id);
      out.push({ recall: m, part: p, level: mp.level || m.level, lots: scope.lots.get(mp.id) || [] });
    }
  }
  return out;
}

const RANK = { listed: 4, all: 3, unclear: 2, 'no-lot': 2, 'not-listed': 0 };

// Judge one pair. `lookup` = { info, found:Set of recorded lots that are in FDA's list }.
export function judgePair(pair, lookup, state) {
  const { recall, part, lots, level } = pair;
  const each = lots.map(lot => ({ lot, ...judgeLot(lookup?.info, !!lookup?.found?.has(lot), lot) }));
  const worst = each.reduce((a, b) => (!a || RANK[b.verdict] > RANK[a.verdict] ? b : a), null)
    || { lot: null, verdict: lookup?.info?.all ? 'all' : 'no-lot', why: lookup?.info?.all ? 'FDA says all lots are affected' : 'no lot number is recorded for this part' };
  const listed = each.filter(e => e.verdict === 'listed').map(e => e.lot);
  // Dismissed or low-confidence recalls don't stop work on a guess. A lot on FDA's list always does.
  const quiet = level !== 'high' || state?.status === 'dismissed';
  const hold = worst.verdict === 'listed' ? 'hard' : worst.verdict === 'not-listed' || quiet ? null : 'soft';
  return {
    recallId: recall.id, event: recall.event || null, firm: recall.firm, posted: recall.posted, title: recall.title, level, dismissed: state?.status === 'dismissed',
    capaKey: state?.jiraKey || null, partId: part.id, part: part.description, supplier: part.supplier, product: part.product,
    lots, listed, verdict: worst.verdict, why: worst.why, hold, sig: `${recall.id}|${part.id}|${worst.verdict}|${lots.map(l => lotForms(l)[0] || l).sort().join(',')}`,
  };
}

// Is the stored FDA data good enough to decide on? Returns a reason when it isn't.
export function dataProblem({ parts, partsMeta, matchesMeta, now }) {
  if (!parts.length) return 'no parts list is loaded in Recall Watch yet';
  if (!matchesMeta?.savedAt) return 'no check against FDA has finished yet';
  if (matchesMeta.partsSavedAt && partsMeta?.savedAt && matchesMeta.partsSavedAt !== partsMeta.savedAt) return 'the parts list changed after the last FDA check';
  const age = (now - Date.parse(matchesMeta.savedAt)) / DAY;
  if (!(age <= MAX_AGE_DAYS)) return `the last good FDA check was ${Math.floor(age)} days ago`;
  return null;
}

const firmName = s => String(s || '').replace(/[.,\s]+$/, '');

// Jira shows these in a small flag that fits about 170 characters, so: what stopped it, which recall, what to do.
const line = c => (c.hold === 'hard'
  ? `Lot ${c.listed.join(', ')} of ${c.partId} is on FDA's recalled list (recall ${c.recallId}, ${firmName(c.firm)}).`
  : `${c.partId}: ${c.why} (recall ${c.recallId}, ${firmName(c.firm)}).`);

function message(state, holds, extra) {
  if (state === 'hold') {
    const top = holds.filter(c => c.hold === 'hard');
    const more = holds.length - Math.min(top.length, 2);
    return `Recall Watch stopped this release. ${top.slice(0, 2).map(line).join(' ')}${more > 0 ? ` ${more} more in the panel.` : ''} Record a different lot in the Recall Watch panel, then try again.`;
  }
  if (state === 'sign') {
    return `Recall Watch needs a person to check this lot first. ${holds.slice(0, 2).map(line).join(' ')}${holds.length > 2 ? ` ${holds.length - 2} more in the panel.` : ''} Record the lot number or sign it off in the Recall Watch panel.`;
  }
  if (state === 'stopped') return `Recall Watch can't check this release because ${extra}. Open Recall Watch, press "Check now", then try again.`;
  if (state === 'untied') return 'Recall Watch can\'t tell what is in this lot. Link the ticket to its product record, or write the part and lot numbers in the description, then try again.';
  return '';
}

// The decision. `lookups` is a Map recallId -> { info, found }, `signature` is the stored sign-off (or null).
export function decide({ scope, pairs, lookups, states, signature, problem }) {
  if (scope.kind === 'exempt' || scope.kind === 'out') return { state: 'out', pass: true, headline: scope.why, message: '', checks: [], products: scope.products || [] };
  if (problem) return { state: 'stopped', pass: false, headline: `Can't check: ${problem}`, message: message('stopped', [], problem), checks: [], products: scope.products || [] };
  if (scope.kind === 'untied') return { state: 'untied', pass: false, headline: scope.why, message: message('untied'), checks: [], products: [] };

  const checks = pairs.map(p => judgePair(p, lookups.get(p.recall.id), states[p.recall.id]))
    .sort((a, b) => ({ hard: 2, soft: 1 }[b.hold] || 0) - ({ hard: 2, soft: 1 }[a.hold] || 0) || RANK[b.verdict] - RANK[a.verdict] || String(b.posted).localeCompare(String(a.posted)));
  const hard = checks.filter(c => c.hold === 'hard');
  const soft = checks.filter(c => c.hold === 'soft');
  const base = { checks, products: scope.products, partCount: scope.parts.length, toSign: soft.map(c => c.sig) };
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  if (hard.length) {
    const lots = [...new Set(hard.flatMap(c => c.listed))];
    return { ...base, state: 'hold', pass: false, canSign: false, headline: `${n(lots.length, 'component lot')} on FDA's recalled list: ${lots.join(', ')}`, message: message('hold', [...hard, ...soft]) };
  }
  if (soft.length) {
    const signed = signature && soft.every(c => (signature.keys || []).includes(c.sig));
    if (signed) return { ...base, state: 'signed', pass: true, canSign: false, headline: signature.reason, message: '' };
    return { ...base, state: 'sign', pass: false, canSign: true, lapsed: !!signature, headline: `${n(soft.length, 'recall')} can't be ruled out by lot number`, message: message('sign', soft) };
  }
  const ok = checks.filter(c => c.verdict === 'not-listed').length;
  return { ...base, state: 'clear', pass: true, canSign: false, message: '',
    headline: ok ? `${n(ok, 'matching recall')} checked; none lists these lots` : 'No current recall affects the parts in this lot' };
}

// Badge shown on the ticket panel. Types are the ones Jira's lozenge accepts.
export const BADGE = {
  hold: { label: 'ON HOLD', type: 'removed' }, sign: { label: 'NEEDS SIGN-OFF', type: 'moved' }, untied: { label: 'CAN\'T TELL', type: 'moved' },
  stopped: { label: 'NOT CHECKED', type: 'moved' }, signed: { label: 'SIGNED OFF', type: 'inprogress' }, clear: { label: 'CLEAR', type: 'success' }, out: { label: 'NOT A LOT', type: 'default' },
};
