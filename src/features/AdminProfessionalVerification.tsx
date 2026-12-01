import React, { useState } from 'react';
import professionalApi, { PROF_LABEL, PROF_STATUS_LABEL, type ProfDecision, type Profile } from './InspectionMarketplace/professional/professionalApi';
import { Loading, ErrorBox, Empty, Notice, Pill, field, btnPrimary, btnGhost, btnDanger, useLoader, useAction } from './InspectionMarketplace/organization/orgUi';

const STATUSES = ['submitted', 'under_review', 'more_information_required', 'approved', 'suspended', 'rejected', 'revoked', 'expired'];
const NEEDS_REASON: ProfDecision[] = ['request_info', 'reject', 'suspend', 'revoke'];
const actionsFor = (s: string): Array<[ProfDecision, string, 'p' | 'g' | 'd']> => {
  switch (s) {
    case 'submitted': return [['start_review', 'Start review', 'p']];
    case 'under_review': return [['approve', 'Approve', 'p'], ['request_info', 'Ask for more information', 'g'], ['reject', 'Reject', 'd']];
    case 'more_information_required': return [['reject', 'Reject', 'd']];
    case 'approved': return [['suspend', 'Suspend', 'd'], ['revoke', 'Revoke', 'd'], ['expire', 'Mark expired', 'g']];
    case 'suspended': return [['restore', 'Restore', 'p'], ['revoke', 'Revoke', 'd']];
    default: return [];
  }
};

/** Governance queue for inspector / mechanic verification. Administrator-only on the server; decisions are re-checked in PostgreSQL
 *  and written to an append-only history. Approval needs at least one qualification YOU have verified against its evidence. */
export default function AdminProfessionalVerification() {
  const [status, setStatus] = useState('submitted'); const [profession, setProfession] = useState('');
  const queue = useLoader(() => professionalApi.adminQueue({ status, profession: (profession || undefined) as any }), [status, profession]);
  const [openId, setOpenId] = useState<string | null>(null);
  const attention = useLoader(() => professionalApi.adminAttention(), []);
  return (
    <section aria-labelledby="pv-h" className="space-y-4" data-testid="admin-professional-verification">
      <h2 id="pv-h" className="text-lg font-bold text-[#0A3340]">Professional verification</h2>
      <div data-testid="pv-attention" className="rounded-xl border border-[#D7E7E4] bg-white p-4">
        <h3 className="font-bold text-[#0A3340]">Assignments needing attention{attention.data ? ` (${attention.data.total ?? 0})` : ''}</h3>
        <p className="text-xs text-[#5B7B84]">Active work still assigned to someone who is no longer verified. Their access is already blocked; the business or an administrator must reassign. Nothing is deleted.</p>
        {attention.loading && !attention.data ? <Loading label="Checking active assignments…" /> : attention.error ? <ErrorBox error={attention.error} what="assignments needing attention" onRetry={attention.reload} /> : (attention.data?.items?.length ? (
          <ul className="mt-2 space-y-1 text-sm">{attention.data.items!.map((i) => <li key={`${i.kind}-${i.workId}`}>{i.kind === 'garage_job' ? 'Garage job' : 'Inspection booking'} · {PROF_LABEL[i.profession]} · {i.workStatus.replace(/_/g, ' ')} · <strong>{i.reason.replace(/_/g, ' ')}</strong></li>)}</ul>
        ) : <p className="mt-2 text-sm text-[#5B7B84]">No active work is assigned to an ineligible person.</p>)}
      </div>
      <div className="flex flex-wrap gap-3">
        <div><label htmlFor="pv-s" className="text-xs font-bold block">Status</label><select id="pv-s" className={`${field} sm:w-64`} value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{PROF_STATUS_LABEL[s as keyof typeof PROF_STATUS_LABEL]}</option>)}</select></div>
        <div><label htmlFor="pv-p" className="text-xs font-bold block">Profession</label><select id="pv-p" className={`${field} sm:w-48`} value={profession} onChange={(e) => setProfession(e.target.value)}><option value="">All</option><option value="inspector">Inspector</option><option value="mechanic">Mechanic</option></select></div></div>
      {queue.loading && !queue.data ? <Loading label="Loading the queue…" /> : queue.error ? <ErrorBox error={queue.error} what="the verification queue" onRetry={queue.reload} /> : (queue.data?.items ?? []).length === 0 ? <Empty title="Nothing in this queue" /> : (
        <ul className="space-y-3">{(queue.data?.items ?? []).map((p) => (
          <li key={p.id} className="rounded-xl border border-[#D7E7E4] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="font-bold text-[#0A3340] break-words">{p.applicant?.name || 'Applicant'} · {PROF_LABEL[p.profession]}</p><p className="text-xs text-[#64748B]">{p.applicant?.email}</p></div><Pill tone={p.status === 'approved' ? 'ok' : 'warn'}>{PROF_STATUS_LABEL[p.status]}</Pill></div>
            <button type="button" className={`${btnGhost} mt-2`} aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>{openId === p.id ? 'Close' : 'Review'}</button>
            {openId === p.id && <ReviewPanel id={p.id} onChanged={queue.reload} />}
          </li>))}</ul>)}
    </section>);
}

