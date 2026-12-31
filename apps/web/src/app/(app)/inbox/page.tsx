"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  type CannedReplyRow,
  type ConversationStatus,
  type ConversationSummary,
  type EventSummary,
  type MessageView,
  type UserRow,
} from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { PageShell } from "@/components/page-shell";
import { ListSkeleton } from "@/components/skeleton";

type ChipFilter = "ALL" | "UNASSIGNED" | "MINE";

function StatusPill({ status }: { status: ConversationStatus }) {
  const color =
    status === "OPEN"
      ? "bg-brand-soft text-brand-strong"
      : status === "PENDING"
        ? "bg-amber-soft text-amber-ink"
        : "bg-gray-100 text-gray-600";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${color}`}>
      {status.toLowerCase()}
    </span>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "·";
}

// Stable avatar tint derived from the name, cycling the brand accents.
const AVATAR_TINTS = [
  "oklch(0.58 0.09 178)",
  "oklch(0.62 0.17 18)",
  "oklch(0.74 0.135 62)",
  "oklch(0.58 0.12 290)",
  "oklch(0.5 0.06 200)",
];
function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length] ?? "oklch(0.58 0.09 178)";
}

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Remaining time in the 24h WhatsApp customer-service window.
function sessionWindow(lastInboundAt: string | null): { label: string; open: boolean } | null {
  if (!lastInboundAt) return null;
  const end = new Date(lastInboundAt).getTime() + 24 * 60 * 60 * 1000;
  const ms = end - Date.now();
  if (ms <= 0) return { label: "Session closed", open: false };
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return { label: `◷ ${h}h ${m}m session left`, open: true };
}

function ConsentPill({ consent }: { consent: string }) {
  const color =
    consent === "Opted-in"
      ? "bg-brand-soft text-brand-strong"
      : consent === "Opted-out"
        ? "bg-rose-soft text-rose"
        : "bg-amber-soft text-amber-ink";
  return <span className={`rounded-full px-2 py-0.5 font-semibold ${color}`}>{consent}</span>;
}

export default function InboxPage() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [eventId, setEventId] = useState<string | undefined>(undefined);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [canned, setCanned] = useState<CannedReplyRow[]>([]);
  const [showCanned, setShowCanned] = useState(false);
  const [loadingConvos, setLoadingConvos] = useState(true);
  const [chip, setChip] = useState<ChipFilter>("ALL");
  const [myEmail, setMyEmail] = useState<string | undefined>(undefined);

  useEffect(() => {
    api.listEvents().then(setEvents).catch((e) => setError(String(e)));
    api.listUsers().then(setUsers).catch(() => {});
    api.listCannedReplies().then(setCanned).catch(() => {});
    createClient()
      .auth.getUser()
      .then(({ data }) => setMyEmail(data.user?.email ?? undefined))
      .catch(() => {});
  }, []);

  const loadConversations = useCallback(() => {
    return api
      .listConversations(eventId)
      .then(setConversations)
      .catch((e) => setError(String(e)))
      .finally(() => setLoadingConvos(false));
  }, [eventId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    // Guard against out-of-order responses when switching conversations fast:
    // ignore a resolved fetch if the active conversation has since changed.
    let cancelled = false;
    api
      .getMessages(activeId)
      .then((m) => {
        if (!cancelled) setMessages(m);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const filtered = useMemo(() => {
    if (chip === "UNASSIGNED") return conversations.filter((c) => !c.assignee);
    if (chip === "MINE")
      return conversations.filter((c) => myEmail && c.assignee?.email === myEmail);
    return conversations;
  }, [conversations, chip, myEmail]);

  const active = conversations.find((c) => c.id === activeId);
  const session = active ? sessionWindow(active.lastInboundAt) : null;
  const visitor = active?.contact.visitor ?? null;

  const sendReply = useCallback(async () => {
    const text = draft.trim();
    if (!activeId || !text || sending) return;
    setSending(true);
    setError(undefined);

    // Optimistic: show the reply immediately as a pending bubble and clear
    // the box, then reconcile with the server once it responds.
    const tempId = `temp-${Date.now()}`;
    const optimistic: MessageView = {
      id: tempId,
      direction: "OUTBOUND",
      type: "text",
      text,
      status: "SENDING",
      createdAt: new Date().toISOString(),
    };
    const sentFrom = activeId;
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");

    try {
      await api.sendReply(sentFrom, text);
      // Reflect the real queued message and refresh the list ordering.
      const [refreshed] = await Promise.all([
        api.getMessages(sentFrom),
        loadConversations(),
      ]);
      // Only apply if the user is still viewing the same conversation.
      setActiveId((cur) => {
        if (cur === sentFrom) setMessages(refreshed);
        return cur;
      });
    } catch (e) {
      // Roll back the optimistic bubble and restore the draft.
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft((d) => d || text);
      setError(String(e));
    } finally {
      setSending(false);
    }
  }, [activeId, draft, sending, loadConversations]);

  const assign = useCallback(
    async (assigneeId: string | null) => {
      if (!activeId) return;
      setError(undefined);
      try {
        await api.assignConversation(activeId, assigneeId);
        await loadConversations();
      } catch (e) {
        setError(String(e));
      }
    },
    [activeId, loadConversations],
  );

  const changeStatus = useCallback(
    async (status: ConversationStatus) => {
      if (!activeId) return;
      setError(undefined);
      const id = activeId;
      // Optimistic: flip the status pill immediately, roll back on failure.
      let prev: ConversationStatus | undefined;
      setConversations((cs) =>
        cs.map((c) => {
          if (c.id === id) {
            prev = c.status;
            return { ...c, status };
          }
          return c;
        }),
      );
      try {
        await api.setConversationStatus(id, status);
        await loadConversations();
      } catch (e) {
        if (prev !== undefined) {
          setConversations((cs) => cs.map((c) => (c.id === id ? { ...c, status: prev! } : c)));
        }
        setError(String(e));
      }
    },
    [activeId, loadConversations],
  );

  const chips: { key: ChipFilter; label: string }[] = [
    { key: "ALL", label: "All" },
    { key: "UNASSIGNED", label: "Unassigned" },
    { key: "MINE", label: "Mine" },
  ];

  return (
    <PageShell
      title="Inbox"
      fullBleed
      actions={
        <select
          className="rounded border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium shadow-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring"
          value={eventId ?? ""}
          onChange={(e) => {
            setEventId(e.target.value || undefined);
            setActiveId(undefined);
            setLoadingConvos(true);
          }}
        >
          <option value="">All events</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name}
            </option>
          ))}
        </select>
      }
    >
      <div className="flex h-full flex-col">
        {error && (
          <div className="border-b border-rose/20 bg-rose-soft px-6 py-2 text-sm text-rose">{error}</div>
        )}

        <div className="flex min-h-0 flex-1 bg-white">
          {/* Conversation list */}
          <aside className="flex w-[300px] shrink-0 flex-col border-r border-gray-200">
            <div className="flex gap-1.5 border-b border-gray-200 px-4 py-3">
              {chips.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setChip(c.key)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                    chip === c.key
                      ? "bg-brand text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {loadingConvos && <ListSkeleton rows={7} />}
              {!loadingConvos && filtered.length === 0 && (
                <p className="p-5 text-sm text-gray-500">
                  {conversations.length === 0 ? "No conversations yet." : "None match this filter."}
                </p>
              )}
              <ul>
                {filtered.map((c) => {
                  const name = c.contact.name ?? c.contact.waId;
                  return (
                    <li key={c.id}>
                      <button
                        onClick={() => setActiveId(c.id)}
                        className={`flex w-full gap-3 border-b border-gray-200 px-4 py-3 text-left transition-colors hover:bg-gray-50 ${
                          c.id === activeId ? "bg-brand-soft hover:bg-brand-soft" : ""
                        }`}
                      >
                        <span
                          className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl text-[13px] font-bold text-white"
                          style={{ background: avatarColor(name) }}
                        >
                          {initials(name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[13.5px] font-semibold text-gray-800">{name}</span>
                            <span className="shrink-0 text-[11px] text-gray-500">
                              {formatTime(c.lastMessageAt)}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[12.5px] text-gray-600">
                            {c.lastMessage?.text ?? `[${c.lastMessage?.type ?? "no messages"}]`}
                          </span>
                          {c.contact.visitor && (
                            <span className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-500">
                              <span className="truncate">
                                {c.contact.visitor.company || c.contact.visitor.name}
                              </span>
                              <ConsentPill consent={c.contact.visitor.consent} />
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>

          {/* Message thread */}
          <main className="flex min-w-0 flex-1 flex-col">
            {active ? (
              <>
                <div className="flex items-center gap-3 border-b border-gray-200 px-5 py-3">
                  <span
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white"
                    style={{ background: avatarColor(active.contact.name ?? active.contact.waId) }}
                  >
                    {initials(active.contact.name ?? active.contact.waId)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-gray-800">
                      {active.contact.name ?? active.contact.waId}
                      <StatusPill status={active.status} />
                    </p>
                    <p className="num text-xs text-gray-500">{active.contact.waId}</p>
                  </div>
                  {session && (
                    <span
                      className={`ml-auto shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                        session.open ? "bg-amber-soft text-amber-ink" : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {session.label}
                    </span>
                  )}
                </div>

                <div
                  className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-6"
                  style={{
                    backgroundImage:
                      "radial-gradient(oklch(0.56 0.088 178 / 0.045) 1px, transparent 1px)",
                    backgroundSize: "22px 22px",
                  }}
                >
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.direction === "OUTBOUND" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[64%] rounded-2xl px-3.5 py-2 text-[13.5px] shadow-sm ${
                          m.direction === "OUTBOUND"
                            ? "rounded-br-sm bg-brand-soft text-gray-800"
                            : "rounded-bl-sm border border-gray-200 bg-white text-gray-800"
                        }`}
                      >
                        <p className="whitespace-pre-wrap leading-relaxed">{m.text ?? `[${m.type}]`}</p>
                        <p className="mt-1 text-right text-[10px] text-gray-500">
                          {formatTime(m.createdAt)}
                          {m.direction === "OUTBOUND" ? ` · ${m.status.toLowerCase()}` : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  className="flex items-end gap-2 border-t border-gray-200 bg-white p-3.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendReply();
                  }}
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowCanned((v) => !v)}
                      disabled={canned.length === 0}
                      title="Insert canned reply"
                      className="grid h-10 w-10 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                    >
                      💬
                    </button>
                    {showCanned && (
                      <div className="absolute bottom-12 left-0 z-10 max-h-64 w-72 overflow-auto rounded-lg border border-gray-200 bg-white p-1 shadow-pop">
                        {canned.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setDraft((d) => (d ? `${d}\n${c.body}` : c.body));
                              setShowCanned(false);
                            }}
                            className="block w-full rounded px-2 py-1.5 text-left hover:bg-gray-50"
                          >
                            <span className="block text-sm font-semibold">{c.title}</span>
                            <span className="block truncate text-xs text-gray-500">{c.body}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <textarea
                    className="min-h-[40px] flex-1 resize-none rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-sm focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-ring"
                    rows={1}
                    placeholder="Type a reply…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void sendReply();
                      }
                    }}
                  />
                  <button
                    type="submit"
                    disabled={sending || draft.trim().length === 0}
                    className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-white transition-colors hover:bg-brand-strong disabled:opacity-40"
                    title="Send"
                  >
                    {sending ? (
                      <span className="text-[10px]">…</span>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                      </svg>
                    )}
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-gray-500">
                Select a conversation
              </div>
            )}
          </main>

          {/* Contact context panel */}
          {active && (
            <aside className="hidden w-[268px] shrink-0 overflow-y-auto border-l border-gray-200 p-5 xl:block">
              <span
                className="mb-3 grid h-14 w-14 place-items-center rounded-2xl text-[19px] font-bold text-white"
                style={{ background: avatarColor(active.contact.name ?? active.contact.waId) }}
              >
                {initials(active.contact.name ?? active.contact.waId)}
              </span>
              <h4 className="text-[15px] font-bold text-gray-800">
                {active.contact.name ?? active.contact.waId}
              </h4>
              {visitor && (
                <p className="mb-3 text-[12.5px] text-gray-500">
                  {visitor.company || visitor.name}
                </p>
              )}

              <div className="border-t border-gray-200 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Assigned to
                </p>
                <div className="mt-1">
                  <select
                    value={active.assignee?.id ?? ""}
                    onChange={(e) => void assign(e.target.value || null)}
                    className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-[13px] shadow-sm focus:border-brand focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name ?? u.email}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {visitor && (
                <div className="border-t border-gray-200 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Consent
                  </p>
                  <p className="mt-1 text-[13.5px]">
                    <ConsentPill consent={visitor.consent} />
                  </p>
                </div>
              )}

              <div className="border-t border-gray-200 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Phone
                </p>
                <p className="num mt-1 text-[13.5px] font-medium text-gray-800">
                  {active.contact.waId}
                </p>
              </div>

              {active.contact.tags.length > 0 && (
                <div className="border-t border-gray-200 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Tags
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {active.contact.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-gray-100 px-2 py-0.5 text-[11.5px] font-semibold text-gray-600"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-gray-200 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Resolution
                </p>
                <div className="mt-1.5">
                  {active.status === "RESOLVED" ? (
                    <button
                      onClick={() => void changeStatus("OPEN")}
                      className="w-full rounded border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
                    >
                      Reopen conversation
                    </button>
                  ) : (
                    <button
                      onClick={() => void changeStatus("RESOLVED")}
                      className="w-full rounded bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-700"
                    >
                      Mark resolved
                    </button>
                  )}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </PageShell>
  );
}
