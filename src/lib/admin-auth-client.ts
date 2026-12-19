import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getAdminAuthClient(): SupabaseClient {
  if (typeof window === "undefined")
    throw new Error("Admin authentication is only available in the browser.");
  if (client) return client;

  const url = import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !publishableKey) {
    throw new Error("Admin sign-in is not configured for this deployment.");
  }
  if (import.meta.env["DEV"] && new URL(url).hostname === "hodcgcqqjdrashquegfb.supabase.co") {
    throw new Error(
      "Admin sign-in is disabled locally while this browser is configured for the production Supabase project. Use an isolated development project to test admin access.",
    );
  }

  client = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
      storageKey: "dc-cabs-admin-auth",
    },
  });
  return client;
}
