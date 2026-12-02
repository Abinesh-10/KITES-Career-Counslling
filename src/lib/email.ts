import "server-only";

/**
 * Sends email through Resend's HTTP API. Without RESEND_API_KEY nothing is sent and nothing fails:
 * every caller treats email as a courtesy, never as part of a booking or payment.
 */
const read = (name: string) => process.env[name]?.trim() || "";

export const emailEnv = {
  get apiKey() { return read("RESEND_API_KEY"); },
  // until a domain is verified in Resend, only its test sender works, and only to the account's own address
  get from() { return read("EMAIL_FROM") || "KITES Career Counselling <onboarding@resend.dev>"; },
  get admin() { return read("ADMIN_NOTIFY_EMAIL"); },
};

export const isEmailConfigured = () => Boolean(emailEnv.apiKey);

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Email = { to: string; subject: string; heading: string; lines: string[]; button?: { label: string; href: string } };

/** A plain, branded email that reads well on a phone and in any mail app. */
export function renderEmail({ heading, lines, button }: Omit<Email, "to" | "subject">) {
  const body = lines.map((line) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#1d2b2c">${escape(line)}</p>`).join("");
  const cta = button
    ? `<p style="margin:22px 0 6px"><a href="${escape(button.href)}" style="display:inline-block;background:#0b4f53;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:4px">${escape(button.label)}</a></p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f6f1e7;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e7;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-top:4px solid #0b4f53;border-radius:4px">
<tr><td style="padding:22px 24px 6px"><p style="margin:0;font-size:13px;font-weight:700;letter-spacing:.08em;color:#e8735f">KITES CAREER COUNSELLING</p></td></tr>
<tr><td style="padding:6px 24px 24px"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0b4f53">${escape(heading)}</h1>${body}${cta}</td></tr>
</table>
<p style="margin:14px 0 0;font-size:12px;color:#5f6b6c">You received this because of a booking or enquiry with KITES Career Counselling.</p>
</td></tr></table></body></html>`;
  const text = [heading, "", ...lines, ...(button ? ["", `${button.label}: ${button.href}`] : [])].join("\n");
  return { html, text };
}

export async function sendEmail(email: Email) {
  if (!isEmailConfigured() || !email.to) return false;
  const { html, text } = renderEmail(email);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${emailEnv.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: emailEnv.from, to: [email.to], subject: email.subject, html, text }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("Email not sent:", response.status, (await response.text()).slice(0, 200));
      return false;
    }
    return true;
  } catch (error) {
    console.error("Email not sent:", error instanceof Error ? error.message : error);
    return false;
  }
}
