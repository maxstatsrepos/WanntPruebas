const origin = process.env.NEXT_PUBLIC_SITE_URL || process.env.AUTH_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000");

export const siteUrl = new URL(origin).origin;
export const siteName = "WANNT by Agobe";
