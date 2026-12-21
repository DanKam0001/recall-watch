// Jira calls. CAPA tickets are created as the user who confirms them (asUser), so Jira's own permissions apply
// and the ticket shows who raised it.
import api, { route } from '@forge/api';
import { getChunked, getSettings, getState, updateState } from './store';
import { productKeys } from './graph';

export const fdaUrl = m => (m.cfresId
  ? `https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfRES/res.cfm?id=${encodeURIComponent(m.cfresId)}`
  : `https://www.accessdata.fda.gov/scripts/ires/?Event=${encodeURIComponent(m.event || m.id)}`);

export async function isJiraAdmin() {
  try {
    const r = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!r.ok) return false;
    const j = await r.json();
    return !!j.permissions?.ADMINISTER?.havePermission;
  } catch { return false; }
}

export async function listProjects() {
  const r = await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=100&orderBy=name&action=create`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.values || []).map(p => ({ key: p.key, name: p.name }));
}

export async function pickIssueType(projectKey, preferred) {
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?maxResults=50`);
  if (!r.ok) throw new Error(`You can't create work items in project ${projectKey} (Jira said ${r.status}).`);
  const j = await r.json();
  const types = (j.issueTypes || j.values || []).filter(t => !t.subtask);
  for (const w of [preferred, 'CAPA', 'Task', 'Bug', 'Story'].filter(Boolean).map(s => s.toLowerCase())) {
    const t = types.find(x => x.name.toLowerCase() === w);
    if (t) return t;
  }
  if (!types.length) throw new Error(`Project ${projectKey} has no work item types you can create.`);
  return types[0];
}

// Atlassian Document Format helpers.
const txt = (t, marks) => ({ type: 'text', text: String(t || ' '), ...(marks ? { marks } : {}) });
const para = (...c) => ({ type: 'paragraph', content: c });
const head = t => ({ type: 'heading', attrs: { level: 3 }, content: [txt(t)] });
const node = x => (typeof x === 'string' ? txt(x) : x);
const bullets = items => ({ type: 'bulletList', content: items.map(i => ({ type: 'listItem', content: [para(...[].concat(i).map(node))] })) });
const link = (t, href) => txt(t, [{ type: 'link', attrs: { href } }]);
const strong = t => txt(t, [{ type: 'strong' }]);

export function capaDescription(m) {
  const pct = `${Math.round(m.confidence * 100)}%`;
  return {
    type: 'doc', version: 1, content: [
      para(txt('Recall Watch flagged FDA recall event '), strong(m.event || m.id), txt(` (posted ${m.posted}) by ${String(m.firm).replace(/\.$/, '')}. Match confidence ${pct}.`)),
      head('Why it was flagged'),
      bullets(m.reasons.length ? m.reasons : ['See recall details below.']),
      head('Your affected parts'),
      bullets(m.parts.length ? m.parts.map(p => `${p.id}: ${p.description} from ${p.supplier}, used in ${p.product}`)
        : m.products.map(p => `Product: ${p} (same FDA device type)`)),
      head('FDA recall'),
      para(strong('Product: '), txt(m.title)),
      para(strong('Reason: '), txt(m.reason)),
      ...(m.rootCause ? [para(strong('Root cause (FDA): '), txt(m.rootCause))] : []),
      ...(m.action ? [para(strong('Firm action: '), txt(m.action))] : []),
      para(strong('Status: '), txt(m.status || 'unknown'), txt(' · '), link('Open the FDA notice', fdaUrl(m))),
      head('Suggested checks'),
      bullets(['Compare received lots against the lot list in the FDA notice',
        'Quarantine affected stock and work-in-progress',
        'Decide whether finished products need a field action',
        'Record the decision and evidence on this ticket']),
      para(txt('Created by Recall Watch from public openFDA data. Confirm against the FDA notice before acting.', [{ type: 'em' }])),
    ],
  };
}

export async function findMatch(id) {
  const { items } = await getChunked('matches');
  return items.find(m => m.id === String(id)) || null;
}

export async function createCapa(id, accountId, { projectKey } = {}) {
  const m = await findMatch(id);
  if (!m) throw new Error(`No recall match ${id}. Run a sync first.`);
  const state = await getState(id);
  if (state.jiraKey) return { key: state.jiraKey, existing: true };
  const settings = await getSettings();
  const project = projectKey || settings.capaProject;
  if (!project) throw new Error('Choose a Jira project for CAPA tickets in Settings first.');
  const type = await pickIssueType(project, settings.capaIssueType);
  const summary = `CAPA: ${m.firm} recall ${m.event || m.id} - ${m.title}`.slice(0, 250);
  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields: { project: { key: project }, issuetype: { id: type.id }, summary,
      labels: ['recall-watch', `fda-recall-${String(m.event || m.id).replace(/\W/g, '')}`], description: capaDescription(m) } }),
  });
  if (!res.ok) throw new Error(`Jira refused the ticket (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const { key } = await res.json();
  const audit = { recallEvent: m.event, confidence: m.confidence, kind: m.kind, reasons: m.reasons,
    parts: m.parts.map(p => p.id), createdBy: accountId, createdAt: new Date().toISOString(), source: m.source === 'drug' ? 'openFDA drug recall' : 'openFDA device recall' };
  await api.asUser().requestJira(route`/rest/api/3/issue/${key}/properties/recallwatch.audit`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(audit) }).catch(() => {});
  // Link to each affected product's record: keys from the last sync plus any added to the parts list since.
  const { items: parts } = await getChunked('parts');
  const targets = [...new Set([...(m.jiraKeys || []).map(k => String(k).trim().toUpperCase()), ...productKeys(parts, m.products || []).map(p => p.jiraKey)])]
    .filter(k => /^[A-Z][A-Z0-9_]{0,19}-\d{1,9}$/.test(k));
  for (const target of targets) {
    await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key }, outwardIssue: { key: target } }) }).catch(() => {});
  }
  await updateState(id, { status: 'capa', jiraKey: key }, { at: new Date().toISOString(), by: accountId, action: 'capa', note: key });
  return { key, existing: false };
}
