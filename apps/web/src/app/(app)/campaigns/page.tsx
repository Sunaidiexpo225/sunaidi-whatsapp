"use client";

import { useCallback, useEffect, useState } from "react";
import {
  api,
  type CampaignRow,
  type ConsentFilter,
  type EventSummary,
  type SubEventReach,
  type TagRow,
} from "@/lib/api";
import { PageShell } from "@/components/page-shell";
import { Skeleton, TableSkeleton } from "@/components/skeleton";

function StatusPill({ status }: { status: string }) {
  const color =
    status === "COMPLETED"
      ? "bg-green-100 text-green-700"
      : status === "SENDING"
        ? "bg-blue-100 text-blue-700"
        : status === "SCHEDULED"
          ? "bg-indigo-100 text-indigo-700"
          : status === "CANCELLED"
            ? "bg-red-100 text-red-700"
            : "bg-gray-100 text-gray-600";
  return <span className={`rounded px-2 py-0.5 text-xs ${color}`}>{status}</span>;
}

type Mode = "list" | "audience" | "subevent";

export default function CampaignsPage() {
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [tags, setTags] = useState<TagRow[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadingSubEvents, setLoadingSubEvents] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // shared form state
  const [mode, setMode] = useState<Mode>("list");
  const [eventId, setEventId] = useState("");
  const [name, setName] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [language, setLanguage] = useState("en");
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState(false);

  // list-mode state
  const [recipients, setRecipients] = useState("");

  // audience-mode state
  const [consent, setConsent] = useState<"" | ConsentFilter>("OPTED_IN");
  const [tagId, setTagId] = useState("");
  const [audienceCount, setAudienceCount] = useState<number | null>(null);

  // sub-event-mode state
  const [subEvents, setSubEvents] = useState<SubEventReach[]>([]);
  const [selectedSubEvents, setSelectedSubEvents] = useState<string[]>([]);
  const [subEventConsent, setSubEventConsent] = useState<"" | ConsentFilter>("OPTED_IN");
  const [subEventCount, setSubEventCount] = useState<number | null>(null);

  const load = useCallback(() => {
    api
      .listCampaigns()
      .then(setRows)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    api.listEvents().then(setEvents).catch(() => {});
    api.listTags().then(setTags).catch(() => {});
    api
      .listSubEvents()
      .then(setSubEvents)
      .catch(() => {})
      .finally(() => setLoadingSubEvents(false));
  }, [load]);

  // Derived: the parent event of the selected sub-events (campaign sender).
  const subEventEventId =
    selectedSubEvents.length > 0
      ? (subEvents.find((s) => s.subEventId === selectedSubEvents[0])?.eventId ?? "")
      : "";

  // Sub-events grouped by their parent event, for the picker.
  const subEventsByEvent = subEvents.reduce<Record<string, SubEventReach[]>>((acc, s) => {
    (acc[s.eventName] ??= []).push(s);
    return acc;
  }, {});

  function toggleSubEvent(id: string) {
    setSelectedSubEvents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleEventSubEvents(list: SubEventReach[]) {
    const ids = list.map((s) => s.subEventId);
    const allSelected = ids.every((id) => selectedSubEvents.includes(id));
    setSelectedSubEvents((prev) =>
      allSelected
        ? prev.filter((x) => !ids.includes(x))
        : [...new Set([...prev, ...ids])],
    );
  }

  // Live audience count preview.
  useEffect(() => {
    if (mode !== "audience" || !eventId) {
      setAudienceCount(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .previewAudience({ eventId, consent: consent || undefined, tagId: tagId || undefined })
        .then((r) => !cancelled && setAudienceCount(r.count))
        .catch(() => !cancelled && setAudienceCount(null));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [mode, eventId, consent, tagId]);

  // Live sub-event reach preview (de-duped by phone), reads VDMS directly so it
  // works before any WhatsApp number is connected.
  useEffect(() => {
    if (mode !== "subevent" || selectedSubEvents.length === 0) {
      setSubEventCount(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .previewSubEvents({
          subEventIds: selectedSubEvents,
          consent: subEventConsent || undefined,
        })
        .then((r) => !cancelled && setSubEventCount(r.count))
        .catch(() => !cancelled && setSubEventCount(null));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [mode, selectedSubEvents, subEventConsent]);

  function isoOrUndefined(local: string): string | undefined {
    if (!local) return undefined;
    const d = new Date(local);
    return isNaN(d.getTime()) ? undefined : d.toISOString();
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const effectiveEventId = mode === "subevent" ? subEventEventId : eventId;
    if (!effectiveEventId || !name || !templateName) {
      setError(
        mode === "subevent"
          ? "Select sub-event(s), a name and a template"
          : "Event, name and template are required",
      );
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (mode === "subevent") {
        if (selectedSubEvents.length === 0) {
          setError("Select at least one sub-event");
          setBusy(false);
          return;
        }
        await api.createCampaignFromSubEvents({
          eventId: effectiveEventId,
          subEventIds: selectedSubEvents,
          name,
          templateName,
          templateLanguage: language,
          consent: subEventConsent || undefined,
          scheduledAt: isoOrUndefined(scheduledAt),
        });
      } else if (mode === "audience") {
        await api.createCampaignFromAudience({
          eventId,
          name,
          templateName,
          templateLanguage: language,
          consent: consent || undefined,
          tagId: tagId || undefined,
          scheduledAt: isoOrUndefined(scheduledAt),
        });
      } else {
        const list = recipients
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((to) => ({ to }));
        if (list.length === 0) {
          setError("Add at least one recipient");
          setBusy(false);
          return;
        }
        await api.createCampaign({
          eventId,
          name,
          templateName,
          templateLanguage: language,
          recipients: list,
          scheduledAt: isoOrUndefined(scheduledAt),
        });
      }
      setShowForm(false);
      setName("");
      setTemplateName("");
      setRecipients("");
      setScheduledAt("");
      setSelectedSubEvents([]);
      load();
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
    }
  }

  async function start(id: string) {
    setError(undefined);
    try {
      await api.startCampaign(id);
      load();
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    }
  }

  return (
    <PageShell
      title="Campaigns"
      actions={
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded bg-brand px-3 py-1.5 text-sm font-medium text-white"
        >
          {showForm ? "Close" : "New campaign"}
        </button>
      }
    >
      {error && <div className="mb-4 rounded bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

      {showForm && (
        <form onSubmit={create} className="mb-6 space-y-3 rounded-lg border bg-white p-4 shadow-sm">
          <div className="inline-flex rounded border p-0.5 text-sm">
            <button
              type="button"
              onClick={() => setMode("list")}
              className={`rounded px-3 py-1 ${mode === "list" ? "bg-brand text-white" : "text-gray-600"}`}
            >
              Paste list
            </button>
            <button
              type="button"
              onClick={() => setMode("subevent")}
              className={`rounded px-3 py-1 ${mode === "subevent" ? "bg-brand text-white" : "text-gray-600"}`}
            >
              Sub-events (VDMS)
            </button>
            <button
              type="button"
              onClick={() => setMode("audience")}
              className={`rounded px-3 py-1 ${mode === "audience" ? "bg-brand text-white" : "text-gray-600"}`}
            >
              Audience
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {mode === "subevent" ? (
              <label className="text-sm">
                <span className="mb-1 block text-gray-600">Sending event</span>
                <input
                  className="w-full rounded border bg-gray-50 px-2 py-1.5 text-gray-600"
                  value={
                    subEventEventId
                      ? (subEvents.find((s) => s.eventId === subEventEventId)?.eventName ?? "")
                      : "— pick sub-events below —"
                  }
                  readOnly
                />
              </label>
            ) : (
              <label className="text-sm">
                <span className="mb-1 block text-gray-600">Event</span>
                <select
                  className="w-full rounded border px-2 py-1.5"
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                >
                  <option value="">Select event…</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-sm">
              <span className="mb-1 block text-gray-600">Campaign name</span>
              <input
                className="w-full rounded border px-2 py-1.5"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-gray-600">Template name (approved in Meta)</span>
              <input
                className="w-full rounded border px-2 py-1.5"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-gray-600">Language</span>
              <input
                className="w-full rounded border px-2 py-1.5"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </label>
          </div>

          {mode === "list" ? (
            <label className="block text-sm">
              <span className="mb-1 block text-gray-600">Recipients (one phone per line, E.164)</span>
              <textarea
                className="h-24 w-full rounded border px-2 py-1.5 font-mono text-xs"
                placeholder="966500000001&#10;966500000002"
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
              />
            </label>
          ) : mode === "subevent" ? (
            <div className="space-y-3">
              <label className="text-sm">
                <span className="mb-1 block text-gray-600">Consent</span>
                <select
                  className="w-full rounded border px-2 py-1.5 sm:w-64"
                  value={subEventConsent}
                  onChange={(e) => setSubEventConsent(e.target.value as "" | ConsentFilter)}
                >
                  <option value="">Any consent</option>
                  <option value="OPTED_IN">Opted-in only</option>
                  <option value="PENDING">Pending</option>
                  <option value="OPTED_OUT">Opted-out</option>
                </select>
              </label>
              <div className="max-h-64 space-y-3 overflow-y-auto rounded border p-3">
                {loadingSubEvents && (
                  <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-5 w-full" />
                    ))}
                  </div>
                )}
                {!loadingSubEvents && subEvents.length === 0 && (
                  <p className="text-sm text-gray-500">No sub-events found.</p>
                )}
                {Object.entries(subEventsByEvent).map(([eventName, list]) => (
                  <div key={eventName}>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {eventName}
                      </span>
                      <button
                        type="button"
                        className="text-xs text-brand"
                        onClick={() => toggleEventSubEvents(list)}
                      >
                        {list.every((s) => selectedSubEvents.includes(s.subEventId))
                          ? "Clear"
                          : "Select all"}
                      </button>
                    </div>
                    {list.map((s) => (
                      <label
                        key={s.subEventId}
                        className="flex items-center gap-2 py-0.5 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={selectedSubEvents.includes(s.subEventId)}
                          onChange={() => toggleSubEvent(s.subEventId)}
                        />
                        <span className="flex-1">{s.subEventName}</span>
                        <span className="text-xs text-gray-400">
                          {s.optedIn.toLocaleString()} opted-in
                        </span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
              <p className="text-sm text-gray-600">
                {selectedSubEvents.length === 0
                  ? "Select one or more sub-events to estimate reach."
                  : subEventCount === null
                    ? "Estimating reach…"
                    : `Reaches ${subEventCount.toLocaleString()} unique recipient${
                        subEventCount === 1 ? "" : "s"
                      } (de-duped by phone).`}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-gray-600">Consent</span>
                  <select
                    className="w-full rounded border px-2 py-1.5"
                    value={consent}
                    onChange={(e) => setConsent(e.target.value as "" | ConsentFilter)}
                  >
                    <option value="">Any consent</option>
                    <option value="OPTED_IN">Opted-in only</option>
                    <option value="PENDING">Pending</option>
                    <option value="OPTED_OUT">Opted-out</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-gray-600">Tag</span>
                  <select
                    className="w-full rounded border px-2 py-1.5"
                    value={tagId}
                    onChange={(e) => setTagId(e.target.value)}
                  >
                    <option value="">All contacts</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-sm text-gray-600">
                {eventId
                  ? audienceCount === null
                    ? "Estimating reach…"
                    : `Reaches ${audienceCount} contact${audienceCount === 1 ? "" : "s"}.`
                  : "Select an event to estimate reach."}
              </p>
            </div>
          )}

          <label className="block text-sm">
            <span className="mb-1 block text-gray-600">Schedule for (optional)</span>
            <input
              type="datetime-local"
              className="rounded border px-2 py-1.5"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
            <span className="ml-2 text-xs text-gray-400">
              Leave empty to send as soon as you press Start.
            </span>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {busy ? "Creating…" : "Create draft"}
          </button>
        </form>
      )}

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : (
      <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-2 font-medium">Campaign</th>
              <th className="px-4 py-2 font-medium">Event</th>
              <th className="px-4 py-2 font-medium">Template</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium text-right">Recipients</th>
              <th className="px-4 py-2 font-medium text-right">Sent / Failed</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-3 text-gray-400">
                  No campaigns yet.
                </td>
              </tr>
            )}
            {rows.map((c) => (
              <tr key={c.id} className="border-t">
                <td className="px-4 py-2 font-medium">{c.name}</td>
                <td className="px-4 py-2 text-gray-500">{c.eventName}</td>
                <td className="px-4 py-2 text-gray-500">
                  {c.templateName} · {c.templateLanguage}
                </td>
                <td className="px-4 py-2">
                  <StatusPill status={c.status} />
                </td>
                <td className="px-4 py-2 text-right">{c.recipients.total}</td>
                <td className="px-4 py-2 text-right">
                  {c.recipients.sent} / {c.recipients.failed}
                </td>
                <td className="px-4 py-2 text-right">
                  {c.status === "DRAFT" && (
                    <button
                      onClick={() => start(c.id)}
                      className="rounded bg-brand px-3 py-1 text-xs font-medium text-white"
                    >
                      Start
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </PageShell>
  );
}
