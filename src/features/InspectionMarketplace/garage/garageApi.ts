// ============================================================
// GARAGE SERVICE OPERATIONS API (R16). Thin typed client over /api/garage/*.
// The browser never sends an actor, a role, a status or an amount other than estimate LINE inputs; the server computes totals.
// ============================================================
import { api as http } from '../../../api/api';

const unwrap = <T,>(r: { data?: any }): T => (r?.data?.data ?? r?.data) as T;

export type JobStatus = 'requested' | 'clarification_requested' | 'garage_accepted' | 'declined' | 'quoted' | 'accepted' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'disputed' | 'refunded';
export type CustomerAction = 'cancel' | 'clarify_reply' | 'estimate_accept' | 'estimate_reject';
export type ProviderAction = 'review_accept' | 'review_decline' | 'review_clarify' | 'estimate_send' | 'jobcard_create' | 'jobcard_assign' | 'jobcard_start' | 'jobcard_update' | 'jobcard_complete' | 'post_update' | 'cancel_by_garage';

export interface JobCardLite { id?: string; kind: 'repair' | 'recovery'; status: string; assignedStaffId?: string | null; startedAt?: string | null; completedAt?: string | null; completionNote?: string | null }
export interface Job { id: string; providerId: string; status: JobStatus; category: string; title: string; description: string; symptoms?: string | null; vehicleDescription?: string | null; decisionNote?: string | null; quotedTotal?: number | null; scheduledAt?: string | null; createdAt: string; updatedAt: string; completedAt?: string | null; jobCard?: JobCardLite | null; garageName?: string | null }
export interface EstimateItem { kind: 'labour' | 'part' | 'material' | 'other'; description: string; quantity: number; unitPrice: number; lineTotal?: number }
export interface Estimate { id: string; version: number; status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'superseded' | 'expired'; currency: string; subtotal: number; taxBps: number; taxAmount: number; total: number; notes?: string | null; validUntil?: string | null; items: EstimateItem[] }
export interface TimelineEvent { id: string; type: string; at: string; message?: string; note?: string; total?: number; version?: number }
export interface JobDetail extends Job { estimates: Estimate[]; timeline: TimelineEvent[]; acceptedEstimateId?: string | null }
export interface ProviderJobDetail extends JobDetail { jobCard: (JobCardLite & { symptoms?: string | null; workItems?: unknown[]; partsUsed?: unknown[]; checklist?: Array<{ item: string; done: boolean }>; internalNotes?: string | null }) | null }
export interface GarageDashboard { role: string; awaitingReview?: number; awaitingEstimate?: number; awaitingCustomer?: number; inProgress?: number; completed?: number; assigned?: number; jobs?: Job[] }

export const newIdempotencyKey = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const garageApi = {
  createRequest: async (body: { providerId: string; category: string; title: string; description: string; symptoms?: string; vehicleDescription?: string; location?: string }, key: string) => unwrap<Job>(await http.post('/garage/requests', body, { headers: { 'Idempotency-Key': key } })),
  myRequests: async () => unwrap<{ items: Job[] }>(await http.get('/garage/requests/mine')),
  myRequest: async (id: string) => unwrap<JobDetail>(await http.get(`/garage/requests/${id}`)),
  customerAct: async (id: string, action: CustomerAction, body: { note?: string; estimateId?: string } = {}) => unwrap<Job>(await http.post(`/garage/requests/${id}/actions/${action}`, body)),
  dashboard: async (orgId: string) => unwrap<GarageDashboard>(await http.get(`/garage/provider/${orgId}/dashboard`)),
  jobs: async (orgId: string, status?: string) => unwrap<{ items: Job[] }>(await http.get(`/garage/provider/${orgId}/jobs`, { params: status ? { status } : undefined })),
  job: async (orgId: string, id: string) => unwrap<ProviderJobDetail>(await http.get(`/garage/provider/${orgId}/jobs/${id}`)),
  assignable: async (orgId: string, kind: 'repair' | 'recovery') => unwrap<{ staff: Array<{ staffId: string; role: string; name: string | null }>; unverified: Array<{ staffId: string; role: string; name: string | null; verification: string }> }>(await http.get(`/garage/provider/${orgId}/staff/assignable`, { params: { kind } })),
  saveEstimate: async (orgId: string, id: string, body: { items: Array<Pick<EstimateItem, 'kind' | 'description' | 'quantity' | 'unitPrice'>>; taxBps: number; notes?: string }) => unwrap<Estimate>(await http.put(`/garage/provider/${orgId}/jobs/${id}/estimate`, body)),
  act: async (orgId: string, id: string, action: ProviderAction, body: Record<string, unknown> = {}) => unwrap<{ job: Job }>(await http.post(`/garage/provider/${orgId}/jobs/${id}/actions/${action}`, body)),
};
export default garageApi;

export const JOB_STATUS_LABEL: Record<string, string> = {
  requested: 'Waiting for the garage', clarification_requested: 'Garage has a question', garage_accepted: 'Accepted — estimate being prepared', declined: 'Declined', quoted: 'Estimate ready', accepted: 'Estimate accepted',
  scheduled: 'Scheduled', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled', disputed: 'Disputed', refunded: 'Refunded',
};
/** Integer-cent arithmetic for the PREVIEW only (the server recomputes and is the authority on every total). */
const cents = (n: number) => Math.round(n * 100);
export const previewTotals = (items: Array<{ quantity: number; unitPrice: number }>, taxBps: number) => {
  const sub = items.reduce((s, i) => s + Math.round((cents(i.quantity) * cents(i.unitPrice)) / 100), 0);
  const tax = Math.round((sub * taxBps) / 10000);
  return { subtotal: sub / 100, tax: tax / 100, total: (sub + tax) / 100 };
};
