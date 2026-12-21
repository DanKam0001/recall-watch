// The Recall Watch panel on a lot's work item: can this lot go out, and if not, what to do about it right here.
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Label, Link, LoadingButton, Lozenge, SectionMessage, Spinner, Stack, Text, TextArea, Textfield, User, xcss,
} from '@forge/react';
import { view } from '@forge/bridge';
import { call, clip, day, DECISION, sameName, when } from './common';

const HEAD = {
  hold: { appearance: 'error', title: 'Do not release this lot' },
  sign: { appearance: 'warning', title: 'A person has to clear this lot' },
  untied: { appearance: 'warning', title: 'Recall Watch can\'t tell what is in this lot' },
  stopped: { appearance: 'warning', title: 'This lot can\'t be checked right now' },
  signed: { appearance: 'success', title: 'Cleared by a person' },
  clear: { appearance: 'success', title: 'Clear to release' },
};
const TONE = { hard: 'removed', soft: 'moved' };

const card = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: '6px', padding: 'space.150' });
const bad = xcss({ borderColor: 'color.border.danger', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: '6px', padding: 'space.150', backgroundColor: 'color.background.danger' });
const wide = xcss({ width: '100%' });

// ---------- change a component lot ----------
function LotForm({ check, busy, onSave }) {
  const [open, setOpen] = useState(false);
  const [lot, setLot] = useState('');
  const old = check.listed[0] || check.lots[0] || '';
  const id = `lot-${check.recallId}-${check.partId}`;
  if (!open) return <Inline><Button onClick={() => setOpen(true)}>{old ? 'Use a different lot' : 'Record the lot number'}</Button></Inline>;
  return (
    <Box xcss={wide}>
      <Stack space="space.075">
        <Label labelFor={id}>{old ? `Lot replacing ${old}` : `Lot number for ${check.partId}`}</Label>
        <Textfield id={id} value={lot} maxLength={40} onChange={e => setLot(e.target.value)} placeholder="Lot number from the label" />
        <Inline space="space.075">
          <LoadingButton appearance="primary" isLoading={busy} isDisabled={!lot.trim()} onClick={() => onSave({ partId: check.partId, oldLot: old, newLot: lot })}>Save and re-check</LoadingButton>
          <Button appearance="subtle" onClick={() => setOpen(false)}>Cancel</Button>
        </Inline>
      </Stack>
    </Box>
  );
}

// ---------- one recall that holds the lot ----------
function Hold({ check, canEdit, busy, onSave }) {
  const hard = check.hold === 'hard';
  return (
    <Box xcss={hard ? bad : card}>
      <Stack space="space.100">
        <Stack space="space.025">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text weight="bold">{hard ? `Lot ${check.listed.join(', ')}` : check.lots.length ? `Lot ${check.lots.join(', ')}` : 'No lot recorded'}</Text>
            <Lozenge appearance={TONE[check.hold]} isBold={hard}>{hard ? 'Recalled' : 'Check by hand'}</Lozenge>
          </Inline>
          <Text size="small">{`${check.partId} · ${check.part}`}</Text>
        </Stack>
        <Text size="small">{hard ? `On FDA's list for recall ${check.recallId}, posted ${day(check.posted)}.` : `${check.why.charAt(0).toUpperCase()}${check.why.slice(1)}. Recall ${check.recallId}, posted ${day(check.posted)}.`}</Text>
        {sameName(check.firm, check.supplier)
          ? <Text size="small" color="color.text.subtle">{`Recalled by ${check.firm}`}</Text>
          : <Text size="small">{`FDA's notice names ${check.firm.replace(/[.,\s]+$/, '')}, which your parts list calls ${check.supplier}.`}</Text>}
        <Inline space="space.150" shouldWrap>
          <Link href={check.fdaUrl} openNewTab>FDA notice</Link>
          {check.capaKey ? <Link href={`/browse/${check.capaKey}`} openNewTab>{`CAPA ${check.capaKey}`}</Link> : null}
        </Inline>
        {canEdit ? <LotForm check={check} busy={busy} onSave={onSave} /> : null}
      </Stack>
    </Box>
  );
}

// ---------- sign-off ----------
function SignOff({ gate, busy, onSign }) {
  const [reason, setReason] = useState('');
  if (!gate.canSign) {
    return <Text size="small" color="color.text.subtle">{gate.signers === 'projectAdmin' ? 'A project admin can sign this off.' : 'Someone who can edit this work item can sign it off.'}</Text>;
  }
  return (
    <Box xcss={card}>
      <Stack space="space.075">
        <Label labelFor="sign-reason">Or sign it off. What did you check?</Label>
        <TextArea id="sign-reason" value={reason} minimumRows={2} maxLength={500} onChange={e => setReason(e.target.value)} placeholder="e.g. Read the lot on the carton label: 0061201, not in the notice" />
        <Inline><LoadingButton isLoading={busy} isDisabled={reason.trim().length < 10} onClick={() => onSign(reason)}>Sign and clear</LoadingButton></Inline>
        <Text size="small" color="color.text.subtle">Your name and reason go on this ticket. It covers only the checks above: if a lot or a recall changes, it has to be signed again.</Text>
      </Stack>
    </Box>
  );
}

