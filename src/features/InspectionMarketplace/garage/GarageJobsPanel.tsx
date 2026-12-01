import React, { useMemo, useState } from 'react';
import garageApi, { JOB_STATUS_LABEL, previewTotals, type EstimateItem, type Job, type ProviderAction, type ProviderJobDetail } from './garageApi';
import type { OrgSummary } from '../services/organizationApi';
import { Loading, ErrorBox, Empty, Notice, Pill, field, btnPrimary, btnGhost, btnDanger, useLoader, useAction, money } from '../organization/orgUi';

const ADVISER_ROLES = ['owner', 'garage_admin', 'service_adviser'];
const FIELD_ROLES = ['mechanic', 'technician', 'recovery_operator'];
const STATUSES = ['requested', 'clarification_requested', 'garage_accepted', 'quoted', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled'];
const tone = (s: string) => (s === 'completed' ? 'ok' : ['declined', 'cancelled'].includes(s) ? 'bad' : ['requested', 'clarification_requested'].includes(s) ? 'warn' : 'neutral') as 'ok' | 'warn' | 'bad' | 'neutral';
type Line = { kind: EstimateItem['kind']; description: string; quantity: string; unitPrice: string };

/** Garage operations: service requests -> accept/decline/clarify -> versioned estimate -> job card -> progress -> completion.
 *  Buttons mirror what the role can plausibly do; every action is re-authorised by the server and the database per job. */
export const GarageJobsPanel: React.FC<{ org: OrgSummary }> = ({ org }) => {
  const role = org.you.role; const adviser = ADVISER_ROLES.includes(role); const fieldRole = FIELD_ROLES.includes(role);
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const dash = useLoader(() => garageApi.dashboard(org.id), [org.id]);
  const list = useLoader(() => garageApi.jobs(org.id, status || undefined), [org.id, status]);
  const reloadAll = async () => { await Promise.all([list.reload(), dash.reload()]); };
  if (list.loading && !list.data) return <Loading label="Loading service requests…" />;
  if (list.error) return <ErrorBox error={list.error} what="service requests" onRetry={list.reload} />;
  const items = list.data?.items ?? []; const d = dash.data;
  return (
    <section aria-labelledby="garage-jobs" className="space-y-4">
      <div>
        <h2 id="garage-jobs" className="text-lg font-bold text-[#0A3340]">{fieldRole ? 'My jobs' : 'Service requests'}</h2>
        <p className="text-sm text-[#64748B]">{fieldRole ? 'Jobs assigned to you. Other work is not shown to your role.' : 'Customer requests, estimates and active jobs for your garage.'}</p>
      </div>
      {adviser && d && (
        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2" aria-label="Garage summary">
          {[['New requests', d.awaitingReview], ['To estimate', d.awaitingEstimate], ['With customer', d.awaitingCustomer], ['In progress', d.inProgress], ['Completed', d.completed]].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl border border-[#D7E7E4] bg-white p-3"><dt className="text-xs text-[#64748B]">{k}</dt><dd className="text-xl font-black text-[#0A3340]">{v ?? 0}</dd></div>))}
        </dl>)}
      <div><label htmlFor="gj-status" className="text-xs font-bold block">Status</label>
        <select id="gj-status" className={`${field} sm:w-64`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{JOB_STATUS_LABEL[s]}</option>)}</select></div>
      {items.length === 0 ? <Empty title="No service requests" hint={fieldRole ? 'Work assigned to you will appear here.' : 'Requests appear when customers ask your garage for a service.'} /> : (
        <ul className="space-y-3">
          {items.map((j: Job) => (
            <li key={j.id} className="rounded-xl border border-[#D7E7E4] bg-white p-4">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <div className="min-w-0"><p className="font-bold text-[#0A3340] break-words">{j.title}</p><p className="text-xs text-[#64748B]">{j.category.replace(/_/g, ' ')} · {new Date(j.createdAt).toLocaleDateString()}</p></div>
                <Pill tone={tone(j.status)}>{JOB_STATUS_LABEL[j.status] || j.status}</Pill>
              </div>
              <button type="button" className={`${btnGhost} mt-3`} aria-expanded={openId === j.id} onClick={() => setOpenId(openId === j.id ? null : j.id)}>{openId === j.id ? 'Close' : 'Open'}</button>
              {openId === j.id && <JobDetailView orgId={org.id} jobId={j.id} role={role} onChanged={reloadAll} />}
            </li>))}
        </ul>)}
    </section>
  );
};

const JobDetailView: React.FC<{ orgId: string; jobId: string; role: string; onChanged: () => void | Promise<void> }> = ({ orgId, jobId, role, onChanged }) => {
  const adviser = ADVISER_ROLES.includes(role); const manager = role === 'owner' || role === 'garage_admin';
  const job = useLoader(() => garageApi.job(orgId, jobId), [orgId, jobId]);
  const { busy, msg, run } = useAction(async () => { await job.reload(); await onChanged(); });
  const [note, setNote] = useState(''); const [message, setMessage] = useState('');
  const [assignee, setAssignee] = useState('');
  const j = job.data;
  const kind = j?.category === 'roadside_recovery' ? 'recovery' : 'repair';
  const staff = useLoader(async () => (adviser && j && ['accepted', 'scheduled', 'in_progress'].includes(j.status) ? garageApi.assignable(orgId, kind) : { staff: [], unverified: [] }), [orgId, jobId, j?.status, kind, adviser]);
  if (job.loading && !j) return <Loading label="Opening request…" />;
  if (job.error || !j) return <ErrorBox error={job.error} what="this request" onRetry={job.reload} />;
  const act = (a: ProviderAction, ok: string, extra: Record<string, unknown> = {}) => run(() => garageApi.act(orgId, jobId, a, { ...(note ? { note } : {}), ...extra }), ok).then((good) => { if (good) setNote(''); });
  const needNote = (a: ProviderAction, ok: string) => (note.trim() ? act(a, ok) : Promise.resolve(false));
  const card = j.jobCard;
  return (
    <div className="mt-3 space-y-4 border-t border-[#E3EEEC] pt-3">
      <Notice msg={msg} />
      <div className="text-sm space-y-1"><p className="whitespace-pre-wrap break-words">{j.description}</p>{j.symptoms && <p className="text-[#64748B]">Symptoms: {j.symptoms}</p>}{j.vehicleDescription && <p className="text-[#64748B]">Vehicle: {j.vehicleDescription}</p>}</div>
      {adviser && ['requested', 'clarification_requested'].includes(j.status) && (
        <div className="space-y-2">
          <label htmlFor={`n-${jobId}`} className="text-xs font-bold block">Note to the customer (required to decline or ask a question)</label>
          <textarea id={`n-${jobId}`} className={field} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {j.status === 'requested' && <button type="button" disabled={busy} className={btnPrimary} onClick={() => act('review_accept', 'Request accepted.')}>Accept request</button>}
            {j.status === 'requested' && <button type="button" disabled={busy || !note.trim()} className={btnGhost} onClick={() => needNote('review_clarify', 'Question sent.')}>Ask a question</button>}
            <button type="button" disabled={busy || !note.trim()} className={btnDanger} onClick={() => needNote('review_decline', 'Request declined.')}>Decline</button>
          </div>
        </div>)}
      {adviser && ['garage_accepted', 'quoted'].includes(j.status) && <EstimateEditor orgId={orgId} job={j} busy={busy} run={run} reload={job.reload} />}
      {j.estimates.length > 0 && !(adviser && ['garage_accepted', 'quoted'].includes(j.status)) && <EstimateList job={j} />}
      {adviser && j.status === 'accepted' && !card && (
        <div className="space-y-2"><h3 className="font-bold text-[#0A3340]">Open the job card</h3>
          <label htmlFor={`as-${jobId}`} className="text-xs font-bold block">Assign to</label>
          <select id={`as-${jobId}`} className={`${field} sm:w-72`} value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Assign later</option>{(staff.data?.staff ?? []).map((s) => <option key={s.staffId} value={s.staffId}>{s.name || 'Team member'} ({s.role.replace(/_/g, ' ')})</option>)}</select>
          {(staff.data?.unverified?.length ?? 0) > 0 && <p role="note" className="text-xs text-[#64748B]">{staff.data!.unverified.length} team member{staff.data!.unverified.length === 1 ? ' is' : 's are'} not shown because their mechanic verification is not approved or no longer current. They cannot be assigned repair work until it is.</p>}
          <button type="button" disabled={busy} className={btnPrimary} onClick={() => act('jobcard_create', 'Job card opened.', assignee ? { assignedStaffId: assignee } : {})}>Open job card</button></div>)}
      {card && <JobCardView orgId={orgId} job={j} role={role} busy={busy} run={run} staff={staff.data?.staff ?? []} />}
      {(adviser || FIELD_ROLES.includes(role)) && !['completed', 'cancelled', 'declined'].includes(j.status) && j.status !== 'requested' && (
        <div className="space-y-2"><label htmlFor={`m-${jobId}`} className="text-xs font-bold block">Update for the customer</label>
          <textarea id={`m-${jobId}`} className={field} rows={2} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <button type="button" disabled={busy || !message.trim()} className={btnGhost} onClick={() => run(() => garageApi.act(orgId, jobId, 'post_update', { message }), 'Update sent.').then((g) => g && setMessage(''))}>Send update</button></div>)}
      {manager && ['garage_accepted', 'quoted', 'accepted', 'scheduled'].includes(j.status) && (
        <div><button type="button" disabled={busy || !note.trim()} className={btnDanger} onClick={() => needNote('cancel_by_garage', 'Request cancelled.')}>Cancel this job (note required)</button></div>)}
      <Timeline events={j.timeline} />
    </div>
  );
};

const EstimateList: React.FC<{ job: ProviderJobDetail }> = ({ job }) => (
  <div className="space-y-2"><h3 className="font-bold text-[#0A3340]">Estimates</h3>
    {job.estimates.map((e) => (<div key={e.id} className="rounded-lg border border-[#E3EEEC] p-3 text-sm"><p className="font-semibold">Version {e.version} · {e.status} · {money(e.total, e.currency)}</p>
      <ul className="mt-1 text-[#64748B]">{e.items.map((i, n) => <li key={n}>{i.description} — {i.quantity} × {money(i.unitPrice)} = {money(i.lineTotal)}</li>)}</ul></div>))}
  </div>
);

const EstimateEditor: React.FC<{ orgId: string; job: ProviderJobDetail; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean>; reload: () => void }> = ({ orgId, job, busy, run }) => {
  const open = job.estimates.find((e) => e.status === 'draft' || e.status === 'sent');
  const [lines, setLines] = useState<Line[]>(() => (open?.items.length ? open.items.map((i) => ({ kind: i.kind, description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice) })) : [{ kind: 'labour', description: '', quantity: '1', unitPrice: '' }]));
  const [tax, setTax] = useState(String(open ? open.taxBps / 100 : 0)); const [notes, setNotes] = useState(open?.notes ?? '');
  const parsed = useMemo(() => lines.map((l) => ({ kind: l.kind, description: l.description.trim(), quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) })), [lines]);
  const valid = parsed.length > 0 && parsed.every((p) => p.description.length >= 2 && p.quantity > 0 && Number.isFinite(p.quantity) && p.unitPrice >= 0 && Number.isFinite(p.unitPrice) && Math.abs(p.quantity * 100 - Math.round(p.quantity * 100)) < 1e-6 && Math.abs(p.unitPrice * 100 - Math.round(p.unitPrice * 100)) < 1e-6) && Number(tax) >= 0 && Number(tax) <= 30;
  const totals = previewTotals(valid ? parsed : [], Math.round(Number(tax || 0) * 100));
  const set = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...p } : l)));
  const body = () => ({ items: parsed, taxBps: Math.round(Number(tax || 0) * 100), notes: notes.trim() || undefined });
  return (
    <div className="space-y-3"><h3 className="font-bold text-[#0A3340]">Estimate {open ? `(version ${open.version}, ${open.status})` : ''}</h3>
      {open?.status === 'sent' && <p role="status" className="text-xs rounded-lg bg-slate-50 border border-slate-300 p-2">This estimate is with the customer. Saving changes withdraws it and creates a new version you must send again.</p>}
      {lines.map((l, i) => (
        <fieldset key={i} className="grid grid-cols-2 sm:grid-cols-[110px_1fr_90px_120px_44px] gap-2 items-end"><legend className="sr-only">Line {i + 1}</legend>
          <select aria-label={`Line ${i + 1} type`} className={field} value={l.kind} onChange={(e) => set(i, { kind: e.target.value as Line['kind'] })}>{['labour', 'part', 'material', 'other'].map((k) => <option key={k}>{k}</option>)}</select>
          <input aria-label={`Line ${i + 1} description`} className={`${field} col-span-2 sm:col-span-1`} maxLength={300} value={l.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="Description" />
          <input aria-label={`Line ${i + 1} quantity`} className={field} inputMode="decimal" value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
          <input aria-label={`Line ${i + 1} unit price`} className={field} inputMode="decimal" value={l.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} placeholder="KES" />
          <button type="button" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} className={btnGhost} onClick={() => setLines((ls) => ls.filter((_, n) => n !== i))}>×</button></fieldset>))}
      <button type="button" className={btnGhost} disabled={lines.length >= 60} onClick={() => setLines((ls) => [...ls, { kind: 'part', description: '', quantity: '1', unitPrice: '' }])}>Add line</button>
      <div className="grid sm:grid-cols-2 gap-2"><div><label htmlFor="est-tax" className="text-xs font-bold block">Tax rate % (set by your garage)</label><input id="est-tax" className={field} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} /></div>
        <div><label htmlFor="est-notes" className="text-xs font-bold block">Notes for the customer</label><input id="est-notes" className={field} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div></div>
      <p className="text-sm" aria-live="polite">Preview: subtotal {money(totals.subtotal)} + tax {money(totals.tax)} = <strong>{money(totals.total)}</strong> <span className="text-[#64748B]">(the server recalculates the final amounts)</span></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !valid} className={btnGhost} onClick={() => run(() => garageApi.saveEstimate(orgId, job.id, body()), 'Estimate saved as draft.')}>Save draft</button>
        <button type="button" disabled={busy || !valid || open?.status === 'sent'} className={btnPrimary} onClick={async () => { if (await run(() => garageApi.saveEstimate(orgId, job.id, body()), 'Estimate saved.')) await run(() => garageApi.act(orgId, job.id, 'estimate_send'), 'Estimate sent to the customer.'); }}>Save and send to customer</button></div>
    </div>);
};

