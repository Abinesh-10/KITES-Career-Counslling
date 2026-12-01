import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { imageType, rupeesField } from "../src/lib/admin-input";
import { enquirySchema } from "../src/lib/enquiry";
import { istLocalToIso } from "../src/lib/format";
import { createSegmentTracker } from "../src/lib/playback-segments";
import { webhookAction } from "../src/lib/razorpay-webhook";
import { safeNextPath } from "../src/lib/safe-redirect";
import { bunnyEmbedToken, bunnyUploadSignature, verifyCheckoutSignature, verifyWebhookSignature } from "../src/lib/signatures";

const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
const sha = (data: string) => createHash("sha256").update(data).digest("hex");

describe("Razorpay signatures", () => {
  it("accepts a correct checkout signature and rejects tampering", () => {
    const good = hmac("secret", "order_1|pay_1");
    expect(verifyCheckoutSignature("order_1", "pay_1", good, "secret")).toBe(true);
    expect(verifyCheckoutSignature("order_2", "pay_1", good, "secret")).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", good, "other")).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", "", "secret")).toBe(false);
    expect(verifyCheckoutSignature("order_1", "pay_1", hmac("", "order_1|pay_1"), "")).toBe(false);
  });

  it("verifies the exact webhook bytes", () => {
    const body = '{"event":"payment.captured"}';
    const signature = hmac("hook", body);
    expect(verifyWebhookSignature(body, signature, "hook")).toBe(true);
    expect(verifyWebhookSignature(`${body} `, signature, "hook")).toBe(false);
    expect(verifyWebhookSignature(body, signature, "")).toBe(false);
  });
});

describe("Razorpay webhook events", () => {
  const entity = { id: "pay_1", order_id: "order_1", amount: 19900 };
  const event = (name: string, extra = {}) => ({ event: name, payload: { payment: { entity: { ...entity, ...extra } } } });

  it("fulfils only on captured money", () => {
    expect(webhookAction(event("payment.captured"))?.fn).toBe("fulfill_payment");
    expect(webhookAction(event("order.paid"))?.fn).toBe("fulfill_payment");
    expect(webhookAction(event("payment.authorized"))).toMatchObject({ args: { p_status: "pending" } });
    expect(webhookAction(event("payment.failed"))).toMatchObject({ args: { p_status: "failed" } });
  });

  it("revokes only on a full refund", () => {
    expect(webhookAction(event("refund.processed", { amount_refunded: 100 }))).toBeNull();
    expect(webhookAction(event("refund.processed", { amount_refunded: 19900 }))?.fn).toBe("mark_payment_refunded");
  });

  it("ignores unrelated or incomplete events", () => {
    expect(webhookAction(event("invoice.paid"))).toBeNull();
    expect(webhookAction({ event: "payment.captured" })).toBeNull();
  });
});

describe("Bunny signing", () => {
  it("follows the documented concatenation order", () => {
    expect(bunnyEmbedToken("key", "video", 123)).toBe(sha("keyvideo123"));
    expect(bunnyUploadSignature("lib", "api", 123, "video")).toBe(sha("libapi123video"));
  });
});

describe("redirect safety", () => {
  it("allows only local paths", () => {
    expect(safeNextPath("/videos/a?preview=1")).toBe("/videos/a?preview=1");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\n/evil", "javascript:alert(1)", "", null]) {
      expect(safeNextPath(bad), String(bad)).toBe("/dashboard");
    }
  });
});

describe("playback segment tracking", () => {
  it("reports continuous play and leaves out skipped parts", () => {
    const tracker = createSegmentTracker();
    [0, 1, 2, 3].forEach((s) => tracker.update(s));
    [90, 91, 92].forEach((s) => tracker.update(s)); // seek forward
    expect(tracker.take()).toEqual([{ from: 0, to: 3 }, { from: 90, to: 92 }]);
    [93, 94].forEach((s) => tracker.update(s));
    expect(tracker.take()).toEqual([{ from: 92, to: 94 }]);
  });

  it("starts a new segment after seeking backwards or pausing", () => {
    const tracker = createSegmentTracker();
    [10, 11, 5, 6].forEach((s) => tracker.update(s));
    expect(tracker.take()).toEqual([{ from: 10, to: 11 }, { from: 5, to: 6 }]);
    tracker.reset();
    expect(tracker.take()).toEqual([]);
  });
});

describe("admin input", () => {
  it("converts rupees to paise and rejects bad prices", () => {
    expect(rupeesField.parse("199")).toBe(19900);
    expect(rupeesField.parse("150.50")).toBe(15050);
    for (const bad of ["0", "-5", "1e3", "abc", ""]) expect(rupeesField.safeParse(bad).success, bad).toBe(false);
  });

  it("identifies images by content", () => {
    expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(imageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });

  it("reads admin date inputs as Indian Standard Time", () => {
    expect(istLocalToIso("2027-01-15T10:30")).toBe("2027-01-15T05:00:00.000Z");
    expect(istLocalToIso("tomorrow")).toBeNull();
  });
});

describe("enquiry validation", () => {
  const base = {
    parentName: "Parent", studentName: "Student", level: "Classes 9–10", stream: "",
    area: "Stream selection", phone: "98000 00000", contactMethod: "phone", consent: "on",
  };
  it("normalises Indian mobile numbers", () => {
    expect(enquirySchema.parse(base).phone).toBe("919800000000");
    expect(enquirySchema.parse({ ...base, phone: "+91 98000-00000" }).phone).toBe("919800000000");
  });
  it("requires consent, known choices and a real phone number", () => {
    for (const bad of [{ consent: "" }, { level: "Anything" }, { phone: "12345" }, { phone: "call me" }, { contactMethod: "email" }]) {
      expect(enquirySchema.safeParse({ ...base, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("enquiry messages", () => {
  it("never shows technical wording when dropdowns are left empty", () => {
    const issues = enquirySchema.safeParse({}).error!.issues.filter((i) => ["level", "area", "contactMethod"].includes(String(i.path[0])));
    expect(issues).toHaveLength(3);
    for (const issue of issues) expect(issue.message).toMatch(/^Choose/);
  });
});
