import { dropInFeeLabel, promoRange, promoState } from "../dropIns";

describe("drop-in promo (app)", () => {
  it("spans whole local days", () => {
    const r = promoRange(new Date(2027, 0, 1, 15), new Date(2027, 0, 31, 9));
    expect(new Date(r.startAt).getHours()).toBe(0);
    expect(new Date(r.endAt).getHours()).toBe(23);
    expect(new Date(r.endAt).getDate()).toBe(31);
  });
  it("knows when it's running", () => {
    const r = promoRange(new Date(2027, 0, 1), new Date(2027, 0, 31));
    expect(promoState(r, new Date(2026, 11, 29))).toBe("upcoming");
    expect(promoState(r, new Date(2027, 0, 15))).toBe("running");
    expect(promoState(r, new Date(2027, 1, 2))).toBe("over");
  });
  it("labels promo drop-ins as free", () => {
    expect(dropInFeeLabel({ feeStatus: "waived", feeCents: 0, promo: "January try-it month" })).toBe("Free · January try-it month");
  });
});
