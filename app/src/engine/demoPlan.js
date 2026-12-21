// What the demo-work button makes for each sample product (pure, so it can be tested without Forge).

const lotCode = (product, i) => `${product.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 3)}-26${String(10 + i * 7).padStart(2, '0')}`;
const QTY = [200, 120, 80, 150, 60, 240, 100];

// Component lots written on the demo release tickets. The two Foley lots are real ones from FDA's own notice for recall
// 98716 (C.R. Bard Inc, posted 21 May 2026); every other number is made up. SKC-2001 has no lot on purpose: a person
// has to look at that one.
const LOTS = {
  'SKC-1001': 'AS26-3307', 'SKC-1002': 'VN26-0418', 'SKC-1003': 'LS26-9051', 'SKC-1004': 'EP26-2276',
  'SKC-2001': '', 'SKC-2002': 'ID26-7741', 'SKC-2003': 'PL26-0315',
  'SKC-3001': 'NM26-5520', 'SKC-3002': 'PM26-1184', 'SKC-3003': 'RS26-0672',
  'SKC-4001': 'NGKV0617', 'SKC-4002': 'J26-1180',
  'SKC-5001': 'MA26-0077', 'SKC-5002': 'SN26-6125', 'SKC-5003': 'TF26-3340',
  'SKC-6001': 'AP26-8830', 'SKC-6002': 'IV26-4419', 'SKC-6003': 'NF26-1002',
  'SKC-7001': 'RC26-5108', 'SKC-7002': 'DC26-2290',
};
const SHIPPED = { 'Foley catheter tray': { code: 'FCT-2604', qty: 120, lots: { 'SKC-4001': 'NGKX0444', 'SKC-4002': 'J26-0933' } } };

const text = t => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
const cell = (t, type = 'tableCell') => ({ type, attrs: {}, content: [text(t)] });
export const plainDoc = t => ({ type: 'doc', version: 1, content: [text(t)] });

// A release ticket's description: one line, then the table of component lots the gate reads.
export function lotDoc(intro, parts, lots) {
  const row = (cells, type) => ({ type: 'tableRow', content: cells.map(c => cell(c, type)) });
  return { type: 'doc', version: 1, content: [
    text(intro),
    { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Components in this lot' }] },
    { type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default' }, content: [
      row(['Part', 'Description', 'Supplier', 'Lot'], 'tableHeader'),
      ...parts.map(p => row([p.id, p.description || '', p.supplier || '', lots[p.id] || ''])),
    ] },
  ] };
}

// The work items made for one product, in the order they are sent. `parts` are that product's rows of the sample list.
export function demoItems(product, i, parts = []) {
  const qty = QTY[i % QTY.length];
  const old = SHIPPED[product];
  return [
    { role: 'record', summary: `${product} (product record)`,
      doc: plainDoc('Demo product record made by Recall Watch for the sample parts list. Safe to delete.') },
    { role: 'order', summary: `Customer order ${4410 + i}: ${qty} x ${product}`,
      doc: plainDoc('Demo customer order. It waits on the product record, so a recall hold on the product holds this order too.') },
    { role: 'lot', summary: `Release lot ${lotCode(product, i)} of ${product}`,
      doc: lotDoc(`Demo lot release: ${qty} kits, sterilised, waiting for the quality check.`, parts, LOTS) },
    ...(old ? [{ role: 'shipped', summary: `Release lot ${old.code} of ${product}`,
      doc: lotDoc(`Demo lot release: ${old.qty} kits, already sent out.`, parts, old.lots) }] : []),
  ];
}

export const isSampleWithoutKeys = (meta, items, sampleName) =>
  meta?.name === sampleName && items.length > 0 && !items.some(p => String(p.jiraKey || '').trim());