const ReviewPanel: React.FC<{ id: string; onChanged: () => void | Promise<void> }> = ({ id, onChanged }) => {
  const d = useLoader(() => professionalApi.adminGet(id), [id]);
  const { busy, msg, run } = useAction(async () => { await d.reload(); await onChanged(); });
  const [reason, setReason] = useState('');
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <ErrorBox error={d.error} what="this profile" onRetry={d.reload} />;
  const p: Profile = d.data;
  const decide = (dec: ProfDecision, label: string) => run(() => professionalApi.adminDecide(id, dec, reason.trim() || undefined), `${label} done.`).then((g) => g && setReason(''));
  return (
    <div className="mt-3 space-y-3 border-t border-[#E3EEEC] pt-3 text-sm"><Notice msg={msg} />
      <p><strong>{p.headline}</strong>{p.yearsExperience != null ? ` · ${p.yearsExperience} years` : ''}</p>{p.bio && <p className="whitespace-pre-wrap break-words text-[#64748B]">{p.bio}</p>}
      <h4 className="font-semibold">Qualifications</h4>
      <ul className="space-y-2">{p.qualifications.map((c) => (
        <li key={c.id} className="rounded-lg border border-[#E3EEEC] p-2"><p className="font-semibold break-words">{c.title} — {c.issuer}{c.certificateNumber ? ` (${c.certificateNumber})` : ''}</p>
          <p className="text-xs text-[#64748B]">Status: {c.status}{c.expiresOn ? ` · expires ${c.expiresOn}` : ''}{c.documentRef ? ` · evidence: ${c.documentRef}` : ' · no evidence reference'}</p>
          {c.status === 'declared' && ['under_review', 'submitted', 'more_information_required'].includes(p.status) && <div className="flex gap-2 mt-1"><button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => professionalApi.adminDecideQualification(c.id, 'verify', reason.trim() || undefined), 'Verified.')}>Verify</button><button type="button" className={btnDanger} disabled={busy || !reason.trim()} onClick={() => run(() => professionalApi.adminDecideQualification(c.id, 'reject', reason.trim()), 'Rejected.')}>Reject</button></div>}</li>))}</ul>
      <div><label htmlFor={`pr-${id}`} className="text-xs font-bold block">Reason / note (required to ask for information, reject, suspend or revoke)</label><textarea id={`pr-${id}`} rows={2} maxLength={1000} className={field} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="flex flex-wrap gap-2">{actionsFor(p.status).map(([dec, label, kind]) => <button key={dec} type="button" disabled={busy || (NEEDS_REASON.includes(dec) && !reason.trim())} className={kind === 'p' ? btnPrimary : kind === 'd' ? btnDanger : btnGhost} onClick={() => decide(dec, label)}>{label}</button>)}</div>
      {(p.history ?? []).length > 0 && <details><summary className="cursor-pointer font-semibold text-[#12576D] min-h-[44px] flex items-center">History ({p.history!.length})</summary><ol className="mt-1 space-y-1 border-l-2 border-[#D7E7E4] pl-3">{p.history!.map((h, i) => <li key={i}><span className="text-xs text-[#64748B]">{new Date(h.created_at).toLocaleString()}</span> — {h.event_type.replace(/_/g, ' ')}{h.to_status ? ` → ${h.to_status}` : ''}{h.reason ? `: ${h.reason}` : ''}</li>)}</ol></details>}
    </div>);
};
