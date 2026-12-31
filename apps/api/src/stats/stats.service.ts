import { Inject, Injectable, Optional } from "@nestjs/common";
import { type PrismaClient } from "@sunaidi/db";
import { PRISMA } from "../db/prisma.module";
import { CacheService } from "../cache/cache.service";

// The dashboard runs ~9 aggregate queries; cache the whole summary briefly so
// repeated loads and multiple agents don't re-run them every time.
const DASHBOARD_CACHE_KEY = "stats:dashboard";
const DASHBOARD_TTL_SECONDS = 20;

export interface DashboardSummary {
  conversations: { total: number; open: number; pending: number; resolved: number };
  messages7d: {
    outbound: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    inbound: number;
    // Outbound count per day, oldest → newest (7 buckets), for the sparkline.
    daily: number[];
  };
  campaigns: {
    total: number;
    sending: number;
    completed: number;
    recipientsSent: number;
    recipientsFailed: number;
    recipientsQueued: number;
  };
  contacts: number;
  events: {
    phoneNumberId: string;
    name: string;
    phone: string;
    displayName: string | null;
    openConversations: number;
    sent7d: number;
  }[];
  // Most recent campaigns, newest first, with per-campaign delivery progress.
  recentCampaigns: {
    id: string;
    name: string;
    eventName: string;
    status: string;
    scheduledAt: string | null;
    delivered: number;
    total: number;
  }[];
  // A merged activity feed of the latest real events across the platform.
  recentActivity: {
    kind: "campaign" | "reply" | "template";
    title: string;
    detail: string;
    at: string;
  }[];
}

type Grouped<K extends string> = Array<Record<K, string> & { _count: { _all: number } }>;

function sumByKey<K extends string>(rows: Grouped<K>, key: K): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    out[row[key] as string] = row._count._all;
  }
  return out;
}

function total(map: Record<string, number>): number {
  return Object.values(map).reduce((a, b) => a + b, 0);
}

