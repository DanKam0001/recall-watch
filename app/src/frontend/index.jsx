import React, { useCallback, useEffect, useRef, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, EmptyState, FilePicker, Heading, Inline, Label, Link, List, ListItem, LoadingButton,
  Lozenge, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle, ModalTransition, SectionMessage, Select, Spinner,
  Stack, Tab, TabList, TabPanel, Tabs, Text, TextArea, Textfield, User, xcss, HorizontalBarChart, Icon,
} from '@forge/react';
import { call, clip } from './common';
import { GateTab } from './gateBoard';

// ---------- helpers ----------
const pct = c => `${Math.round((c || 0) * 100)}%`;
const LEVEL_APPEARANCE = { high: 'removed', review: 'moved', low: 'default' };
const LEVEL_LABEL = { high: 'High', review: 'Review', low: 'Low' };
const KIND_APPEARANCE = { direct: 'removed', supplier: 'inprogress', lookalike: 'new', 'near-miss': 'default' };
const STATUS_LABEL = { new: 'To review', capa: 'CAPA opened', dismissed: 'Dismissed' };
const ACTION_LABEL = { capa: 'Opened CAPA', dismissed: 'Dismissed', reopened: 'Reopened' };

function ago(iso) {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

function decodeFile(f) {
  let d = f?.data || '';
  if (d.startsWith('data:')) d = d.slice(d.indexOf(',') + 1);
  try {
    const bin = atob(d);
    return new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
  } catch {
    return d; // already plain text
  }
}

// ---------- styles ----------
const card = xcss({
  backgroundColor: 'elevation.surface.raised', boxShadow: 'elevation.shadow.raised', borderRadius: '8px',
  padding: 'space.200',
});
const statCard = xcss({
  backgroundColor: 'elevation.surface.raised', boxShadow: 'elevation.shadow.raised', borderRadius: '8px',
  paddingBlock: 'space.150', paddingInline: 'space.200', minWidth: '160px', flexGrow: 1,
});
const quote = xcss({ backgroundColor: 'color.background.neutral', borderRadius: '4px', padding: 'space.150' });
const lotBox = xcss({ width: '240px' });
const tabPad = xcss({ paddingTop: 'space.200', width: '100%' });
const page = xcss({ paddingTop: 'space.100', paddingBottom: 'space.400', maxWidth: '1400px' });

// ---------- small components ----------
function Stat({ label, value, appearance, hint }) {
  return (
    <Box xcss={statCard}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">{label}</Text>
        <Inline space="space.100" alignBlock="center">
          <Heading size="large">{String(value)}</Heading>
          {appearance ? <Lozenge appearance={appearance}>{hint}</Lozenge> : null}
        </Inline>
      </Stack>
    </Box>
  );
}

function Field({ label, children }) {
  return <Stack space="space.025"><Text size="small" weight="semibold" color="color.text.subtle">{label}</Text><Text>{children}</Text></Stack>;
}

function LevelLozenge({ m }) {
  return <Lozenge appearance={LEVEL_APPEARANCE[m.level] || 'default'} isBold={m.level === 'high'}>{`${LEVEL_LABEL[m.level] || m.level} ${pct(m.confidence)}`}</Lozenge>;
}

function SyncLine({ sync, partsMeta, onSync, busy, isAdmin }) {
  const running = ['queued', 'running'].includes(sync?.state);
  let text;
  if (running) {
    const p = sync.progress;
    text = p?.total ? `Checking FDA recalls… ${p.done} of ${p.total}` : 'Checking FDA recalls…';
  } else if (sync?.state === 'error') text = `Last check failed: ${sync.error}`;
  else if (sync?.state === 'done' && sync.window) {
    text = `Checked ${sync.scanned?.toLocaleString?.() ?? sync.scanned} FDA recall records posted ${sync.window.from} to ${sync.window.to} · ${ago(sync.finishedAt)}`;
  } else if (sync?.note) text = sync.note;
  else text = 'Not checked yet';
  return (
    <Box xcss={card}>
      <Inline spread="space-between" alignBlock="center" shouldWrap space="space.200">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {running ? <Spinner size="small" label="Syncing" /> : <Lozenge appearance={sync?.state === 'error' ? 'removed' : sync?.state === 'done' ? 'success' : 'default'}>{sync?.state === 'done' ? 'Up to date' : sync?.state === 'error' ? 'Error' : 'Idle'}</Lozenge>}
          <Text>{text}</Text>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          {partsMeta ? <Text size="small" color="color.text.subtle">{`Parts list: ${clip(partsMeta.name, 50)} · ${partsMeta.count} parts · ${partsMeta.suppliers} suppliers`}</Text> : null}
          <LoadingButton isLoading={busy || running} onClick={onSync} isDisabled={!partsMeta}>Check now</LoadingButton>
        </Inline>
      </Inline>
    </Box>
  );
}

// ---------- match table ----------
function MatchTable({ rows, onOpen, emptyText, showStatus }) {
  const head = {
    cells: [
      { key: 'level', content: 'Match', isSortable: true },
      { key: 'recall', content: 'FDA recall', isSortable: true },
      { key: 'yours', content: 'Your parts / products' },
      { key: 'posted', content: 'Posted', isSortable: true },
      { key: 'action', content: '' },
    ],
  };
  const body = rows.map(r => ({
    key: r.id,
    cells: [
      { key: r.confidence, content: <Stack space="space.050"><LevelLozenge m={r} /><Lozenge appearance={KIND_APPEARANCE[r.kind] || 'default'}>{r.kindLabel}</Lozenge></Stack> },
      { key: `${r.firm} ${r.title}`, content: <Stack space="space.025"><Text weight="semibold">{r.firm}</Text><Text size="small">{clip(r.title, 110)}</Text>{r.event ? <Text size="small" color="color.text.subtlest">{`FDA recall ${r.event}`}</Text> : null}</Stack> },
      { key: 'y', content: <Stack space="space.025"><Text size="small">{clip(r.why, 150)}</Text>{r.jiraKey ? <Text size="small" color="color.text.subtle">{`CAPA ${r.jiraKey}`}</Text> : null}{showStatus && r.dismissReason ? <Text size="small" color="color.text.subtle">{`Dismissed: ${r.dismissReason}`}</Text> : null}</Stack> },
      { key: r.posted, content: <Text size="small">{r.posted}</Text> },
      { key: 'a', content: <Button appearance="subtle" onClick={() => onOpen(r.id)}>Review</Button> },
    ],
  }));
  return (
    <DynamicTable head={head} rows={body} rowsPerPage={15} defaultSortKey="level" defaultSortOrder="DESC"
      emptyView={<Text>{emptyText}</Text>} label="Recall matches" />
  );
}

// ---------- reach: recall -> parts -> kits -> lots -> waiting work ----------
const reachBox = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: '8px',
  padding: 'space.150', width: '146px', minHeight: '124px', backgroundColor: 'elevation.surface.raised' });
