// Lot engine: turns the free text FDA publishes in `code_info` into something a lot number can be checked against, and
// reads the component lots recorded on a Jira work item. Pure functions, no Forge imports.
//
// The rule behind every choice here: a lot is only called "not listed" when FDA's text really is a list we could read.
// "All lots", open-ended wording ("and earlier") and notices with no lot numbers at all go to a person instead.

const SPLIT = /[\s,;:()[\]{}"'/|*•]+/;

// One comparable form: upper case, no punctuation, no leading zeros on plain numbers (0061908605 = 61908605).
export function lotKey(s) {
  const k = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^\d+$/.test(k) ? k.replace(/^0+(?=\d)/, '') : k;
}

const digits = s => (String(s).match(/\d/g) || []).length;
export const isLotLike = k => k.length >= 4 && digits(k) >= 2;

const ALL = /\ball\s+(?:[\w/-]+\s+){0,3}?(?:lots?|batch(?:es)?|serials?|serial\s+n(?:umber|o)s?\.?|units?|codes?|devices?|products?)(?![\w-])|\b(?:lots?|batch(?:es)?|serials?)\s*(?:numbers?|nos?\.?|codes?|#)?\s*[:=]\s*all\b/i;
const OPEN = new RegExp([
  String.raw`\b(?:and|or)\s+(?:all\s+)?(?:below|lower|earlier|prior|before|above|higher|later|up|greater|older|newer|subsequent)\b`,
  String.raw`\b(?:prior\s+to|up\s+to|earlier\s+than|lower\s+than|greater\s+than|less\s+than|beginning\s+with|starting\s+with)\b`,
  String.raw`\b(?:manufactured|produced|made|distributed|shipped|sold|released|dated)\s+(?:[\w-]+\s+){0,3}?(?:before|after|since|until)\b`,
  String.raw`\b(?:see|refer\s+to|listed\s+(?:in|on))\s+(?:the\s+|our\s+|an?\s+)?(?:attach|appendix|exhibit|enclos|recall|customer|web|www|list|spreadsheet)`,
  String.raw`\b(?:multiple|various|several|numerous)\s+(?:lots?|batch(?:es)?|serials?|codes?)\b`,
].join('|'), 'i');
const LOT_LABEL = /\b(?:sub)?(?:lots?|batch(?:es)?)(?![a-z])/gi;
const SERIAL_LABEL = /\b(?:serials?|s\/n|sn)(?![a-z])/gi;
const GS1_LOT = /\(10\)\s*[A-Za-z0-9]/;
const PAIR = /([A-Za-z]{0,6}-?\d{3,}[A-Za-z]{0,3})\s*(-|–|—|\bto\b|\bthru\b|\bthrough\b)\s*([A-Za-z]{0,6}-?\d{3,}[A-Za-z]{0,3})/gi;
// Lots with letters in the middle, "24A100 to 24A150". Never read as a range, so a person checks those.
const MIXED = /(?<![\w-])([A-Za-z0-9]+)(?:\s+(?:to|thru|through)\s+|\s+[-–—]\s+)([A-Za-z0-9]+)(?![\w-])/gi;

const shape = k => { const m = /^([A-Z]*)(\d+)([A-Z]*)$/.exec(k); return m ? { pre: m[1], num: m[2], post: m[3] } : null; };
const looksLikeYear = k => /^(?:19|20)\d\d$/.test(k);

// A number that could be a lot: not a year, not a barcode (UDI and GTIN numbers are 12 to 14 digits).
const couldBeLot = w => { const k = lotKey(w); return isLotLike(k) && !looksLikeYear(k) && !/^\d{12,14}$/.test(String(w).replace(/\D/g, '') === w ? w : ''); };

// Does a "Lot" or "Serial" label actually lead to numbers? "Lot number: N/A" and "UDI only" notices don't count.
function labelled(text, label) {
  for (const m of text.matchAll(label)) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 160).replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ');
    if (/^[^A-Za-z0-9]*(?:(?:numbers?|nos?|codes?|s)\b[^A-Za-z0-9]*)*(?:n\/?a\b|none|not\s|unknown|unavailable)/i.test(after)) continue;
    const words = after.split(SPLIT).filter(Boolean);
    // "Lot Code:" is the name of FDA's own form field, so on its own it only counts when a number comes straight after.
    if (/^\s*codes?\s*:/i.test(after)) { if (couldBeLot(words[1] || '')) return true; continue; }
    if (words.some(couldBeLot)) return true;
  }
  return false;
}

// "A1000 through A1050" -> a range we can test. Null when the two ends don't line up as one sequence.
export function parseRange(a, b) {
  const x = shape(String(a).toUpperCase().replace(/[^A-Z0-9]/g, ''));
  const y = shape(String(b).toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!x || !y || x.pre !== y.pre || x.post !== y.post || x.num.length !== y.num.length || x.num.length > 15) return null;
  if (looksLikeYear(x.num) && looksLikeYear(y.num)) return null;
  const from = Number(x.num), to = Number(y.num);
  return to > from ? { pre: x.pre, post: x.post, len: x.num.length, from, to } : null;
}

