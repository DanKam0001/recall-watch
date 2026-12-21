// UI resolvers for the Jira global page. Anyone who can open the page can review and raise CAPAs (Jira checks
// their create permission); changing the parts list or settings needs Jira admin.
import Resolver from '@forge/resolver';
import { parseCsv, validateRows, REQUIRED_COLUMNS, OPTIONAL_COLUMNS } from '../engine/csv';
import { parseParts } from '../engine/match';
import { SAMPLE_BOM_CSV, SAMPLE_BOM_NAME } from '../sample/sampleBom';
import { GATE_SIGNERS, getChunked, getMeta, getSettings, getSync, LOOKBACK_OPTIONS, putChunked, saveSettings, updateState, getState } from '../backend/store';
import { requestSync } from '../backend/sync';
import { createCapa, isJiraAdmin, listProjects } from '../backend/jira';
import { listRows, matchDetail } from '../backend/views';
import { cloudIdOf, productKeys, productWork } from '../backend/graph';
import { createDemoWork, isSampleWithoutKeys } from '../backend/demo';
import { checkLot, gateBoard, gatePanel, lotListInfo, reachLots, replaceLot, signRelease } from '../backend/gate';

const resolver = new Resolver();
const MAX_CSV = 2_000_000;
const MAX_ROWS = 5000;
const ID = /^[A-Za-z0-9-]{1,40}$/;
const DISMISS_REASONS = ['Not our part or lot', 'Different product from the same firm', 'Lots never received', 'Already handled', 'Other'];

const fail = msg => { const e = new Error(msg); e.userFacing = true; throw e; };
const accountOf = ctx => ctx?.accountId || null;
const checkId = id => (ID.test(String(id || '')) ? String(id) : fail('Bad recall id.'));
async function requireAdmin() { if (!(await isJiraAdmin())) fail('Only Jira admins can change the parts list or settings.'); }

// Wrap each resolver so errors reach the UI as { error } instead of an opaque failure.
const define = (name, fn) => resolver.define(name, async req => {
  try { return await fn(req); } catch (e) {
    console.error(name, e);
    return { error: e.userFacing ? e.message : `Something went wrong (${name}). ${String(e.message || '').slice(0, 160)}` };
  }
});

define('getOverview', async () => {
  const [settings, partsMeta, sync, list, clearedMeta, isAdmin] = await Promise.all([
    getSettings(), getMeta('parts'), getSync(), listRows(), getMeta('cleared'), isJiraAdmin()]);
  return { settings, partsMeta, sync, rows: list.rows, matchesMeta: list.meta, clearedCount: clearedMeta?.count || 0,
    isAdmin, lookbackOptions: LOOKBACK_OPTIONS, dismissReasons: DISMISS_REASONS };
});

define('getSync', () => getSync());

define('getMatch', async ({ payload }) => {
  const id = checkId(payload?.id);
  const m = (await matchDetail(id)) || fail('That recall is no longer in the current matches.');
  return { ...m, lotList: await lotListInfo(id) };
});

// ---------- release gate ----------
// On a work item the key always comes from Jira's own context, never from the page, so one ticket can't act on another.
const issueKeyOf = ctx => ctx?.extension?.issue?.key || fail('Open this from a Jira work item.');
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

define('getGate', ({ context }) => gatePanel(issueKeyOf(context)));

define('signGate', ({ payload, context }) => signRelease(issueKeyOf(context), accountOf(context), clip(payload?.reason, 500), payload?.seen));

define('replaceLot', ({ payload, context }) => replaceLot(issueKeyOf(context), accountOf(context),
  { partId: clip(payload?.partId, 80), oldLot: clip(payload?.oldLot, 60), newLot: clip(payload?.newLot, 60) }));

define('getGateBoard', ({ context }) => gateBoard(cloudIdOf(context)));

define('checkLot', ({ payload }) => checkLot({ recallId: checkId(payload?.id), lot: clip(payload?.lot, 60) }));

// Teamwork Graph: open work linked to each affected product's Jira record (needs a jira_key column in the parts list).
define('getProductWork', async ({ payload, context }) => {
  const m = (await matchDetail(checkId(payload?.id))) || fail('That recall is no longer in the current matches.');
  const { items: parts } = await getChunked('parts');
  const products = productKeys(parts, m.products || []);
  if (!products.length) return { products: [], lots: [], noKeys: true };
  const work = await productWork(products, cloudIdOf(context));
  // The lot releases around these products, judged by the release gate's own check. If that read fails, the linked
  // work still shows and the reach view says the lots couldn't be checked.
  const reach = await reachLots(work).catch(e => ({ lots: [], problem: String(e.message || e).slice(0, 160) }));
  return { products: work, lots: reach.lots, lotProblem: reach.problem || null };
});

define('getCleared', async () => {
  const { items, meta } = await getChunked('cleared');
  return { meta, items: items.slice(0, 500) };
});

define('getParts', async () => {
  const { items, meta } = await getChunked('parts');
  return { meta, canMakeDemoWork: isSampleWithoutKeys(meta, items, SAMPLE_BOM_NAME), items: items.map(p => ({ id: p.id, product: p.product, description: p.description, supplier: p.supplier,
    supplierPart: p.supplierPart, kNumber: p.kNumber, jiraKey: p.jiraKey })), columns: { required: REQUIRED_COLUMNS, optional: OPTIONAL_COLUMNS } };
});

