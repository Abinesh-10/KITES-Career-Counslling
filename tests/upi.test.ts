import { describe, expect, it } from "vitest";
import { cleanUtr, isUpiId, isUtr, sniffImage, upiLink, upiReference } from "../src/lib/upi";

describe("UPI helpers", () => {
  it("accepts real UPI IDs and refuses malformed ones", () => {
    for (const ok of ["kites@okhdfcbank", "premalatha.k-1@ybl", "9876543210@paytm", "a_b@upi"]) expect(isUpiId(ok), ok).toBe(true);
    for (const bad of ["", "kites", "@bank", "kites@", "kites@@bank", "ki tes@bank", "kites@bank?x=1", "kites@1bank", "a@b"]) expect(isUpiId(bad), bad).toBe(false);
  });

  it("reads a UTR with spaces and only accepts 12 digits", () => {
    expect(cleanUtr(" 4012 3456 7890 ")).toBe("401234567890");
    expect(isUtr("401234567890")).toBe(true);
    for (const bad of ["40123456789", "4012345678901", "40123456789a", "", "4012 3456 7890"]) expect(isUtr(bad), bad).toBe(false);
  });

  it("builds a payment link with the amount in rupees and a safely encoded note", () => {
    const link = upiLink({ upiId: "kites@okbank", payeeName: "KITES Career & Co", amountPaise: 49900, reference: "KITES-AB12CD34" });
    expect(link).toBe("upi://pay?pa=kites%40okbank&pn=KITES%20Career%20%26%20Co&am=499.00&cu=INR&tn=KITES-AB12CD34");
    expect(new URL(link).searchParams.get("pn")).toBe("KITES Career & Co");
    expect(upiLink({ upiId: "a@b.c", payeeName: "", amountPaise: 100, reference: "X" })).toContain("pn=KITES&am=1.00");
  });

  it("makes a short reference from the order id", () => {
    expect(upiReference("upi_0123456789abcdef0123456789abcdef")).toBe("KITES-89ABCDEF");
  });

  it("recognises images by their first bytes, not their name", () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.type).toBe("image/jpeg");
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.ext).toBe("png");
    expect(sniffImage(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))?.type).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});
