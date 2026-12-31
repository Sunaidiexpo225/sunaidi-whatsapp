import { z } from "zod";

/** Environment schema. Validated once at boot; the app fails fast if invalid. */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().default(3001),

  DATABASE_URL: z.string().url(),

  REDIS_URL: z.string().url().default("redis://localhost:6379"),

  WHATSAPP_GRAPH_API_VERSION: z.string().default("v23.0"),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().min(1),
  WHATSAPP_APP_SECRET: z.string().min(1),
  // Meta App ID — needed to upload sample media for image/video/document
  // template headers via the Resumable Upload API. Optional until you create a
  // media-header template.
  WHATSAPP_APP_ID: z.string().default(""),

  // Shared secret VDMS (and other internal callers) present on x-api-key when
  // asking us to send templates/badges.
  INTERNAL_API_KEY: z.string().min(1),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  return parsed.data;
}
