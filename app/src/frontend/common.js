// Shared by the dashboard and the work item panel.
import { invoke } from '@forge/bridge';

// Resolvers answer { error } for problems a person can fix; turn that back into an exception.
export const call = async (name, payload) => {
  const r = await invoke(name, payload);
  if (r && r.error) throw new Error(r.error);
  return r;
};

export const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '');
export const day = iso => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const when = iso => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const DECISION = { stopped: 'Release stopped', released: 'Released', signed: 'Signed off', 'lot-changed': 'Lot changed' };

const plain = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Does FDA's firm name already contain the supplier name on the parts list? If not, the person needs to be told why it matched.
export const sameName = (firm, supplier) => ` ${plain(firm)} `.includes(` ${plain(supplier)} `);
