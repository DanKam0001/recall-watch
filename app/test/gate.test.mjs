import test from 'node:test';
import assert from 'node:assert/strict';
import { dataProblem, decide, planChecks, readIssue, scopeIssue } from '../src/engine/gate.js';
import { compactCodes, lotForms } from '../src/engine/lots.js';
import { lotDoc } from '../src/engine/demoPlan.js';

const PARTS = [
  { id: 'SKC-4001', description: 'Silastic Foley catheter', supplier: 'BD', product: 'Foley catheter tray', jiraKey: 'QMS-18' },
  { id: 'SKC-4002', description: 'Lubricating jelly', supplier: 'Medline', product: 'Foley catheter tray', jiraKey: 'QMS-18' },
  { id: 'SKC-2001', description: 'Mixing bowl', supplier: 'Zimmer Biomet', product: 'Total knee pack', jiraKey: 'QMS-12' },
];
const recall = (over = {}) => ({ id: '98716', event: '98716', firm: 'C.R. Bard Inc', posted: '2026-05-21', title: 'Silastic Foley', level: 'high', parts: [{ id: 'SKC-4001', level: 'high' }], products: ['Foley catheter tray'], ...over });
const LIST = 'Lot Numbers: NGKV0617, NGKX0444';

const ticket = (lots, over = {}) => ({ key: 'KIT-1', fields: { summary: 'Release lot FCT-2611 of Foley catheter tray', labels: [],
  issuelinks: [{ outwardIssue: { key: 'QMS-18' } }], status: { name: 'QA release', statusCategory: { key: 'indeterminate' } },
  description: lotDoc('150 kits.', PARTS.filter(p => p.product === 'Foley catheter tray'), lots), ...over } });

function gate(raw, { recalls = [recall()], text = { 98716: LIST }, states = {}, signature = null, problem = null } = {}) {
  const scope = scopeIssue(readIssue(raw), PARTS);
  const pairs = planChecks(scope, recalls);
  const lookups = new Map(recalls.map(r => {
    if (text[r.id] === undefined) return [r.id, null];
    const info = compactCodes([text[r.id]]);
    const set = new Set(info.tokens);
    return [r.id, { info, found: new Set(pairs.flatMap(p => p.lots).filter(l => lotForms(l).some(f => set.has(f)))) }];
  }));
  return decide({ scope, pairs, lookups, states, signature, problem });
}
const good = { 'SKC-4001': 'NGKZ1022', 'SKC-4002': 'J26-1180' };
const bad = { 'SKC-4001': 'NGKV0617', 'SKC-4002': 'J26-1180' };

