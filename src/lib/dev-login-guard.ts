/**
 * Decides whether building mode (one-click sign-in) may run. Every condition
 * must hold: the development server, an explicit opt-in, and a request made on
 * this computer rather than over a network or tunnel. The dev server is also
 * bound to 127.0.0.1 in package.json, because request headers can be forged.
 */
export type DevLoginRequest = {
  nodeEnv: string | undefined;
  flag: string | undefined;
  host: string | null;
  forwardedHost: string | null;
  forwardedFor: string | null;
};

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;
const LOOPBACK = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

export function devLoginAllowed({ nodeEnv, flag, host, forwardedHost, forwardedFor }: DevLoginRequest) {
  if (nodeEnv !== "development" || flag !== "true") return false;
  if (!host || !LOCAL_HOST.test(host)) return false;
  if (forwardedHost && !LOCAL_HOST.test(forwardedHost)) return false;
  return !forwardedFor || forwardedFor.split(",").every((address) => LOOPBACK.includes(address.trim()));
}
