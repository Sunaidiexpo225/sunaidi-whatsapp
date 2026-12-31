import { Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { CampaignStatus, ConsentStatus, Prisma, type PrismaClient } from "@sunaidi/db";
import { Queue } from "bullmq";
import { PRISMA } from "../db/prisma.module";
import { CAMPAIGN_SEND_QUEUE, type CampaignSendJob } from "../queue/queue.constants";
import { CacheService } from "../cache/cache.service";

// Sub-event reach aggregates over the whole VDMS visitor table (~57k rows) and
// changes slowly, so cache it for a few minutes.
const SUB_EVENTS_CACHE_KEY = "campaign:sub-events";
const SUB_EVENTS_TTL_SECONDS = 300;

export interface CampaignRecipientInput {
  /** Recipient phone in E.164 (no +), e.g. 9665XXXXXXXX. */
  to: string;
  /** Graph API template components for this recipient (per-recipient variables). */
  components?: unknown[];
}

export interface CreateCampaignInput {
  eventId: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  recipients: CampaignRecipientInput[];
  /** ISO datetime; when set and in the future, the campaign sends then. */
  scheduledAt?: string;
}

export interface AudienceFilter {
  consent?: ConsentStatus;
  tagId?: string;
}

export interface CreateFromAudienceInput {
  eventId: string;
  name: string;
  templateName: string;
  templateLanguage: string;
  consent?: ConsentStatus;
  tagId?: string;
  scheduledAt?: string;
}

export interface CreateCampaignResult {
  id: string;
  status: string;
  recipientCount: number;
}

export interface StartCampaignResult {
  id: string;
  status: string;
  queued: number;
}

export interface CampaignRow {
  id: string;
  name: string;
  status: string;
  templateName: string;
  templateLanguage: string;
  eventName: string;
  recipients: { total: number; sent: number; failed: number; queued: number };
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
}

/** One VDMS sub-event with its opted-in reach, for the audience picker. */
export interface SubEventReach {
  eventId: string;
  eventName: string;
  subEventId: string;
  subEventName: string;
  optedIn: number;
}

export interface CreateFromSubEventsInput {
  eventId: string;
  subEventIds: string[];
  name: string;
  templateName: string;
  templateLanguage: string;
  consent?: ConsentStatus;
  scheduledAt?: string;
}

@Injectable()
export class CampaignService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(CAMPAIGN_SEND_QUEUE) private readonly queue: Queue<CampaignSendJob>,
    @Optional() private readonly cache?: CacheService,
  ) {}

  /** List recent campaigns with per-status recipient counts. */
  async list(): Promise<CampaignRow[]> {
    const [campaigns, stats] = await Promise.all([
      this.prisma.campaign.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          name: true,
          status: true,
          templateName: true,
          templateLanguage: true,
          createdAt: true,
          startedAt: true,
          completedAt: true,
          event: { select: { name: true } },
          _count: { select: { recipients: true } },
        },
      }),
      this.prisma.campaignRecipient.groupBy({
        by: ["campaignId", "status"],
        _count: { _all: true },
      }),
    ]);

    const byCampaign = new Map<string, { sent: number; failed: number; queued: number }>();
    for (const s of stats) {
      const row = byCampaign.get(s.campaignId) ?? { sent: 0, failed: 0, queued: 0 };
      if (s.status === "FAILED") row.failed += s._count._all;
      else if (s.status === "QUEUED") row.queued += s._count._all;
      else row.sent += s._count._all; // SENT / DELIVERED / READ
      byCampaign.set(s.campaignId, row);
    }

    return campaigns.map((c) => {
      const r = byCampaign.get(c.id) ?? { sent: 0, failed: 0, queued: 0 };
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        templateName: c.templateName,
        templateLanguage: c.templateLanguage,
        eventName: c.event?.name ?? "—",
        recipients: { total: c._count.recipients, ...r },
        createdAt: c.createdAt,
        startedAt: c.startedAt,
        completedAt: c.completedAt,
      };
    });
  }

  /** Create a draft campaign and its recipient list. Does not send until
   * started. Recipients are de-duplicated by phone. */
  async create(input: CreateCampaignInput): Promise<CreateCampaignResult> {
    const phone = await this.prisma.phoneNumber.findUnique({
      where: { eventId: input.eventId },
      select: { id: true, workspaceId: true },
    });
    if (!phone) {
      throw new NotFoundException("No WhatsApp number is configured for this event");
    }

    const campaign = await this.prisma.campaign.create({
      data: {
        workspaceId: phone.workspaceId,
        eventId: input.eventId,
        phoneNumberId: phone.id,
        name: input.name,
        templateName: input.templateName,
        templateLanguage: input.templateLanguage,
        status: CampaignStatus.DRAFT,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
      },
      select: { id: true, status: true },
    });

    // De-dupe by phone; one recipient row per contact.
    const seen = new Set<string>();
    const rows: Prisma.CampaignRecipientCreateManyInput[] = [];
    for (const r of input.recipients) {
      const to = r.to.trim();
      if (!to || seen.has(to)) continue;
      seen.add(to);
      const contact = await this.prisma.contact.upsert({
        where: { workspaceId_waId: { workspaceId: phone.workspaceId, waId: to } },
        create: { workspaceId: phone.workspaceId, waId: to },
        update: {},
        select: { id: true },
      });
      rows.push({
        campaignId: campaign.id,
        contactId: contact.id,
        variables: (r.components ? { components: r.components } : {}) as Prisma.InputJsonValue,
      });
    }

    if (rows.length > 0) {
      await this.prisma.campaignRecipient.createMany({ data: rows, skipDuplicates: true });
    }

    return { id: campaign.id, status: campaign.status, recipientCount: rows.length };
  }

  /** Build the Prisma where-clause for an audience filter within a workspace. */
  private audienceWhere(workspaceId: string, filter: AudienceFilter): Prisma.ContactWhereInput {
    const and: Prisma.ContactWhereInput[] = [];
    if (filter.tagId) and.push({ tags: { some: { tagId: filter.tagId } } });
    if (filter.consent) and.push({ visitor: { is: { consent: filter.consent } } });
    return { workspaceId, ...(and.length ? { AND: and } : {}) };
  }

  /** Count the contacts an audience filter would reach, for a "send to N people" preview. */
  async previewAudience(eventId: string, filter: AudienceFilter): Promise<{ count: number }> {
    const phone = await this.prisma.phoneNumber.findUnique({
      where: { eventId },
      select: { workspaceId: true },
    });
    if (!phone) throw new NotFoundException("No WhatsApp number is configured for this event");
    const count = await this.prisma.contact.count({
      where: this.audienceWhere(phone.workspaceId, filter),
    });
    return { count };
  }

  /** Create a draft campaign whose recipients are resolved from a saved-audience
   * filter (consent + tag) rather than a pasted phone list. */
  async createFromAudience(input: CreateFromAudienceInput): Promise<CreateCampaignResult> {
    const phone = await this.prisma.phoneNumber.findUnique({
      where: { eventId: input.eventId },
      select: { id: true, workspaceId: true },
    });
    if (!phone) {
      throw new NotFoundException("No WhatsApp number is configured for this event");
    }

    const contacts = await this.prisma.contact.findMany({
      where: this.audienceWhere(phone.workspaceId, { consent: input.consent, tagId: input.tagId }),
      select: { id: true },
      take: 20000,
    });

    const campaign = await this.prisma.campaign.create({
      data: {
        workspaceId: phone.workspaceId,
        eventId: input.eventId,
        phoneNumberId: phone.id,
        name: input.name,
        templateName: input.templateName,
        templateLanguage: input.templateLanguage,
        status: CampaignStatus.DRAFT,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
      },
      select: { id: true, status: true },
    });

    if (contacts.length > 0) {
      await this.prisma.campaignRecipient.createMany({
        data: contacts.map((c) => ({ campaignId: campaign.id, contactId: c.id })),
        skipDuplicates: true,
      });
    }

    return { id: campaign.id, status: campaign.status, recipientCount: contacts.length };
  }

  // -------------------------------------------------------------------------
  // Sub-event targeting (VDMS-direct). Audiences are built straight from VDMS
  // visitors by sub-event, so reach can be previewed before a WhatsApp number
  // is connected. A whole event = all of its sub-events selected.
  // -------------------------------------------------------------------------

  /** Where-clause matching reachable VDMS visitors for the given sub-events. */
  private subEventVisitorWhere(
    subEventIds: string[],
    consent?: ConsentStatus,
  ): Prisma.VdmsVisitorWhereInput {
    return {
      subEventId: { in: subEventIds },
      ...(consent ? { consent } : {}),
      // Only visitors with a usable WhatsApp phone.
      AND: [{ phoneDigits: { not: null } }, { phoneDigits: { not: "" } }],
    };
  }

  /** List every VDMS sub-event with its opted-in reach, for the audience
   * picker. Independent of connected numbers so it works before go-live. */
  async listSubEvents(): Promise<SubEventReach[]> {
    if (this.cache) {
      return this.cache.wrap(SUB_EVENTS_CACHE_KEY, SUB_EVENTS_TTL_SECONDS, () =>
        this.computeSubEvents(),
      );
    }
    return this.computeSubEvents();
  }

  private async computeSubEvents(): Promise<SubEventReach[]> {
    const [subEvents, counts] = await Promise.all([
      this.prisma.vdmsSubEvent.findMany({
        select: { id: true, name: true, event: { select: { id: true, name: true } } },
        orderBy: { name: "asc" },
      }),
      this.prisma.vdmsVisitor.groupBy({
        by: ["subEventId"],
        where: {
          consent: ConsentStatus.OPTED_IN,
          subEventId: { not: null },
          AND: [{ phoneDigits: { not: null } }, { phoneDigits: { not: "" } }],
        },
        _count: { _all: true },
      }),
    ]);
    const bySubEvent = new Map(counts.map((c) => [c.subEventId as string, c._count._all]));
    return subEvents.map((se) => ({
      eventId: se.event.id,
      eventName: se.event.name,
      subEventId: se.id,
      subEventName: se.name,
      optedIn: bySubEvent.get(se.id) ?? 0,
    }));
  }

  /** Distinct-person reach across the selected sub-events (de-duped by phone,
   * since one person can register for several sub-events). */
  async previewSubEventAudience(
    subEventIds: string[],
    consent?: ConsentStatus,
  ): Promise<{ count: number }> {
    if (subEventIds.length === 0) return { count: 0 };
    const groups = await this.prisma.vdmsVisitor.groupBy({
      by: ["phoneDigits"],
      where: this.subEventVisitorWhere(subEventIds, consent),
    });
    return { count: groups.length };
  }

  /** Create a draft campaign whose recipients are the VDMS visitors in the
   * selected sub-events, de-duped by phone. Still requires a connected number
   * for the sending event (you can't send without a sender). */
  async createFromSubEvents(input: CreateFromSubEventsInput): Promise<CreateCampaignResult> {
    const phone = await this.prisma.phoneNumber.findUnique({
      where: { eventId: input.eventId },
      select: { id: true, workspaceId: true },
    });
    if (!phone) {
      throw new NotFoundException("No WhatsApp number is configured for this event");
    }
    if (input.subEventIds.length === 0) {
      throw new NotFoundException("Select at least one sub-event");
    }

    const visitors = await this.prisma.vdmsVisitor.findMany({
      where: this.subEventVisitorWhere(input.subEventIds, input.consent),
      select: { id: true, phoneDigits: true },
    });
    // De-dupe by phone; keep the first visitor seen for the contact link.
    const byPhone = new Map<string, string>();
    for (const v of visitors) {
      if (v.phoneDigits && !byPhone.has(v.phoneDigits)) byPhone.set(v.phoneDigits, v.id);
    }

    const campaign = await this.prisma.campaign.create({
      data: {
        workspaceId: phone.workspaceId,
        eventId: input.eventId,
        phoneNumberId: phone.id,
        name: input.name,
        templateName: input.templateName,
        templateLanguage: input.templateLanguage,
        status: CampaignStatus.DRAFT,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
      },
      select: { id: true, status: true },
    });

    // Upsert a contact per recipient (links the VDMS visitor), then one
    // recipient row each. Chunked to stay well under Postgres parameter limits.
    const entries = [...byPhone.entries()];
    const CHUNK = 2000;
    for (let i = 0; i < entries.length; i += CHUNK) {
      const slice = entries.slice(i, i + CHUNK);
      await this.prisma.contact.createMany({
        data: slice.map(([waId, visitorId]) => ({
          workspaceId: phone.workspaceId,
          waId,
          visitorId,
        })),
        skipDuplicates: true,
      });
      const contacts = await this.prisma.contact.findMany({
        where: { workspaceId: phone.workspaceId, waId: { in: slice.map(([waId]) => waId) } },
        select: { id: true },
      });
      await this.prisma.campaignRecipient.createMany({
        data: contacts.map((c) => ({ campaignId: campaign.id, contactId: c.id })),
        skipDuplicates: true,
      });
    }

    return { id: campaign.id, status: campaign.status, recipientCount: byPhone.size };
  }

  /** Move a campaign to SENDING (or SCHEDULED) and enqueue one send job per
   * queued recipient. When the campaign has a future scheduledAt, the jobs are
   * enqueued with a matching delay and the campaign stays SCHEDULED. */
  async start(campaignId: string): Promise<StartCampaignResult> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        status: true,
        scheduledAt: true,
        recipients: {
          where: { status: "QUEUED" },
          select: { id: true },
        },
      },
    });
    if (!campaign) {
      throw new NotFoundException("Campaign not found");
    }

    const now = Date.now();
    const delay = campaign.scheduledAt ? Math.max(0, campaign.scheduledAt.getTime() - now) : 0;
    const status = delay > 0 ? CampaignStatus.SCHEDULED : CampaignStatus.SENDING;

    await this.prisma.campaign.update({
      where: { id: campaignId },
      data: { status, startedAt: new Date() },
    });

    for (const recipient of campaign.recipients) {
      // jobId = recipientId keeps a re-start from double-sending a recipient.
      await this.queue.add(
        "send",
        { campaignId, recipientId: recipient.id },
        { jobId: recipient.id, ...(delay > 0 ? { delay } : {}) },
      );
    }

    return { id: campaignId, status, queued: campaign.recipients.length };
  }
}
