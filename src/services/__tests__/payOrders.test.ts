import { payPushFor, proofFolder, soldDeltas, staleProof, type OrderSnapshot } from "../../../firebase/functions/src/payOrders";

const base: OrderSnapshot = {
  uid: "kai",
  name: "Kai K",
  itemId: "shirt",
  itemTitle: "Club T-shirt",
  option: "M",
  qty: 2,
  totalCents: 5000,
  method: "venmo",
  status: "pending",
};

const flat = (m: Map<string, Map<string, number>>) =>
  Object.fromEntries([...m].map(([k, v]) => [k, Object.fromEntries(v)]));

describe("soldDeltas", () => {
  it("takes stock on a new order", () => {
    expect(flat(soldDeltas(undefined, base))).toEqual({ shirt: { M: 2 } });
  });

  it("does nothing when pending becomes confirmed", () => {
    expect(flat(soldDeltas(base, { ...base, status: "confirmed" }))).toEqual({});
  });

  it("releases stock on cancel and delete", () => {
    expect(flat(soldDeltas(base, { ...base, status: "cancelled" }))).toEqual({ shirt: { M: -2 } });
    expect(flat(soldDeltas({ ...base, status: "confirmed" }, undefined))).toEqual({ shirt: { M: -2 } });
    expect(flat(soldDeltas({ ...base, status: "cancelled" }, undefined))).toEqual({});
  });

  it("moves stock when a treasurer changes size or quantity", () => {
    expect(flat(soldDeltas(base, { ...base, option: "L", qty: 1 }))).toEqual({ shirt: { M: -2, L: 1 } });
  });

  it("uses the no-option key", () => {
    expect(flat(soldDeltas(undefined, { ...base, option: undefined, qty: 1 }))).toEqual({ shirt: { _: 1 } });
  });
});

describe("payPushFor", () => {
  it("tells the treasurer about a member's new payment", () => {
    const p = payPushFor(undefined, base);
    expect(p?.to).toBe("managers");
    expect(p?.body).toBe("Kai K paid $50 for Club T-shirt (M) ×2 via Venmo. Tap to confirm once it lands.");
  });

  it("stays quiet for one a treasurer recorded", () => {
    expect(payPushFor(undefined, { ...base, recordedBy: "lei", status: "confirmed" })).toBeNull();
    expect(payPushFor(undefined, { ...base, recordedBy: "lei" })).toBeNull();
  });

  it("tells the member when it's confirmed", () => {
    const p = payPushFor(base, { ...base, status: "confirmed", confirmedBy: "lei" });
    expect(p).toEqual({
      to: "member",
      uid: "kai",
      title: "✅ Payment confirmed",
      body: "Your $50 for Club T-shirt (M) ×2 was received. Mahalo!",
    });
  });

  it("doesn't notify a treasurer confirming their own", () => {
    expect(payPushFor(base, { ...base, status: "confirmed", confirmedBy: "kai" })).toBeNull();
  });

  it("ignores cancels and deletes", () => {
    expect(payPushFor(base, { ...base, status: "cancelled" })).toBeNull();
    expect(payPushFor(base, undefined)).toBeNull();
  });
});

describe("payment screenshots", () => {
  const path = "clubs/c1/payProofs/kai/17-ab.jpg";
  const withProof = { ...base, proofPath: path };

  it("tells the treasurer a screenshot is attached", () => {
    expect(payPushFor(undefined, withProof)?.body).toContain("📎 Screenshot attached.");
    expect(payPushFor(undefined, base)?.body).not.toContain("Screenshot");
  });

  it("files screenshots under the member", () => {
    expect(proofFolder("c1", "kai")).toBe("clubs/c1/payProofs/kai/");
  });

  it("deletes the screenshot with its order", () => {
    expect(staleProof("c1", withProof, undefined)).toBe(path);
  });

  it("keeps it while the order lives on", () => {
    expect(staleProof("c1", withProof, { ...withProof, status: "confirmed" })).toBeNull();
    expect(staleProof("c1", withProof, { ...withProof, status: "cancelled" })).toBeNull();
    expect(staleProof("c1", undefined, withProof)).toBeNull();
    expect(staleProof("c1", base, undefined)).toBeNull();
  });

  it("deletes the old one when it's replaced", () => {
    expect(staleProof("c1", withProof, { ...withProof, proofPath: "clubs/c1/payProofs/kai/18-cd.jpg" })).toBe(path);
  });

  it("never deletes outside the member's own folder", () => {
    expect(staleProof("c1", { ...base, proofPath: "clubs/c1/payProofs/moana/1.jpg" }, undefined)).toBeNull();
    expect(staleProof("c1", { ...base, proofPath: "clubs/c1/payments/qr-1.jpg" }, undefined)).toBeNull();
    expect(staleProof("c1", { ...base, proofPath: "clubs/c1/payProofs/kai/../../logo.jpg" }, undefined)).toBeNull();
  });
});
