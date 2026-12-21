// Dashboard tab: every lot the Teamwork Graph links to a product with a live recall, and whether it can go out.
import React, { useState } from 'react';
import {
  Box, Button, Code, DynamicTable, Heading, Inline, Link, List, ListItem, Lozenge, SectionMessage, SectionMessageAction, Spinner, Stack, Text, User, xcss,
} from '@forge/react';
import { clip, DECISION, sameName, when } from './common';

const card = xcss({ backgroundColor: 'elevation.surface.raised', boxShadow: 'elevation.shadow.raised', borderRadius: '8px', padding: 'space.200' });
const DECISION_LOOK = { stopped: 'removed', released: 'success', signed: 'inprogress', 'lot-changed': 'default' };
const STATE = {
  hold: ['removed', 'Recalled lot inside'], sign: ['moved', 'Needs a person'], untied: ['moved', 'Not tied to a product'],
  stopped: ['moved', 'Can\'t be checked'], signed: ['success', 'Cleared by a person'], clear: ['success', 'Clear'],
};

// What the table says about a lot: the recalled components first, then the ones a person has to read.
function Why({ lot }) {
  const hard = lot.checks.filter(c => c.hold === 'hard');
  const soft = lot.checks.filter(c => c.hold === 'soft');
  if (!hard.length && !soft.length) return <Text size="small">{lot.headline}</Text>;
  return (
    <Stack space="space.075">
      {hard.map(c => (
        <Stack key={`${c.recallId}${c.partId}`} space="space.0">
          <Text weight="semibold">{`Lot ${c.listed.join(', ')} of ${c.partId}, ${clip(c.part, 60)}`}</Text>
          <Text size="small" color="color.text.subtle">{`On the recalled list of FDA recall ${c.recallId}, ${c.firm}${sameName(c.firm, c.supplier) ? '' : ` (your parts list calls them ${c.supplier})`}`}</Text>
        </Stack>
      ))}
      {soft.slice(0, 3).map(c => <Text key={`${c.recallId}${c.partId}`} size="small">{`${c.partId}: ${c.why} (recall ${c.recallId}, ${c.firm})`}</Text>)}
      {soft.length > 3 ? <Text size="small" color="color.text.subtle">{`and ${soft.length - 3} more to read`}</Text> : null}
    </Stack>
  );
}

function LotTable({ lots, label }) {
  const head = { cells: [
    { key: 'lot', content: 'Kit lot', width: 26 }, { key: 'state', content: 'Gate', width: 15 }, { key: 'why', content: 'Why', width: 37 }, { key: 'orders', content: 'Open orders for this product', width: 22 }] };
  const rows = lots.map(l => ({ key: l.key, cells: [
    { key: 'lot', content: (
      <Stack space="space.025">
        <Inline space="space.075" alignBlock="center" shouldWrap><Link href={`/browse/${l.key}`} openNewTab>{l.key}</Link><Lozenge appearance={l.done ? 'success' : 'inprogress'}>{l.status}</Lozenge></Inline>
        <Text size="small">{l.summary}</Text>
      </Stack>) },
    { key: 'state', content: <Lozenge appearance={STATE[l.state][0]} isBold={l.state === 'hold'}>{STATE[l.state][1]}</Lozenge> },
    { key: 'why', content: <Why lot={l} /> },
    { key: 'orders', content: l.orders.length
      ? <Stack space="space.025">{l.orders.slice(0, 3).map(o => <Text key={o.key} size="small"><Link href={`/browse/${o.key}`} openNewTab>{o.key}</Link>{` ${clip(o.summary, 60)}`}</Text>)}</Stack>
      : <Text size="small" color="color.text.subtlest">None linked</Text> }] }));
  return <DynamicTable head={head} rows={rows} rowsPerPage={10} label={label} />;
}

function Section({ title, note, lots }) {
  if (!lots.length) return null;
  return (
    <Stack space="space.075">
      <Heading size="small">{`${title} (${lots.length})`}</Heading>
      <Text size="small" color="color.text.subtle">{note}</Text>
      <LotTable lots={lots} label={title} />
    </Stack>
  );
}

