import { codeState, dropInEmbedCode, dropInEmbedLink, dropInFeeLabel, dropInLink, normalizeCode } from "../dropIns";
import { normalizeCode as serverNormalize } from "../../../firebase/functions/src/dropIns";

describe("drop-in helpers", () => {
  it("normalizes codes exactly like the server", () => {
    for (const c of [" kui 2026", "Hazell", "jim-1", "  "]) expect(normalizeCode(c)).toBe(serverNormalize(c));
  });
  it("always links by club ID, never the (non-unique) slug", () => {
    expect(dropInLink({ id: "Tfdc1aX0u0eYc1xHnvrU", slug: "test" } as { id: string })).toBe("https://imuatrak.app/drop-in/Tfdc1aX0u0eYc1xHnvrU");
  });
  it("labels fees", () => {
    expect(dropInFeeLabel({ feeStatus: "waived", feeCents: 0, code: "KUI2026" })).toBe("Waived · KUI2026");
    expect(dropInFeeLabel({ feeStatus: "pending", feeCents: 2000, payMethod: "venmo" })).toBe("$20 via Venmo · to confirm");
    expect(dropInFeeLabel({ feeStatus: "pending", feeCents: 2000, payMethod: "cash" })).toBe("$20 via cash at practice · to confirm");
    expect(dropInFeeLabel({ feeStatus: "paid", feeCents: 2050, payMethod: "zelle" })).toBe("$20.50 paid via Zelle");
  });
  it("knows when a code is spent", () => {
    const now = new Date("2026-12-03T00:00:00Z");
    expect(codeState({ code: "A" }, now)).toBe("active");
    expect(codeState({ code: "A", expiresAt: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(codeState({ code: "A", maxUses: 3, uses: 3 }, now)).toBe("used_up");
  });
  it("builds embed code that only trusts imuatrak.app", () => {
    expect(dropInEmbedLink({ id: "abc" })).toBe("https://imuatrak.app/embed/drop-in/abc");
    const html = dropInEmbedCode({ id: "abc" });
    expect(html).toContain('src="https://imuatrak.app/embed/drop-in/abc"');
    expect(html).toContain('e.origin !== "https://imuatrak.app"');
    expect(html).toContain("imuatrak:height");
  });
});