const reachHot = xcss({ borderColor: 'color.border.danger', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: '8px',
  padding: 'space.150', width: '146px', minHeight: '124px', backgroundColor: 'color.background.danger' });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Where one lot stands against this recall (not against every recall): the gate's check, read per recall.
function lotFate(lot, recallId) {
  const mine = (lot.checks || []).filter(c => String(c.recallId) === String(recallId));
  if (mine.some(c => c.hold === 'hard')) return lot.done ? 'shipped' : 'held';
  if (mine.length) return lot.done ? 'shipped-check' : 'person';
  return 'clear';
}

function ReachStep({ label, hot, children }) {
  return (
    <Box xcss={hot ? reachHot : reachBox}>
      <Stack space="space.050">
        <Text size="small" weight="semibold" color="color.text.subtle">{label}</Text>
        {children}
      </Stack>
    </Box>
  );
}

const Arrow = () => <Icon glyph="arrow-right" label="leads to" color="color.icon.subtle" />;

function Reach({ m, w, err }) {
  const kits = m.products || [];
  const lots = w?.lots || [];
  const fates = lots.map(l => lotFate(l, m.id));
  const count = f => fates.filter(x => x === f).length;
  const hit = lots.filter((l, i) => fates[i] !== 'clear');
  const held = count('held'), shipped = count('shipped'), shippedCheck = count('shipped-check'), person = count('person'), clear = count('clear');
  const lotKeys = new Set(lots.map(l => l.key));
  const items = [...new Map((w?.products || []).flatMap(p => p.items || []).map(i => [i.key, i])).values()];
  const orders = items.filter(i => !i.done && !i.capa && !lotKeys.has(i.key) && /order/i.test(`${i.summary} ${i.type || ''}`));
  const capaKeys = new Set(items.filter(i => i.capa && !i.done).map(i => i.key));
  const ownCapa = m.state?.status === 'capa' && m.state?.jiraKey ? m.state.jiraKey : null;
  if (ownCapa) capaKeys.add(ownCapa);
  const capaLine = !capaKeys.size ? 'No CAPA open yet' : ownCapa ? `CAPA ${ownCapa} open${capaKeys.size > 1 ? ` (+${capaKeys.size - 1} more)` : ''}` : `${plural(capaKeys.size, 'CAPA')} already open`;
  const loading = !w && !err;
  return (
    <Stack space="space.100">
      <Heading size="xsmall">How far this recall reaches</Heading>
      <Inline space="space.050" alignBlock="center" shouldWrap>
        <ReachStep label="FDA recall">
          <Text weight="semibold">{clip(m.firm, 40)}</Text>
          <Text size="small">{`Recall ${m.event || m.id}`}</Text>
          <Text size="small">{`Posted ${m.posted}`}</Text>
        </ReachStep>
        <Arrow />
        <ReachStep label="Your parts">
          <Text weight="semibold">{m.parts.length ? plural(m.parts.length, 'part') : 'Same device type'}</Text>
          <Text size="small">{m.parts.length ? clip(`${m.parts[0].description} (${m.parts[0].supplier})`, 60) : 'no single part'}</Text>
        </ReachStep>
        <Arrow />
        <ReachStep label="Your kits">
          <Text weight="semibold">{plural(kits.length, 'kit')}</Text>
          <Text size="small">{clip(kits.join(', '), 60)}</Text>
        </ReachStep>
        <Arrow />
        <ReachStep label="Kit lots in Jira" hot={held + shipped > 0}>
          {loading ? <Inline space="space.050" alignBlock="center"><Spinner size="small" label="Checking lots" /><Text size="small">Checking…</Text></Inline> : null}
          {!loading && (err || w?.noKeys || !w?.products?.length) ? <Text size="small">{err ? 'Couldn\'t read' : 'No Jira record linked to these kits'}</Text> : null}
          {!loading && w?.products?.length ? (
            <Stack space="space.050">
              <Text weight="semibold">{plural(lots.length, 'lot release')}</Text>
              {held ? <Lozenge appearance="removed" isBold>{`${held} held at the gate`}</Lozenge> : null}
              {shipped ? <Lozenge appearance="removed">{`${shipped} already shipped`}</Lozenge> : null}
              {person + shippedCheck ? <Lozenge appearance="moved">{`${person + shippedCheck} ${person + shippedCheck === 1 ? 'needs' : 'need'} a person`}</Lozenge> : null}
              {clear ? <Lozenge appearance="success">{`${clear} clear`}</Lozenge> : null}
              {hit.length ? <Inline space="space.075" shouldWrap>{hit.slice(0, 3).map(l => <Link key={l.key} href={`/browse/${l.key}`} openNewTab>{l.key}</Link>)}</Inline> : null}
              {w.lotProblem ? <Text size="small" color="color.text.subtle">{`Lots not checked: ${clip(w.lotProblem, 70)}`}</Text> : null}
            </Stack>
          ) : null}
        </ReachStep>
        <Arrow />
        <ReachStep label="Waiting on it">
          {loading ? <Text size="small">…</Text> : (
            <Stack space="space.050">
              <Text weight="semibold">{plural(orders.length, 'open order')}</Text>
              <Text size="small">{capaLine}</Text>
            </Stack>
          )}
        </ReachStep>
      </Inline>
      <Text size="small" color="color.text.subtle">{'Walked from each kit\'s Jira record through the Teamwork Graph, as you. Every lot release found runs through the release gate\'s own check against this recall.'}</Text>
    </Stack>
  );
}

