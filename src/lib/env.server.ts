import "server-only";

const read = (name: string) => process.env[name]?.trim() || "";

export const serverEnv = {
  get serviceRoleKey() {
    return read("SUPABASE_SERVICE_ROLE_KEY");
  },
  get razorpay() {
    return {
      keyId: read("RAZORPAY_KEY_ID"),
      keySecret: read("RAZORPAY_KEY_SECRET"),
      webhookSecret: read("RAZORPAY_WEBHOOK_SECRET"),
    };
  },
  get google() {
    return {
      calendarId: read("GOOGLE_CALENDAR_ID"),
      clientEmail: read("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
      // env files keep the key on one line, with its line breaks written as \n
      privateKey: read("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n"),
    };
  },
  get bunny() {
    return {
      libraryId: read("BUNNY_LIBRARY_ID"),
      apiKey: read("BUNNY_API_KEY"),
      cdnHostname: read("BUNNY_CDN_HOSTNAME"),
      signingKey: read("BUNNY_STREAM_SIGNING_KEY"),
    };
  },
};

export const isAdminDbConfigured = () => Boolean(serverEnv.serviceRoleKey);

export const isRazorpayConfigured = () =>
  Boolean(serverEnv.razorpay.keyId && serverEnv.razorpay.keySecret);

export const isGoogleCalendarConfigured = () =>
  Boolean(serverEnv.google.calendarId && serverEnv.google.clientEmail && serverEnv.google.privateKey);

export const isBunnyConfigured = () =>
  Boolean(serverEnv.bunny.libraryId && serverEnv.bunny.apiKey && serverEnv.bunny.signingKey);