const JobCardView: React.FC<{ orgId: string; job: ProviderJobDetail; role: string; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<boolean>; staff: Array<{ staffId: string; role: string; name: string | null }> }> = ({ orgId, job, role, busy, run, staff }) => {
  const card = job.jobCard!; const adviser = ADVISER_ROLES.includes(role);
  const [check, setCheck] = useState(() => (card.checklist ?? []).map((c) => ({ ...c }))); const [newItem, setNewItem] = useState(''); const [internal, setInternal] = useState(card.internalNotes ?? '');
  const [assignee, setAssignee] = useState(''); const [done, setDone] = useState('');
  const editing = ['in_progress', 'awaiting_parts', 'quality_check'].includes(card.status);
  return (
    <div className="space-y-3 rounded-lg bg-[#F5F8F8] border border-[#D7E7E4] p-3"><h3 className="font-bold text-[#0A3340]">Job card <Pill tone="neutral">{card.status.replace(/_/g, ' ')}</Pill></h3>
      {adviser && card.status !== 'completed' && staff.length > 0 && (<div className="flex flex-wrap gap-2 items-end"><div><label htmlFor="jc-as" className="text-xs font-bold block">Assign to</label><select id="jc-as" className={`${field} sm:w-64`} value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Choose…</option>{staff.map((s) => <option key={s.staffId} value={s.staffId}>{s.name || 'Team member'}</option>)}</select></div>
        <button type="button" className={btnGhost} disabled={busy || !assignee} onClick={() => run(() => garageApi.act(orgId, job.id, 'jobcard_assign', { assignedStaffId: assignee }), 'Assigned.')}>Assign</button></div>)}
      {card.status === 'open' && <button type="button" className={btnPrimary} disabled={busy || !card.assignedStaffId} onClick={() => run(() => garageApi.act(orgId, job.id, 'jobcard_start'), 'Work started.')}>{card.assignedStaffId ? 'Start work' : 'Assign someone to start'}</button>}
      {editing && (<>
        <ul className="space-y-1">{check.map((c, i) => (<li key={i}><label className="flex items-center gap-2 min-h-[44px] text-sm"><input type="checkbox" checked={!!c.done} onChange={(e) => setCheck((cs) => cs.map((x, n) => (n === i ? { ...x, done: e.target.checked } : x)))} />{c.item}</label></li>))}</ul>
        <div className="flex gap-2"><input aria-label="New checklist item" className={field} maxLength={200} value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add checklist item" /><button type="button" className={btnGhost} disabled={!newItem.trim()} onClick={() => { setCheck((cs) => [...cs, { item: newItem.trim(), done: false }]); setNewItem(''); }}>Add</button></div>
        <label htmlFor="jc-int" className="text-xs font-bold block">Internal notes (never shown to the customer)</label><textarea id="jc-int" className={field} rows={2} maxLength={4000} value={internal} onChange={(e) => setInternal(e.target.value)} />
        <div className="flex flex-wrap gap-2"><button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => garageApi.act(orgId, job.id, 'jobcard_update', { checklist: check, internalNotes: internal }), 'Job card saved.')}>Save progress</button>
          <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => garageApi.act(orgId, job.id, 'jobcard_update', { checklist: check, status: 'awaiting_parts' }), 'Marked as waiting for parts.')}>Waiting for parts</button></div>
        <label htmlFor="jc-done" className="text-xs font-bold block">Completion note</label><input id="jc-done" className={field} maxLength={2000} value={done} onChange={(e) => setDone(e.target.value)} />
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(async () => { await garageApi.act(orgId, job.id, 'jobcard_update', { checklist: check, internalNotes: internal }); await garageApi.act(orgId, job.id, 'jobcard_complete', done ? { note: done } : {}); }, 'Job completed.')}>Mark completed</button></>)}
    </div>);
};

const Timeline: React.FC<{ events: ProviderJobDetail['timeline'] }> = ({ events }) => (
  <details className="text-sm"><summary className="cursor-pointer font-semibold text-[#12576D] min-h-[44px] flex items-center">History ({events.length})</summary>
    <ol className="mt-2 space-y-1 border-l-2 border-[#D7E7E4] pl-3">{events.map((e) => <li key={e.id}><span className="text-xs text-[#64748B]">{new Date(e.at).toLocaleString()}</span> — {e.type.replace(/_/g, ' ')}{e.message ? `: ${e.message}` : e.note ? `: ${e.note}` : ''}</li>)}</ol></details>
);
export default GarageJobsPanel;
