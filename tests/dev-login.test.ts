import { describe, expect, it } from "vitest";
import { devLoginAllowed, type DevLoginRequest } from "../src/lib/dev-login-guard";
import { describeFailure, retryTransient, type AuthFailure } from "../src/lib/retry";

describe("temporary Supabase failures", () => {
  /** Runs through the given results, one per attempt. */
  const sequence = (...errors: AuthFailure[]) => {
    let calls = 0;
    return { run: async () => ({ error: errors[calls++] ?? null }), calls: () => calls };
  };

  it("retries gateway errors until one succeeds", async () => {
    const s = sequence({ status: 522 }, { name: "AuthRetryableFetchError", status: 0 }, null);
    expect((await retryTransient(s.run, 3, 0)).error).toBeNull();
    expect(s.calls()).toBe(3);
  });

  it("stops after the last attempt and explains the failure", async () => {
    const s = sequence({ status: 520 }, { status: 520 }, { status: 520 }, null);
    const { error } = await retryTransient(s.run, 3, 0);
    expect(s.calls()).toBe(3);
    expect(describeFailure(error!)).toContain("status 520");
  });

  it("does not retry a refusal", async () => {
    const s = sequence({ status: 401, message: "Invalid API key" }, null);
    const { error } = await retryTransient(s.run, 3, 0);
    expect(s.calls()).toBe(1);
    expect(describeFailure(error!)).toBe("Invalid API key (status 401)");
  });
});

const local: DevLoginRequest = {
  nodeEnv: "development", flag: "true", host: "localhost:3000", forwardedHost: null, forwardedFor: null,
};
const allowed = (change: Partial<DevLoginRequest> = {}) => devLoginAllowed({ ...local, ...change });

describe("building mode", () => {
  it("works on this computer's development server", () => {
    expect(allowed()).toBe(true);
    expect(allowed({ host: "127.0.0.1:3000", forwardedFor: "::1" })).toBe(true);
    expect(allowed({ host: "[::1]:3000", forwardedHost: "localhost:3000", forwardedFor: "::ffff:127.0.0.1" })).toBe(true);
  });

  it("is off in production and test builds, even with the flag set", () => {
    for (const nodeEnv of ["production", "test", undefined]) expect(allowed({ nodeEnv }), String(nodeEnv)).toBe(false);
  });

  it("needs the explicit opt-in", () => {
    for (const flag of [undefined, "", "false", "1", "TRUE"]) expect(allowed({ flag }), String(flag)).toBe(false);
  });

  it("refuses network addresses, look-alike hosts and tunnels", () => {
    for (const host of [null, "192.168.1.5:3000", "example.com", "localhost.example.com", "127.0.0.1.example.com", "abc.ngrok.app"]) {
      expect(allowed({ host }), String(host)).toBe(false);
    }
    expect(allowed({ forwardedHost: "abc.ngrok.app" })).toBe(false);
    expect(allowed({ forwardedFor: "203.0.113.9" })).toBe(false);
    expect(allowed({ forwardedFor: "203.0.113.9, 127.0.0.1" })).toBe(false);
  });
});
