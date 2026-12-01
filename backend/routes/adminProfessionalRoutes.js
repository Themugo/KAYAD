// Governance of professional (inspector / mechanic) verification. Mounted under the admin router at /professional-verification.
// Administrator-only: the parent admin router admits every staff role, so this gate is explicit (R15 lesson). Each decision is
// re-checked inside PostgreSQL and recorded in the append-only professional_events table.
import express from 'express';
import asyncHandler from '../middleware/asyncHandler.js';
import { response } from '../utils/response.js';
import { allowRoles } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../utils/AppError.js';
import { requireUuidParams } from '../inspection/middleware/requireOrgAccess.js';
import * as pro from '../professionals/professionalService.js';
import { adminProfileDecisionSchema, adminQualificationDecisionSchema, queueQuerySchema } from '../validation/professional.schema.js';

const router = express.Router();
router.use(allowRoles('admin', 'superadmin'));
router.get('/', asyncHandler(async (req, res) => {
  const q = queueQuerySchema.safeParse(req.query);
  if (!q.success) throw new AppError('Invalid query', 400);
  response.success(res, await pro.adminQueue(q.data));
}));
router.get('/attention', asyncHandler(async (_req, res) => response.success(res, await pro.adminAssignmentsNeedingAttention())));   // R17: before '/:id'
router.get('/:id', requireUuidParams('id'), asyncHandler(async (req, res) => response.success(res, await pro.adminGet(req.params.id))));
router.post('/:id/decision', requireUuidParams('id'), validate(adminProfileDecisionSchema), asyncHandler(async (req, res) => response.success(res, await pro.adminDecide(req.user.id, req.params.id, req.body.decision, req.body.reason))));
router.post('/qualifications/:id/decision', requireUuidParams('id'), validate(adminQualificationDecisionSchema), asyncHandler(async (req, res) => response.success(res, await pro.adminDecideQualification(req.user.id, req.params.id, req.body.decision, req.body.note))));
export default router;
