import test from 'node:test';
import assert from 'node:assert/strict';
import { normName, supplierNames, firmMatches, parseParts, matchRecalls, terms, titleOf } from '../src/engine/match.js';
import { parseCsv, validateRows } from '../src/engine/csv.js';

const recall = (o) => ({ product_res_number: 'Z-1', res_event_number: '1', event_date_posted: '2026-09-15',
  recalling_firm: 'Acme Inc', product_code: 'XXX', product_description: '', reason_for_recall: '', code_info: '', k_numbers: [], ...o });

test('normName drops legal suffixes and numbers', () => {
  assert.equal(normName('CareFusion 303, Inc.'), 'carefusion');
  assert.equal(normName('BD SWITZERLAND SARL'), 'bd switzerland');
  assert.equal(normName('B. Braun Medical Inc'), 'b braun');
});

test('BD family aliases cover CareFusion and BD Switzerland', () => {
  const n = supplierNames('BD');
  assert.ok(firmMatches('CareFusion 303, Inc.', n));
  assert.ok(firmMatches('BD SWITZERLAND SARL', n));
  assert.equal(firmMatches('Baxter Healthcare Corporation', n), null);
});

test('stemming keeps names like Alaris intact', () => {
  assert.deepEqual(terms('Alaris pump infusion sets'), ['alaris', 'pump', 'infusion']);
});

test('supplier + same item is high; supplier + different item is a cleared near-miss', () => {
  const parts = parseParts([{ our_product: 'Anesthesia kit', part_description: 'Alaris pump infusion set', supplier: 'BD' }]);
  const hit = matchRecalls([recall({ recalling_firm: 'BD SWITZERLAND SARL', product_description: 'Alaris Pump Infusion Set' })], parts)[0];
  assert.equal(hit.kind, 'supplier'); assert.equal(hit.level, 'high');
  const miss = matchRecalls([recall({ recalling_firm: 'Becton Dickinson & Co.', product_description: 'Vacutainer blood collection tube' })], parts)[0];
  assert.equal(miss.kind, 'near-miss'); assert.equal(miss.level, 'cleared');
});

test('k-number and supplier part number give a direct match', () => {
  const parts = parseParts([{ our_product: 'Kit', part_description: 'Tubing', supplier: 'Other Co', k_number: 'K022209', supplier_part_number: '2420-0007' }]);
  const [m] = matchRecalls([recall({ k_numbers: ['K022209'], code_info: 'Model 2420-0007 lots 1,2' })], parts);
  assert.equal(m.kind, 'direct'); assert.ok(m.confidence >= 0.95);
});

test('recall that names our supplier (a kit maker recalling it) is flagged', () => {
  const parts = parseParts([{ our_product: 'Lap kit', part_description: 'AirSeal access port', supplier: 'CONMED' }]);
  const [m] = matchRecalls([recall({ recalling_firm: 'Medline Industries, LP', product_description: 'Convenience Kits containing CONMED AirSeal Access Ports' })], parts);
  assert.equal(m.kind, 'supplier');
});

test('lookalike: same FDA product code as our own product', () => {
  const parts = parseParts([{ our_product: 'FlowSet infusion set', our_product_code: 'FPA', part_description: 'PVC tubing', supplier: 'Tubeco' }]);
  const [m] = matchRecalls([recall({ product_code: 'FPA', recalling_firm: 'Someone Else LLC', product_description: 'Infusion set' })], parts);
  assert.equal(m.kind, 'lookalike'); assert.deepEqual(m.products, ['FlowSet infusion set']);
});

test('unrelated recall is ignored', () => {
  const parts = parseParts([{ our_product: 'Kit', part_description: 'Foley catheter', supplier: 'Bard' }]);
  assert.equal(matchRecalls([recall({ recalling_firm: 'Stryker', product_description: 'Knee implant' })], parts).length, 0);
});

test('CSV parser handles quotes, commas and BOM; validation names missing columns', () => {
  const rows = parseCsv('\uFEFFour_product,part_description,supplier\r\n"Kit, A","Set ""B""",BD\r\n');
  assert.deepEqual(rows, [{ our_product: 'Kit, A', part_description: 'Set "B"', supplier: 'BD' }]);
  assert.deepEqual(validateRows([{ our_product: 'x' }]), ['Missing column(s): part_description, supplier. The first row has: our_product.']);
});

test('recall titles drop "Brand Name:", trailing "labeled as follows:" and stray quotes', () => {
  assert.equal(titleOf('Brand Name: Mastisol Liquid Adhesive'), 'Mastisol Liquid Adhesive');
  assert.equal(titleOf('NAMIC Angiographic Syringe, labeled as follows:\n1) X'), 'NAMIC Angiographic Syringe');
  assert.equal(titleOf('Procedure packs:\n\n(1) Presource PBDS, Cat. PC71'), 'Procedure packs: Presource PBDS, Cat. PC71');
  assert.equal(titleOf('BD Alaris" Pump Module model 8100'), 'BD Alaris Pump Module model 8100');
});
