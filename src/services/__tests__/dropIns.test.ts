import {
  checkCode,
  checkProof,
  dropInProofPath,
  isDropInProofPath,
  methodNeedsProof,
  checkDropInInput,
  normalizeCode,
  openPractices,
  pickedEventIds,
  promoCovers,
  readPromo,
  shortName,
} from "../../../firebase/functions/src/dropIns";

const now = new Date("2026-12-03T18:00:00Z");

describe("partner codes", () => {
  const codes = [
    { code: "KUI2026", label: "Kui" },
    { code: "hazell", expiresAt: "2026-12-01T00:00:00Z" },
    { code: "JIM", maxUses: 2, uses: 2 },
    { code: "TEN", maxUses: 10, uses: 3 },
  ];
  it("normalizes case and spaces", () => {
    expect(normalizeCode(" kui 2026 ")).toBe("KUI2026");
  });
  it("accepts a valid code", () => {
    expect(checkCode(codes, "kui2026", now)).toEqual({ ok: true, index: 0 });
    expect(checkCode(codes, "ten", now)).toEqual({ ok: true, index: 3 });
  });
  it("rejects unknown, expired and used-up codes", () => {
    expect(checkCode(codes, "nope", now)).toEqual({ ok: false, reason: "unknown" });
    expect(checkCode(codes, "", now)).toEqual({ ok: false, reason: "unknown" });
    expect(checkCode(codes, "HAZELL", now)).toEqual({ ok: false, reason: "expired" });
    expect(checkCode(codes, "jim", now)).toEqual({ ok: false, reason: "used_up" });
  });
});

describe("checkDropInInput", () => {
  const good = {
    eventId: "p1",
    name: "  Jane   Doe ",
    email: "jane@example.com",
    experience: "OC1 for 2 years",
    waiverName: "Jane Doe",
    agreed: true,
    payMethod: "venmo",
  };
  it("tidies a good sign-up", () => {
    const r = checkDropInInput(good, 2000);
    expect(r).toEqual({
      ok: true,
      value: { eventIds: ["p1"], name: "Jane Doe", email: "jane@example.com", experience: "OC1 for 2 years", waiverName: "Jane Doe", payMethod: "venmo" },
    });
  });
  it("needs a way to reach them", () => {
    expect(checkDropInInput({ ...good, email: "" }, 2000)).toMatchObject({ ok: false });
    expect(checkDropInInput({ ...good, email: "", phone: "808-555-1234" }, 2000)).toMatchObject({ ok: true });
    expect(checkDropInInput({ ...good, email: "not-an-email" }, 2000)).toMatchObject({ ok: false });
  });
  it("requires the waiver", () => {
    expect(checkDropInInput({ ...good, agreed: false }, 2000)).toMatchObject({ ok: false, message: expect.stringContaining("waiver") });
    expect(checkDropInInput({ ...good, agreed: "true" }, 2000)).toMatchObject({ ok: false });
    expect(checkDropInInput({ ...good, waiverName: " " }, 2000)).toMatchObject({ ok: false });
  });
  it("asks how they'll pay unless there's a code or no fee", () => {
    expect(checkDropInInput({ ...good, payMethod: "" }, 2000)).toMatchObject({ ok: false });
    expect(checkDropInInput({ ...good, payMethod: "bitcoin" }, 2000)).toMatchObject({ ok: false });
    const withCode = checkDropInInput({ ...good, payMethod: "", code: "KUI2026" }, 2000);
    expect(withCode).toMatchObject({ ok: true, value: { code: "KUI2026" } });
    expect(withCode.ok && "payMethod" in withCode.value).toBe(false);
    expect(checkDropInInput({ ...good, payMethod: "" }, 0)).toMatchObject({ ok: true });
  });
});

describe("openPractices", () => {
  const ev = (id: string, type: string, startAt: string, endAt: string) => ({ id, type, startAt, endAt });
  it("lists upcoming practices within the window, soonest first", () => {
    const list = openPractices(
      [
        ev("later", "practice", "2026-12-12T17:00:00Z", "2026-12-12T19:00:00Z"),
        ev("now", "practice", "2026-12-03T17:00:00Z", "2026-12-03T19:00:00Z"), // in progress
        ev("past", "practice", "2026-12-01T17:00:00Z", "2026-12-01T19:00:00Z"),
        ev("party", "social", "2026-12-05T17:00:00Z", "2026-12-05T19:00:00Z"),
        ev("jan9", "practice", "2027-01-09T17:00:00Z", "2027-01-09T19:00:00Z"), // ~5 weeks out
        ev("far", "practice", "2027-03-01T17:00:00Z", "2027-03-01T19:00:00Z"),
      ],
      now,
    );
    expect(list.map((e) => e.id)).toEqual(["now", "later", "jan9"]);
  });
});

