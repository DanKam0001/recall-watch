// Rovo actions (also exposed as rovo:mcp tools). Inputs come from an LLM, so every value is checked and clipped.
// GET actions only read. create-capa is the only write and Rovo asks the user to confirm it.
import { filterRows, listRows, matchDetail } from './views';
import { getChunked, getSync } from './store';
import { createCapa as createCapaIssue } from './jira';
import { cloudIdOf, productKeys, productWork } from './graph';
import { checkIssue, checkLot, lotListInfo } from './gate';

const clip = (s, n = 80) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const pick = (v, allowed) => (allowed.includes(clip(v, 20).toLowerCase()) ? clip(v, 20).toLowerCase() : undefined);
const ID = /^[A-Za-z0-9-]{1,40}$/;
const accountOf = (payload, context) =>
  context?.principal?.accountId || context?.accountId || payload?.context?.principal?.accountId || null;

const brief = r => ({ recallId: r.id, posted: r.posted, firm: r.firm, product: r.title, match: r.kindLabel,
  confidence: `${Math.round(r.confidence * 100)}%`, level: r.level, reviewStatus: r.status, jiraKey: r.jiraKey,
  yourSuppliers: r.suppliers, yourProducts: r.products, why: r.why });

async function syncNote() {
  const s = await getSync();
  if (s.state === 'never') return 'No sync has run yet: open Recall Watch in Jira and load a parts list.';
  return s.finishedAt ? `Last checked against FDA data ${s.finishedAt.slice(0, 10)} (${s.window?.from} to ${s.window?.to}).` : `Sync ${s.state}.`;
}

export async function listMatches(payload = {}) {
  const level = pick(payload.level, ['high', 'review', 'any']);
  const status = pick(payload.status, ['new', 'capa', 'dismissed', 'any']) || 'new';
  const { rows } = await listRows();
  const hits = filterRows(rows, { level, status, supplier: clip(payload.supplier), product: clip(payload.product) });
  return { note: await syncNote(), total: hits.length, shown: Math.min(hits.length, 25), matches: hits.slice(0, 25).map(brief) };
}

// Work already linked to each affected product's Jira record (Teamwork Graph, read as the asking user). Never lets a
// graph problem break the recall answer itself.
async function linkedWork(m, payload, context) {
  try {
    const { items: parts } = await getChunked('parts');
    const products = productKeys(parts, m.products || []);
    if (!products.length) return { note: 'No jira_key column in the parts list, so no linked work to show.' };
    const work = await productWork(products, cloudIdOf(payload?.context) || cloudIdOf(context));
    return work.map(p => ({ product: p.product, jiraKey: p.key, error: p.error || undefined,
      graphDown: p.graphDown || undefined,
      items: p.items.slice(0, 12).map(i => ({ key: i.key, summary: i.summary, status: i.status, done: i.done,
        relation: i.relation, isCapa: i.capa || undefined })) }));
  } catch (e) {
    return { note: `Linked work could not be read: ${String(e.message || e).slice(0, 120)}` };
  }
}

export async function getMatch(payload = {}, context = {}) {
  const id = clip(String(payload.recallId ?? ''), 40);
  if (!ID.test(id)) return { error: 'recallId must be the recall event number from list-recall-matches, e.g. 98765.' };
  const m = await matchDetail(id);
  if (!m) return { error: `Recall ${id} is not among the current matches.` };
  const [work, lotList] = await Promise.all([linkedWork(m, payload, context), lotListInfo(id)]);
  return {
    recallId: m.id, posted: m.posted, initiated: m.initiated, firm: m.firm, fdaProductCode: m.productCode, product: m.title,
    reasonForRecall: m.reason, rootCause: m.rootCause, firmAction: m.action, recallStatus: m.status, fdaNotice: m.fdaUrl,
    match: m.kindLabel, confidence: `${Math.round(m.confidence * 100)}%`, level: m.level, whyFlagged: m.reasons,
    yourAffectedParts: m.parts, yourProducts: m.products, fdaRecordCount: m.recordCount,
    reviewStatus: m.state.status, jiraKey: m.state.jiraKey || null, dismissReason: m.state.dismissReason || null,
    lotsOnFdaList: lotList ? { count: lotList.count, allLots: lotList.all, needsAPersonToRead: !!lotList.open || lotList.by !== 'lot' } : null,
    linkedWork: work,
  };
}

