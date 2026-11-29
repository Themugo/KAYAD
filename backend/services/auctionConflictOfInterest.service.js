// Shill-bidding guard: the organising dealer AND anyone on that dealership's active team may not register for or bid on its auctions.
import { findAll } from "../db/index.js";

export async function isDealershipInsider(dealerId, userId) {
  if (!dealerId || !userId) return false;
  if (String(dealerId) === String(userId)) return true;
  const rows = await findAll("dealer_teams", { filters: { dealer: dealerId, member: userId }, limit: 20 });
  // Active AND suspended staff are insiders (a suspended employee still knows the reserve and the dealer's plans). Invited-but-not-accepted and removed/terminated are not.
  return (rows || []).some((m) => ["active", "suspended"].includes(String(m.status || "").toLowerCase()) && String(m.employmentStatus || m.employment_status || "").toLowerCase() !== "terminated");
}

export async function assertNotDealershipInsider({ dealerId, userId }) {
  if (await isDealershipInsider(dealerId, userId)) {
    throw Object.assign(new Error("Staff of the organising dealership cannot register for or bid on its auctions"), { status: 403, code: "AUCTION_INSIDER_BIDDER" });
  }
}
