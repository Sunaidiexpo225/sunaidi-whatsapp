// Server-only configuration. Never import this from a client component — it
// reads server secrets (the internal API key).

export const SERVER_API_URL =
  process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";
