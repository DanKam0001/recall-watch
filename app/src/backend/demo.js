// One click for a trial site: give each sample product a Jira record, a customer order it holds up and a release lot with
// its component lots written on it, then point the sample parts list at those records. The release gate, the linked-work
// panel and the agent then have real Jira work to read. Only for the sample list, and only once.
import api, { route } from '@forge/api';
import { getChunked, putChunked } from './store';
import { pickIssueType } from './jira';
import { requestSync } from './sync';
import { demoItems, isSampleWithoutKeys } from '../engine/demoPlan.js';

export { isSampleWithoutKeys };

export const DEMO_LABEL = 'recall-watch-demo';
const MAX_PRODUCTS = 12; // 3 or 4 items each stays under Jira's 50-item bulk create limit

// link('Blocks', A, B) shows on A as "blocks B". Jira's REST names run the other way: the issue that blocks goes in
// inwardIssue (checked on a live site: swapping them made the record "is blocked by" its own order).
async function link(type, fromKey, toKey) {
  const r = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: { name: type }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }) });
  return r.ok;
}

// Move the lot that "already went out" to whatever this project calls done. Best effort: the demo works without it.
async function finish(key) {
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/transitions`, { headers: { Accept: 'application/json' } });
  const to = r.ok ? (await r.json()).transitions?.find(t => t.to?.statusCategory?.key === 'done') : null;
  if (!to) return false;
  const done = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/transitions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: to.id } }) });
  return done.ok;
}

export async function createDemoWork(projectKey, sampleName, accountId) {
  const { meta, items } = await getChunked('parts');
  if (meta?.name !== sampleName) throw Object.assign(new Error('Load the sample parts list first. Demo work is only made for the sample list.'), { userFacing: true });
  if (!isSampleWithoutKeys(meta, items, sampleName)) {
    throw Object.assign(new Error('The sample list already points at Jira records, so there is nothing to create.'), { userFacing: true });
  }
  const products = [...new Set(items.map(p => p.product))].slice(0, MAX_PRODUCTS);
  const type = await pickIssueType(projectKey, 'Task');
  const plan = products.flatMap((product, i) => demoItems(product, i, items.filter(p => p.product === product)).map(it => ({ ...it, product })));
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/bulk`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ issueUpdates: plan.map(it => ({ fields: { project: { key: projectKey }, issuetype: { id: type.id },
      summary: it.summary, labels: [DEMO_LABEL], description: it.doc } })) }),
  });
  const body = await res.json().catch(() => ({}));
  const created = body.issues || [];
  if (!res.ok || body.errors?.length || created.length !== plan.length) {
    const why = JSON.stringify(body.errors?.[0]?.elementErrors?.errors || body.errorMessages || body).slice(0, 200);
    throw Object.assign(new Error(`Jira made ${created.length} of ${plan.length} demo work items (${res.status}): ${why}`), { userFacing: true });
  }
  plan.forEach((it, i) => { it.key = created[i].key; });
  const keyOf = new Map(plan.filter(it => it.role === 'record').map(it => [it.product, it.key]));
  const links = products.map(product => {
    const mine = Object.fromEntries(plan.filter(it => it.product === product).map(it => [it.role, it.key]));
    return [link('Blocks', mine.record, mine.order), ...[mine.lot, mine.shipped].filter(Boolean).map(k => link('Relates', mine.record, k))];
  }).flat();
  const linked = (await Promise.all(links.map(p => p.catch(() => false)))).filter(Boolean).length;
  await Promise.all(plan.filter(it => it.role === 'shipped').map(it => finish(it.key).catch(() => false)));
  const { count, chunks, savedAt, ...rest } = meta;
  const partsMeta = await putChunked('parts', items.map(p => ({ ...p, jiraKey: keyOf.get(p.product) || p.jiraKey || '' })), rest);
  const sync = await requestSync('demo-work', accountId);
  return { created: plan.length, linked, records: [...keyOf.entries()].map(([product, key]) => ({ product, key })), partsMeta, sync };
}
