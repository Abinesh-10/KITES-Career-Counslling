// Backup scheduler for Netlify: the same daily call that vercel.json makes on Vercel.
// 09:00 IST (03:30 UTC). Needs CRON_SECRET to be set on the Netlify site.
export default async function handler() {
  const base = process.env.URL; // the site's main address, set by Netlify
  const secret = process.env.CRON_SECRET?.trim();
  if (!base || !secret) {
    console.error("Reminders not sent: URL or CRON_SECRET is missing.");
    return;
  }
  const response = await fetch(`${base}/api/cron/reminders`, { headers: { authorization: `Bearer ${secret}` } });
  console.log("Reminders:", response.status, await response.text());
}

export const config = { schedule: "30 3 * * *" };
