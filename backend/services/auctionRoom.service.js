import { findById, findOne } from "../db/index.js";
import { evaluatePrivateSellerAuctionEligibility } from "./privateSellerAuctionEligibility.service.js";

/**
 * Canonical public room-state contract.
 * Registration is only possible before the published auction start.
 * Once the auction is live, the room is watch-only for anyone who did not
 * already complete bidder registration and eligibility.
 */
export async function getAuctionRoomState(auctionId) {
  const [car, setup] = await Promise.all([
    findById("cars", auctionId),
    findOne("auction_setups", { car_id: auctionId }),
  ]);

  if (!car || !setup || setup.publication_status !== "published") {
    return null;
  }

  // Stage 5F.10: the room never opens bidding unless the PostgreSQL private-seller gate currently passes.
  // Gate failures (including "cannot verify") propagate: the route must answer 409/503, not "bidding open".
  const gate = await evaluatePrivateSellerAuctionEligibility(car);
  if (!gate.eligible) {
    return { auctionId: String(auctionId), publicationStatus: setup.publication_status, auctionStatus: "blocked", biddingOpen: false, registrationOpen: false, biddingRoomClosed: true, viewerOnlyBeforeRegistration: false, blocked: true, blockReason: "VERIFICATION_OR_CUSTODY_PENDING", startsAt: null, endsAt: null, registrationDeadline: null, bidIncrement: 0 };
  }

  const config = setup.config || {};
  const now = Date.now();
  const startsAtMs = config.startsAt ? Date.parse(config.startsAt) : NaN;
  const endsAtMs = config.endsAt ? Date.parse(config.endsAt) : NaN;
  const registrationDeadlineMs = config.registrationDeadline ? Date.parse(config.registrationDeadline) : NaN;
  const liveByStatus = String(car.auctionStatus || car.auction_status || "").toLowerCase() === "live";
  const startedBySchedule = Number.isFinite(startsAtMs) && startsAtMs <= now;
  const biddingOpen = liveByStatus && (!Number.isFinite(endsAtMs) || endsAtMs > now);
  const registrationOpen = !biddingOpen && !startedBySchedule && (!Number.isFinite(registrationDeadlineMs) || registrationDeadlineMs >= now);

  // What the commitment is, never where to send money (the STK prompt does that): amount, who collects it, and whether it is refundable.
  const c = config.commitment || {};
  const commitment = c.required ? {
    required: true, type: c.type || "fixed", amount: Number(c.amount) || 0, percent: Number(c.percent) || 0,
    refundable: c.refundable !== false, collectedBy: c.recipient === "platform" ? "platform" : "dealer",
  } : { required: false };

  return {
    auctionId: String(auctionId),
    // Authoritative clock: clients correct their countdown by (serverTime - their own clock), so a phone with a wrong clock still sees the true time left.
    serverTime: new Date(now).toISOString(),
    commitment,
    publicationStatus: setup.publication_status,
    auctionStatus: car.auctionStatus || car.auction_status || "scheduled",
    biddingOpen,
    registrationOpen,
    biddingRoomClosed: biddingOpen,
    viewerOnlyBeforeRegistration: biddingOpen,
    startsAt: config.startsAt || null,
    endsAt: liveByStatus ? (car.auctionEnd || car.auction_end || config.endsAt || null) : (config.endsAt || car.auctionEnd || car.auction_end || null),
    registrationDeadline: config.registrationDeadline || null,
    bidIncrement: Number(config.bidIncrement) || 0,
  };
}