// ---------- linked work (Teamwork Graph) ----------
function ProductWork({ w, err, capaKey }) {
  if (err) return <Text size="small" color="color.text.subtle">{`Couldn't read linked work: ${err}`}</Text>;
  if (!w) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Reading linked work" />
        <Text size="small" color="color.text.subtle">Reading linked work from the Teamwork Graph…</Text>
      </Inline>
    );
  }
  if (w.noKeys || !w.products.length) {
    return <Text size="small" color="color.text.subtle">{'Tip: add a jira_key column to your parts list (each product\'s Jira record) to see the work already linked to affected products here. Using the sample list? An admin can create demo Jira work for it on the Parts list tab.'}</Text>;
  }
  return (
    <Stack space="space.100">
      <Heading size="xsmall">Work already linked to these products</Heading>
      <Text size="small" color="color.text.subtle">Read as you from the Teamwork Graph and each product's Jira links, so it shows only what you can see. Check it before you open a new CAPA.</Text>
      {w.products.map(p => (
        <Box key={p.key} xcss={card}>
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text weight="semibold">{p.product}</Text>
              <Link href={`/browse/${p.key}`} openNewTab>{p.key}</Link>
              {p.status ? <Lozenge>{p.status}</Lozenge> : null}
            </Inline>
            {p.error ? <Text size="small" color="color.text.warning">{p.error}</Text> : null}
            {p.graphDown ? <Text size="small" color="color.text.subtle">{'The Teamwork Graph didn\'t answer just now, so this shows only the record\'s direct links.'}</Text> : null}
            {!p.error && !p.items.length ? <Text size="small" color="color.text.subtle">Nothing linked to this product yet.</Text> : null}
            {p.items.length ? <Text size="small" color="color.text.subtle">{`${p.items.filter(i => i.via === 'graph').length} of ${p.items.length} from the Teamwork Graph`}</Text> : null}
            {p.items.map(it => (
              <Inline key={it.key} space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={it.done ? 'success' : it.cat === 'indeterminate' ? 'inprogress' : 'default'}>{it.status || '?'}</Lozenge>
                {it.capa ? <Lozenge appearance="moved">{it.key === capaKey ? 'This CAPA' : 'CAPA'}</Lozenge> : null}
                <Link href={`/browse/${it.key}`} openNewTab>{it.key}</Link>
                <Box><Text size="small">{clip(it.summary, 90)}</Text></Box>
                <Box><Text size="small" color="color.text.subtle">{[it.relation, it.assignee, it.via === 'jira' ? 'Jira link only' : 'Teamwork Graph'].filter(Boolean).join(' · ')}</Text></Box>
              </Inline>
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// ---------- one lot against one recall ----------
const VERDICT = { listed: ['error', 'Recalled'], all: ['error', 'Recalled'], 'not-listed': ['success', 'Not on the list'], unclear: ['warning', 'Can\'t tell'] };
function LotCheck({ id, list }) {
  const [lot, setLot] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const check = async () => {
    setBusy(true);
    try { const r = await call('checkLot', { id, lot }); setRes({ lot: r.lot, ...r.results[0] }); } catch (e) { setRes({ error: e.message }); }
    finally { setBusy(false); }
  };
  const says = !list ? 'FDA\'s lot list for this recall hasn\'t been read yet.'
    : list.all ? 'FDA says every lot is affected.'
      : list.count ? `FDA lists ${list.count.toLocaleString()} recalled lot${list.count === 1 ? '' : 's'}${list.open ? ', plus wording a person has to read' : ''}.` : 'FDA gives no lot numbers a computer can read here.';
  return (
    <Stack space="space.100">
      <Label labelFor="lot-check">Got a lot number? Check it against this recall</Label>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Box xcss={lotBox}><Textfield id="lot-check" value={lot} maxLength={40} onChange={e => setLot(e.target.value)} placeholder="Lot number from the label" /></Box>
        <LoadingButton isLoading={busy} isDisabled={!lot.trim()} onClick={check}>Check lot</LoadingButton>
        <Text size="small" color="color.text.subtle">{says}</Text>
      </Inline>
      {res?.error ? <Text color="color.text.danger">{res.error}</Text> : null}
      {res && !res.error ? <SectionMessage appearance={(VERDICT[res.verdict] || VERDICT.unclear)[0]} title={`${res.lot}: ${(VERDICT[res.verdict] || VERDICT.unclear)[1]}`}><Text>{`${res.why.charAt(0).toUpperCase()}${res.why.slice(1)}.`}</Text></SectionMessage> : null}
    </Stack>
  );
}

// ---------- detail modal ----------
function Detail({ id, onClose, onChanged, dismissReasons, settings, projects }) {
  const [m, setM] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('view'); // view | dismiss
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [project, setProject] = useState(settings.capaProject ? { label: settings.capaProject, value: settings.capaProject } : null);

  useEffect(() => { call('getMatch', { id }).then(setM).catch(e => setErr(e.message)); }, [id]);
  const capaKey = m?.state?.jiraKey || null;
  const [work, setWork] = useState(null);
  const [workErr, setWorkErr] = useState(null);
  useEffect(() => { setWork(null); setWorkErr(null); call('getProductWork', { id }).then(setWork).catch(e => setWorkErr(e.message)); }, [id, capaKey]);

  const act = async (name, payload) => {
    setBusy(true); setErr(null);
    try { await call(name, payload); setM(await call('getMatch', { id })); onChanged(); setMode('view'); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const st = m?.state || {};
  return (
    <Modal onClose={onClose} width="x-large" label="Recall detail">
      <ModalHeader><ModalTitle>{m ? `${m.firm} · recall ${m.event || m.id}` : 'Loading…'}</ModalTitle></ModalHeader>
      <ModalBody>
        {!m && !err ? <Spinner size="large" label="Loading" /> : null}
        {err ? <SectionMessage appearance="error" title="Couldn't complete that"><Text>{err}</Text></SectionMessage> : null}
        {m ? (
          <Stack space="space.200">
            <Inline space="space.100" shouldWrap alignBlock="center">
              <LevelLozenge m={m} />
              <Lozenge appearance={KIND_APPEARANCE[m.kind] || 'default'}>{m.kindLabel}</Lozenge>
              <Lozenge appearance={st.status === 'capa' ? 'success' : st.status === 'dismissed' ? 'default' : 'inprogress'}>{STATUS_LABEL[st.status] || st.status}</Lozenge>
              <Text size="small" color="color.text.subtle">{`Posted ${m.posted} · initiated ${m.initiated || '?'} · FDA status: ${m.status || '?'} · ${m.source === 'drug' ? 'FDA drug recall' : `product code ${m.productCode || '?'}`}`}</Text>
            </Inline>
            <Text weight="semibold">{m.title}</Text>
            <SectionMessage appearance={m.level === 'high' ? 'warning' : 'information'} title="Why Recall Watch flagged this">
              <List type="unordered">{m.reasons.map((r, i) => <ListItem key={i}>{r}</ListItem>)}</List>
            </SectionMessage>
            <Reach m={m} w={work} err={workErr} />
            <Stack space="space.100">
              <Heading size="xsmall">Your affected parts</Heading>
              {m.parts.length ? (
                <List type="unordered">{m.parts.map(p => <ListItem key={p.id}>{`${p.id}: ${p.description} (${p.supplier}), used in ${p.product}`}</ListItem>)}</List>
              ) : <Text>{`No single part: the recall is for the same FDA device type as your product${m.products.length > 1 ? 's' : ''} ${m.products.join(', ')}.`}</Text>}
            </Stack>
            <ProductWork w={work} err={workErr} capaKey={capaKey} />
            <Stack space="space.100">
              <Heading size="xsmall">What FDA says</Heading>
              <Box xcss={quote}><Stack space="space.100">
                <Field label="Reason">{m.reason}</Field>
                {m.rootCause ? <Field label="Root cause">{m.rootCause}</Field> : null}
                {m.action ? <Field label="Firm action">{clip(m.action, 500)}</Field> : null}
              </Stack></Box>
              <Inline space="space.100" alignBlock="center">
                <Link href={m.fdaUrl} openNewTab>Open the FDA notice</Link>
                <Text size="small" color="color.text.subtle">{`${m.recordCount} FDA record${m.recordCount === 1 ? '' : 's'} in this recall`}</Text>
              </Inline>
              <LotCheck id={id} list={m.lotList} />
            </Stack>
            {st.jiraKey ? <SectionMessage appearance="success" title={`CAPA ${st.jiraKey} is open`}><Link href={`/browse/${st.jiraKey}`} openNewTab>{`Open ${st.jiraKey}`}</Link></SectionMessage> : null}
            {mode === 'dismiss' ? (
              <Box xcss={card}><Stack space="space.100">
                <Label labelFor="dismiss-reason">Why is this not a problem for you?</Label>
                <Select inputId="dismiss-reason" options={dismissReasons.map(x => ({ label: x, value: x }))} value={reason} onChange={setReason} />
                <Label labelFor="dismiss-note">Note for the audit trail (optional)</Label>
                <Textfield id="dismiss-note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="e.g. Lot numbers checked against receiving log" />
              </Stack></Box>
            ) : null}
            {!st.jiraKey && !settings.capaProject && mode === 'view' && st.status !== 'dismissed' ? (
              <Stack space="space.050">
                <Label labelFor="capa-project">Jira project for the CAPA</Label>
                <Select inputId="capa-project" options={projects.map(p => ({ label: `${p.name} (${p.key})`, value: p.key }))} value={project} onChange={setProject} placeholder="Pick a project" />
              </Stack>
            ) : null}
            {st.history?.length ? (
              <Stack space="space.050">
                <Heading size="xxsmall">History</Heading>
                {st.history.slice().reverse().map((h, i) => (
                  <Inline key={i} space="space.100" alignBlock="center">
                    <Text size="small" color="color.text.subtle">{h.at ? new Date(h.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''}</Text>
                    {h.by ? <User accountId={h.by} /> : null}
                    <Text size="small">{`${ACTION_LABEL[h.action] || h.action}${h.note ? ` · ${h.note}` : ''}`}</Text>
                  </Inline>
                ))}
              </Stack>
            ) : null}
          </Stack>
        ) : null}
      </ModalBody>
      <ModalFooter>
        <Inline space="space.100">
          {m && mode === 'dismiss' ? (
            <>
              <Button appearance="subtle" onClick={() => setMode('view')}>Back</Button>
              <LoadingButton appearance="primary" isLoading={busy} isDisabled={!reason} onClick={() => act('dismiss', { id, reason: reason?.value, note })}>Dismiss recall</LoadingButton>
            </>
          ) : null}
          {m && mode === 'view' && st.status === 'dismissed' ? <LoadingButton isLoading={busy} onClick={() => act('reopen', { id })}>Reopen</LoadingButton> : null}
          {m && mode === 'view' && st.status === 'new' ? (
            <>
              <Button appearance="subtle" onClick={() => setMode('dismiss')}>Not affected…</Button>
              <LoadingButton appearance="primary" isLoading={busy} isDisabled={!settings.capaProject && !project}
                onClick={() => act('createCapa', { id, projectKey: settings.capaProject ? undefined : project?.value })}>Create CAPA in Jira</LoadingButton>
            </>
          ) : null}
          <Button appearance="subtle" onClick={onClose}>Close</Button>
        </Inline>
      </ModalFooter>
    </Modal>
  );
}

// ---------- parts tab ----------
function PartsTab({ ov, reload, isAdmin }) {
  const [parts, setParts] = useState(null);
  const [csv, setCsv] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => call('getParts').then(setParts).catch(e => setMsg({ type: 'error', text: e.message })), []);
  useEffect(() => { load(); }, [load, ov.partsMeta?.savedAt]);

  const save = async (fn, payload) => {
    setBusy(true); setMsg(null);
    try {
      const r = await call(fn, payload);
      setMsg({ type: 'success', text: `Saved ${r.partsMeta.count} parts. Checking FDA recalls now; this takes about a minute.` });
      setCsv(''); await reload(); await load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    finally { setBusy(false); }
  };

  const makeDemoWork = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await call('createDemoWork');
      setMsg({ type: 'success', text: `Created ${r.created} demo work items and linked each product record (${r.records.map(x => x.key).join(', ')}). The Release gate tab shows the lots once the check finishes.` });
      await reload(); await load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    finally { setBusy(false); }
  };

  const head = { cells: ['Part', 'Description', 'Supplier', 'Supplier part no.', 'Used in'].map(c => ({ key: c, content: c, isSortable: true })) };
  const rows = (parts?.items || []).map((p, i) => ({ key: `${p.id}-${i}`, cells: [
    { key: p.id, content: p.id }, { key: p.description, content: p.description }, { key: p.supplier, content: p.supplier },
    { key: p.supplierPart || '', content: p.supplierPart || '' },
    { key: p.product, content: p.jiraKey
      ? <Inline space="space.075" alignBlock="center"><Text>{p.product}</Text><Link href={`/browse/${p.jiraKey}`} openNewTab>{p.jiraKey}</Link></Inline>
      : p.product }] }));

  return (
    <Stack space="space.200">
      {msg ? <SectionMessage appearance={msg.type}><Text>{msg.text}</Text></SectionMessage> : null}
      {isAdmin ? (
        <Box xcss={card}>
          <Stack space="space.150">
            <Heading size="small">Upload your parts list</Heading>
            <Text>{'A CSV with one row per purchased part. Required columns: our_product, part_description, supplier. Optional: part_number, supplier_aliases (separate with ;), supplier_part_number, k_number, our_product_code, component_product_code, jira_key.'}</Text>
            <FilePicker label="CSV file" description="Up to 2 MB, 5,000 rows" onChange={files => {
              const f = files?.[0]; if (!f) return;
              const text = decodeFile(f);
              if (text.startsWith('PK') || /\u0000/.test(text) || (text.match(/�/g) || []).length > 20) {
                setCsv(''); setMsg({ type: 'error', text: `${f.name} looks like an Excel or other binary file, not CSV. In Excel use File > Save As > CSV UTF-8, then upload that.` });
                return;
              }
              setMsg(null); setCsv(text); setName(f.name);
            }} />
            <Label labelFor="csv-paste">Or paste CSV text</Label>
            <TextArea id="csv-paste" value={csv} onChange={e => setCsv(e.target.value)} minimumRows={4} isMonospaced placeholder="our_product,part_description,supplier,..." />
            <Inline space="space.100">
              <LoadingButton appearance="primary" isLoading={busy} isDisabled={!csv.trim()} onClick={() => save('saveParts', { csv, name: name || 'Pasted parts list' })}>Save parts list</LoadingButton>
              <LoadingButton isLoading={busy} onClick={() => save('loadSampleParts')}>Load the sample list (Sample Kit Co)</LoadingButton>
            </Inline>
          </Stack>
        </Box>
      ) : <SectionMessage appearance="information"><Text>Only Jira admins can change the parts list.</Text></SectionMessage>}
      {isAdmin && parts?.canMakeDemoWork ? (
        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="small">Trying it out? Add demo Jira work</Heading>
            <Text>{'The sample list doesn\'t point at any Jira records yet, so the release gate has no lots to check. This makes a product record for each sample product, a customer order it holds up and a lot release with its component lots. One Foley catheter lot is a real one from FDA\'s recall 98716. Everything is labelled recall-watch-demo, so it is easy to find and delete.'}</Text>
            {ov.settings.capaProject
              ? <Inline><LoadingButton isLoading={busy} onClick={makeDemoWork}>{`Create demo work items in ${ov.settings.capaProject}`}</LoadingButton></Inline>
              : <Text color="color.text.subtle">Choose a CAPA project in Settings first. The demo items go there.</Text>}
          </Stack>
        </Box>
      ) : null}
      <Heading size="small">{parts?.meta ? `Current list: ${parts.meta.name} (${parts.meta.count} parts)` : 'No parts list yet'}</Heading>
      {parts?.items?.length ? <DynamicTable head={head} rows={rows} rowsPerPage={20} label="Parts list" /> : null}
    </Stack>
  );
}

// ---------- settings tab ----------
const SIGNERS = [{ label: 'Anyone who can edit the lot\'s work item', value: 'edit' }, { label: 'Only project admins', value: 'projectAdmin' }];
function SettingsTab({ ov, reload, projects }) {
  const s = ov.settings;
  const [project, setProject] = useState(s.capaProject ? { label: s.capaProject, value: s.capaProject } : null);
  const [issueType, setIssueType] = useState(s.capaIssueType || '');
  const [lookback, setLookback] = useState({ label: `${s.lookbackDays} days`, value: s.lookbackDays });
  const [signers, setSigners] = useState(SIGNERS.find(x => x.value === s.gateSigners) || SIGNERS[0]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!ov.isAdmin) return <SectionMessage appearance="information"><Text>Only Jira admins can change settings.</Text></SectionMessage>;
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await call('saveSettings', { capaProject: project?.value || '', capaIssueType: issueType, lookbackDays: lookback.value, gateSigners: signers.value });
      setMsg({ type: 'success', text: r.sync ? 'Saved. Re-checking recalls for the new period.' : 'Saved.' });
      await reload();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    finally { setBusy(false); }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        {msg ? <SectionMessage appearance={msg.type}><Text>{msg.text}</Text></SectionMessage> : null}
        <Label labelFor="set-project">Jira project for CAPA tickets</Label>
        <Select inputId="set-project" options={projects.map(p => ({ label: `${p.name} (${p.key})`, value: p.key }))} value={project} onChange={setProject} isClearable placeholder="Ask each time" />
        <Label labelFor="set-type">Work item type (optional)</Label>
        <Textfield id="set-type" value={issueType} onChange={e => setIssueType(e.target.value)} placeholder="CAPA, Task or Bug: first one that exists is used" />
        <Label labelFor="set-lookback">How far back to check FDA recalls</Label>
        <Select inputId="set-lookback" options={ov.lookbackOptions.map(d => ({ label: `${d} days`, value: d }))} value={lookback} onChange={setLookback} />
        <Label labelFor="set-signers">Who can sign off a lot that needs a person</Label>
        <Select inputId="set-signers" options={SIGNERS} value={signers} onChange={setSigners} />
        <Text size="small" color="color.text.subtle">Nobody can sign off a lot that is on FDA&apos;s recalled list. It has to come out of the kit.</Text>
        <Inline><LoadingButton appearance="primary" isLoading={busy} onClick={save}>Save settings</LoadingButton></Inline>
        <Text size="small" color="color.text.subtle">Recall Watch reads public openFDA device and drug recall data once a day. Your parts list stays in this app's storage on Atlassian's platform; nothing about it is sent to FDA.</Text>
      </Stack>
    </Box>
  );
}

// ---------- cleared tab ----------
function ClearedTab({ count }) {
  const [data, setData] = useState(null);
  useEffect(() => { call('getCleared').then(setData).catch(() => setData({ items: [] })); }, [count]);
  if (!data) return <Spinner label="Loading" />;
  const head = { cells: [{ key: 'p', content: 'Posted', isSortable: true }, { key: 'f', content: 'Firm', isSortable: true }, { key: 't', content: 'Recalled product' }, { key: 'w', content: 'Why it was cleared' }] };
  const rows = data.items.map(c => ({ key: c.id, cells: [
    { key: c.posted, content: <Text size="small">{c.posted}</Text> }, { key: c.firm, content: c.firm },
    { key: 't', content: <Text size="small">{clip(c.title, 120)}</Text> }, { key: 'w', content: <Text size="small">{c.reason}</Text> }] }));
  return (
    <Stack space="space.150">
      <Text>{`Recalls that looked related at first (a supplier's name or the same device type) but didn't match what you buy. Kept so an auditor can see they were checked.`}</Text>
      <DynamicTable head={head} rows={rows} rowsPerPage={20} defaultSortKey="p" defaultSortOrder="DESC" label="Checked recalls" emptyView={<Text>Nothing cleared yet.</Text>} />
    </Stack>
  );
}

// ---------- app ----------
const PARTS_TAB = 5;
function App() {
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(null);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [projects, setProjects] = useState([]);
  const [board, setBoard] = useState({ data: null, err: null, busy: false });
  const poll = useRef(null);

  const reload = useCallback(async () => {
    try { setOv(await call('getOverview')); setErr(null); } catch (e) { setErr(e.message); }
  }, []);

  useEffect(() => { reload(); call('getProjects').then(p => setProjects(Array.isArray(p) ? p : [])).catch(() => {}); }, [reload]);

  const loadBoard = useCallback(async () => {
    setBoard(b => ({ ...b, err: null, busy: true }));
    try { setBoard({ data: await call('getGateBoard'), err: null, busy: false }); } catch (e) { setBoard({ data: null, err: e.message, busy: false }); }
  }, []);
  const partsAt = ov?.partsMeta?.savedAt;
  const syncState = ov?.sync?.state;
  useEffect(() => { if (partsAt && !['queued', 'running'].includes(syncState)) loadBoard(); }, [partsAt, syncState, loadBoard]);

  // While a sync runs, poll its status; reload everything when it finishes.
  useEffect(() => {
    const running = ['queued', 'running'].includes(ov?.sync?.state);
    if (!running) return undefined;
    poll.current = setInterval(async () => {
      try {
        const s = await call('getSync');
        if (['queued', 'running'].includes(s.state)) setOv(o => ({ ...o, sync: s }));
        else { clearInterval(poll.current); reload(); }
      } catch { /* keep polling */ }
    }, 4000);
    return () => clearInterval(poll.current);
  }, [ov?.sync?.state, reload]);

  const syncNow = async () => {
    setBusy(true);
    try { const s = await call('syncNow'); setOv(o => ({ ...o, sync: s })); } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const loadSample = async () => {
    setBusy(true);
    try { await call('loadSampleParts'); await reload(); } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  if (!ov && !err) return <Box xcss={page}><Spinner size="large" label="Loading Recall Watch" /></Box>;
  if (!ov) return <Box xcss={page}><SectionMessage appearance="error" title="Recall Watch couldn't load"><Text>{err}</Text></SectionMessage></Box>;

  const rows = ov.rows || [];
  const toReview = rows.filter(r => r.status === 'new');
  const capa = rows.filter(r => r.status === 'capa');
  const dismissed = rows.filter(r => r.status === 'dismissed');
  const high = toReview.filter(r => r.level === 'high').length;
  const newSince = toReview.filter(r => ov.sync?.startedAt && r.firstSeen && r.firstSeen >= ov.sync.startedAt).length;

  const lots = board.data?.lots;
  const recalled = (lots || []).filter(l => l.state === 'hold');
  const gone = recalled.filter(l => l.done).length;
  const stuck = recalled.length - gone;

  const bySupplier = Object.entries(toReview.reduce((acc, r) => {
    (r.suppliers.length ? r.suppliers : [r.products[0] ? `Your device: ${r.products[0]}` : 'Your devices']).forEach(s => { acc[s] = (acc[s] || 0) + 1; });
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([supplier, count]) => ({ supplier, count }));

  return (
    <Box xcss={page}>
      <Stack space="space.250">
        <Text color="color.text.subtle">Checks FDA device and drug recalls every day against the parts you buy, and stops a kit lot from being released with a recalled part inside.</Text>
        {err ? <SectionMessage appearance="error"><Text>{err}</Text></SectionMessage> : null}
        <SyncLine sync={ov.sync} partsMeta={ov.partsMeta} onSync={syncNow} busy={busy} isAdmin={ov.isAdmin} />

        {!ov.partsMeta ? (
          <Box xcss={card}>
            <EmptyState header="Add your parts list to start"
              description="Recall Watch needs to know what you buy and who from. Upload a CSV of your bill of materials, or try it with a sample list from a fictional kit maker."
              primaryAction={ov.isAdmin ? <LoadingButton appearance="primary" isLoading={busy} onClick={loadSample}>Try the sample list</LoadingButton> : null}
              secondaryAction={<Button onClick={() => setTab(PARTS_TAB)}>Upload my list</Button>} />
          </Box>
        ) : (
          <Inline space="space.200" shouldWrap>
            <Stat label="Kit lots with a recalled part, not released yet" value={lots ? stuck : '…'} appearance={stuck ? 'removed' : null} hint="stopped" />
            <Stat label="Already released with a recalled part" value={lots ? gone : '…'} appearance={gone ? 'removed' : null} hint="act first" />
            <Stat label="Strong recall matches to review" value={high} appearance={newSince ? 'new' : null} hint={`${newSince} new`} />
            <Stat label="Recalls checked, not affected" value={ov.clearedCount + dismissed.length} />
          </Inline>
        )}

        <Tabs id="rw-tabs" selected={tab} onChange={setTab}>
          <TabList>
            <Tab>{lots ? `Release gate (${lots.filter(l => !l.done && !['clear', 'signed'].includes(l.state)).length} on hold)` : 'Release gate'}</Tab>
            <Tab>{`To review (${toReview.length})`}</Tab>
            <Tab>{`CAPA opened (${capa.length})`}</Tab>
            <Tab>{`Dismissed (${dismissed.length})`}</Tab>
            <Tab>{`Checked, not affected (${ov.clearedCount})`}</Tab>
            <Tab>Parts list</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel><Box xcss={tabPad}>{ov.partsMeta ? <GateTab board={board.data} err={board.err} busy={board.busy} onReload={loadBoard} /> : <Text>Add a parts list first. Then every kit lot linked to your products is checked here.</Text>}</Box></TabPanel>
          <TabPanel>
            <Box xcss={tabPad}>
              <Stack space="space.200">
                {bySupplier.length > 1 ? (
                  <Box xcss={card}><HorizontalBarChart data={bySupplier} xAccessor="supplier" yAccessor="count" title="Matches to review by supplier" height={Math.max(200, bySupplier.length * 44 + 70)} hideMenu /></Box>
                ) : null}
                <MatchTable rows={toReview} onOpen={setOpen} emptyText={ov.partsMeta ? 'Nothing to review. New FDA recalls are checked daily.' : 'Add a parts list first.'} />
              </Stack>
            </Box>
          </TabPanel>
          <TabPanel><Box xcss={tabPad}><MatchTable rows={capa} onOpen={setOpen} emptyText="No CAPAs opened from Recall Watch yet." /></Box></TabPanel>
          <TabPanel><Box xcss={tabPad}><MatchTable rows={dismissed} onOpen={setOpen} showStatus emptyText="Nothing dismissed." /></Box></TabPanel>
          <TabPanel><Box xcss={tabPad}><ClearedTab count={ov.clearedCount} /></Box></TabPanel>
          <TabPanel><Box xcss={tabPad}><PartsTab ov={ov} reload={reload} isAdmin={ov.isAdmin} /></Box></TabPanel>
          <TabPanel><Box xcss={tabPad}><SettingsTab ov={ov} reload={reload} projects={projects} /></Box></TabPanel>
        </Tabs>
      </Stack>
      <ModalTransition>
        {open ? <Detail id={open} onClose={() => setOpen(null)} onChanged={reload} dismissReasons={ov.dismissReasons} settings={ov.settings} projects={projects} /> : null}
      </ModalTransition>
    </Box>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