describe("shortName", () => {
  it("shortens to first name and last initial", () => {
    expect(shortName("Jane Mae Doe")).toBe("Jane D.");
    expect(shortName("Kui")).toBe("Kui");
    expect(shortName("  ")).toBe("A guest");
  });
});

describe("drop-in payment screenshot", () => {
  it("asks for one for Zelle unless the club turned it off", () => {
    expect(methodNeedsProof({ kind: "zelle" })).toBe(true);
    expect(methodNeedsProof({ kind: "zelle", requireProof: false })).toBe(false);
    expect(methodNeedsProof({ kind: "venmo" })).toBe(false);
    expect(methodNeedsProof({ kind: "venmo", requireProof: true })).toBe(true);
    expect(methodNeedsProof(undefined)).toBe(false);
  });

  it("accepts no screenshot, or a small image", () => {
    expect(checkProof(undefined)).toEqual({ ok: true, proof: null });
    expect(checkProof({ base64: "aGVsbG8=", contentType: "image/png" })).toEqual({
      ok: true,
      proof: { base64: "aGVsbG8=", contentType: "image/png", ext: "png" },
    });
  });

  it("rejects junk, other file types and big files", () => {
    expect(checkProof({ base64: "", contentType: "image/jpeg" }).ok).toBe(false);
    expect(checkProof({ base64: "aGVsbG8=", contentType: "application/pdf" }).ok).toBe(false);
    expect(checkProof({ base64: "A".repeat(4.1 * 1024 * 1024), contentType: "image/jpeg" }).ok).toBe(false);
    expect(checkProof("nope").ok).toBe(false);
  });

  it("files it by sign-up and only deletes its own", () => {
    const path = dropInProofPath("club1", "g1", "jpg");
    expect(path).toBe("clubs/club1/dropInProofs/g1.jpg");
    expect(isDropInProofPath("club1", "g1", path)).toBe(true);
    expect(isDropInProofPath("club1", "g2", path)).toBe(false);
    expect(isDropInProofPath("club1", "g1", "clubs/club1/payments/qr.jpg")).toBe(false);
    expect(isDropInProofPath("club1", "g1", undefined)).toBe(false);
  });
});

describe("promo periods", () => {
  const promo = { title: "January try-it month", startAt: "2027-01-01T08:00:00.000Z", endAt: "2027-02-01T07:59:59.999Z" };
  it("reads a stored promo and rejects broken ones", () => {
    expect(readPromo(promo)).toEqual(promo);
    expect(readPromo({ ...promo, message: "  Come try!  " })).toEqual({ ...promo, message: "Come try!" });
    expect(readPromo({ ...promo, title: "  " })).toBeNull();
    expect(readPromo({ ...promo, endAt: promo.startAt })).toBeNull();
    expect(readPromo({ ...promo, startAt: "soon" })).toBeNull();
    expect(readPromo(undefined)).toBeNull();
  });
  it("covers practices inside the dates, any period", () => {
    expect(promoCovers(promo, "2027-01-03T16:00:00.000Z")).toBe(true);
    expect(promoCovers(promo, "2027-01-31T16:00:00.000Z")).toBe(true);
    expect(promoCovers(promo, "2027-02-02T16:00:00.000Z")).toBe(false);
    expect(promoCovers(promo, "2026-12-30T16:00:00.000Z")).toBe(false);
    const summer = { title: "Summer intro", startAt: "2027-06-01T07:00:00.000Z", endAt: "2027-06-15T06:59:59.999Z" };
    expect(promoCovers(summer, "2027-06-10T01:00:00.000Z")).toBe(true);
    expect(promoCovers(null, "2027-01-03T16:00:00.000Z")).toBe(false);
  });
  it("takes several practices, or the older single one", () => {
    expect(pickedEventIds({ eventIds: ["a", "b", "a", " c "] })).toEqual(["a", "b", "c"]);
    expect(pickedEventIds({ eventId: "p1" })).toEqual(["p1"]);
    expect(pickedEventIds({ eventIds: ["x/y", 4, ""] })).toEqual([]);
  });
  it("needs no payment method when the practices are free", () => {
    const free = { eventIds: ["a", "b"], name: "Jane", email: "j@x.co", experience: "", waiverName: "Jane", agreed: true };
    expect(checkDropInInput(free, 0)).toMatchObject({ ok: true, value: { eventIds: ["a", "b"] } });
    expect(checkDropInInput(free, 2000)).toMatchObject({ ok: false });
  });
});
