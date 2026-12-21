import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDrug } from '../src/engine/drug.js';
import { parseParts, matchRecalls } from '../src/engine/match.js';
import { compactCodes, lotForms, judgeLot } from '../src/engine/lots.js';

// Trimmed from openFDA drug/enforcement, event 99377 (BD ChloraPrep Clear, recalled by CareFusion 213).
const RAW = {
  event_id: '99377', recall_number: 'D-0999-2026', report_date: '20260722', recall_initiation_date: '20260626',
  status: 'Ongoing', recalling_firm: 'CareFusion 213, LLC', classification: 'Class II',
  product_description: 'BD ChloraPrep Clear, (2% w/v chlorhexidine gluconate (CHG) and 70% v/v isopropyl alcohol) 1 mL applicator',
  reason_for_recall: 'Microbial contamination', product_quantity: '1,000 cases',
  code_info: 'Lots: 4062535, 4065201, 4066446, Exp. 2/28/2027;', more_code_info: '4141090, Exp. 5/31/2027',
};

test('a drug recall is read into the same shape as a device recall', () => {
  const r = fromDrug(RAW);
  assert.equal(r.source, 'drug');
  assert.equal(r.res_event_number, '99377');
  assert.equal(r.product_res_number, 'D-0999-2026');
  assert.equal(r.event_date_posted, '2026-07-22');
  assert.equal(r.event_date_initiated, '2026-06-26');
  assert.equal(r.recall_status, 'Ongoing');
  assert.match(r.code_info, /4062535.*4141090/);
});

test('missing drug fields stay empty, not "undefined"', () => {
  const r = fromDrug({ event_id: '1', report_date: '' });
  assert.equal(r.event_date_posted, '');
  assert.equal(r.code_info, '');
});

test('a drug recall from a family company finds the part and keeps its source', () => {
  const parts = parseParts([{ our_product: 'Infusion start kit', part_number: 'SKC-6004',
    part_description: 'ChloraPrep Clear 1 mL applicator', supplier: 'BD' }]);
  const [m] = matchRecalls([fromDrug(RAW)], parts);
  assert.ok(m, 'no match');
  assert.equal(m.source, 'drug');
  assert.equal(m.level, 'high');
  assert.equal(m.parts[0].id, 'SKC-6004');
});

test('the lot list of a drug recall is read, including the second code field', () => {
  const info = compactCodes([fromDrug(RAW).code_info]);
  const set = new Set(info.tokens);
  const has = lot => lotForms(lot).some(f => set.has(f));
  assert.equal(judgeLot(info, has('4141090'), '4141090').verdict, 'listed');
  assert.equal(judgeLot(info, has('4062536'), '4062536').verdict, 'not-listed');
});
