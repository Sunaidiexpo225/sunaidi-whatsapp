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
      ? "bg-brand-soft text-brand-strong"
      : status === "SENDING"
        ? "bg-violet-soft text-violet-500"
        : status === "SCHEDULED"
          ? "bg-amber-soft text-amber-ink"
          : status === "CANCELLED"
            ? "bg-rose-soft text-rose"
            : "bg-gray-100 text-gray-600";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${color}`}>
      {status}
    </span>
  );
}

// Shared form-control styles, matching the design system.
const INP =
  "w-full rounded border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring";
const LABEL = "mb-1.5 block text-[12.5px] font-semibold text-gray-600";

type Mode = "list" | "audience" | "subevent";

// Template languages offered when sending a campaign. The code must match the
// language of the approved Meta template (e.g. badge_reminder in en vs ar).
const LANGUAGES: { code: string; label: string }[] = [
  { code: "en", label: "English (en)" },
  { code: "ar", label: "Arabic (ar)" },
  { code: "en_US", label: "English US (en_US)" },
];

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
          className="rounded bg-brand px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-strong"
        >
          {showForm ? "Close" : "New campaign"}
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-md border border-rose/30 bg-rose-soft px-4 py-2.5 text-sm text-rose">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={create}
          className="mb-6 space-y-4 rounded-md border border-gray-200 bg-white p-6 shadow-sm"
        >
          <div className="inline-flex gap-1 rounded border border-gray-200 bg-gray-100 p-1 text-sm">
            {(
              [
                ["list", "Paste list"],
                ["subevent", "Sub-events (VDMS)"],
                ["audience", "Audience"],
              ] as [Mode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                  mode === m
                    ? "bg-white text-brand-strong shadow-sm"
                    : "text-gray-600 hover:text-gray-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {mode === "subevent" ? (
              <label className="text-sm">
                <span className={LABEL}>Sending to</span>
                <input
                  className={`${INP} bg-gray-50 text-gray-500`}
                  value={
                    selectedSubEvents.length > 0
                      ? selectedSubEvents
                          .map(
                            (id) =>
                              subEvents.find((s) => s.subEventId === id)?.subEventName ??
                              "",
                          )
                          .filter(Boolean)
                          .join(", ")
                      : "— pick sub-events below —"
                  }
                  readOnly
                />
              </label>
            ) : (
              <label className="text-sm">
                <span className={LABEL}>Event</span>
                <select
                  className={INP}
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
              <span className={LABEL}>Campaign name</span>
              <input
                className={INP}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className={LABEL}>Template name (approved in Meta)</span>
              <input
                className={INP}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className={LABEL}>Language</span>
              <select
                className={INP}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-gray-400">
                Must match the approved template's language.
              </span>
            </label>
          </div>

          {mode === "list" ? (
            <label className="block text-sm">
              <span className={LABEL}>Recipients (one phone per line, E.164)</span>
              <textarea
                className={`${INP} h-24 font-mono text-xs`}
                placeholder="966500000001&#10;966500000002"
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
              />
            </label>
          ) : mode === "subevent" ? (
            <div className="space-y-3">
              <label className="text-sm">
                <span className={LABEL}>Consent</span>
                <select
                  className={`${INP} sm:w-64`}
                  value={subEventConsent}
                  onChange={(e) => setSubEventConsent(e.target.value as "" | ConsentFilter)}
                >
                  <option value="">Any consent</option>
                  <option value="OPTED_IN">Opted-in only</option>
                  <option value="PENDING">Pending</option>
                  <option value="OPTED_OUT">Opted-out</option>
                </select>
              </label>
              <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-gray-200 p-3">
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
                        className="text-xs font-semibold text-brand-strong hover:underline"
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
                  <span className={LABEL}>Consent</span>
                  <select
                    className={INP}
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
                  <span className={LABEL}>Tag</span>
                  <select
                    className={INP}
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
            <span className={LABEL}>Schedule for (optional)</span>
            <input
              type="datetime-local"
              className={`${INP} w-auto`}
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
            className="rounded bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-strong disabled:opacity-40"
          >
            {busy ? "Creating…" : "Create draft"}
          </button>
        </form>
      )}

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : (
      <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-100 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
              <th className="px-5 py-2.5 font-bold">Campaign</th>
              <th className="px-5 py-2.5 font-bold">Event</th>
              <th className="px-5 py-2.5 font-bold">Template</th>
              <th className="px-5 py-2.5 font-bold">Status</th>
              <th className="px-5 py-2.5 text-right font-bold">Recipients</th>
              <th className="px-5 py-2.5 text-right font-bold">Sent / Failed</th>
              <th className="px-5 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-gray-500">
                  No campaigns yet. Create one with “New campaign”.
                </td>
              </tr>
            )}
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-gray-200 hover:bg-gray-50">
                <td className="px-5 py-3 font-semibold text-gray-800">{c.name}</td>
                <td className="px-5 py-3 text-gray-500">{c.eventName}</td>
                <td className="px-5 py-3 text-gray-500">
                  {c.templateName} · {c.templateLanguage}
                </td>
                <td className="px-5 py-3">
                  <StatusPill status={c.status} />
                </td>
                <td className="num px-5 py-3 text-right">{c.recipients.total}</td>
                <td className="num px-5 py-3 text-right">
                  {c.recipients.sent} / {c.recipients.failed}
                </td>
                <td className="px-5 py-3 text-right">
                  {c.status === "DRAFT" && (
                    <button
                      onClick={() => start(c.id)}
                      className="rounded bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-strong"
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
