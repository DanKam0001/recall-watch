// Release gate: reads one Jira work item and the stored FDA data, and decides with engine/gate.js.
// The workflow rule runs as the app (Jira gives a validator no user token to act with). Everything a person triggers from
// the panel, the dashboard or the agent runs as that person, so Jira's own permissions decide what they can see or change.
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { getChunked, getSettings, getState } from './store';
import { codesInfo, lotsFound } from './codes';
import { productWork } from './graph';
import { fdaUrl } from './jira';
import { decide, dataProblem, planChecks, readIssue, scopeIssue } from '../engine/gate.js';
import { judgeLot, setLot } from '../engine/lots.js';

const KEY = /^[A-Z][A-Z0-9_]{0,19}-\d{1,9}$/;
const LOT = /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9 ./_-]{1,39}$/;
const FIELDS = 'summary,description,labels,issuelinks,parent,subtasks,status';
const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };
const refuse = msg => { throw Object.assign(new Error(msg), { userFacing: true }); };
const gateKey = key => `gate:${key}`;

export const getGateRecord = async key => (await kvs.get(gateKey(key))) || { history: [] };

async function remember(key, entry, change = {}) {
  const cur = await getGateRecord(key);
  const next = { ...cur, ...change, history: [...(cur.history || []), { at: new Date().toISOString(), ...entry }].slice(-40) };
  await kvs.set(gateKey(key), next);
  return next;
}

// Parts and recalls are the same for every ticket, so the dashboard loads them once and checks many lots.
export async function loadBasis(now = Date.now()) {
  const [parts, matches, aged] = await Promise.all([getChunked('parts'), getChunked('matches'), getChunked('aged')]);
  return {
    parts: parts.items, matches: [...matches.items, ...aged.items], checkedAt: matches.meta?.savedAt || null, window: matches.meta?.window || null,
    problem: dataProblem({ parts: parts.items, partsMeta: parts.meta, matchesMeta: matches.meta, now }),
  };
}

async function evaluate(issue, basis, signature) {
  const scope = scopeIssue(issue, basis.parts);
  const pairs = basis.problem ? [] : planChecks(scope, basis.matches);
  const lotsOf = new Map();
  for (const p of pairs) lotsOf.set(p.recall.id, [...(lotsOf.get(p.recall.id) || []), ...p.lots]);
  const lookups = new Map();
  const states = {};
  await Promise.all([...lotsOf].map(async ([id, lots]) => {
    const [info, state] = await Promise.all([codesInfo(id), getState(id)]);
    states[id] = state;
    lookups.set(id, { info, found: await lotsFound(id, info, lots) });
  }));
  const d = decide({ scope, pairs, lookups, states, signature, problem: basis.problem });
  const urls = new Map(pairs.map(p => [p.recall.id, fdaUrl(p.recall)]));
  return { ...d, checks: d.checks.map(c => ({ ...c, fdaUrl: urls.get(c.recallId) })), checkedAt: basis.checkedAt };
}

async function fetchIssue(key, who) {
  const caller = who === 'app' ? api.asApp() : api.asUser();
  const r = await caller.requestJira(route`/rest/api/3/issue/${key}?fields=${FIELDS}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) refuse(r.status === 404 ? `${key} doesn't exist or you can't see it.` : `Jira returned ${r.status} for ${key}.`);
  return r.json();
}

export async function checkIssue(key, { who = 'user', description } = {}) {
  if (!KEY.test(key || '')) refuse('That is not a Jira work item key.');
  const [raw, basis, record] = await Promise.all([fetchIssue(key, who), loadBasis(), getGateRecord(key)]);
  const issue = readIssue(raw, description);
  return { key, summary: issue.summary, status: issue.status, done: issue.done, ...(await evaluate(issue, basis, record.signature)), record };
}

// Jira workflow validator. Anything that goes wrong here refuses the move: an unchecked lot must not slip through.
export async function validateRelease(payload) {
  const key = payload?.issue?.key;
  if (!key) return { result: true }; // the "Create" step: there is no work item to check yet
  try {
    const r = await checkIssue(key, { who: 'app', description: payload.modifiedFields?.description });
    if (r.state !== 'out') {
      await remember(key, { action: r.pass ? 'released' : 'stopped', state: r.state, by: payload.user?.accountId || null, note: r.headline })
        .catch(e => console.warn('gate log', String(e.message || e)));
    }
    return r.pass ? { result: true } : { result: false, errorMessage: r.message };
  } catch (e) {
    console.error('release gate', key, e);
    return { result: false, errorMessage: 'Recall Watch could not finish its recall check, so it stopped this move to be safe. Try again in a minute.' };
  }
}

// Badge on the ticket's Recall Watch panel.
export async function badgeFor(key) {
  try { return (await checkIssue(key, { who: 'app' })).state; } catch (e) { console.warn('gate badge', String(e.message || e)); return 'stopped'; }
}

async function may(permission, key) {
  const r = await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${key}&permissions=${permission}`, { headers: { Accept: 'application/json' } });
  return r.ok && !!(await r.json()).permissions?.[permission]?.havePermission;
}

