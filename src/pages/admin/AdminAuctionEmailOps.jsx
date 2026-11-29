import React, { useCallback, useEffect, useState } from 'react';
import { adminAPI } from '../../api/api.exports';

const STATUSES = [['', 'All'], ['failed', 'Failed'], ['pending', 'Pending'], ['retrying', 'Retrying'], ['delivered', 'Delivered'], ['sent', 'Sent'], ['bounced', 'Bounced'], ['rejected', 'Rejected'], ['dead_letter', 'Dead letter']];
const unwrap = (x) => x?.data ?? x;

/** Auction e-mail delivery operations over the existing delivery ledger. Recipients arrive masked from the server; retries are idempotent. */
export default function AdminAuctionEmailOps() {
  const [filters, setFilters] = useState({ status: '', auctionId: '', eventType: '', from: '', to: '' });
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [picked, setPicked] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const r = unwrap(await adminAPI.communicationOpsDeliveries({ ...params, limit: 50 }));
      setRows(Array.isArray(r?.deliveries) ? r.deliveries : []); setTotal(Number(r?.total) || 0); setPicked([]);
    } catch (e) { setRows([]); setMsg(e?.response?.data?.message || e?.message || 'Could not load deliveries'); }
  }, [filters]);
  useEffect(() => { void load(); }, [load]);

  const retry = async (ids) => {
    setBusy(true); setMsg('');
    try {
      const r = unwrap(ids.length === 1 ? { results: [(await adminAPI.retryCommunicationOps(ids[0]))?.result].filter(Boolean) } : await adminAPI.retryCommunicationOpsBatch(ids));
      const list = Array.isArray(r?.results) ? r.results : [];
      setMsg(`${list.filter((x) => x.outcome === 'sent').length} sent, ${list.filter((x) => x.outcome === 'skipped').length} skipped (already delivered or being retried), ${list.filter((x) => x.outcome === 'failed' || x.outcome === 'error').length} failed again`);
      await load();
    } catch (e) { setMsg(e?.response?.data?.message || e?.message || 'Retry failed'); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const retryable = rows.filter((r) => r.retryable);

  return (
    <section className="bg-white border rounded-xl overflow-hidden" aria-label="Auction e-mail delivery operations">
      <div className="p-4 border-b font-black">Auction e-mail delivery operations</div>
      <div className="p-4 flex flex-wrap gap-2 items-end">
        <label className="text-xs">Status<select className="block border rounded p-2" value={filters.status} onChange={set('status')}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-xs">Auction ID<input className="block border rounded p-2" value={filters.auctionId} onChange={set('auctionId')} placeholder="auction (car) id" /></label>
        <label className="text-xs">Event type<input className="block border rounded p-2" value={filters.eventType} onChange={set('eventType')} placeholder="auction.sold" /></label>
        <label className="text-xs">From<input type="date" className="block border rounded p-2" value={filters.from} onChange={set('from')} /></label>
        <label className="text-xs">To<input type="date" className="block border rounded p-2" value={filters.to} onChange={set('to')} /></label>
        <button type="button" className="border rounded p-2 font-bold" disabled={busy || picked.length === 0} onClick={() => retry(picked)}>Retry selected ({picked.length})</button>
      </div>
      {msg && <div role="status" className="px-4 pb-2 text-sm">{msg}</div>}
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th className="p-2"></th><th>Event</th><th>Recipient</th><th>Status</th><th>Attempts</th><th>Last error</th><th>Created</th><th></th></tr></thead>
        <tbody>{rows.length === 0 && <tr><td className="p-4" colSpan={8}>No deliveries match these filters.</td></tr>}
          {rows.map((r) => (
            <tr key={r.id} className="border-t">
              <td className="p-2">{r.retryable && <input type="checkbox" aria-label="select delivery" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} />}</td>
              <td>{r.eventType}</td><td>{r.recipient}</td><td>{r.status}</td><td>{r.attempts}</td><td>{r.lastError || ''}</td><td>{r.createdAt ? new Date(r.createdAt).toLocaleString('en-KE') : ''}</td>
              <td>{r.retryable && <button type="button" className="underline" disabled={busy} onClick={() => retry([r.id])}>Retry</button>}</td>
            </tr>))}
        </tbody></table></div>
      <div className="p-3 text-xs text-[#64748B]">{total} matching · {retryable.length} retryable on this page. A delivery that already reached the provider is never sent twice.</div>
    </section>
  );
}
