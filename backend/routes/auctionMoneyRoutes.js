// Auction money that is NOT the bid itself: the loser's refund request, the dealer's refund desk, and the dealer's success-fee statement.
import express from "express";
import { protect, allowRoles } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { requireDealerVerification } from "../middleware/dealerVerification.js";
import { validateObjectId } from "../middleware/validate.js";
import { requestDealerRefund, listDealerRefunds, markDealerRefunded } from "../services/auctionDealerRefund.service.js";
import { listDealerFees } from "../services/auctionSuccessFee.service.js";

/** Mounted at /api/auctions */
export const auctionRefundRoutes = express.Router();
auctionRefundRoutes.post("/:id/refund-request", protect, validateObjectId, asyncHandler(async (req, res) => {
  res.json({ success: true, refund: await requestDealerRefund({ auctionId: req.params.id, userId: req.user.id }) });
}));

/** Mounted at /api/dealer, BEFORE dealerRoutes (which ends in a catch-all 404). Owner-only: refunds and fees are the dealership owner's. */
export const dealerAuctionMoneyRoutes = express.Router();
const guard = [protect, allowRoles("dealer"), requireDealerVerification];
dealerAuctionMoneyRoutes.get("/auction-refunds", ...guard, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await listDealerRefunds(req.user.id)) });
}));
dealerAuctionMoneyRoutes.post("/auction-refunds/:holdId/mark-refunded", ...guard, asyncHandler(async (req, res) => {
  const holdId = String(req.params.holdId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(holdId)) return res.status(400).json({ success: false, message: "Invalid refund id" });
  res.json({ success: true, refund: await markDealerRefunded({ holdId, dealerId: req.user.id, method: String(req.body?.method || ""), reference: req.body?.reference }) });
}));
dealerAuctionMoneyRoutes.get("/auction-fees", ...guard, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await listDealerFees(req.user.id)) });
}));
