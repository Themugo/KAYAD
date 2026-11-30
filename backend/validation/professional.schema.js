// R16 — strict schemas for professional (inspector / mechanic) profiles. Status, reviewer and expiry fields are NOT accepted from the client.
import { z } from 'zod';
export const PROFESSIONS = ['inspector', 'mechanic'];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
export const profileUpsertSchema = z.object({
  headline: z.string().trim().min(3).max(160).optional(),
  bio: z.string().trim().max(4000).optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
  specialisations: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
}).strict().refine((o) => Object.keys(o).length > 0, { message: 'Nothing to update' });
export const qualificationSchema = z.object({
  title: z.string().trim().min(2).max(200),
  issuer: z.string().trim().min(2).max(200),
  certificateNumber: z.string().trim().max(100).optional(),
  issuedOn: day.optional(), expiresOn: day.optional(),
  documentRef: z.string().trim().max(500).optional(),
}).strict();
export const adminProfileDecisionSchema = z.object({
  decision: z.enum(['start_review', 'request_info', 'approve', 'reject', 'suspend', 'restore', 'revoke', 'expire']),
  reason: z.string().trim().max(1000).optional(),
}).strict();
export const adminQualificationDecisionSchema = z.object({
  decision: z.enum(['verify', 'reject']),
  note: z.string().trim().max(1000).optional(),
}).strict();
export const queueQuerySchema = z.object({
  status: z.enum(['draft', 'submitted', 'under_review', 'more_information_required', 'approved', 'rejected', 'expired', 'suspended', 'revoked']).optional(),
  profession: z.enum(PROFESSIONS).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
}).strict();
