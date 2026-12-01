export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Supabase's newer "publishable" key (sb_publishable_…) and the older "anon" key both work here.
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/**
 * Demo mode: when Supabase keys are not set, the whole app runs on a
 * browser-only database (localStorage) with sample data, so you can click
 * through every screen before connecting a real database.
 */
export const IS_DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

/** Root domain used for store subdomains, e.g. "zappshop.com" (or "localhost:3005" locally). */
export const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3005";
