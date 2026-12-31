"use client";

import { useEffect, useState } from "react";
import { api, type DashboardSummary } from "@/lib/api";
import { PageShell } from "@/components/page-shell";
import { Skeleton } from "@/components/skeleton";

function pct(part: number, whole: number): string {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return `${days} d ago`;
}

// Stable accent per event name, cycling the four brand accents.
const EVENT_DOTS = ["bg-brand", "bg-amber-500", "bg-violet-500", "bg-rose"];
function eventColor(name: string, order: string[]): string {
  const idx = order.indexOf(name);
  return EVENT_DOTS[(idx < 0 ? 0 : idx) % EVENT_DOTS.length] ?? "bg-brand";
}

function CampaignStatusPill({
  status,
  scheduledAt,
}: {
  status: string;
  scheduledAt: string | null;
}) {
  if (status === "SCHEDULED" && scheduledAt) {
    const d = new Date(scheduledAt);
    const label = d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    return (
      <span className="inline-flex rounded-full bg-amber-soft px-2.5 py-1 text-[11.5px] font-semibold text-amber-ink">
        {label}
      </span>
    );
  }
  const map: Record<string, { cls: string; label: string }> = {
    COMPLETED: { cls: "bg-brand-soft text-brand-strong", label: "Sent" },
    SENDING: { cls: "bg-rose-soft text-rose", label: "Sending" },
    SCHEDULED: { cls: "bg-amber-soft text-amber-ink", label: "Scheduled" },
    DRAFT: { cls: "bg-gray-100 text-gray-600", label: "Draft" },
    CANCELLED: { cls: "bg-gray-100 text-gray-500", label: "Cancelled" },
  };
  const s = map[status] ?? { cls: "bg-gray-100 text-gray-600", label: status };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}

function ActivityIcon({ kind }: { kind: "campaign" | "reply" | "template" }) {
  const base = "grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg text-sm font-semibold";
  if (kind === "campaign")
    return <span className={`${base} bg-brand-soft text-brand-strong`}>✓</span>;
  if (kind === "reply") return <span className={`${base} bg-amber-soft text-amber-ink`}>◷</span>;
  return <span className={`${base} bg-violet-soft text-violet-500`}>◆</span>;
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="mt-3.5 flex h-[34px] items-end gap-[3px]">
      {values.map((v, i) => {
        const h = Math.max(6, Math.round((v / max) * 100));
        const last = i === values.length - 1;
        return (
          <span
            key={i}
            className={`flex-1 rounded-t-sm ${last ? "bg-white" : "bg-white/50"}`}
            style={{ height: `${h}%` }}
          />
        );
      })}
    </div>
  );
}

