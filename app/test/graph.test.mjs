import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsFrom, relationsOf, jiraNeighbours, mergeWork, productKeys, PRODUCT_WORK_QUERY, cloudIdOf, askGraph } from '../src/backend/graph.js';

const node = (key, summary, cat = 'new', status = 'To Do', type = 'Task') => ({ node: { key, summary, status: { name: status, statusCategory: { key: cat } }, assignee: { name: 'Ana' }, issueType: { name: type } } });

test('relations come from the record\'s own links, sub-tasks and parent', () => {
  const rel = relationsOf({
    issuelinks: [
      { type: { inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: 'PROC-2' } },
      { type: { inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'QMS-9' } },
      { type: {}, inwardIssue: { key: 'QMS-1' } },
    ],
    subtasks: [{ key: 'QMS-4' }],
    parent: { key: 'QMS-100' },
  });
  assert.deepEqual([...rel], [['PROC-2', 'blocks'], ['QMS-9', 'relates to'], ['QMS-1', 'linked'], ['QMS-4', 'sub-task'], ['QMS-100', 'parent']]);
  assert.equal(relationsOf(null).size, 0);
});

test('graph items: deduped, open work first, relation labels applied, CAPAs flagged by summary or type', () => {
  const data = { jiraWorkItemHierarchy: { edges: [
    node('QMS-9', 'Supplier audit: Bard', 'done', 'Done'),
    node('PROC-2', 'Release lot FCT-2612'),
    node('PROC-2', 'Release lot FCT-2612'),
    node('QMS-2', 'CAPA: Bard recall 98716'),
    node('QMS-7', 'Bard follow-up', 'indeterminate', 'In Progress', 'CAPA'),
  ] } };
  const items = itemsFrom(data, new Map([['PROC-2', 'blocks'], ['QMS-9', 'relates to']]));
  assert.deepEqual(items.map(i => [i.key, i.relation, i.done, i.capa, i.cat]), [
    ['PROC-2', 'blocks', false, false, 'new'],
    ['QMS-2', 'linked', false, true, 'new'],
    ['QMS-7', 'linked', false, true, 'indeterminate'],
    ['QMS-9', 'relates to', true, false, 'done'],
  ]);
});

test('links the graph has not returned yet are filled in from the record\'s own Jira links', () => {
  const linked = (key, summary, cat, status, type) => ({ key, fields: { summary, status: { name: status, statusCategory: { key: cat } }, issuetype: { name: type } } });
  const fields = {
    issuelinks: [
      { type: { outward: 'relates to', inward: 'relates to' }, outwardIssue: linked('QMS-2', 'CAPA: Bard recall 98716', 'new', 'To Do', 'CAPA') },
      { type: { outward: 'blocks', inward: 'is blocked by' }, outwardIssue: linked('PROC-127', 'Customer order 4410', 'new', 'Requested', 'Order') },
    ],
    subtasks: [linked('QMS-4', 'Release lot FCT-2612', 'new', 'To Do', 'Sub-task')],
  };
  const direct = jiraNeighbours(fields);
  assert.deepEqual(direct.map(i => [i.key, i.relation, i.capa]), [['QMS-2', 'relates to', true], ['PROC-127', 'blocks', false], ['QMS-4', 'sub-task', false]]);
  const graph = itemsFrom({ jiraWorkItemHierarchy: { edges: [node('PROC-127', 'Customer order 4410', 'new', 'Requested', 'Order'), node('QMS-5', 'Supplier audit', 'done', 'Done')] } }, relationsOf(fields));
  const merged = mergeWork(graph, direct);
  assert.deepEqual(merged.map(i => i.key), ['PROC-127', 'QMS-2', 'QMS-4', 'QMS-5']);
  assert.equal(merged.find(i => i.key === 'PROC-127').assignee, 'Ana'); // the graph's richer copy wins
  assert.deepEqual(jiraNeighbours(undefined), []);
});

test('graph items: missing or partial data gives an empty list, not a crash', () => {
  assert.deepEqual(itemsFrom(null), []);
  assert.deepEqual(itemsFrom({ jiraWorkItemHierarchy: { edges: [null, { node: {} }] } }), []);
});

test('product keys come from the parts list, first key per product, uppercased', () => {
  const parts = [{ product: 'Foley tray', jiraKey: 'qms-3' }, { product: 'Foley tray', jiraKey: 'QMS-4' }, { product: 'Cath pack', jiraKey: '' }];
  assert.deepEqual(productKeys(parts, ['Foley tray', 'Cath pack']), [{ name: 'Foley tray', jiraKey: 'QMS-3' }]);
});

test('graph query: company_operation name, no kinds filter, site id from context', () => {
  assert.match(PRODUCT_WORK_QUERY, /^query recallwatch_productWork\(\$id: ID!\)/);
  assert.doesNotMatch(PRODUCT_WORK_QUERY, /kinds:/); // the Preview graph sometimes fails a kinds filter
  assert.equal(cloudIdOf({ cloudId: 'abc' }), 'abc');
  assert.equal(cloudIdOf({ installContext: 'ari:cloud:jira::site/xyz' }), 'xyz');
});

test('each row says whether the Teamwork Graph or only the Jira links returned it', () => {
  const fields = { issuelinks: [{ type: { outward: 'blocks' }, outwardIssue: { key: 'PROC-9', fields: { summary: 'Order 1' } } }] };
  const graph = itemsFrom({ jiraWorkItemHierarchy: { edges: [node('QMS-5', 'Supplier audit')] } }, relationsOf(fields));
  const merged = mergeWork(graph, jiraNeighbours(fields));
  assert.deepEqual(merged.map(i => [i.key, i.via]), [['QMS-5', 'graph'], ['PROC-9', 'jira']]);
});

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const limited = { errors: [{ message: 'Permission checks are temporarily unavailable. Please retry after a short delay.', extensions: { code: 'PERMISSION_RATE_LIMITED', retryable: true } }] };
const good = { data: { jiraWorkItemHierarchy: { edges: [] } } };

test('a rate-limited graph read waits and tries again until it answers', async () => {
  const answers = [reply(200, limited), reply(200, limited), reply(200, good)];
  const waited = [];
  const data = await askGraph('ari:x', { ask: async () => answers.shift(), wait: async ms => { waited.push(ms); } });
  assert.deepEqual(data, good.data);
  assert.equal(waited.length, 2);
  assert.ok(waited[0] >= 700 && waited[1] >= 1600, 'each retry waits longer');
});

test('a graph error that is not retryable gets one more try, then stops', async () => {
  let calls = 0;
  const data = await askGraph('ari:x', { ask: async () => { calls++; return reply(200, { errors: [{ message: 'bad query' }] }); }, wait: async () => {} });
  assert.equal(data, null);
  assert.equal(calls, 2);
});

test('a graph that stays rate-limited gives up after the last wait', async () => {
  let calls = 0;
  const data = await askGraph('ari:x', { ask: async () => { calls++; return reply(200, limited); }, wait: async () => {} });
  assert.equal(data, null);
  assert.equal(calls, 4);
});