async function storeParts(csv, name, accountId) {
  if (typeof csv !== 'string' || !csv.trim()) fail('Paste or upload a CSV first.');
  if (csv.length > MAX_CSV) fail('That file is over 2 MB. Split it or remove unused columns.');
  if (csv.startsWith('PK') || /\u0000/.test(csv) || (csv.match(/�/g) || []).length > 20) {
    fail('That looks like an Excel or other binary file, not CSV. In Excel use File > Save As > CSV UTF-8, then upload that.');
  }
  const rows = parseCsv(csv);
  const problems = validateRows(rows);
  if (problems.length) fail(problems.join(' '));
  if (rows.length > MAX_ROWS) fail(`That list has ${rows.length.toLocaleString("en-US")} rows; the limit is ${MAX_ROWS.toLocaleString("en-US")}.`);
  const parts = parseParts(rows);
  if (!parts.length) fail('No rows had a part description.');
  const meta = await putChunked('parts', parts, { name: String(name || 'Parts list').slice(0, 120), uploadedBy: accountId,
    products: [...new Set(parts.map(p => p.product))].length, suppliers: [...new Set(parts.map(p => p.supplier))].length });
  const sync = await requestSync('parts-updated', accountId);
  return { partsMeta: meta, sync };
}

define('saveParts', async ({ payload, context }) => {
  await requireAdmin();
  return storeParts(payload?.csv, payload?.name, accountOf(context));
});

define('loadSampleParts', async ({ context }) => {
  await requireAdmin();
  return storeParts(SAMPLE_BOM_CSV, SAMPLE_BOM_NAME, accountOf(context));
});

// Trial sites: make demo Jira records for the sample products so the linked-work panel has something to show.
define('createDemoWork', async ({ context }) => {
  await requireAdmin();
  const { capaProject } = await getSettings();
  if (!capaProject) fail('Choose a Jira project in Settings first. The demo work items go there, next to your CAPAs.');
  return createDemoWork(capaProject, SAMPLE_BOM_NAME, accountOf(context));
});

define('getSampleCsv', () => ({ csv: SAMPLE_BOM_CSV, name: SAMPLE_BOM_NAME }));

define('saveSettings', async ({ payload, context }) => {
  await requireAdmin();
  const patch = {};
  if (payload?.capaProject !== undefined) {
    const k = String(payload.capaProject || '').toUpperCase();
    if (k && !/^[A-Z][A-Z0-9_]{0,19}$/.test(k)) fail('Bad project key.');
    patch.capaProject = k;
  }
  if (payload?.capaIssueType !== undefined) patch.capaIssueType = String(payload.capaIssueType || '').slice(0, 60);
  const before = await getSettings();
  if (payload?.lookbackDays !== undefined) {
    const d = Number(payload.lookbackDays);
    if (!LOOKBACK_OPTIONS.includes(d)) fail('Pick one of the offered look-back periods.');
    patch.lookbackDays = d;
  }
  if (payload?.gateSigners !== undefined) {
    if (!GATE_SIGNERS.includes(payload.gateSigners)) fail('Pick who can sign off a release.');
    patch.gateSigners = payload.gateSigners;
  }
  const settings = await saveSettings(patch);
  const sync = patch.lookbackDays && patch.lookbackDays !== before.lookbackDays ? await requestSync('lookback-changed', accountOf(context)) : null;
  return { settings, sync };
});

define('syncNow', async ({ context }) => requestSync('manual', accountOf(context)));

define('getProjects', () => listProjects());

define('createCapa', async ({ payload, context }) => {
  const id = checkId(payload?.id);
  const projectKey = payload?.projectKey ? String(payload.projectKey).toUpperCase() : undefined;
  if (projectKey && !/^[A-Z][A-Z0-9_]{0,19}$/.test(projectKey)) fail('Bad project key.');
  return createCapa(id, accountOf(context), { projectKey });
});

define('dismiss', async ({ payload, context }) => {
  const id = checkId(payload?.id);
  const reason = DISMISS_REASONS.includes(payload?.reason) ? payload.reason : fail('Pick a reason.');
  const note = String(payload?.note || '').slice(0, 500);
  const cur = await getState(id);
  if (cur.status === 'capa') fail(`This recall already has CAPA ${cur.jiraKey}; close it in Jira instead.`);
  return updateState(id, { status: 'dismissed', dismissReason: reason, dismissNote: note },
    { at: new Date().toISOString(), by: accountOf(context), action: 'dismissed', note: note ? `${reason}: ${note}` : reason });
});

define('reopen', async ({ payload, context }) => {
  const id = checkId(payload?.id);
  const cur = await getState(id);
  if (cur.status !== 'dismissed') fail('Only dismissed recalls can be reopened.');
  return updateState(id, { status: 'new', dismissReason: null, dismissNote: null },
    { at: new Date().toISOString(), by: accountOf(context), action: 'reopened' });
});

export const handler = resolver.getDefinitions();
