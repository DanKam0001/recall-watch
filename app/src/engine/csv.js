// Small RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x.trim() !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export const REQUIRED_COLUMNS = ['our_product', 'part_description', 'supplier'];
export const OPTIONAL_COLUMNS = ['our_product_code', 'jira_key', 'part_number', 'supplier_aliases',
  'supplier_part_number', 'k_number', 'component_product_code'];

export function validateRows(rows) {
  if (!rows.length) return ['The file has no data rows.'];
  const missing = REQUIRED_COLUMNS.filter(c => !(c in rows[0]));
  if (!missing.length) return [];
  const found = Object.keys(rows[0]).filter(Boolean).slice(0, 8).map(h => String(h).slice(0, 40));
  return [`Missing column(s): ${missing.join(', ')}. The first row has: ${found.join(', ') || 'no column names'}.`];
}
