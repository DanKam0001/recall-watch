// What the demo-work button makes for each sample product (pure, so it can be tested without Forge).

const lotCode = (product, i) => `${product.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 3)}-26${String(10 + i * 7).padStart(2, '0')}`;

// The three work items made for one product, in the order they are sent.
export function demoItems(product, i) {
  const qty = [200, 120, 80, 150, 60, 240, 100][i % 7];
  return [
    { role: 'record', summary: `${product} (product record)`,
      text: 'Demo product record made by Recall Watch for the sample parts list. Safe to delete.' },
    { role: 'order', summary: `Customer order ${4410 + i}: ${qty} x ${product}`,
      text: 'Demo customer order. It waits on the product record, so a recall hold on the product holds this order too.' },
    { role: 'lot', summary: `Release lot ${lotCode(product, i)} of ${product}`,
      text: 'Demo lot release. Check its components against any recalled lots before release.' },
  ];
}

export const isSampleWithoutKeys = (meta, items, sampleName) =>
  meta?.name === sampleName && items.length > 0 && !items.some(p => String(p.jiraKey || '').trim());
