import {
  type OutboundMessage,
  type SendMessageResult,
  type WhatsAppClientConfig,
  WhatsAppApiError,
} from "./types";

/**
 * Thin typed wrapper over the Meta WhatsApp Cloud API (Graph API).
 *
 * This is a skeleton: send() and the template/media helpers are the methods the
 * worker will call. Rate limiting, retries and queueing live in the worker, not
 * here, so this stays a plain request/response client.
 */
export class WhatsAppClient {
  private readonly baseUrl: string;

  constructor(private readonly config: WhatsAppClientConfig) {
    this.baseUrl = config.baseUrl ?? "https://graph.facebook.com";
  }

  /** Send one message. Returns Meta's wamid. */
  async send(
    message: OutboundMessage,
    phoneNumberId = this.config.phoneNumberId,
  ): Promise<SendMessageResult> {
    if (!phoneNumberId) {
      throw new Error("phoneNumberId is required (set it in config or pass it to send)");
    }

    const body = this.toGraphBody(message);
    const json = await this.post<GraphSendResponse>(
      `/${phoneNumberId}/messages`,
      body,
    );

    const messageId = json.messages?.[0]?.id;
    const waContactId = json.contacts?.[0]?.wa_id;
    if (!messageId || !waContactId) {
      throw new WhatsAppApiError("Unexpected send response", 200, undefined, json);
    }
    return { messageId, waContactId };
  }

  /**
   * Create (submit for approval) a message template on a WABA.
   * POST /{whatsapp-business-account-id}/message_templates. Returns Meta's
   * template id plus the review status/category Meta assigns.
   */
  async createMessageTemplate(
    wabaId: string,
    def: {
      name: string;
      language: string;
      category: string;
      components: unknown[];
    },
  ): Promise<{ id: string; status: string; category: string }> {
    const json = await this.post<CreateTemplateResponse>(`/${wabaId}/message_templates`, def);
    if (!json.id) {
      throw new WhatsAppApiError("Unexpected create-template response", 200, undefined, json);
    }
    return { id: json.id, status: json.status ?? "PENDING", category: json.category ?? def.category };
  }

  /**
   * Upload a sample media file via Meta's Resumable Upload API and return its
   * file handle, which a media-header template needs as example.header_handle.
   * Fetches the file from `fileUrl`, creates an upload session on the app, then
   * uploads the bytes. See https://developers.facebook.com/docs/graph-api/guides/upload.
   */
  async uploadResumable(params: { appId: string; fileUrl: string }): Promise<string> {
    const token = this.config.accessToken;
    const version = this.config.graphApiVersion;

    const fileRes = await fetch(params.fileUrl);
    if (!fileRes.ok) {
      throw new WhatsAppApiError(
        `Could not fetch the sample media (${fileRes.status})`,
        fileRes.status,
      );
    }
    const contentType = fileRes.headers.get("content-type") ?? "application/octet-stream";
    const bytes = Buffer.from(await fileRes.arrayBuffer());

    // 1. Start an upload session on the app.
    const sessionUrl =
      `${this.baseUrl}/${version}/${params.appId}/uploads` +
      `?file_length=${bytes.length}` +
      `&file_type=${encodeURIComponent(contentType)}` +
      `&access_token=${encodeURIComponent(token)}`;
    const sessionRes = await fetch(sessionUrl, { method: "POST" });
    const session = (await sessionRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string; code?: number };
    };
    if (!sessionRes.ok || !session.id) {
      throw new WhatsAppApiError(
        session.error?.message ?? "Could not start the media upload session",
        sessionRes.status,
        session.error?.code,
        session.error,
      );
    }

    // 2. Upload the bytes; Meta returns the file handle as `h`.
    const uploadRes = await fetch(`${this.baseUrl}/${version}/${session.id}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, file_offset: "0" },
      body: new Uint8Array(bytes),
    });
    const upload = (await uploadRes.json().catch(() => ({}))) as {
      h?: string;
      error?: { message?: string; code?: number };
    };
    if (!uploadRes.ok || !upload.h) {
      throw new WhatsAppApiError(
        upload.error?.message ?? "Media upload failed",
        uploadRes.status,
        upload.error?.code,
        upload.error,
      );
    }
    return upload.h;
  }

  private toGraphBody(message: OutboundMessage): Record<string, unknown> {
    const base = { messaging_product: "whatsapp", to: message.to };
    switch (message.type) {
      case "text":
        return { ...base, type: "text", text: message.text };
      case "template":
        return { ...base, type: "template", template: message.template };
      case "interactive":
        return { ...base, type: "interactive", interactive: message.interactive };
      case "image":
      case "document":
      case "video":
      case "audio":
        return { ...base, type: message.type, [message.type]: message.media };
      default: {
        // Exhaustiveness guard.
        const _never: never = message;
        throw new Error(`Unsupported message type: ${JSON.stringify(_never)}`);
      }
    }
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const url = `${this.baseUrl}/${this.config.graphApiVersion}${path}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as GraphErrorResponse & T;
    if (!res.ok) {
      throw new WhatsAppApiError(
        json?.error?.message ?? `Graph API error ${res.status}`,
        res.status,
        json?.error?.code,
        json?.error,
      );
    }
    return json;
  }
}

interface GraphSendResponse {
  messages?: { id: string }[];
  contacts?: { wa_id: string }[];
}

interface CreateTemplateResponse {
  id?: string;
  status?: string;
  category?: string;
}

interface GraphErrorResponse {
  error?: { message: string; code: number; type?: string; error_data?: unknown };
}
