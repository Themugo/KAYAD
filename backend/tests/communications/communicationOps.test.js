import { describe, it, expect } from "@jest/globals";
import { maskRecipient } from "../../services/communicationOps.service.js";
import { normaliseMethod } from "../../services/dealerBalancePaymentMethods.service.js";

describe("maskRecipient", () => {
  it("masks e-mail and phone, never returning the full address", () => {
    expect(maskRecipient("buyer@example.com")).toBe("bu***@e***.com");
    expect(maskRecipient("254712345678")).toBe("254***78");
    expect(maskRecipient("")).toBe("");
  });
});
describe("normaliseMethod", () => {
  it("accepts a complete paybill and drops unknown fields", () => {
    const r = normaliseMethod("paybill", { details: { businessNumber: "123456", evil: "x" } });
    expect(r.missing).toEqual([]);
    expect(r.details.evil).toBeUndefined();
  });
  it("rejects malformed numbers and reports missing required fields", () => {
    expect(() => normaliseMethod("till", { details: { tillNumber: "12ab" } })).toThrow();
    expect(() => normaliseMethod("bank", { details: { accountNumber: "1-2" } })).toThrow();
    expect(normaliseMethod("bank", { details: { bankName: "X" } }).missing).toEqual(["accountName", "accountNumber"]);
    expect(normaliseMethod("cash", {}).missing).toEqual(["collectionPoint"]);
  });
  it("refuses an unknown type", () => { expect(() => normaliseMethod("crypto", {})).toThrow(); });
});