export async function supplierExposure(payload = {}) {
  const supplier = clip(payload.supplier);
  if (supplier.length < 2) return { error: 'Give a supplier name, e.g. "Medline".' };
  const { items: parts } = await getChunked('parts');
  const q = supplier.toLowerCase();
  const theirs = parts.filter(p => p.supplier.toLowerCase().includes(q) || p.names.some(n => n.includes(q)));
  const { rows } = await listRows();
  const recalls = filterRows(rows, { supplier, status: 'any' });
  return {
    supplier, partsFromSupplier: theirs.length,
    parts: theirs.slice(0, 50).map(p => ({ part: p.id, description: p.description, usedIn: p.product })),
    productsAtRisk: [...new Set(theirs.map(p => p.product))],
    recallMatches: recalls.slice(0, 25).map(brief), note: await syncNote(),
  };
}

export async function createCapa(payload = {}, context = {}) {
  const id = clip(String(payload.recallId ?? ''), 40);
  if (!ID.test(id)) return { error: 'recallId must be the recall event number from list-recall-matches.' };
  const projectKey = clip(payload.projectKey, 20).toUpperCase();
  try {
    const r = await createCapaIssue(id, accountOf(payload, context), { projectKey: /^[A-Z][A-Z0-9_]{0,19}$/.test(projectKey) ? projectKey : undefined });
    return { created: !r.existing, jiraKey: r.key, message: r.existing ? `A CAPA already exists: ${r.key}` : `Created ${r.key}` };
  } catch (e) {
    return { error: String(e.message || e).slice(0, 300) };
  }
}

const VERDICT = { hold: 'STOP: a component lot is on FDA\'s recalled list', sign: 'STOP until a person clears it', untied: 'STOP: can\'t tell what is in this lot',
  stopped: 'STOP: the recall check itself is out of date', signed: 'OK: cleared by a person who signed for it', clear: 'OK: no component lot is on a recall list', out: 'Not a lot release' };

// Same check as the workflow rule, read as the asking user. Never changes anything.
export async function checkLotRelease(payload = {}) {
  const key = clip(payload.workItemKey, 40).toUpperCase();
  const partNumber = clip(payload.partNumber), lotNumber = clip(payload.lotNumber, 60);
  try {
    if (key) {
      const r = await checkIssue(key);
      return { workItem: key, summary: r.summary, status: r.status, verdict: VERDICT[r.state], canRelease: r.state === 'out' ? undefined : r.pass, detail: r.headline,
        checks: r.checks.slice(0, 15).map(c => ({ part: c.partId, description: c.part, yourSupplier: c.supplier, lots: c.lots, recallId: c.recallId, recallingFirm: c.firm,
          posted: c.posted, result: c.why, stopsRelease: !!c.hold, capa: c.capaKey || undefined })),
        nextStep: { hold: 'Replace the recalled component lot on the ticket. It cannot be signed off.', sign: 'Record the missing lot number, or have a person sign with a reason in the Recall Watch panel on the ticket.' }[r.state], note: await syncNote() };
    }
    if (!partNumber || !lotNumber) return { error: 'Give a workItemKey, or both partNumber and lotNumber.' };
    const { items: parts } = await getChunked('parts');
    const part = parts.find(p => p.id.toLowerCase() === partNumber.toLowerCase());
    if (!part) return { error: `${partNumber} is not in the parts list.` };
    const r = await checkLot({ partId: part.id, lot: lotNumber });
    if (r.problem) return { error: `Can't check: ${r.problem}.` };
    return { part: part.id, description: part.description, yourSupplier: part.supplier, lot: r.lot, onRecallList: r.results.some(x => x.verdict === 'listed'),
      recallsChecked: r.results.map(x => ({ recallId: x.recallId, firm: x.firm, posted: x.posted, result: x.why, needsAPerson: x.verdict === 'all' || x.verdict === 'unclear' })), note: await syncNote() };
  } catch (e) {
    return { error: String(e.message || e).slice(0, 300) };
  }
}
