import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { Logger } from "@nestjs/common";
import { AppModule } from "./app.module";
import type { Env } from "./config/env";

async function bootstrap(): Promise<void> {
  // rawBody: true keeps the exact bytes Meta signed, for webhook verification.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  // The web app runs on a different origin (Vercel); allow it to call the API.
  app.enableCors({ origin: true });

  const config = app.get(ConfigService<Env, true>);
  // Render/Railway/Fly inject the port to bind as PORT and route external
  // traffic to it; honour that first so the platform's gateway can reach us
  // (binding a different port shows up as a 502). Fall back to API_PORT locally.
  const port = process.env.PORT ? Number(process.env.PORT) : config.get("API_PORT", { infer: true });

  // Bind all interfaces, not just localhost, so the platform can route to it.
  await app.listen(port, "0.0.0.0");
  Logger.log(`API listening on port ${port}`, "Bootstrap");
}

void bootstrap();