export async function gatePanel(key) {
  const [r, settings] = await Promise.all([checkIssue(key), getSettings()]);
  const permission = settings.gateSigners === 'projectAdmin' ? 'ADMINISTER_PROJECTS' : 'EDIT_ISSUES';
  const [canEdit, maySign] = await Promise.all([may('EDIT_ISSUES', key), may(permission, key)]);
  return { ...r, canEdit, canSign: !!r.canSign && maySign, signers: settings.gateSigners };
}

const comment = (key, text) => api.asUser().requestJira(route`/rest/api/3/issue/${key}/comment`, { method: 'POST', headers: JSON_HEADERS,
  body: JSON.stringify({ body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } }) }).catch(() => null);

// A person clears the "can't tell" holds they were shown. If those changed since the panel loaded, they have to look again.
export async function signRelease(key, accountId, reason, seen) {
  const why = String(reason || '').trim().slice(0, 500);
  if (why.length < 10) refuse('Write a reason of at least 10 characters. It goes on the record.');
  const r = await gatePanel(key);
  if (r.state === 'hold') refuse('A lot on FDA\'s recalled list can\'t be signed off. Replace the lot instead.');
  if (r.state !== 'sign') refuse('There is nothing to sign on this work item now.');
  if (!r.canSign) refuse(r.signers === 'projectAdmin' ? 'Only a project admin can sign this off.' : 'You need edit permission on this work item to sign.');
  if (!Array.isArray(seen) || r.toSign.some(s => !seen.includes(s))) refuse('The checks changed while this was open. Reload the panel, then sign.');
  const signature = { by: accountId, at: new Date().toISOString(), reason: why, keys: r.toSign };
  await remember(key, { action: 'signed', by: accountId, note: why }, { signature });
  const what = r.checks.filter(c => c.hold === 'soft').map(c => `recall ${c.recallId} / ${c.partId}: ${c.why}`).join('; ');
  await comment(key, `Recall clearance signed in Recall Watch. Reason: ${why} (Covers ${what}.)`.slice(0, 2000));
  return gatePanel(key);
}

// Write a different component lot on the ticket (as the person doing it), then check again.
export async function replaceLot(key, accountId, { partId, oldLot, newLot }) {
  const lot = String(newLot || '').trim();
  if (!LOT.test(lot)) refuse('Enter a lot number: letters, digits and dashes, with at least one digit.');
  const [raw, { items: parts }] = await Promise.all([fetchIssue(key, 'user'), getChunked('parts')]);
  if (!parts.some(p => p.id === partId)) refuse('That part isn\'t in the parts list any more.');
  const description = setLot(raw.fields?.description, partId, oldLot || null, lot);
  if (!description) refuse('That lot isn\'t on the ticket any more. Reload the panel.');
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/${key}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ fields: { description } }) });
  if (!r.ok) refuse(r.status === 403 || r.status === 404 ? 'You don\'t have permission to edit this work item.' : `Jira refused the change (${r.status}).`);
  await remember(key, { action: 'lot-changed', by: accountId, note: `${partId}: ${oldLot || 'no lot'} to ${lot}` });
  return gatePanel(key);
}

// One lot against one recall, or against every current recall of a part.
export async function checkLot({ recallId, partId, lot }) {
  const value = String(lot || '').trim();
  if (!LOT.test(value)) refuse('Enter a lot number: letters, digits and dashes, with at least one digit.');
  const basis = await loadBasis();
  const hits = basis.matches.filter(m => (recallId ? m.id === recallId : m.level !== 'low' && m.parts.some(p => p.id === partId)));
  if (recallId && !hits.length) refuse('That recall is no longer in the current matches.');
  const results = await Promise.all(hits.map(async m => {
    const info = await codesInfo(m.id);
    const found = await lotsFound(m.id, info, [value]);
    return { recallId: m.id, firm: m.firm, posted: m.posted, title: m.title, level: m.level, lotsListed: info?.count || 0, ...judgeLot(info, found.has(value), value) };
  }));
  return { lot: value, problem: basis.problem, checkedAt: basis.checkedAt, results };
}

