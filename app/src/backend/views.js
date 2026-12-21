// Read models shared by the UI resolvers and the Rovo actions: stored matches merged with review state.
import { allStates, getChunked } from './store';
import { fdaUrl } from './jira';

const KIND_LABEL = { direct: 'Exact part', supplier: 'Your supplier', lookalike: 'Same device type', 'near-miss': 'Near miss' };
export const kindLabel = k => KIND_LABEL[k] || k;

export function row(m, s = {}) {
  return {
    id: m.id, event: m.event, posted: m.posted, firm: m.firm, title: m.title, kind: m.kind, kindLabel: kindLabel(m.kind),
    confidence: m.confidence, level: m.level, recordCount: m.recordCount, status: s.status || 'new',
    jiraKey: s.jiraKey || null, dismissReason: s.dismissReason || null, firstSeen: m.firstSeen,
    suppliers: [...new Set(m.parts.map(p => p.supplier))], products: m.products, why: m.reasons[0] || '',
    partCount: m.parts.length, recallStatus: m.status,
  };
}

export async function listRows() {
  const [{ items, meta }, states] = await Promise.all([getChunked('matches'), allStates()]);
  return { meta, rows: items.map(m => row(m, states[m.id])) };
}

export async function matchDetail(id) {
  const byId = x => x.id === String(id);
  // Strong matches that have left the look-back window still count for the release gate, so they can still be opened.
  const m = (await getChunked('matches')).items.find(byId) || (await getChunked('aged')).items.find(byId);
  if (!m) return null;
  const s = (await allStates())[m.id] || { status: 'new', history: [] };
  return { ...m, kindLabel: kindLabel(m.kind), fdaUrl: fdaUrl(m), state: s };
}

const norm = s => String(s || '').toLowerCase();

export function filterRows(rows, { level, status, supplier, product } = {}) {
  return rows.filter(r =>
    (!level || level === 'any' || r.level === level) &&
    (!status || status === 'any' || r.status === status) &&
    (!supplier || r.suppliers.some(x => norm(x).includes(norm(supplier))) || norm(r.firm).includes(norm(supplier))) &&
    (!product || r.products.some(x => norm(x).includes(norm(product)))));
}
