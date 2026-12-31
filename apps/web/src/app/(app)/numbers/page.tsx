"use client";

import { useEffect, useState } from "react";
import { api, type NumberRow } from "@/lib/api";
import { PageShell } from "@/components/page-shell";
import { TableSkeleton } from "@/components/skeleton";

function QualityPill({ rating }: { rating: string }) {
  const color =
    rating === "GREEN"
      ? "bg-brand-soft text-brand-strong"
      : rating === "YELLOW"
        ? "bg-amber-soft text-amber-ink"
        : rating === "RED"
          ? "bg-rose-soft text-rose"
          : "bg-gray-100 text-gray-500";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${color}`}>
      {rating}
    </span>
  );
}

export default function NumbersPage() {
  const [rows, setRows] = useState<NumberRow[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listNumbers()
      .then(setRows)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PageShell title="WhatsApp numbers">
      {error && <div className="mb-4 rounded-md border border-rose/30 bg-rose-soft px-4 py-2.5 text-sm text-rose">{error}</div>}

      <p className="mb-4 text-sm text-gray-500">
        One number per event. Connect a number by adding its Meta phone-number id and access
        token (done during setup).
      </p>

      {loading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : (
      <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-100 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-2.5 font-bold">Event</th>
              <th className="px-5 py-2.5 font-bold">Number</th>
              <th className="px-5 py-2.5 font-bold">Quality</th>
              <th className="px-5 py-2.5 font-bold text-right">Messaging limit</th>
              <th className="px-5 py-2.5 font-bold">API</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-gray-500">
                  No numbers connected yet.
                </td>
              </tr>
            )}
            {rows.map((n) => (
              <tr key={n.id} className="border-t border-gray-200 hover:bg-gray-50">
                <td className="px-5 py-3 font-medium">{n.eventName}</td>
                <td className="px-5 py-3 text-gray-600">
                  {n.displayName ? `${n.displayName} · ` : ""}
                  {n.displayPhone}
                </td>
                <td className="px-5 py-3">
                  <QualityPill rating={n.qualityRating} />
                </td>
                <td className="px-5 py-3 text-right">{n.messagingLimit ?? "—"}</td>
                <td className="px-5 py-3 text-gray-400">{n.graphApiVersion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </PageShell>
  );
}
