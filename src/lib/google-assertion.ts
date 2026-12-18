/** Signs the request a Google service account exchanges for an access token. Server use only: it needs node:crypto, which must stay out of the browser bundle. */
import { createSign } from "node:crypto";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed request a Google service account exchanges for an access token. */
export function serviceAccountAssertion(email: string, privateKey: string, now = Date.now()) {
  const issued = Math.floor(now / 1000);
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: email,
    scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy",
    aud: "https://oauth2.googleapis.com/token",
    iat: issued,
    exp: issued + 3600,
  })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
}
