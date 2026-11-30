// R16 — strict request schemas for the garage service-operations API. Unknown keys (actor, provider authority, status, amounts
// other than line items) are REJECTED. The browser never supplies a total: the database computes it from validated line items.
import { z } from 'zod';

const uuid = z.string().uuid();
const money = z.number().finite().min(0).max(100000000).refine((n) => Math.round(n * 100) === Math.round(n * 100) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'at most 2 decimals');
const qty = z.number().finite().gt(0).max(100000).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'at most 2 decimals');

export const CUSTOMER_ACTIONS = ['cancel', 'clarify_reply', 'estimate_accept', 'estimate_reject'];
export const PROVIDER_ACTIONS = ['review_accept', 'review_decline', 'review_clarify', 'estimate_send', 'jobcard_create', 'jobcard_assign', 'jobcard_start', 'jobcard_update', 'jobcard_complete', 'post_update', 'cancel_by_garage'];

export const requestCreateSchema = z.object({
  providerId: uuid,
  category: z.string().trim().min(3).max(60).regex(/^[a-z_]+$/),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(4000),
  symptoms: z.string().trim().max(2000).optional(),
  carId: uuid.optional(),
  vehicleDescription: z.string().trim().max(300).optional(),
  location: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
}).strict();

export const customerActionSchema = z.object({
  note: z.string().trim().max(2000).optional(),
  estimateId: uuid.optional(),
}).strict();

export const estimateSaveSchema = z.object({
  items: z.array(z.object({
    kind: z.enum(['labour', 'part', 'material', 'other']),
    description: z.string().trim().min(2).max(300),
    quantity: qty,
    unitPrice: money,
  }).strict()).min(1).max(60),
  taxBps: z.number().int().min(0).max(3000).default(0),
  notes: z.string().trim().max(2000).optional(),
  validUntil: z.string().datetime().optional(),
}).strict();

const jsonList = z.array(z.record(z.string(), z.unknown())).max(100);
export const providerActionSchema = z.object({
  note: z.string().trim().max(2000).optional(),
  message: z.string().trim().max(2000).optional(),
  assignedStaffId: uuid.optional(),
  scheduledAt: z.string().datetime().optional(),
  status: z.enum(['in_progress', 'awaiting_parts', 'quality_check']).optional(),
  workItems: jsonList.optional(), partsUsed: jsonList.optional(), checklist: jsonList.optional(),
  internalNotes: z.string().trim().max(4000).nullable().optional(),
}).strict();

export const jobListQuerySchema = z.object({
  status: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
}).strict();
