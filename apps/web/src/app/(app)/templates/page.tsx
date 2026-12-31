"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type EventSummary, type TemplateRow } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { PageShell } from "@/components/page-shell";
import { TableSkeleton } from "@/components/skeleton";

// Public Supabase Storage bucket for template header samples. Uploads go
// straight from the browser; the public URL is what Meta fetches at approval.
const MEDIA_BUCKET = "whatsapp-template-media";

const ACCEPT: Record<string, string> = {
  IMAGE: "image/*",
  VIDEO: "video/*",
  DOCUMENT: ".pdf,application/pdf",
};

/** A sample-media field: paste a URL, or upload a file to Supabase Storage and
 * use its public URL. Shared by the standard header and carousel cards. */
function MediaField({
  format,
  value,
  onChange,
}: {
  format: "IMAGE" | "VIDEO" | "DOCUMENT";
  value: string;
  onChange: (url: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | undefined>(undefined);

  async function handleFile(file: File) {
    setUploading(true);
    setUploadError(undefined);
    try {
      const supabase = createClient();
      const safe = file.name.replace(/[^\w.\-]+/g, "_");
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
      const { error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (e) {
      setUploadError(
        e instanceof Error ? e.message : "Upload failed — check the storage bucket.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          className={INP}
          placeholder="https://… or upload a file"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <label
          className={`shrink-0 cursor-pointer rounded border border-gray-200 bg-white px-3 py-2 text-[12.5px] font-semibold text-gray-700 shadow-sm hover:bg-gray-50 ${
            uploading ? "pointer-events-none opacity-60" : ""
          }`}
        >
          {uploading ? "Uploading…" : "Upload"}
          <input
            type="file"
            className="hidden"
            accept={ACCEPT[format]}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {value && !uploading && (
        <p className="mt-1 truncate text-[11px] text-gray-400">{value}</p>
      )}
      {uploadError && <p className="mt-1 text-[11px] text-rose">{uploadError}</p>}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const color =
    status === "APPROVED"
      ? "bg-brand-soft text-brand-strong"
      : status === "REJECTED" || status === "DISABLED"
        ? "bg-rose-soft text-rose"
        : status === "PENDING"
          ? "bg-amber-soft text-amber-ink"
          : "bg-gray-100 text-gray-600";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${color}`}>
      {status}
    </span>
  );
}

// Shared input + label styles, matching the prototype's form controls.
const INP =
  "w-full rounded border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-ring";
const LABEL = "mb-1.5 block text-[12.5px] font-semibold text-gray-600";

const CATEGORIES = ["MARKETING", "UTILITY", "AUTHENTICATION"] as const;
const MEDIA_FORMATS = ["IMAGE", "VIDEO", "DOCUMENT"] as const;
type HeaderType = "NONE" | "TEXT" | (typeof MEDIA_FORMATS)[number];

const BODY_MAX = 1024;
const FOOTER_MAX = 60;
const HEADER_TEXT_MAX = 60;

type ButtonType = "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "COPY_CODE";
interface ButtonDraft {
  type: ButtonType;
  text: string;
  // Holds the URL, phone number, or coupon code depending on `type`.
  value: string;
}

const BUTTON_LABELS: Record<ButtonType, string> = {
  QUICK_REPLY: "Quick reply",
  URL: "Visit website (URL)",
  PHONE_NUMBER: "Call phone number",
  COPY_CODE: "Copy offer code",
};

function isMediaHeader(t: HeaderType): t is (typeof MEDIA_FORMATS)[number] {
  return (MEDIA_FORMATS as readonly string[]).includes(t);
}

/** A button draft is complete enough to submit. COPY_CODE needs only a code;
 * the others need their text, plus a value for everything but Quick reply. */
function buttonValid(b: ButtonDraft): boolean {
  if (b.type === "COPY_CODE") return b.value.trim().length > 0;
  if (b.type === "QUICK_REPLY") return b.text.trim().length > 0;
  return b.text.trim().length > 0 && b.value.trim().length > 0;
}

// Build the Meta "components" array from the structured builder fields. For a
// media header we stash the sample under example.header_url (our own key); the
// API uploads it to Meta and swaps in header_handle at submit time.
function buildComponents(
  headerType: HeaderType,
  headerText: string,
  headerMediaUrl: string,
  body: string,
  footer: string,
  buttons: ButtonDraft[],
): unknown[] {
  const components: unknown[] = [];
  if (headerType === "TEXT" && headerText.trim()) {
    components.push({ type: "HEADER", format: "TEXT", text: headerText.trim() });
  } else if (isMediaHeader(headerType)) {
    components.push({
      type: "HEADER",
      format: headerType,
      ...(headerMediaUrl.trim() ? { example: { header_url: [headerMediaUrl.trim()] } } : {}),
    });
  }
  components.push({ type: "BODY", text: body.trim() });
  if (footer.trim()) components.push({ type: "FOOTER", text: footer.trim() });
  const valid = buttons.filter(buttonValid);
  if (valid.length) {
    components.push({
      type: "BUTTONS",
      buttons: valid.map((b) => {
        switch (b.type) {
          case "URL":
            return { type: "URL", text: b.text.trim(), url: b.value.trim() };
          case "PHONE_NUMBER":
            return { type: "PHONE_NUMBER", text: b.text.trim(), phone_number: b.value.trim() };
          case "COPY_CODE":
            return { type: "COPY_CODE", example: b.value.trim() };
          default:
            return { type: "QUICK_REPLY", text: b.text.trim() };
        }
      }),
    });
  }
  return components;
}

// ---- Limited-time offer templates -----------------------------------------
// Meta: a LIMITED_TIME_OFFER component + body + buttons (typically a copy-code
// and a URL). The actual expiration time is set per-send, not at creation.
function buildLtoComponents(
  offerText: string,
  hasExpiration: boolean,
  headerType: HeaderType,
  headerMediaUrl: string,
  body: string,
  buttons: ButtonDraft[],
): unknown[] {
  const components: unknown[] = [
    { type: "LIMITED_TIME_OFFER", limited_time_offer: { text: offerText.trim(), has_expiration: hasExpiration } },
  ];
  if (isMediaHeader(headerType)) {
    components.push({
      type: "HEADER",
      format: headerType,
      ...(headerMediaUrl.trim() ? { example: { header_url: [headerMediaUrl.trim()] } } : {}),
    });
  }
  components.push({ type: "BODY", text: body.trim() });
  const valid = buttons.filter(buttonValid);
  if (valid.length) {
    components.push({
      type: "BUTTONS",
      buttons: valid.map((b) =>
        b.type === "COPY_CODE"
          ? { type: "COPY_CODE", example: b.value.trim() }
          : b.type === "URL"
            ? { type: "URL", text: b.text.trim(), url: b.value.trim() }
            : b.type === "PHONE_NUMBER"
              ? { type: "PHONE_NUMBER", text: b.text.trim(), phone_number: b.value.trim() }
              : { type: "QUICK_REPLY", text: b.text.trim() },
      ),
    });
  }
  return components;
}

// ---- Carousel templates ----------------------------------------------------
interface CarouselCard {
  mediaUrl: string;
  body: string;
  buttons: ButtonDraft[];
}

// Meta: a bubble BODY, then a CAROUSEL of up to 10 cards. Every card must share
// the same structure — same header format and the same button layout.
function buildCarouselComponents(
  bubbleBody: string,
  cardHeaderFormat: "IMAGE" | "VIDEO",
  cards: CarouselCard[],
): unknown[] {
  return [
    { type: "BODY", text: bubbleBody.trim() },
    {
      type: "CAROUSEL",
      cards: cards.map((card) => {
        const comps: unknown[] = [
          {
            type: "HEADER",
            format: cardHeaderFormat,
            ...(card.mediaUrl.trim() ? { example: { header_url: [card.mediaUrl.trim()] } } : {}),
          },
          { type: "BODY", text: card.body.trim() },
        ];
        const valid = card.buttons.filter(buttonValid);
        if (valid.length) {
          comps.push({
            type: "BUTTONS",
            buttons: valid.map((b) =>
              b.type === "URL"
                ? { type: "URL", text: b.text.trim(), url: b.value.trim() }
                : b.type === "PHONE_NUMBER"
                  ? { type: "PHONE_NUMBER", text: b.text.trim(), phone_number: b.value.trim() }
                  : { type: "QUICK_REPLY", text: b.text.trim() },
            ),
          });
        }
        return { components: comps };
      }),
    },
  ];
}

type TemplateType = "STANDARD" | "LIMITED_TIME_OFFER" | "CAROUSEL";
const TEMPLATE_TYPES: { id: TemplateType; label: string }[] = [
  { id: "STANDARD", label: "Standard" },
  { id: "CAROUSEL", label: "Carousel" },
  { id: "LIMITED_TIME_OFFER", label: "Limited-time offer" },
];

export default function TemplatesPage() {
  const [rows, setRows] = useState<TemplateRow[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState<string | undefined>(undefined);

  // Builder state
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("UTILITY");
  const [eventId, setEventId] = useState("");
  const [headerType, setHeaderType] = useState<HeaderType>("NONE");
  const [headerText, setHeaderText] = useState("");
  const [headerMediaUrl, setHeaderMediaUrl] = useState("");
  const [body, setBody] = useState("Hello {{1}}, …");
  const [footer, setFooter] = useState("");
  const [buttons, setButtons] = useState<ButtonDraft[]>([]);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Template type + type-specific state
  const [templateType, setTemplateType] = useState<TemplateType>("STANDARD");
  const [ltoText, setLtoText] = useState("Limited time offer!");
  const [ltoHasExpiration, setLtoHasExpiration] = useState(true);
  const [cardHeaderFormat, setCardHeaderFormat] = useState<"IMAGE" | "VIDEO">("IMAGE");
  const [cards, setCards] = useState<CarouselCard[]>([
    { mediaUrl: "", body: "", buttons: [] },
    { mediaUrl: "", body: "", buttons: [] },
  ]);

  const load = useCallback(() => {
    api
      .listTemplates()
      .then(setRows)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    api.listEvents().then(setEvents).catch(() => {});
  }, [load]);

  function addButton() {
    if (buttons.length >= 3) return;
    setButtons((b) => [...b, { type: "QUICK_REPLY", text: "", value: "" }]);
  }
  function setButton(i: number, patch: Partial<ButtonDraft>) {
    setButtons((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  }
  function removeButton(i: number) {
    setButtons((b) => b.filter((_, j) => j !== i));
  }

  // Wrap the current body selection in WhatsApp markdown (*, _, ~, ```), or
  // insert the marker pair at the cursor when nothing is selected.
  function applyFormat(marker: string) {
    const el = bodyRef.current;
    if (!el) return;
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end);
    const next = `${body.slice(0, start)}${marker}${selected}${marker}${body.slice(end)}`;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + marker.length + selected.length;
      el.setSelectionRange(caret, caret);
    });
  }

  function insertAtCursor(text: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    setBody(`${body.slice(0, start)}${text}${body.slice(end)}`);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const caret = start + text.length;
      el.setSelectionRange(caret, caret);
    });
  }

  // Carousel card helpers.
  function addCard() {
    if (cards.length >= 10) return;
    setCards((c) => [...c, { mediaUrl: "", body: "", buttons: [] }]);
  }
  function removeCard(i: number) {
    setCards((c) => (c.length <= 2 ? c : c.filter((_, j) => j !== i)));
  }
  function setCard(i: number, patch: Partial<CarouselCard>) {
    setCards((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  }
  function addCardButton(i: number) {
    setCards((c) =>
      c.map((x, j) =>
        j === i && x.buttons.length < 2
          ? { ...x, buttons: [...x.buttons, { type: "QUICK_REPLY", text: "", value: "" }] }
          : x,
      ),
    );
  }
  function setCardButton(i: number, bi: number, patch: Partial<ButtonDraft>) {
    setCards((c) =>
      c.map((x, j) =>
        j === i
          ? { ...x, buttons: x.buttons.map((b, k) => (k === bi ? { ...b, ...patch } : b)) }
          : x,
      ),
    );
  }
  function removeCardButton(i: number, bi: number) {
    setCards((c) =>
      c.map((x, j) => (j === i ? { ...x, buttons: x.buttons.filter((_, k) => k !== bi) } : x)),
    );
  }

  // Carousel and limited-time offers are Marketing-only template types.
  useEffect(() => {
    if (templateType !== "STANDARD") setCategory("MARKETING");
  }, [templateType]);

  function buildTypedComponents(): unknown[] {
    if (templateType === "LIMITED_TIME_OFFER") {
      return buildLtoComponents(ltoText, ltoHasExpiration, headerType, headerMediaUrl, body, buttons);
    }
    if (templateType === "CAROUSEL") {
      return buildCarouselComponents(body, cardHeaderFormat, cards);
    }
    return buildComponents(headerType, headerText, headerMediaUrl, body, footer, buttons);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !language.trim() || !body.trim()) {
      setError("Name, language and body are required");
      return;
    }
    if (templateType === "CAROUSEL" && cards.some((c) => !c.body.trim())) {
      setError("Every carousel card needs body text");
      return;
    }
    if (templateType === "LIMITED_TIME_OFFER" && !ltoText.trim()) {
      setError("Enter the offer text");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await api.createTemplate({
        name: name.trim(),
        language: language.trim(),
        category,
        eventId: eventId || undefined,
        components: buildTypedComponents(),
      });
      setShowForm(false);
      setName("");
      setHeaderText("");
      setHeaderMediaUrl("");
      setFooter("");
      setButtons([]);
      setNotice("Draft saved. Review it, then Submit to Meta for approval.");
      load();
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(id: string) {
    setSubmitting(id);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api.submitTemplate(id);
      setNotice(`Submitted to Meta — now ${r.status}.`);
      load();
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setSubmitting(undefined);
    }
  }

  return (
    <PageShell
      title="Templates"
      actions={
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded bg-brand px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-strong"
        >
          {showForm ? "Close" : "New template"}
        </button>
      }
    >
      {error && (
        <div className="mb-4 rounded-md border border-rose/30 bg-rose-soft px-4 py-2.5 text-sm text-rose">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-md border border-brand/20 bg-brand-soft px-4 py-2.5 text-sm text-brand-strong">
          {notice}
        </div>
      )}

      {showForm && (
        <form onSubmit={create} className="mb-6 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4 rounded-md border border-gray-200 bg-white p-6 shadow-sm">
            <div className="inline-flex flex-wrap gap-1 rounded border border-gray-200 bg-gray-100 p-1 text-sm">
              {TEMPLATE_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTemplateType(t.id)}
                  className={`rounded px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                    templateType === t.id
                      ? "bg-white text-brand-strong shadow-sm"
                      : "text-gray-600 hover:text-gray-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className={LABEL}>Template name</span>
                <input
                  className={INP}
                  placeholder="event_invite"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                <span className={LABEL}>Language</span>
                <input className={INP} value={language} onChange={(e) => setLanguage(e.target.value)} />
              </label>
              <label>
                <span className={LABEL}>Category</span>
                <select
                  className={INP}
                  value={category}
                  onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={LABEL}>Event</span>
                <select className={INP} value={eventId} onChange={(e) => setEventId(e.target.value)}>
                  <option value="">Shared across events</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {templateType === "LIMITED_TIME_OFFER" && (
              <div className="space-y-2.5 rounded-md border border-amber/40 bg-amber-soft p-4 text-sm">
                <label className="block">
                  <span className={LABEL}>Offer text</span>
                  <input
                    className={INP}
                    placeholder="e.g. 20% off until Friday"
                    value={ltoText}
                    onChange={(e) => setLtoText(e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-[12.5px] font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={ltoHasExpiration}
                    onChange={(e) => setLtoHasExpiration(e.target.checked)}
                  />
                  Show a countdown timer (expiration set per send)
                </label>
              </div>
            )}

            {templateType !== "CAROUSEL" && (
            <div className="space-y-3">
              <div>
                <span className={LABEL}>Header</span>
                <div className="flex gap-1 rounded border border-gray-200 bg-gray-100 p-1">
                  {(["NONE", "TEXT", "IMAGE", "VIDEO", "DOCUMENT"] as HeaderType[]).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHeaderType(h)}
                      className={`flex-1 rounded px-2 py-1.5 text-[12.5px] font-semibold capitalize transition-colors ${
                        headerType === h
                          ? "bg-white text-brand-strong shadow-sm"
                          : "text-gray-600 hover:text-gray-800"
                      }`}
                    >
                      {h === "NONE" ? "None" : h === "DOCUMENT" ? "Doc" : h.toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
              {headerType === "TEXT" && (
                <label className="block">
                  <span className={`${LABEL} flex items-center justify-between`}>
                    <span>Header text</span>
                    <span className="text-xs font-normal text-gray-400">
                      {headerText.length}/{HEADER_TEXT_MAX}
                    </span>
                  </span>
                  <input
                    className={INP}
                    maxLength={HEADER_TEXT_MAX}
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                  />
                </label>
              )}
              {isMediaHeader(headerType) && (
                <div>
                  <span className={LABEL}>
                    Sample {headerType.toLowerCase()}
                    <span className="font-normal text-gray-400"> (paste a URL or upload — used for Meta approval)</span>
                  </span>
                  <MediaField
                    format={headerType}
                    value={headerMediaUrl}
                    onChange={setHeaderMediaUrl}
                  />
                </div>
              )}
            </div>
            )}

            <div className="block">
              <span className={`${LABEL} flex items-center justify-between`}>
                <span>
                  {templateType === "CAROUSEL" ? (
                    "Bubble text (shown above the cards)"
                  ) : (
                    <>
                      Body{" "}
                      <span className="font-normal text-gray-400">
                        (use {"{{1}}"}, {"{{2}}"} for variables)
                      </span>
                    </>
                  )}
                </span>
                <span className="text-xs font-normal text-gray-400">
                  {body.length}/{BODY_MAX}
                </span>
              </span>
              <div className="mb-1.5 flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyFormat("*")}
                  className="grid h-7 w-7 place-items-center rounded border border-gray-200 bg-white text-xs font-bold text-gray-600 hover:bg-gray-50"
                  title="Bold"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat("_")}
                  className="grid h-7 w-7 place-items-center rounded border border-gray-200 bg-white text-xs italic text-gray-600 hover:bg-gray-50"
                  title="Italic"
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat("~")}
                  className="grid h-7 w-7 place-items-center rounded border border-gray-200 bg-white text-xs text-gray-600 line-through hover:bg-gray-50"
                  title="Strikethrough"
                >
                  S
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat("```")}
                  className="grid h-7 w-7 place-items-center rounded border border-gray-200 bg-white font-mono text-xs text-gray-600 hover:bg-gray-50"
                  title="Monospace"
                >
                  {"</>"}
                </button>
                <span className="mx-1 text-gray-300">|</span>
                <button
                  type="button"
                  onClick={() => insertAtCursor(`{{${body.split("{{").length}}}`)}
                  className="rounded border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                  title="Insert variable"
                >
                  + variable
                </button>
                {["👍", "🎉", "😊", "🙏", "🔥", "✅"].map((emo) => (
                  <button
                    key={emo}
                    type="button"
                    onClick={() => insertAtCursor(emo)}
                    className="rounded px-1 py-0.5 text-sm hover:bg-gray-100"
                  >
                    {emo}
                  </button>
                ))}
              </div>
              <textarea
                ref={bodyRef}
                className={`${INP} min-h-[96px] resize-y`}
                rows={4}
                maxLength={BODY_MAX}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>

            {templateType === "CAROUSEL" && (
              <div className="space-y-3">
                <label className="block">
                  <span className={LABEL}>Card media type</span>
                  <select
                    className={`${INP} w-40`}
                    value={cardHeaderFormat}
                    onChange={(e) => setCardHeaderFormat(e.target.value as "IMAGE" | "VIDEO")}
                  >
                    <option value="IMAGE">Image</option>
                    <option value="VIDEO">Video</option>
                  </select>
                </label>
                <div className="space-y-3">
                  {cards.map((card, ci) => (
                    <div key={ci} className="rounded-md border border-gray-200 bg-gray-50 p-3.5">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                          Card {ci + 1}
                        </span>
                        {cards.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeCard(ci)}
                            className="text-xs font-semibold text-rose hover:underline"
                          >
                            remove card
                          </button>
                        )}
                      </div>
                      <div className="mb-2.5">
                        <span className={LABEL}>Sample {cardHeaderFormat.toLowerCase()}</span>
                        <MediaField
                          format={cardHeaderFormat}
                          value={card.mediaUrl}
                          onChange={(url) => setCard(ci, { mediaUrl: url })}
                        />
                      </div>
                      <label className="mb-2.5 block">
                        <span className={LABEL}>Card text</span>
                        <textarea
                          className={`${INP} resize-y`}
                          rows={2}
                          value={card.body}
                          onChange={(e) => setCard(ci, { body: e.target.value })}
                        />
                      </label>
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-gray-600">
                          Card buttons (max 2)
                        </span>
                        <button
                          type="button"
                          onClick={() => addCardButton(ci)}
                          disabled={card.buttons.length >= 2}
                          className="rounded border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                        >
                          + button
                        </button>
                      </div>
                      {card.buttons.map((b, bi) => (
                        <div key={bi} className="mt-1.5 flex flex-wrap items-center gap-2">
                          <select
                            value={b.type}
                            onChange={(e) =>
                              setCardButton(ci, bi, { type: e.target.value as ButtonType, value: "" })
                            }
                            className={`${INP} w-auto py-1.5 text-xs`}
                          >
                            <option value="QUICK_REPLY">Quick reply</option>
                            <option value="URL">Visit website (URL)</option>
                            <option value="PHONE_NUMBER">Call phone number</option>
                          </select>
                          <input
                            placeholder="Button text"
                            value={b.text}
                            onChange={(e) => setCardButton(ci, bi, { text: e.target.value })}
                            className={`${INP} w-28 py-1.5 text-xs`}
                          />
                          {b.type === "URL" && (
                            <input
                              placeholder="https://…"
                              value={b.value}
                              onChange={(e) => setCardButton(ci, bi, { value: e.target.value })}
                              className={`${INP} w-40 py-1.5 text-xs`}
                            />
                          )}
                          {b.type === "PHONE_NUMBER" && (
                            <input
                              placeholder="+9665XXXXXXXX"
                              value={b.value}
                              onChange={(e) => setCardButton(ci, bi, { value: e.target.value })}
                              className={`${INP} w-36 py-1.5 text-xs`}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => removeCardButton(ci, bi)}
                            className="text-xs font-semibold text-rose hover:underline"
                          >
                            remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={addCard}
                  disabled={cards.length >= 10}
                  className="rounded border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                >
                  + add card ({cards.length}/10)
                </button>
              </div>
            )}

            {templateType !== "CAROUSEL" && (
            <>
            <label className="block">
              <span className={`${LABEL} flex items-center justify-between`}>
                <span>Footer (optional)</span>
                <span className="text-xs font-normal text-gray-400">
                  {footer.length}/{FOOTER_MAX}
                </span>
              </span>
              <input
                className={INP}
                maxLength={FOOTER_MAX}
                value={footer}
                onChange={(e) => setFooter(e.target.value)}
              />
            </label>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className={`${LABEL} mb-0`}>Buttons (optional, max 3)</span>
                <button
                  type="button"
                  onClick={addButton}
                  disabled={buttons.length >= 3}
                  className="rounded border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                >
                  + button
                </button>
              </div>
              <div className="space-y-2">
                {buttons.map((b, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <select
                      value={b.type}
                      onChange={(e) =>
                        setButton(i, { type: e.target.value as ButtonType, value: "" })
                      }
                      className={`${INP} w-auto py-1.5 text-xs`}
                    >
                      {(Object.keys(BUTTON_LABELS) as ButtonType[]).map((t) => (
                        <option key={t} value={t}>
                          {BUTTON_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    {b.type !== "COPY_CODE" && (
                      <input
                        placeholder="Button text"
                        value={b.text}
                        onChange={(e) => setButton(i, { text: e.target.value })}
                        className={`${INP} w-32 py-1.5 text-xs`}
                      />
                    )}
                    {b.type === "URL" && (
                      <input
                        placeholder="https://…"
                        value={b.value}
                        onChange={(e) => setButton(i, { value: e.target.value })}
                        className={`${INP} w-48 py-1.5 text-xs`}
                      />
                    )}
                    {b.type === "PHONE_NUMBER" && (
                      <input
                        placeholder="+9665XXXXXXXX"
                        value={b.value}
                        onChange={(e) => setButton(i, { value: e.target.value })}
                        className={`${INP} w-40 py-1.5 text-xs`}
                      />
                    )}
                    {b.type === "COPY_CODE" && (
                      <input
                        placeholder="Coupon code e.g. SAVE20"
                        value={b.value}
                        onChange={(e) => setButton(i, { value: e.target.value })}
                        className={`${INP} w-48 py-1.5 text-xs`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeButton(i)}
                      className="text-xs font-semibold text-rose hover:underline"
                    >
                      remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
            </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="rounded bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-strong disabled:opacity-40"
            >
              {busy ? "Saving…" : "Save draft"}
            </button>
          </div>

          {/* Live preview — WhatsApp phone mockup */}
          <div className="lg:sticky lg:top-4">
            <div
              className="rounded-[26px] border border-gray-200 p-3 shadow-md"
              style={{ background: "oklch(0.93 0.012 150)" }}
            >
              <div className="flex h-5 justify-center">
                <span className="h-1.5 w-[70px] rounded-full" style={{ background: "oklch(0.8 0.01 160)" }} />
              </div>
              <div
                className="min-h-[360px] rounded-2xl p-3.5"
                style={{
                  background: "oklch(0.9 0.02 150)",
                  backgroundImage: "radial-gradient(oklch(0.56 0.088 178 / 0.05) 1px, transparent 1px)",
                  backgroundSize: "18px 18px",
                }}
              >
                {templateType === "CAROUSEL" ? (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {cards.map((card, ci) => (
                      <div
                        key={ci}
                        className="w-[150px] shrink-0 rounded-xl bg-white p-2 text-[12.5px] shadow-sm"
                      >
                        <div className="mb-1.5 grid h-16 place-items-center rounded-md bg-gradient-to-br from-brand-soft to-amber-soft text-[11px] font-semibold text-brand-strong">
                          {cardHeaderFormat}
                        </div>
                        <p className="whitespace-pre-wrap">{card.body || "Card text…"}</p>
                        {card.buttons
                          .filter((b) => b.text.trim())
                          .map((b, bi) => (
                            <div
                              key={bi}
                              className="mt-1 rounded-md bg-gray-100 py-1 text-center font-semibold text-brand-strong"
                            >
                              {b.text}
                            </div>
                          ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="max-w-[230px] rounded-xl bg-white p-2.5 text-[13px] shadow-sm">
                    {templateType === "LIMITED_TIME_OFFER" && (
                      <div className="mb-2 rounded bg-rose-soft px-2 py-1 text-[11px] font-semibold text-rose">
                        ⏳ {ltoText.trim() || "Limited-time offer"}
                      </div>
                    )}
                    {headerType === "TEXT" && headerText.trim() && (
                      <p className="mb-1 font-semibold">{headerText}</p>
                    )}
                    {isMediaHeader(headerType) && (
                      <div className="mb-2 grid h-[110px] place-items-center rounded-md bg-gradient-to-br from-brand-soft to-amber-soft text-xs font-semibold text-brand-strong">
                        ◦ {headerType} HEADER ◦
                      </div>
                    )}
                    <p className="whitespace-pre-wrap leading-relaxed">{body || "Body text…"}</p>
                    {footer.trim() && <p className="mt-1.5 text-[11px] text-gray-400">{footer}</p>}
                    {buttons.filter(buttonValid).length > 0 && (
                      <div className="mt-2 flex flex-col gap-1.5 border-t border-gray-200 pt-2">
                        {buttons.filter(buttonValid).map((b, i) => (
                          <div
                            key={i}
                            className="rounded-md bg-gray-100 py-1.5 text-center text-[12.5px] font-semibold text-brand-strong"
                          >
                            {b.type === "COPY_CODE"
                              ? `📋 Copy offer code`
                              : b.type === "PHONE_NUMBER"
                                ? `📞 ${b.text}`
                                : b.type === "URL"
                                  ? `🔗 ${b.text}`
                                  : b.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-gray-500">Live preview · updates as you type</p>
          </div>
        </form>
      )}

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : (
      <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-100 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
              <th className="px-5 py-2.5 font-bold">Name</th>
              <th className="px-5 py-2.5 font-bold">Language</th>
              <th className="px-5 py-2.5 font-bold">Category</th>
              <th className="px-5 py-2.5 font-bold">Event</th>
              <th className="px-5 py-2.5 font-bold">Status</th>
              <th className="px-5 py-2.5 text-right font-bold">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-gray-500">
                  No templates yet. Create one with “New template”.
                </td>
              </tr>
            )}
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-gray-200 hover:bg-gray-50">
                <td className="px-5 py-3 font-semibold text-gray-800">{t.name}</td>
                <td className="px-5 py-3 text-gray-500">{t.language}</td>
                <td className="px-5 py-3 text-gray-500">{t.category}</td>
                <td className="px-5 py-3 text-gray-500">{t.eventName ?? "Shared"}</td>
                <td className="px-5 py-3">
                  <StatusPill status={t.status} />
                </td>
                <td className="px-5 py-3 text-right">
                  {(t.status === "DRAFT" || t.status === "REJECTED") && (
                    <button
                      onClick={() => submit(t.id)}
                      disabled={submitting === t.id}
                      className="rounded border border-gray-200 bg-white px-3 py-1 text-xs font-semibold text-brand-strong hover:bg-gray-50 disabled:opacity-40"
                    >
                      {submitting === t.id ? "Submitting…" : "Submit to Meta"}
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
