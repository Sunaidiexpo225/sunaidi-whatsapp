import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@sunaidi/db";
import { TemplatesService } from "./templates.service";

function serviceWith(template: unknown, phone: unknown = null, appId = ""): TemplatesService {
  const prisma = {
    messageTemplate: {
      findUnique: async () => template,
      update: async ({ data }: { data: { status: string; metaId: string } }) => ({
        id: "t1",
        status: data.status,
        metaId: data.metaId,
      }),
    },
    phoneNumber: { findUnique: async () => phone },
  } as unknown as PrismaClient;
  const config = { get: () => appId } as unknown as ConstructorParameters<
    typeof TemplatesService
  >[1];
  return new TemplatesService(prisma, config);
}

describe("TemplatesService.submit", () => {
  it("rejects a template that is not DRAFT/REJECTED", async () => {
    const svc = serviceWith({ id: "t1", status: "PENDING", eventId: "e1", components: [] });
    await assert.rejects(() => svc.submit("t1"), /already PENDING/);
  });

  it("rejects a template with no owning event", async () => {
    const svc = serviceWith({
      id: "t1",
      status: "DRAFT",
      eventId: null,
      components: [],
      name: "x",
      language: "en",
      category: "UTILITY",
    });
    await assert.rejects(() => svc.submit("t1"), /Assign the template to an event/);
  });

  it("rejects when the event has no connected number", async () => {
    const svc = serviceWith(
      {
        id: "t1",
        status: "DRAFT",
        eventId: "e1",
        components: [],
        name: "x",
        language: "en",
        category: "UTILITY",
      },
      null,
    );
    await assert.rejects(() => svc.submit("t1"), /no connected WhatsApp number/);
  });

  it("rejects an unknown template", async () => {
    const svc = serviceWith(null);
    await assert.rejects(() => svc.submit("missing"), /Template not found/);
  });

  it("rejects a media-header template when WHATSAPP_APP_ID is unset", async () => {
    const svc = serviceWith(
      {
        id: "t1",
        status: "DRAFT",
        eventId: "e1",
        components: [
          { type: "HEADER", format: "IMAGE", example: { header_url: ["https://x/img.jpg"] } },
          { type: "BODY", text: "hi" },
        ],
        name: "promo",
        language: "en",
        category: "MARKETING",
      },
      { wabaId: "w1", accessToken: "tok", graphApiVersion: "v23.0" },
      "", // no app id
    );
    await assert.rejects(() => svc.submit("t1"), /WHATSAPP_APP_ID/);
  });
});