// ---------- what passed ----------
function Passed({ checks }) {
  const [open, setOpen] = useState(false);
  if (!checks.length) return null;
  const listed = checks.filter(c => c.verdict === 'not-listed');
  return (
    <Stack space="space.075">
      <Inline><Button appearance="subtle" spacing="compact" iconAfter={open ? 'chevron-up' : 'chevron-down'} onClick={() => setOpen(!open)}>{`${open ? 'Hide' : 'Show'} ${checks.length} other recall${checks.length === 1 ? '' : 's'} checked`}</Button></Inline>
      {open ? checks.slice(0, 25).map(c => (
        <Stack key={c.sig} space="space.0">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Lozenge appearance={c.verdict === 'not-listed' ? 'success' : 'default'}>{c.hold ? 'Signed off' : c.verdict === 'not-listed' ? 'Lot not listed' : c.dismissed ? 'Dismissed' : 'Weak match'}</Lozenge>
            <Link href={c.fdaUrl} openNewTab>{`Recall ${c.recallId}`}</Link>
          </Inline>
          <Text size="small" color="color.text.subtle">{`${c.partId}${c.lots.length ? ` lot ${c.lots.join(', ')}` : ''} · ${clip(c.firm, 40)}`}</Text>
        </Stack>
      )) : null}
      {open && listed.length < checks.length ? <Text size="small" color="color.text.subtle">Weak and dismissed matches don&apos;t stop a release unless the lot itself is on FDA&apos;s list.</Text> : null}
    </Stack>
  );
}

function History({ items }) {
  if (!items?.length) return null;
  // Pressing Release five times is one story, not five: show repeats once, with the count.
  const runs = items.reduce((out, h) => {
    const last = out[out.length - 1];
    if (last && last.action === h.action && last.note === h.note && last.by === h.by) { last.at = h.at; last.times += 1; } else out.push({ ...h, times: 1 });
    return out;
  }, []);
  return (
    <Stack space="space.075">
      <Heading size="xxsmall">Decisions on this lot</Heading>
      {runs.slice(-6).reverse().map((h, i) => (
        <Stack key={`${h.at}-${i}`} space="space.0">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text size="small" weight="semibold">{`${DECISION[h.action] || h.action}${h.times > 1 ? ` (${h.times} times)` : ''}`}</Text>
            <Text size="small" color="color.text.subtle">{when(h.at)}</Text>
            {h.by ? <User accountId={h.by} /> : null}
          </Inline>
          {h.note ? <Text size="small" color="color.text.subtle">{clip(h.note, 160)}</Text> : null}
        </Stack>
      ))}
    </Stack>
  );
}

function App() {
  const [gate, setGate] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(null);

  const load = useCallback(() => call('getGate').then(g => { setGate(g); setErr(null); }).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const act = async (name, payload, note) => {
    setBusy(true); setErr(null);
    try {
      setGate(await call(name, payload));
      setChanged(note);
      view.refresh().catch(() => {}); // so the description and comments on the ticket show the change
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  if (!gate && !err) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Checking" /><Text size="small">Checking this lot against FDA recalls…</Text></Inline>;
  if (!gate) return <SectionMessage appearance="error" title="Couldn't check this lot"><Text>{err}</Text></SectionMessage>;
  if (gate.state === 'out') return <Text size="small" color="color.text.subtle">{`Nothing to check here. ${gate.headline}`}</Text>;

  const head = gate.done && gate.state === 'hold' ? { appearance: 'error', title: 'This lot already went out with a recalled part' }
    : gate.done && gate.state === 'sign' ? { appearance: 'warning', title: 'Already released, and a recall now needs checking' } : HEAD[gate.state];
  const holds = gate.checks.filter(c => c.hold);
  return (
    <Stack space="space.150">
      {err ? <SectionMessage appearance="error"><Text>{err}</Text></SectionMessage> : null}
      <SectionMessage appearance={head.appearance} title={head.title}>
        <Text>{gate.headline}</Text>
      </SectionMessage>
      {changed && gate.pass ? <Text size="small">{changed}</Text> : null}
      {gate.lapsed ? <Text size="small">The last sign-off no longer covers this lot, because a lot or a recall changed after it.</Text> : null}
      {gate.state === 'signed' ? null : holds.map(c => <Hold key={c.sig} check={c} canEdit={gate.canEdit} busy={busy}
        onSave={p => act('replaceLot', p, `${p.partId} now uses lot ${p.newLot.trim()}.`)} />)}
      {gate.state === 'sign' ? <SignOff gate={gate} busy={busy} onSign={reason => act('signGate', { reason, seen: gate.toSign }, 'Signed and recorded.')} /> : null}
      {['untied', 'stopped'].includes(gate.state) ? <Text size="small">{gate.message}</Text> : null}
      <Passed checks={gate.checks.filter(c => !c.hold || gate.state === 'signed')} />
      <History items={gate.record?.history} />
      <Inline spread="space-between" alignBlock="center">
        <Text size="small" color="color.text.subtlest">{gate.checkedAt ? `FDA data from ${when(gate.checkedAt)}` : 'No FDA check yet'}</Text>
        <Button appearance="subtle" spacing="compact" onClick={load}>Re-check</Button>
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
