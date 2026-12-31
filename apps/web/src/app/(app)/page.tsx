"use client";

import { useEffect, useState } from "react";
import { api, type DashboardSummary } from "@/lib/api";
import { PageShell } from "@/components/page-shell";
import { Skeleton } from "@/components/skeleton";

function pct(part: number, whole: number): string {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

function Kpi({
  label,
  value,
  unit,
  sub,
  feature = false,
}: {
  label: string;
  value: number | string;
  unit?: string;
  sub?: string;
  feature?: boolean;
}) {
  return (
    <div
      className={`rounded-md border p-5 shadow-sm ${
        feature
          ? "border-transparent bg-brand text-white"
          : "border-gray-200 bg-white"
      }`}
    >
      <p className={`text-xs font-semibold ${feature ? "text-brand-soft" : "text-gray-600"}`}>
        {label}
      </p>
      <p className="num mt-3 font-display text-3xl font-extrabold tracking-tight">
        {value}
        {unit && <span className={`ml-1 text-base font-semibold ${feature ? "text-brand-soft" : "text-gray-500"}`}>{unit}</span>}
      </p>
      {sub && <p className={`mt-1 text-xs font-medium ${feature ? "text-brand-soft" : "text-gray-500"}`}>{sub}</p>}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-sm text-gray-600">{label}</span>
      <span className="num text-sm font-semibold text-gray-800">{value}</span>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    api.getDashboard().then(setData).catch((e) => setError(String(e)));
  }, []);

  return (
    <PageShell title="Dashboard">
      {error && (
        <div className="mb-4 rounded-md border border-rose/30 bg-rose-soft px-4 py-2.5 text-sm text-rose">
          {error}
        </div>
      )}
      {!data && !error && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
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
            <div className="space-y-6">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="rounded-md border border-gray-200 bg-white p-5 shadow-sm">
                  <Skeleton className="h-4 w-24" />
                  <div className="mt-4 space-y-3">
                    {Array.from({ length: 3 }).map((_, j) => (
                      <Skeleton key={j} className="h-3.5 w-full" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi
              feature
              label="Messages sent · 7 days"
              value={data.messages7d.outbound.toLocaleString()}
              sub={`${pct(data.messages7d.delivered, data.messages7d.outbound)} delivered`}
            />
            <Kpi
              label="Delivery rate"
              value={pct(data.messages7d.delivered, data.messages7d.outbound)}
              sub={`${data.messages7d.failed.toLocaleString()} failed`}
            />
            <Kpi
              label="Open conversations"
              value={data.conversations.open}
              sub={`${data.conversations.pending} awaiting reply`}
            />
            <Kpi
              label="Contacts"
              value={data.contacts.toLocaleString()}
              sub={`${data.conversations.total} total chats`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
                <h3 className="text-[14.5px] font-bold text-gray-800">Events</h3>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-100 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    <th className="px-5 py-2.5 font-bold">Event</th>
                    <th className="px-5 py-2.5 font-bold">Number</th>
                    <th className="px-5 py-2.5 text-right font-bold">Open</th>
                    <th className="px-5 py-2.5 text-right font-bold">Sent 7d</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.length === 0 && (
                    <tr>
                      <td className="px-5 py-4 text-gray-500" colSpan={4}>
                        No WhatsApp numbers connected yet.
                      </td>
                    </tr>
                  )}
                  {data.events.map((e) => (
                    <tr key={e.phoneNumberId} className="border-t border-gray-200 hover:bg-gray-50">
                      <td className="px-5 py-3 font-semibold text-gray-800">{e.name}</td>
                      <td className="px-5 py-3 text-gray-500">
                        {e.displayName ? `${e.displayName} · ` : ""}
                        {e.phone}
                      </td>
                      <td className="num px-5 py-3 text-right">{e.openConversations}</td>
                      <td className="num px-5 py-3 text-right">{e.sent7d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-6">
              <div className="rounded-md border border-gray-200 bg-white px-5 py-4 shadow-sm">
                <h3 className="mb-1 text-[14.5px] font-bold text-gray-800">Campaigns</h3>
                <div className="divide-y divide-gray-200">
                  <MiniStat label="Total" value={data.campaigns.total} />
                  <MiniStat label="Sending" value={data.campaigns.sending} />
                  <MiniStat label="Completed" value={data.campaigns.completed} />
                  <MiniStat label="Recipients sent" value={data.campaigns.recipientsSent.toLocaleString()} />
                  <MiniStat label="Recipients failed" value={data.campaigns.recipientsFailed.toLocaleString()} />
                </div>
              </div>

              <div className="rounded-md border border-gray-200 bg-white px-5 py-4 shadow-sm">
                <h3 className="mb-1 text-[14.5px] font-bold text-gray-800">Conversations</h3>
                <div className="divide-y divide-gray-200">
                  <MiniStat label="Open" value={data.conversations.open} />
                  <MiniStat label="Pending" value={data.conversations.pending} />
                  <MiniStat label="Resolved" value={data.conversations.resolved} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