export async function lotListInfo(recallId) {
  const info = await codesInfo(recallId);
  return info ? { count: info.count, all: info.all, open: info.open, by: info.by, savedAt: info.savedAt } : null;
}

async function gateRecords() {
  const out = {};
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('gate:')).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) out[r.key.slice(5)] = r.value;
    cursor = page.nextCursor;
  } while (cursor && Object.keys(out).length < 1000);
  return out;
}

// Every lot release around some products' records (as the Teamwork Graph returned them), run through the same check the
// workflow rule uses, including lots that already went out. Work items that aren't lot releases are left out.
async function judgeNearby(work, basis, signatureOf) {
  const near = new Map();
  for (const p of work) for (const i of p.items) if (!i.capa && !near.has(i.key)) near.set(i.key, { ...i, product: p.product });
  const keys = [...near.keys()].slice(0, 100);
  if (!keys.length) return [];
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/bulkfetch`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ issueIdsOrKeys: keys, fields: FIELDS.split(',') }) });
  if (!r.ok) refuse(`Jira returned ${r.status} while reading the linked lots.`);
  const lots = [];
  for (const raw of (await r.json()).issues || []) {
    const issue = readIssue(raw);
    const v = await evaluate(issue, basis, await signatureOf(issue.key));
    if (v.state === 'out') continue;
    const product = near.get(issue.key).product;
    const waiting = work.find(w => w.product === product)?.items.filter(i => !i.done && /block/i.test(i.relation) && i.key !== issue.key) || [];
    lots.push({ key: issue.key, summary: issue.summary, status: issue.status, done: issue.done, product, state: v.state, headline: v.headline,
      checks: v.checks.filter(c => c.hold).map(c => ({ recallId: c.recallId, partId: c.partId, part: c.part, listed: c.listed, why: c.why, hold: c.hold, firm: c.firm, supplier: c.supplier })),
      orders: waiting.map(i => ({ key: i.key, summary: i.summary })) });
  }
  return lots;
}

// One recall's reach: the lot releases around its products, judged like the dashboard does. A data problem (no parts
// list, stale FDA check) is returned rather than thrown, so the rest of the view still shows.
export async function reachLots(work) {
  const basis = await loadBasis();
  if (basis.problem) return { lots: [], problem: basis.problem };
  return { lots: await judgeNearby(work, basis, async key => (await getGateRecord(key)).signature) };
}

// Dashboard: start from each product with a live recall, walk the Teamwork Graph from its record to the lots and orders
// around it, then run the same check on every lot, including the ones that already went out.
export async function gateBoard(cloudId) {
  const [basis, records] = await Promise.all([loadBasis(), gateRecords()]);
  const log = Object.entries(records).flatMap(([key, r]) => (r.history || []).map(h => ({ key, ...h }))).sort((a, b) => b.at.localeCompare(a.at));
  const stats = { stopped: log.filter(h => h.action === 'stopped').length, signed: log.filter(h => h.action === 'signed').length };
  if (basis.problem) return { problem: basis.problem, lots: [], products: [], log: log.slice(0, 30), stats, checkedAt: basis.checkedAt };

  const recallsOf = new Map();
  for (const m of basis.matches) if (m.level === 'high' && m.parts.length) for (const p of m.products) recallsOf.set(p, (recallsOf.get(p) || 0) + 1);
  const keyOf = new Map();
  for (const p of basis.parts) if (p.jiraKey && recallsOf.has(p.product) && !keyOf.has(p.product)) keyOf.set(p.product, String(p.jiraKey).trim().toUpperCase());
  const targets = [...keyOf].map(([name, jiraKey]) => ({ name, jiraKey })).sort((a, b) => recallsOf.get(b.name) - recallsOf.get(a.name));
  const work = await productWork(targets, cloudId, 12);
  const lots = await judgeNearby(work, basis, key => records[key]?.signature);
  const order = { hold: 0, stopped: 1, untied: 1, sign: 2, signed: 3, clear: 4 };
  lots.sort((a, b) => order[a.state] - order[b.state] || a.key.localeCompare(b.key, 'en', { numeric: true }));
  return { lots, products: work.map(w => ({ name: w.product, key: w.key, recalls: recallsOf.get(w.product), error: w.error || null, graphDown: !!w.graphDown })),
    unlinked: [...recallsOf.keys()].filter(p => !keyOf.has(p)), log: log.slice(0, 30), stats, checkedAt: basis.checkedAt };
}