function Kpi({
  label,
  icon,
  iconCls,
  value,
  unit,
  sub,
  subCls,
}: {
  label: string;
  icon?: string;
  iconCls?: string;
  value: number | string;
  unit?: string;
  sub?: string;
  subCls?: string;
}) {
  return (
    <div className="rounded-md border border-gray-200 bg-white p-5 shadow-sm">
      <p className="flex items-center gap-2 text-xs font-semibold text-gray-600">
        {icon && (
          <span className={`grid h-6 w-6 place-items-center rounded-md ${iconCls ?? ""}`}>{icon}</span>
        )}
        {label}
      </p>
      <p className="num mt-3 font-display text-3xl font-extrabold tracking-tight text-gray-800">
        {value}
        {unit && <span className="ml-1 text-base font-semibold text-gray-500">{unit}</span>}
      </p>
      {sub && <p className={`mt-1 text-xs font-medium ${subCls ?? "text-gray-500"}`}>{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    api.getDashboard().then(setData).catch((e) => setError(String(e)));
  }, []);

  const eventOrder = data
    ? Array.from(new Set(data.recentCampaigns.map((c) => c.eventName)))
    : [];

  return (
    <PageShell title="Dashboard">
      {error && (
        <div className="mb-4 rounded-md border border-rose/30 bg-rose-soft px-4 py-2.5 text-sm text-rose">
          {error}
        </div>
      )}
      {!data && !error && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-md border border-gray-200 bg-white p-5 shadow-sm">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="mt-4 h-8 w-20" />
                <Skeleton className="mt-2 h-3 w-16" />
              </div>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="rounded-md border border-gray-200 bg-white p-5 shadow-sm">
              <Skeleton className="h-4 w-28" />
              <div className="mt-5 space-y-3.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-4 w-full" />
                ))}
              </div>
            </div>
            <div className="rounded-md border border-gray-200 bg-white p-5 shadow-sm">
              <Skeleton className="h-4 w-24" />
              <div className="mt-4 space-y-3">
                {Array.from({ length: 4 }).map((_, j) => (
                  <Skeleton key={j} className="h-3.5 w-full" />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          {/* KPI row — feature card leads, three stats follow */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="rounded-md border border-transparent bg-gradient-to-br from-brand to-brand-strong p-5 text-white shadow-sm">
              <p className="text-xs font-semibold text-brand-soft">Messages sent · 7 days</p>
              <p className="num mt-3 font-display text-3xl font-extrabold tracking-tight">
                {data.messages7d.outbound.toLocaleString()}
              </p>
              <p className="mt-1 text-xs font-medium text-brand-soft">
                {pct(data.messages7d.delivered, data.messages7d.outbound)} delivered
              </p>
              <Sparkline values={data.messages7d.daily} />
            </div>
            <Kpi
              label="Delivery rate"
              icon="✓"
              iconCls="bg-brand-soft text-brand-strong"
              value={pct(data.messages7d.delivered, data.messages7d.outbound)}
              sub={`${data.messages7d.failed.toLocaleString()} failed`}
            />
            <Kpi
              label="Open conversations"
              icon="◷"
              iconCls="bg-amber-soft text-amber-ink"
              value={data.conversations.open}
              sub={`${data.conversations.pending} awaiting reply`}
            />
            <Kpi
              label="Contacts"
              icon="◆"
              iconCls="bg-violet-soft text-violet-500"
              value={data.contacts.toLocaleString()}
              sub={`${data.conversations.total} total chats`}
            />
          </div>

          {/* Recent campaigns + activity feed */}
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
                <h3 className="text-[14.5px] font-bold text-gray-800">Recent campaigns</h3>
                <a href="/campaigns" className="text-[12.5px] font-semibold text-brand-strong">
                  View all →
                </a>
              </div>
              {data.recentCampaigns.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-gray-500">
                  No campaigns yet. Create your first from the Campaigns tab.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-100 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
                      <th className="px-5 py-2.5 font-bold">Campaign</th>
                      <th className="px-5 py-2.5 font-bold">Event</th>
                      <th className="px-5 py-2.5 font-bold">Status</th>
                      <th className="px-5 py-2.5 font-bold">Delivered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentCampaigns.map((c) => (
                      <tr key={c.id} className="border-t border-gray-200 hover:bg-gray-50">
                        <td className="px-5 py-3 font-semibold text-gray-800">{c.name}</td>
                        <td className="px-5 py-3">
                          <span className="flex items-center gap-2.5 font-semibold text-gray-700">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${eventColor(c.eventName, eventOrder)}`}
                            />
                            {c.eventName}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <CampaignStatusPill status={c.status} scheduledAt={c.scheduledAt} />
                        </td>
                        <td className="px-5 py-3">
                          {c.total > 0 ? (
                            <span className="flex items-center gap-2.5">
                              <span className="h-1.5 min-w-[90px] flex-1 overflow-hidden rounded bg-gray-100">
                                <span
                                  className="block h-full rounded bg-brand"
                                  style={{ width: `${Math.round((c.delivered / c.total) * 100)}%` }}
                                />
                              </span>
                              <span className="num text-gray-700">{c.delivered.toLocaleString()}</span>
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-200 px-5 py-4">
                <h3 className="text-[14.5px] font-bold text-gray-800">Activity</h3>
              </div>
              {data.recentActivity.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-gray-500">No activity yet.</p>
              ) : (
                <div className="py-2">
                  {data.recentActivity.map((a, i) => (
                    <div key={i} className="flex items-start gap-3 px-5 py-2.5">
                      <ActivityIcon kind={a.kind} />
                      <div className="min-w-0">
                        <p className="text-[13.5px] text-gray-800">
                          <span className="font-semibold">{a.title}</span>
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-gray-500">
                          {a.detail} · {relativeTime(a.at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
