import test from 'node:test';
import assert from 'node:assert/strict';
import { adfLines, compactCodes, componentLots, inRange, judgeLot, listKind, lotForms, lotKey, parseRange, setLot } from '../src/engine/lots.js';
import { lotDoc } from '../src/engine/demoPlan.js';

// What the app does with one FDA text and one lot number.
const verdict = (text, lot) => {
  const info = compactCodes([].concat(text));
  const set = new Set(info.tokens);
  return judgeLot(info, lotForms(lot).some(f => set.has(f)), lot).verdict;
};

test('a lot on the list is found however it is typed', () => {
  const t = 'UDI-DI 00801741025839; Lot Numbers: NGKV0617, NGKX0444, NGKY-0912';
  for (const lot of ['NGKV0617', 'ngkv0617', ' NGKV 0617', 'NGKV-0617', 'NGKY0912']) assert.equal(verdict(t, lot), 'listed', lot);
});

test('a lot that is one character off is not on the list', () => {
  assert.equal(verdict('Lot Numbers: NGKV0617, NGKX0444', 'NGKV0618'), 'not-listed');
  assert.equal(verdict('Lot Numbers: NGKV0617, NGKX0444', 'NGKW0617'), 'not-listed');
});

test('leading zeros on plain numbers do not hide a lot', () => {
  assert.equal(lotKey('0061908605'), lotKey('61908605'));
  assert.equal(verdict('Lot: 0061908605', '61908605'), 'listed');
});

test('a lot written with a space is one lot', () => {
  assert.equal(verdict('Lot numbers AB 12345 and AB 12346', 'AB12345'), 'listed');
});

test('a lot inside a range FDA lists is recalled', () => {
  const t = 'Lot numbers A1000 through A1050';
  assert.equal(verdict(t, 'A1025'), 'listed');
  assert.equal(verdict(t, 'A1051'), 'not-listed');
  assert.equal(verdict(t, 'B1025'), 'not-listed');
});

test('ranges only when both ends are one sequence', () => {
  assert.ok(inRange(parseRange('LOT100', 'LOT200'), 'lot-150'));
  assert.equal(parseRange('A1000', 'B2000'), null);
  assert.equal(parseRange('A1050', 'A1000'), null);
  assert.equal(parseRange('2019', '2024'), null, 'years are not lots');
});

test('"all lots" never comes back as not listed', () => {
  for (const t of ['All lots', 'All lot numbers within expiry', 'Lot numbers: all', 'all unexpired lots; UDI 00801741025839']) assert.equal(verdict(t, 'NGKZ1022'), 'all', t);
});

test('open wording goes to a person', () => {
  for (const t of ['Lot 24161 and earlier', 'Lots prior to 24161B', 'Lot 22301; see attached list', 'Lot numbers 22301, 22302. Units manufactured before June 2025', 'multiple lots, for example 22301']) {
    assert.equal(verdict(t, 'ZX99812'), 'unclear', t);
  }
});

test('open wording still finds a lot that is named', () => {
  assert.equal(verdict('Lot 24161B and earlier', '24161B'), 'listed');
});

test('a range we cannot read goes to a person', () => {
  assert.equal(verdict('Lot numbers 24A100 to 25B900', '24C500'), 'unclear');
});

test('serial-number recalls and notices without lots go to a person', () => {
  assert.equal(verdict('Serial Numbers: 13457711, 13457712', 'AB12345'), 'unclear');
  assert.equal(verdict('UDI-DI: 00382903001234', 'AB12345'), 'unclear');
  assert.equal(verdict('', 'AB12345'), 'unclear');
  assert.equal(verdict('Lot number: N/A', 'AB12345'), 'unclear');
});

test('no stored list means a person, never a pass', () => {
  assert.equal(judgeLot(null, false, 'AB12345').verdict, 'unclear');
});

test('a lot too short to check safely goes to a person', () => {
  assert.equal(verdict('Lot numbers: 22301, 22302', '7'), 'unclear');
});

test('how much of a recall can be checked without a person', () => {
  assert.equal(listKind(compactCodes(['Lot 22301, 22302'])), 'list');
  assert.equal(listKind(compactCodes(['All lots'])), 'all');
  assert.equal(listKind(compactCodes(['Serial 1234567'])), 'person');
});

const PARTS = ['SKC-4001', 'SKC-4002'];
const table = lots => lotDoc('150 kits.', [{ id: 'SKC-4001', description: 'Foley', supplier: 'BD' }, { id: 'SKC-4002', description: 'Jelly', supplier: 'Medline' }], lots);
const read = doc => Object.fromEntries(componentLots(adfLines(doc), PARTS));

test('component lots are read from a table', () => {
  assert.deepEqual(read(table({ 'SKC-4001': 'NGKV0617', 'SKC-4002': 'J26-1180' })), { 'SKC-4001': ['NGKV0617'], 'SKC-4002': ['J26-1180'] });
});

test('component lots are read from plain sentences and lists', () => {
  assert.deepEqual(read('SKC-4001 lot NGKV0617, NGKX0444 received 3 May\nSKC-4002: batch no. J26-1180.'), { 'SKC-4001': ['NGKV0617', 'NGKX0444'], 'SKC-4002': ['J26-1180'] });
});

test('a part with no lot is reported as missing, not skipped', () => {
  assert.deepEqual(read(table({ 'SKC-4001': '', 'SKC-4002': 'J26-1180' }))['SKC-4001'], []);
});

test('part numbers match whole, so SKC-400 is not SKC-4001', () => {
  assert.equal(componentLots(adfLines('SKC-4001 lot NGKV0617'), ['SKC-400']).size, 0);
});

test('swapping a lot changes only that lot', () => {
  const before = table({ 'SKC-4001': 'NGKV0617', 'SKC-4002': 'J26-1180' });
  const after = setLot(before, 'SKC-4001', 'NGKV0617', 'NGKZ1022');
  assert.deepEqual(read(after), { 'SKC-4001': ['NGKZ1022'], 'SKC-4002': ['J26-1180'] });
  assert.deepEqual(read(before)['SKC-4001'], ['NGKV0617'], 'the original is not touched');
});

test('swapping a lot that is no longer on the ticket is refused', () => {
  assert.equal(setLot(table({ 'SKC-4001': 'NGKZ1022' }), 'SKC-4001', 'NGKV0617', 'X12345'), null);
});

test('a lot is not swapped inside a longer lot number', () => {
  assert.equal(setLot('SKC-4001 lot NGKV0617-B', 'SKC-4001', 'NGKV0617', 'X12345'), null);
});

test('recording a missing lot fills the Lot cell, or adds a line', () => {
  assert.deepEqual(read(setLot(table({}), 'SKC-4001', null, 'NGKZ1022'))['SKC-4001'], ['NGKZ1022']);
  assert.deepEqual(read(setLot(null, 'SKC-4001', null, 'NGKZ1022'))['SKC-4001'], ['NGKZ1022']);
});
