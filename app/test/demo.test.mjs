import test from 'node:test';
import assert from 'node:assert/strict';
import { demoItems, isSampleWithoutKeys } from '../src/engine/demoPlan.js';

test('each product gets a record, an order it holds up and a lot release', () => {
  const items = demoItems('Foley catheter tray', 0);
  assert.deepEqual(items.map(i => i.role), ['record', 'order', 'lot']);
  assert.equal(items[0].summary, 'Foley catheter tray (product record)');
  assert.match(items[1].summary, /^Customer order 4410: 200 x Foley catheter tray$/);
  assert.match(items[2].summary, /^Release lot FCT-2610 of Foley catheter tray$/);
  assert.notEqual(demoItems('Total knee pack', 1)[1].summary, demoItems('Total knee pack', 2)[1].summary);
});

test('demo work is offered only for the sample list before it has keys', () => {
  const name = 'Sample Kit Co - kit bill of materials';
  assert.equal(isSampleWithoutKeys({ name }, [{ product: 'A', jiraKey: '' }], name), true);
  assert.equal(isSampleWithoutKeys({ name }, [{ product: 'A', jiraKey: 'QMS-3' }], name), false);
  assert.equal(isSampleWithoutKeys({ name: 'Our BOM' }, [{ product: 'A', jiraKey: '' }], name), false);
  assert.equal(isSampleWithoutKeys({ name }, [], name), false);
  assert.equal(isSampleWithoutKeys(null, [{ product: 'A' }], name), false);
});
