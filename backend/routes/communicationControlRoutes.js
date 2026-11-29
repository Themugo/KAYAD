import express from "express";
import { validateWritePayload } from "../middleware/validateWritePayload.js";
import { protect, adminOnly } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { requireAnyPermission } from "../middleware/rbac.js";
import { STAFF_ACCESS_POLICY as POLICY } from "../config/staffAccessPolicy.js";
import { listDeliveries, summary as opsSummary, retryOne, retryBatch } from "../services/communicationOps.service.js";
import { adminTemplates, adminSaveTemplate, adminAnalytics, adminProviderHealth, adminHistory, adminRetry, adminRollout, adminUpdateChannelControl, adminUpdateEventControl, userCommunicationHistory, userCommunicationPreferences, updateUserCommunicationPreferences } from "../controllers/communicationControlController.js";

// PHASE 16: communications administration is no longer open to every staff role - see config/staffAccessPolicy.js.
const cfgRead = requireAnyPermission(...POLICY["communications.config.read"]);
const cfgWrite = requireAnyPermission(...POLICY["communications.config.write"]);
const recipientRead = requireAnyPermission(...POLICY["communications.recipient.read"]);
const retryGate = requireAnyPermission(...POLICY["communications.delivery.retry"]);

const router = express.Router();
router.get("/history", protect, asyncHandler(userCommunicationHistory));
router.get("/preferences", protect, asyncHandler(userCommunicationPreferences));
router.patch("/preferences", protect, validateWritePayload, asyncHandler(updateUserCommunicationPreferences));
router.get("/admin/rollout", protect, adminOnly, cfgRead, asyncHandler(adminRollout));
router.patch("/admin/rollout/channels/:channel", protect, adminOnly, cfgWrite, validateWritePayload, asyncHandler(adminUpdateChannelControl));
router.patch("/admin/rollout/events/:eventType/:channel", protect, adminOnly, cfgWrite, validateWritePayload, asyncHandler(adminUpdateEventControl));
router.get("/admin/templates", protect, adminOnly, cfgRead, asyncHandler(adminTemplates));
router.post("/admin/templates", protect, adminOnly, cfgWrite, validateWritePayload, asyncHandler(adminSaveTemplate));
router.patch("/admin/templates/:id", protect, adminOnly, cfgWrite, validateWritePayload, asyncHandler(adminSaveTemplate));
router.get("/admin/analytics", protect, adminOnly, cfgRead, asyncHandler(adminAnalytics));
router.get("/admin/provider-health", protect, adminOnly, cfgRead, asyncHandler(adminProviderHealth));
router.get("/admin/history", protect, adminOnly, recipientRead, asyncHandler(adminHistory));
router.post("/admin/deliveries/:id/retry", protect, adminOnly, retryGate, validateWritePayload, asyncHandler(adminRetry));
// Auction e-mail delivery operations (existing communication_deliveries). Reading needs the recipient-read permission, retrying the retry permission.
router.get("/admin/ops/deliveries", protect, adminOnly, recipientRead, asyncHandler(async (req, res) => { res.set("Cache-Control", "no-store"); res.json({ success: true, ...(await listDeliveries(req.query)) }); }));
router.get("/admin/ops/summary", protect, adminOnly, recipientRead, asyncHandler(async (req, res) => { res.set("Cache-Control", "no-store"); res.json({ success: true, summary: await opsSummary({ auctionId: req.query.auctionId }) }); }));
router.post("/admin/ops/deliveries/:id/retry", protect, adminOnly, retryGate, validateWritePayload, asyncHandler(async (req, res) => res.json({ success: true, result: await retryOne(req.params.id, req.user, req) })));
router.post("/admin/ops/deliveries/retry-batch", protect, adminOnly, retryGate, validateWritePayload, asyncHandler(async (req, res) => res.json({ success: true, results: await retryBatch(req.body?.ids, req.user, req) })));
export default router;