// The one step an app can't do for the customer: put the rule on their own "release" step.
function TurnOn({ ran }) {
  const [open, setOpen] = useState(!ran);
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={ran ? 'success' : 'moved'}>{ran ? 'Enforced' : 'Not enforced yet'}</Lozenge>
            <Text>{ran ? `Jira runs this check on the release step. Last run ${when(ran)}.` : 'These checks are advice until the rule sits on your release step. It takes about a minute, once.'}</Text>
          </Inline>
          <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>{open ? 'Hide steps' : 'Show steps'}</Button>
        </Inline>
        {open ? (
          <List type="ordered">
            <ListItem>Jira settings &gt; Work items &gt; Workflows. Find the workflow your lots use, then Edit.</ListItem>
            <ListItem>Add rule &gt; Marketplace rules &gt; Recall Watch &gt; Recall Watch release gate &gt; Select.</ListItem>
            <ListItem>Choose the step that releases a lot (for example &quot;Release lot&quot;), then Add, then Update workflow.</ListItem>
          </List>
        ) : null}
        {open ? <Text size="small" color="color.text.subtle">Jira then refuses that step for people, automations and API calls alike while a recalled component lot is on the ticket.</Text> : null}
      </Stack>
    </Box>
  );
}

function Decisions({ log }) {
  const head = { cells: [{ key: 'at', content: 'When', width: 17 }, { key: 'key', content: 'Lot', width: 10 }, { key: 'd', content: 'Decision', width: 15 }, { key: 'by', content: 'Who', width: 18 }, { key: 'n', content: 'Detail', width: 40 }] };
  const rows = log.map((h, i) => ({ key: `${h.key}${h.at}${i}`, cells: [
    { key: h.at, content: <Text size="small">{when(h.at)}</Text> },
    { key: h.key, content: <Link href={`/browse/${h.key}`} openNewTab>{h.key}</Link> },
    { key: h.action, content: <Lozenge appearance={DECISION_LOOK[h.action] || 'default'}>{DECISION[h.action] || h.action}</Lozenge> },
    { key: 'by', content: h.by ? <User accountId={h.by} /> : <Text size="small">Jira</Text> },
    { key: 'n', content: <Text size="small">{clip(h.note, 170)}</Text> }] }));
  return (
    <Stack space="space.075">
      <Heading size="small">Decisions</Heading>
      <DynamicTable head={head} rows={rows} rowsPerPage={8} label="Release decisions" />
    </Stack>
  );
}

export function GateTab({ board, err, busy, onReload }) {
  if (err) return <SectionMessage appearance="error" title="Couldn't check your lots" actions={[<SectionMessageAction key="r" onClick={onReload}>Try again</SectionMessageAction>]}><Text>{err}</Text></SectionMessage>;
  if (!board) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Checking lots" /><Text>Reading the lots linked to your products from the Teamwork Graph, and checking each one…</Text></Inline>;
  const { lots, log, unlinked } = board;
  const out = lots.filter(l => l.done && ['hold', 'sign'].includes(l.state));
  const held = lots.filter(l => !l.done && !['clear', 'signed'].includes(l.state));
  const fine = lots.filter(l => ['clear', 'signed'].includes(l.state) || (l.done && !out.includes(l)));
  const ran = log.find(h => ['stopped', 'released'].includes(h.action))?.at || null;
  return (
    <Stack space="space.300">
      {board.problem ? <SectionMessage appearance="warning" title="Lots can't be checked right now"><Text>{board.problem}</Text></SectionMessage> : null}
      {!board.problem && !lots.length ? (
        <SectionMessage appearance="information" title="No kit lots found yet">
          <Text>Recall Watch starts from each product&apos;s Jira record (the <Code>jira_key</Code> column of your parts list) and follows its links to the lots. Link a lot&apos;s work item to its product record and list its component lots in the description.</Text>
          <Text>Trying it out? Parts list &gt; Add demo Jira work makes a set of lots to test with.</Text>
        </SectionMessage>
      ) : null}
      <Section title="On hold" note="Jira won't release these while the rule is on. Open the lot to swap the component or sign it off." lots={held} />
      <Section title="Already released, now recalled" note="These went out before FDA's list caught up, or before the rule was on. Decide whether to contact the customer." lots={out} />
      <Section title="Clear to release" note="Every component lot was compared with FDA's lists." lots={fine} />
      {board.problem ? null : <TurnOn ran={ran} />}
      {log.length ? <Decisions log={log} /> : null}
      <Inline spread="space-between" alignBlock="center">
        <Text size="small" color="color.text.subtle">{`${board.checkedAt ? `FDA data from ${when(board.checkedAt)}. ` : ''}${unlinked?.length ? `Not covered, because the parts list gives no Jira record: ${unlinked.join(', ')}.` : 'Shows only work items you can see.'}`}</Text>
        <Button appearance="subtle" isDisabled={busy} onClick={onReload}>{busy ? 'Checking…' : 'Check lots again'}</Button>
      </Inline>
    </Stack>
  );
}
