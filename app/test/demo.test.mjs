import test from 'node:test';
import assert from 'node:assert/strict';
import { demoItems, isSampleWithoutKeys } from '../src/engine/demoPlan.js';
import { adfLines, componentLots } from '../src/engine/lots.js';

const foley = [{ id: 'SKC-4001', description: 'Silastic Foley catheter', supplier: 'BD' }, { id: 'SKC-4002', description: 'Lubricating jelly', supplier: 'Medline' }];

test('each product gets a record, an order it holds up and a lot release', () => {
  const items = demoItems('Cardiac cath pack', 0);
  assert.deepEqual(items.map(i => i.role), ['record', 'order', 'lot']);
  assert.equal(items[0].summary, 'Cardiac cath pack (product record)');
  assert.match(items[1].summary, /^Customer order 4410: 200 x Cardiac cath pack$/);
  assert.match(items[2].summary, /^Release lot CCP-2610 of Cardiac cath pack$/);
  assert.notEqual(demoItems('Total knee pack', 1)[1].summary, demoItems('Total knee pack', 2)[1].summary);
});

test('the demo lot tickets are written so the gate can read them', () => {
  const items = demoItems('Foley catheter tray', 3, foley);
  assert.deepEqual(items.map(i => i.role), ['record', 'order', 'lot', 'shipped']);
  const read = role => Object.fromEntries(componentLots(adfLines(items.find(i => i.role === role).doc), foley.map(p => p.id)));
  assert.deepEqual(read('lot'), { 'SKC-4001': ['NGKV0617'], 'SKC-4002': ['J26-1180'] });
  assert.deepEqual(read('shipped'), { 'SKC-4001': ['NGKX0444'], 'SKC-4002': ['J26-0933'] });
  const knee = demoItems('Total knee pack', 1, [{ id: 'SKC-2001', description: 'Mixing bowl', supplier: 'Zimmer Biomet' }]);
  assert.deepEqual([...componentLots(adfLines(knee[2].doc), ['SKC-2001'])], [['SKC-2001', []]]);
});

test('demo work is offered only for the sample list before it has keys', () => {
  const name = 'Sample Kit Co - kit bill of materials';
  assert.equal(isSampleWithoutKeys({ name }, [{ product: 'A', jiraKey: '' }], name), true);
  assert.equal(isSampleWithoutKeys({ name }, [{ product: 'A', jiraKey: 'QMS-3' }], name), false);
  assert.equal(isSampleWithoutKeys({ name: 'Our BOM' }, [{ product: 'A', jiraKey: '' }], name), false);
  assert.equal(isSampleWithoutKeys({ name }, [], name), false);
  assert.equal(isSampleWithoutKeys(null, [{ product: 'A' }], name), false);
});
