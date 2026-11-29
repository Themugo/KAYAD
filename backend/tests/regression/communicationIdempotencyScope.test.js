// A communication's de-duplication key MUST include the recipient. Before this, the key was `${event}:${carId}:${channel}`, so on one
// auction only the FIRST user to be told ("lost", "outbid", "bid received" ...) was ever delivered to; everyone else was silently skipped.
import { describe, it, expect } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

describe("communication idempotency scope", () => {
  it("every gateway delivery key is scoped to the recipient", () => {
    const src = read("services/communicationGateway.service.js");
    const keys = src.match(/`\$\{eventType\}:\$\{eventIdentity\}[^`]*`/g) || [];
    expect(keys.length).toBeGreaterThanOrEqual(3);
    for (const k of keys) expect(k).toContain("${userId}");
  });
  it("repeatable per-bid events carry their own event id (a second outbid on the same car is still delivered)", () => {
    expect(read("services/auctionEngagement.service.js")).toMatch(/eventId: `outbid-\$\{newBidId\}`/);
    expect(read("services/auctionEngagement.service.js")).toMatch(/eventId: `bid-\$\{auctionId\}/);
    expect(read("services/auctionDealerRefund.service.js")).toMatch(/refund-requested-\$\{hold\.id\}/);
  });
});
