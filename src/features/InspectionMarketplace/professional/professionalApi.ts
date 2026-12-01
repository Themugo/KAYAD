// PROFESSIONAL PROFILES API (R16): inspector / mechanic identity, qualifications and verification status.
import { api as http } from '../../../api/api';
const unwrap = <T,>(r: { data?: any }): T => (r?.data?.data ?? r?.data) as T;

export type Profession = 'inspector' | 'mechanic';
export type ProfStatus = 'draft' | 'submitted' | 'under_review' | 'more_information_required' | 'approved' | 'rejected' | 'expired' | 'suspended' | 'revoked';
export interface Qualification { id: string; title: string; issuer: string; certificateNumber?: string | null; issuedOn?: string | null; expiresOn?: string | null; status: 'declared' | 'verified' | 'rejected' | 'expired'; reviewNote?: string | null; hasDocument: boolean; documentRef?: string | null }
export interface Profile { id: string; profession: Profession; headline?: string | null; bio?: string | null; yearsExperience?: number | null; specialisations: string[]; status: ProfStatus; submittedAt?: string | null; decidedAt?: string | null; decisionReason?: string | null; expiresAt?: string | null; qualifications: Qualification[]; applicant?: { name: string | null; email: string | null }; history?: Array<{ event_type: string; from_status?: string; to_status?: string; reason?: string; created_at: string }> }
export type ProfDecision = 'start_review' | 'request_info' | 'approve' | 'reject' | 'suspend' | 'restore' | 'revoke' | 'expire';

export const professionalApi = {
  mine: async () => unwrap<{ profiles: Profile[] }>(await http.get('/v1/professionals/me')),
  save: async (p: Profession, body: { headline?: string; bio?: string; yearsExperience?: number; specialisations?: string[] }) => unwrap<Profile>(await http.put(`/v1/professionals/me/${p}`, body)),
  addQualification: async (p: Profession, body: { title: string; issuer: string; certificateNumber?: string; issuedOn?: string; expiresOn?: string }) => unwrap<Qualification>(await http.post(`/v1/professionals/me/${p}/qualifications`, body)),
  removeQualification: async (p: Profession, id: string) => unwrap<{ removed: boolean }>(await http.delete(`/v1/professionals/me/${p}/qualifications/${id}`)),
  submit: async (p: Profession) => unwrap<unknown>(await http.post(`/v1/professionals/me/${p}/submit`, {})),
  // governance (administrator only; the server enforces it)
  adminAttention: async () => unwrap<{ items: Array<{ kind: 'inspection_booking' | 'garage_job'; workId: string; providerId: string; profession: Profession; workStatus: string; profileStatus: string; reason: string }>; total: number }>(await http.get('/admin/professional-verification/attention')),
  adminQueue: async (params: { status?: string; profession?: Profession } = {}) => unwrap<{ items: Profile[] }>(await http.get('/admin/professional-verification', { params })),
  adminGet: async (id: string) => unwrap<Profile>(await http.get(`/admin/professional-verification/${id}`)),
  adminDecide: async (id: string, decision: ProfDecision, reason?: string) => unwrap<unknown>(await http.post(`/admin/professional-verification/${id}/decision`, { decision, reason })),
  adminDecideQualification: async (id: string, decision: 'verify' | 'reject', note?: string) => unwrap<unknown>(await http.post(`/admin/professional-verification/qualifications/${id}/decision`, { decision, note })),
};
export default professionalApi;

export const PROF_STATUS_LABEL: Record<ProfStatus, string> = {
  draft: 'Draft', submitted: 'Submitted — waiting for review', under_review: 'Under review', more_information_required: 'More information needed', approved: 'Verified', rejected: 'Not approved', expired: 'Expired', suspended: 'Suspended', revoked: 'Revoked',
};
export const PROF_LABEL: Record<Profession, string> = { inspector: 'Vehicle inspector', mechanic: 'Mechanic' };