test('a recalled component lot stops the release and says why', () => {
  const r = gate(ticket(bad));
  assert.equal(r.state, 'hold'); assert.equal(r.pass, false); assert.equal(r.canSign, false);
  assert.match(r.message, /NGKV0617 of SKC-4001 is on FDA's recalled list \(recall 98716, C\.R\. Bard Inc\)/);
  assert.ok(r.message.length <= 200, `Jira's flag is small: ${r.message.length} characters`);
});

test('the same kit with a different lot is clear, and shows what was checked', () => {
  const r = gate(ticket(good));
  assert.equal(r.state, 'clear'); assert.equal(r.pass, true);
  assert.equal(r.checks[0].verdict, 'not-listed');
});

test('nobody can sign away a lot that is on the list', () => {
  const r = gate(ticket(bad));
  const signature = { reason: 'I looked at it and it is fine', keys: r.checks.map(c => c.sig) };
  assert.equal(gate(ticket(bad), { signature }).pass, false);
});

test('dismissing the recall or opening a CAPA does not let a recalled lot through', () => {
  for (const s of [{ status: 'dismissed' }, { status: 'capa', jiraKey: 'QMS-2' }]) assert.equal(gate(ticket(bad), { states: { 98716: s } }).state, 'hold', s.status);
});

test('a weak match still stops the release when the lot itself is listed', () => {
  assert.equal(gate(ticket(bad), { recalls: [recall({ level: 'review', parts: [{ id: 'SKC-4001', level: 'review' }] })] }).state, 'hold');
});

test('a weak match does not hold a lot on a guess', () => {
  assert.equal(gate(ticket(good), { recalls: [recall({ level: 'review', parts: [{ id: 'SKC-4001', level: 'review' }] })], text: { 98716: 'All lots' } }).pass, true);
});

test('missing lot, "all lots", vague wording and an unread list all need a person', () => {
  assert.equal(gate(ticket({ 'SKC-4002': 'J26-1180' })).state, 'sign');
  for (const text of ['All lots', 'Lot 24161 and earlier', 'UDI only']) assert.equal(gate(ticket(good), { text: { 98716: text } }).state, 'sign', text);
  assert.equal(gate(ticket(good), { text: {} }).state, 'sign', 'list not read yet');
});

test('a signature clears exactly what was shown', () => {
  const first = gate(ticket({}));
  const signature = { reason: 'Read the lot on the carton', keys: first.toSign };
  assert.equal(gate(ticket({}), { signature }).state, 'signed');
  // A second recall turns up after the signature: it lapses.
  const two = { recalls: [recall(), recall({ id: '99999', firm: 'Medline', parts: [{ id: 'SKC-4002', level: 'high' }] })], text: { 98716: LIST, 99999: 'All lots' }, signature };
  const later = gate(ticket({}), two);
  assert.equal(later.state, 'sign'); assert.equal(later.lapsed, true);
});

test('a signature for one lot does not cover another', () => {
  const text = { 98716: 'All lots' };
  const signature = { reason: 'Checked by phone with BD', keys: gate(ticket(good), { text }).toSign };
  assert.equal(gate(ticket(good), { text, signature }).pass, true);
  assert.equal(gate(ticket({ ...good, 'SKC-4001': 'NGKZ2000' }), { text, signature }).pass, false);
});

test('no good FDA data means no release', () => {
  const r = gate(ticket(good), { problem: 'the last good FDA check was 5 days ago' });
  assert.equal(r.state, 'stopped'); assert.equal(r.pass, false); assert.match(r.message, /5 days ago/);
});

test('what counts as good FDA data', () => {
  const now = Date.parse('2026-12-21T00:00:00Z');
  const ok = { parts: PARTS, partsMeta: { savedAt: 'a' }, matchesMeta: { savedAt: '2026-12-20T00:00:00Z', partsSavedAt: 'a' }, now };
  assert.equal(dataProblem(ok), null);
  assert.match(dataProblem({ ...ok, parts: [] }), /no parts list/);
  assert.match(dataProblem({ ...ok, matchesMeta: null }), /no check against FDA/);
  assert.match(dataProblem({ ...ok, partsMeta: { savedAt: 'b' } }), /parts list changed/);
  assert.match(dataProblem({ ...ok, matchesMeta: { savedAt: '2026-12-10T00:00:00Z', partsSavedAt: 'a' } }), /11 days ago/);
  assert.match(dataProblem({ ...ok, matchesMeta: { savedAt: 'rubbish', partsSavedAt: 'a' } }), /days ago/, 'an unreadable date is not fresh');
});

test('CAPAs, product records and unrelated tickets are left alone', () => {
  assert.equal(gate(ticket(bad, { labels: ['recall-watch'] })).state, 'out');
  assert.equal(gate({ ...ticket(bad), key: 'QMS-18' }).state, 'out');
  const other = { key: 'WEB-9', fields: { summary: 'Fix the login page', labels: [], issuelinks: [], description: 'Nothing here' } };
  assert.equal(gate(other).state, 'out'); assert.equal(gate(other).pass, true);
});

test('a lot release that is not tied to any product is stopped, not waved through', () => {
  const r = gate({ key: 'KIT-9', fields: { summary: 'Release lot ZZZ-1', labels: [], issuelinks: [], description: 'kits' } });
  assert.equal(r.state, 'untied'); assert.equal(r.pass, false);
});

test('a product is found from the title when there is no link', () => {
  assert.equal(gate(ticket(bad, { issuelinks: [] })).state, 'hold');
});

test('a part from another product is checked when it is written on the ticket', () => {
  const raw = ticket(good, { description: 'SKC-4001 lot NGKZ1022\nSKC-4002 lot J26-1180\nSKC-2001 lot 85390029' });
  const r = gate(raw, { recalls: [recall({ id: '98665', firm: 'Zimmer, Inc.', parts: [{ id: 'SKC-2001', level: 'high' }] })], text: { 98665: 'Lot 85390029' } });
  assert.equal(r.state, 'hold'); assert.equal(r.checks[0].partId, 'SKC-2001');
});

test('one recalled lot among several good ones still stops the kit', () => {
  const r = gate(ticket(good, { description: 'SKC-4001 lot NGKZ1022, NGKX0444\nSKC-4002 lot J26-1180' }));
  assert.equal(r.state, 'hold'); assert.deepEqual(r.checks[0].listed, ['NGKX0444']);
});

test('an edit made on the transition screen is what gets checked', () => {
  const issue = readIssue(ticket(good), lotDoc('150 kits.', PARTS.slice(0, 2), bad));
  assert.deepEqual(scopeIssue(issue, PARTS).lots.get('SKC-4001'), ['NGKV0617']);
});