export function inRange(range, lot) {
  const s = shape(String(lot || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!s || s.pre !== range.pre || s.post !== range.post || s.num.length !== range.len) return false;
  const n = Number(s.num);
  return n >= range.from && n <= range.to;
}

const MAX_TOKENS = 200000;

// All of one recall's code_info texts -> sorted unique lot-like tokens plus what the wording means.
//   all: "all lots"   open: worded so that a list isn't the whole story   by: 'lot' | 'serial' | null, what the numbers are
export function compactCodes(texts) {
  const tokens = new Set();
  const ranges = [];
  let all = false, open = false, lots = false, serials = false;
  for (const raw of texts) {
    const t = String(raw || '');
    if (!t.trim()) continue;
    if (ALL.test(t)) all = true;
    if (OPEN.test(t)) open = true;
    if (!lots && (GS1_LOT.test(t) || labelled(t, LOT_LABEL))) lots = true;
    if (!serials && labelled(t, SERIAL_LABEL)) serials = true;
    for (const m of t.matchAll(PAIR)) {
      const r = parseRange(m[1], m[3]);
      if (r) { if (ranges.length < 400) ranges.push(r); else open = true; }
      // A dash between two unlike numbers is a catalogue number (2260-0500). A word between them is a range we can't read.
      else if (/[a-z]/i.test(m[2]) && !looksLikeYear(lotKey(m[1])) && !looksLikeYear(lotKey(m[3]))) open = true;
    }
    for (const m of t.matchAll(MIXED)) if (m[1] !== m[2] && m[1].length === m[2].length && couldBeLot(m[1]) && couldBeLot(m[2]) && !parseRange(m[1], m[2])) open = true;
    const words = t.split(SPLIT);
    for (let i = 0; i < words.length; i++) {
      const k = lotKey(words[i]);
      if (isLotLike(k)) tokens.add(k);
      // "AB 1234" is one lot written with a space.
      if (/^[A-Za-z]{1,4}$/.test(words[i]) && words[i + 1] && /^\d{3,}[A-Za-z0-9]*$/.test(words[i + 1])) tokens.add(lotKey(words[i] + words[i + 1]));
      // A list too long to keep can still confirm a hit, but never a miss.
      if (tokens.size >= MAX_TOKENS) { open = true; break; }
    }
  }
  return { tokens: [...tokens].sort(), ranges, all, open, by: lots ? 'lot' : serials ? 'serial' : null };
}

// The forms of one recorded lot worth looking up: the whole thing, and long pieces of "123456/02".
export function lotForms(lot) {
  const whole = lotKey(lot);
  const pieces = String(lot || '').split(/[\s/]+/).map(lotKey).filter(k => k.length >= 5 && digits(k) >= 3);
  return [...new Set([whole, ...pieces])].filter(isLotLike);
}

// Verdict for one lot. `info` is compactCodes() output without the tokens; `found` says whether any form was in them.
export function judgeLot(info, found, lot) {
  if (!info) return { verdict: 'unclear', why: 'FDA\'s lot list for this recall hasn\'t been read yet' };
  if (found) return { verdict: 'listed', why: `lot ${lot} is on FDA's list` };
  if (info.ranges?.some(r => inRange(r, lot))) return { verdict: 'listed', why: `lot ${lot} falls inside a range FDA lists` };
  if (info.all) return { verdict: 'all', why: 'FDA says all lots are affected' };
  if (!lotForms(lot).length) return { verdict: 'unclear', why: `"${lot}" is too short to check safely` };
  if (info.open) return { verdict: 'unclear', why: 'FDA describes the lots in words, not as a full list' };
  if (info.by === 'serial') return { verdict: 'unclear', why: 'FDA lists serial numbers for this recall, not lots' };
  if (!info.by) return { verdict: 'unclear', why: 'FDA\'s notice gives no lot numbers' };
  return { verdict: 'not-listed', why: `lot ${lot} is not on FDA's list` };
}

// How much of a recall can be checked without a person: 'list', 'all' or 'person'.
export const listKind = info => (info.all ? 'all' : info.open || info.by !== 'lot' ? 'person' : 'list');

// ---------- reading a Jira description ----------

const LOT_HEAD = /^(?:component\s+)?(?:lots?|batch(?:es)?)\b[^0-9]*$/i;
const textOf = n => (n?.type === 'text' ? n.text || '' : n?.type === 'hardBreak' ? '\n' : (n?.content || []).map(textOf).join(''));

// Atlassian Document Format (or plain text) -> lines; a table row keeps its cells so a "Lot" column can be read.
export function adfLines(doc) {
  if (!doc) return [];
  if (typeof doc === 'string') return doc.split(/\r?\n/).map(text => ({ text })).filter(l => l.text.trim());
  const out = [];
  const walk = n => {
    if (!n) return;
    if (n.type === 'table') {
      let lotCol = -1;
      for (const row of n.content || []) {
        const cells = (row.content || []).map(c => textOf(c).replace(/\s+/g, ' ').trim());
        const heads = (row.content || []).length > 0 && row.content.every(c => c.type === 'tableHeader');
        const col = cells.findIndex(c => LOT_HEAD.test(c));
        if (heads || (lotCol < 0 && col >= 0)) { lotCol = col; continue; }
        out.push({ text: cells.join(' | '), cells, lotCol });
      }
      return;
    }
    const inline = (n.content || []).some(c => c.type === 'text' || c.type === 'hardBreak');
    if (inline) { for (const text of textOf(n).split('\n')) if (text.trim()) out.push({ text }); return; }
    (n.content || []).forEach(walk);
  };
  walk(doc);
  return out;
}

const LOT_WORD = /\b(?:lots?|batch(?:es)?)\b\s*(?:numbers?|nos?\.?|codes?|#)?\s*[:#=]?\s*/i;
const lotTokens = s => String(s || '').split(/[\s,;|]+/).map(t => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')).filter(t => /\d/.test(t) && t.length >= 2);

// Lots after the word "lot" up to the first word that isn't one: "lot 24161B, 24162A received 3 May" -> two lots.
function lotsAfterWord(text) {
  const m = LOT_WORD.exec(text);
  if (!m) return [];
  const out = [];
  for (const w of text.slice(m.index + m[0].length).split(/[\s,;|]+/)) {
    const t = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (!t || /^and$/i.test(t)) continue;
    if (!/\d/.test(t)) break;
    out.push(t);
    if (/[.)]$/.test(w)) break;
  }
  return out;
}

const partKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Which of our part numbers a line names. Whole tokens only, so SKC-100 never matches SKC-1001.
function partsOnLine(text, ids) {
  const hit = new Set();
  for (const w of text.split(/[\s,;:()|]+/)) { const id = ids.get(partKey(w)); if (id) hit.add(id); }
  return [...hit];
}

// { partId -> [lots] } for every part number of ours the lines mention. A part with no readable lot maps to [].
export function componentLots(lines, partIds) {
  const ids = new Map([...new Set(partIds)].filter(p => partKey(p).length >= 3).map(p => [partKey(p), p]));
  const out = new Map();
  for (const l of lines) {
    const here = partsOnLine(l.text, ids);
    if (!here.length) continue;
    const lots = (l.cells && l.lotCol >= 0 ? lotTokens(l.cells[l.lotCol]) : lotsAfterWord(l.text)).filter(t => !ids.has(partKey(t)));
    for (const id of here) out.set(id, [...new Set([...(out.get(id) || []), ...lots])]);
  }
  return out;
}

const para = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const escaped = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Write a component lot on the ticket: swap `oldLot` for `newLot` on the line that names the part, or, when the part has no
// lot yet (`oldLot` empty), fill its Lot cell, add it to its line, or add a line for it. Returns a new document.
// Null means `oldLot` isn't there any more, so somebody changed the ticket in the meantime.
export function setLot(doc, partId, oldLot, newLot) {
  const ids = new Map([[partKey(partId), partId]]);
  const names = text => partsOnLine(text, ids).length > 0;
  const old = oldLot ? new RegExp(`(?<![A-Za-z0-9-])${escaped(oldLot)}(?![A-Za-z0-9-])`) : null;
  if (typeof doc === 'string') {
    const lines = doc.split('\n');
    const at = lines.findIndex(l => names(l) && (!old || old.test(l)));
    if (at < 0) return old ? null : `${doc}${doc.trim() ? '\n' : ''}${partId} lot ${newLot}`;
    lines[at] = old ? lines[at].replace(old, () => newLot) : `${lines[at]}, lot ${newLot}`;
    return lines.join('\n');
  }
  const copy = doc ? JSON.parse(JSON.stringify(doc)) : { type: 'doc', version: 1, content: [] };
  let done = false;
  const replaceIn = n => {
    if (done || !n) return;
    if (n.type === 'text' && old.test(n.text || '')) { n.text = n.text.replace(old, () => newLot); done = true; return; }
    (n.content || []).forEach(replaceIn);
  };
  const walk = (n, table) => {
    if (done || !n) return;
    if (n.type === 'tableRow') {
      const cells = n.content.map(c => textOf(c).trim());
      if (!names(cells.join(' | '))) return;
      if (old) { replaceIn(n); return; }
      const col = (table.content[0]?.content || []).findIndex(c => LOT_HEAD.test(textOf(c).trim()));
      if (col >= 0 && n.content[col]) { n.content[col].content = [para(newLot)]; done = true; }
      return;
    }
    if ((n.content || []).some(c => c.type === 'text')) {
      if (!names(textOf(n))) return;
      if (old) replaceIn(n); else { n.content.push({ type: 'text', text: `, lot ${newLot}` }); done = true; }
      return;
    }
    (n.content || []).forEach(c => walk(c, n.type === 'table' ? n : table));
  };
  walk(copy, null);
  if (!done && !old) { copy.content.push(para(`${partId} lot ${newLot}`)); done = true; }
  return done ? copy : null;
}