@Injectable()
export class StatsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Optional() private readonly cache?: CacheService,
  ) {}

  async getDashboard(): Promise<DashboardSummary> {
    if (this.cache) {
      return this.cache.wrap(DASHBOARD_CACHE_KEY, DASHBOARD_TTL_SECONDS, () =>
        this.computeDashboard(),
      );
    }
    return this.computeDashboard();
  }

  private async computeDashboard(): Promise<DashboardSummary> {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // Seven day-boundaries (local midnight), oldest → newest, for the sparkline.
    const dayStarts: Date[] = [];
    {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      for (let i = 6; i >= 0; i--) {
        dayStarts.push(new Date(d.getTime() - i * 24 * 60 * 60 * 1000));
      }
    }

    const [
      convByStatus,
      outByStatus,
      inbound,
      campByStatus,
      recipByStatus,
      contacts,
      phones,
      openConvByPhone,
      sentByPhone,
      dailyCounts,
      recentCampaignRows,
      recentInbound,
      recentTemplates,
    ] = await Promise.all([
      this.prisma.conversation.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.message.groupBy({
        by: ["status"],
        where: { direction: "OUTBOUND", createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.message.count({
        where: { direction: "INBOUND", createdAt: { gte: since } },
      }),
      this.prisma.campaign.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.campaignRecipient.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.contact.count(),
      this.prisma.phoneNumber.findMany({
        select: {
          id: true,
          displayPhone: true,
          displayName: true,
          event: { select: { name: true } },
        },
      }),
      this.prisma.conversation.groupBy({
        by: ["phoneNumberId"],
        where: { status: "OPEN" },
        _count: { _all: true },
      }),
      this.prisma.message.groupBy({
        by: ["phoneNumberId"],
        where: { direction: "OUTBOUND", createdAt: { gte: since } },
        _count: { _all: true },
      }),
      // Outbound volume per day for the sparkline (7 small, indexed counts).
      Promise.all(
        dayStarts.map((start, i) => {
          const end =
            i < dayStarts.length - 1
              ? dayStarts[i + 1]
              : new Date(start.getTime() + 24 * 60 * 60 * 1000);
          return this.prisma.message.count({
            where: { direction: "OUTBOUND", createdAt: { gte: start, lt: end } },
          });
        }),
      ),
      // Latest campaigns with their event name, for the "Recent campaigns" panel.
      this.prisma.campaign.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          name: true,
          status: true,
          scheduledAt: true,
          startedAt: true,
          completedAt: true,
          event: { select: { name: true } },
        },
      }),
      // Latest inbound replies, for the activity feed.
      this.prisma.message.findMany({
        where: { direction: "INBOUND" },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          createdAt: true,
          contact: { select: { name: true, waId: true } },
          phoneNumber: { select: { event: { select: { name: true } } } },
        },
      }),
      // Latest template status changes, for the activity feed.
      this.prisma.messageTemplate.findMany({
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { name: true, status: true, updatedAt: true },
      }),
    ]);

    // Per-campaign delivery progress for just the recent campaigns shown.
    const recentIds = recentCampaignRows.map((c) => c.id);
    const recipByCampaign = recentIds.length
      ? await this.prisma.campaignRecipient.groupBy({
          by: ["campaignId", "status"],
          where: { campaignId: { in: recentIds } },
          _count: { _all: true },
        })
      : [];
    const deliveredByCampaign: Record<string, number> = {};
    const totalByCampaign: Record<string, number> = {};
    for (const row of recipByCampaign) {
      const n = row._count._all;
      totalByCampaign[row.campaignId] = (totalByCampaign[row.campaignId] ?? 0) + n;
      if (row.status === "SENT" || row.status === "DELIVERED" || row.status === "READ") {
        deliveredByCampaign[row.campaignId] = (deliveredByCampaign[row.campaignId] ?? 0) + n;
      }
    }

    const recentCampaigns = recentCampaignRows.map((c) => ({
      id: c.id,
      name: c.name,
      eventName: c.event?.name ?? "—",
      status: c.status,
      scheduledAt: c.scheduledAt ? c.scheduledAt.toISOString() : null,
      delivered: deliveredByCampaign[c.id] ?? 0,
      total: totalByCampaign[c.id] ?? 0,
    }));

    // Merge the three real event sources into one time-ordered activity feed.
    const activity: DashboardSummary["recentActivity"] = [
      ...recentCampaignRows
        .filter((c) => c.status === "COMPLETED" || c.status === "SENDING")
        .map((c) => ({
          kind: "campaign" as const,
          title: c.name,
          detail:
            c.status === "COMPLETED"
              ? `Finished sending · ${c.event?.name ?? "—"}`
              : `Sending now · ${c.event?.name ?? "—"}`,
          at: (c.completedAt ?? c.startedAt ?? c.scheduledAt ?? new Date()).toISOString(),
        })),
      ...recentInbound.map((m) => ({
        kind: "reply" as const,
        title: m.contact?.name ?? m.contact?.waId ?? "A contact",
        detail: `Replied · ${m.phoneNumber?.event?.name ?? "—"}`,
        at: m.createdAt.toISOString(),
      })),
      ...recentTemplates
        .filter((t) => t.status === "APPROVED" || t.status === "REJECTED")
        .map((t) => ({
          kind: "template" as const,
          title: t.name,
          detail: t.status === "APPROVED" ? "Approved by Meta" : "Rejected by Meta",
          at: t.updatedAt.toISOString(),
        })),
    ]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 6);

    const conv = sumByKey(convByStatus, "status");
    const out = sumByKey(outByStatus, "status");
    const camp = sumByKey(campByStatus, "status");
    const recip = sumByKey(recipByStatus, "status");
    const openByPhone = sumByKey(openConvByPhone, "phoneNumberId");
    const sentByPhoneMap = sumByKey(sentByPhone, "phoneNumberId");

    return {
      conversations: {
        total: total(conv),
        open: conv.OPEN ?? 0,
        pending: conv.PENDING ?? 0,
        resolved: conv.RESOLVED ?? 0,
      },
      messages7d: {
        outbound: total(out),
        sent: out.SENT ?? 0,
        delivered: out.DELIVERED ?? 0,
        read: out.READ ?? 0,
        failed: out.FAILED ?? 0,
        inbound,
        daily: dailyCounts,
      },
      campaigns: {
        total: total(camp),
        sending: camp.SENDING ?? 0,
        completed: camp.COMPLETED ?? 0,
        recipientsSent: (recip.SENT ?? 0) + (recip.DELIVERED ?? 0) + (recip.READ ?? 0),
        recipientsFailed: recip.FAILED ?? 0,
        recipientsQueued: recip.QUEUED ?? 0,
      },
      contacts,
      events: phones
        .map((p) => ({
          phoneNumberId: p.id,
          name: p.event?.name ?? "—",
          phone: p.displayPhone,
          displayName: p.displayName,
          openConversations: openByPhone[p.id] ?? 0,
          sent7d: sentByPhoneMap[p.id] ?? 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      recentCampaigns,
      recentActivity: activity,
    };
  }
}
