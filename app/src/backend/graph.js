// Teamwork Graph read: before anyone opens a new CAPA, show the work that already hangs off each affected
// product's Jira record (earlier CAPAs, supplier changes, lot releases waiting on it). Runs as the viewing user,
// so the graph only returns what that person may see.
import api, { route } from '@forge/api';

const KEY = /^[A-Z][A-Z0-9_]{0,19}-\d{1,9}$/;
const MAX_PRODUCTS = 4;

// One hierarchy read with no `kinds` filter: on the Preview graph a kinds filter (and BLOCKED_BY always) can fail
// with "In evaluation not implemented yet", while the unfiltered read (children, blocks and links together) holds up.
const ITEM = 'key summary webUrl status { name statusCategory { key } } assignee { name } issueType { name }';
export const PRODUCT_WORK_QUERY = `query recallwatch_productWork($id: ID!) {
  jiraWorkItemHierarchy(id: $id, first: 25) { edges { node { ... on JiraWorkItem { ${ITEM} } } } }
}`;

export const cloudIdOf = ctx => ctx?.cloudId || String(ctx?.installContext || '').split('/').pop() || null;

// How each neighbour relates to the product record, read from the record's own Jira fields ("blocks",
// "relates to", "sub-task"). The graph answer carries no relation name.
export function relationsOf(fields) {
  const rel = new Map();
  for (const l of fields?.issuelinks || []) {
    if (l?.outwardIssue?.key) rel.set(l.outwardIssue.key, l.type?.outward || 'linked');
    else if (l?.inwardIssue?.key) rel.set(l.inwardIssue.key, l.type?.inward || 'linked');
  }
  for (const s of fields?.subtasks || []) if (s?.key) rel.set(s.key, 'sub-task');
  if (fields?.parent?.key) rel.set(fields.parent.key, 'parent');
  return rel;
}

// `via` says where a row came from: 'graph' (the Teamwork Graph answered with it) or 'jira' (only the record's own
// Jira links had it), so the panel can show which is which.
const item = ({ key, summary, status, cat, type, assignee, relation, via }) => ({ key, summary: summary || '', status: status || '',
  cat: cat || null, done: cat === 'done', assignee: assignee || null, type: type || null, relation: relation || 'linked', via: via || 'graph',
  capa: /^CAPA\b/i.test(summary || '') || /\bCAPA\b/i.test(type || '') });

// Flatten one graph answer into a list, open work before done work, CAPAs flagged.
export function itemsFrom(data, relations = new Map()) {
  const seen = new Set();
  const items = [];
  for (const e of data?.jiraWorkItemHierarchy?.edges || []) {
    const n = e?.node;
    if (!n?.key || seen.has(n.key)) continue;
    seen.add(n.key);
    items.push(item({ key: n.key, summary: n.summary, status: n.status?.name, cat: n.status?.statusCategory?.key,
      type: n.issueType?.name, assignee: n.assignee?.name, relation: relations.get(n.key) }));
  }
  return items.sort((a, b) => Number(a.done) - Number(b.done));
}

// The record's own links, sub-tasks and parent, as Jira returned them. The Preview graph can be a step behind
// (a new link sometimes shows from one end only), so anything it has not returned yet is filled in from here.
export function jiraNeighbours(fields) {
  const rel = relationsOf(fields);
  const raw = [
    ...(fields?.issuelinks || []).map(l => l?.outwardIssue || l?.inwardIssue),
    ...(fields?.subtasks || []),
    fields?.parent,
  ].filter(i => i?.key);
  return raw.map(i => item({ key: i.key, summary: i.fields?.summary, status: i.fields?.status?.name,
    cat: i.fields?.status?.statusCategory?.key, type: i.fields?.issuetype?.name, relation: rel.get(i.key), via: 'jira' }));
}

export function mergeWork(graphItems, jiraItems) {
  const have = new Set(graphItems.map(i => i.key));
  const extra = [];
  for (const i of jiraItems) if (!have.has(i.key)) { have.add(i.key); extra.push(i); }
  return [...graphItems, ...extra].sort((a, b) => Number(a.done) - Number(b.done));
}

// The Preview graph answers HTTP 200 with an errors list when something is wrong. Its most common error is
// PERMISSION_RATE_LIMITED ("retry after a short delay", marked retryable), so wait a little longer before each new
// try, with some jitter so two products read at once don't retry in step.
export const GRAPH_WAITS_MS = [0, 700, 1600, 3000];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function askGraph(ari, { ask, waits = GRAPH_WAITS_MS, wait = sleep } = {}) {
  const call = ask || (() => api.asUser().requestTeamworkGraph(PRODUCT_WORK_QUERY, { id: ari }, 'recallwatch_productWork'));
  let last = null;
  for (let attempt = 0; attempt < waits.length; attempt++) {
    if (waits[attempt]) await wait(waits[attempt] + Math.floor(Math.random() * 300));
    const g = await call();
    const json = await g.json().catch(() => ({}));
    if (g.ok && !json.errors?.length && json.data?.jiraWorkItemHierarchy) return json.data;
    last = `${g.status} ${JSON.stringify(json.errors || '').slice(0, 300)}`;
    // Any failure gets one more try (as before); after that, only one the graph calls retryable (or a 429/5xx).
    const retryable = g.status === 429 || g.status >= 500 || (json.errors || []).some(e => e?.extensions?.retryable);
    if (!retryable && attempt >= 1) break;
  }
  console.warn('teamwork graph', last);
  return null;
}

async function oneProduct(p, cloudId) {
  const entry = { product: p.name, key: p.jiraKey, items: [] };
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/${p.jiraKey}?fields=summary,status,issuelinks,subtasks,parent`, { headers: { Accept: 'application/json' } });
  if (!r.ok) return { ...entry, error: r.status === 404 ? `${p.jiraKey} doesn't exist or you can't see it.` : `Jira returned ${r.status} for ${p.jiraKey}.` };
  const issue = await r.json();
  entry.summary = issue.fields?.summary || '';
  entry.status = issue.fields?.status?.name || '';
  const data = await askGraph(`ari:cloud:jira:${cloudId}:issue/${issue.id}`);
  const direct = jiraNeighbours(issue.fields);
  // Graph down: still show the record's direct Jira links, and say the wider read is missing.
  if (!data) return { ...entry, items: mergeWork([], direct), graphDown: true };
  return { ...entry, items: mergeWork(itemsFrom(data, relationsOf(issue.fields)), direct) };
}

export async function productWork(products, cloudId, max = MAX_PRODUCTS) {
  const list = products.filter(p => KEY.test(p.jiraKey)).slice(0, max);
  if (!list.length) return [];
  if (!cloudId) throw new Error('No site id in the request context.');
  return Promise.all(list.map(p => oneProduct(p, cloudId).catch(e => ({ product: p.name, key: p.jiraKey, items: [], error: String(e.message || e).slice(0, 160) }))));
}

// Product name -> its Jira record key, from the parts list (first key given for a product wins).
export function productKeys(parts, productNames) {
  const keyOf = new Map();
  for (const p of parts) {
    const k = String(p.jiraKey || '').trim().toUpperCase();
    if (k && !keyOf.has(p.product)) keyOf.set(p.product, k);
  }
  return productNames.map(name => ({ name, jiraKey: keyOf.get(name) || null })).filter(p => p.jiraKey);
}
