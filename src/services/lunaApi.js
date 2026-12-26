import { api, apiPath } from "./api";
import { createSseReader } from "../utils/lunaSse";

/** A photo is uploaded before the answer starts. */
const STREAM_START_MS = 60_000;
/** The server sends at least an empty line every 10 seconds. */
const STREAM_SILENCE_MS = 25_000;
const LAST_EVENTS = ["done", "cancelled", "withdrawn", "error"];

function messageBody({ text, clientNonce, imageFile, conversationId }) {
  if (!imageFile) return { text, clientNonce, ...(conversationId ? { conversationId } : {}) };
  const body = new FormData();
  if (text) body.append("text", text);
  if (clientNonce) body.append("clientNonce", clientNonce);
  if (conversationId) body.append("conversationId", conversationId);
  body.append("image", imageFile);
  return body;
}

/** Looks like any other network error; `streamLost` = the server had already begun to answer. */
function networkError(streamLost) {
  return Object.assign(new Error("Network Error"), { code: "ERR_NETWORK", streamLost });
}

/** With `responseType: "stream"` the body of an error has not been read yet. */
async function readErrorBody(error) {
  const body = error?.response?.data;
  if (typeof body?.getReader !== "function") return;
  const text = await new Response(body).text().catch(() => "");
  try {
    error.response.data = JSON.parse(text);
  } catch {
    error.response.data = null;
  }
}

export const lunaApi = {
  async getSession(conversationId) {
    const { data } = await api.get(apiPath("/luna"), {
      params: conversationId ? { conversationId } : undefined,
    });
    return data;
  },

  async getAiConsent() {
    const { data } = await api.get(apiPath("/luna/ai-consent"));
    return data;
  },

  /** `textVersion`: the text the user has really read. */
  async grantAiConsent(textVersion) {
    const { data } = await api.put(apiPath("/luna/ai-consent"), { accepted: true, textVersion });
    return data;
  },

  async revokeAiConsent() {
    const { data } = await api.delete(apiPath("/luna/ai-consent"));
    return data;
  },

  async setAppearance(appearance, conversationId) {
    const { data } = await api.patch(apiPath("/luna/appearance"), {
      appearance,
      ...(conversationId ? { conversationId } : {}),
    });
    return data;
  },

  async createConversation() {
    const { data } = await api.post(apiPath("/luna/conversations"));
    return data;
  },

  async getConversation(id) {
    const { data } = await api.get(apiPath(`/luna/conversations/${id}`));
    return data;
  },

  async renameConversation(id, title) {
    const { data } = await api.patch(apiPath(`/luna/conversations/${id}`), { title });
    return data;
  },

  /** In the body, not in the URL: addresses stay in proxy and server logs. */
  async searchAll({ q, cursor, signal }) {
    const { data } = await api.post(
      apiPath("/luna/search"),
      { q, ...(cursor ? { cursor } : {}) },
      { signal },
    );
    return data;
  },

  async messagesAround(id, messageId) {
    const { data } = await api.get(apiPath(`/luna/conversations/${id}/messages`), {
      params: { around: messageId },
    });
    return data;
  },

  async clearConversation(id) {
    const { data } = await api.delete(apiPath(`/luna/conversations/${id}/messages`));
    return data;
  },

  async deleteConversation(id) {
    const { data } = await api.delete(apiPath(`/luna/conversations/${id}`));
    return data;
  },

  async searchConversation(id, q) {
    const { data } = await api.get(apiPath(`/luna/conversations/${id}/messages`), {
      params: q ? { q } : undefined,
    });
    return data;
  },

  async sendMessage(message) {
    const { data } = await api.post(
      apiPath("/luna/messages"),
      messageBody(message),
      message.imageFile ? { timeout: 60000 } : undefined,
    );
    return data;
  },

  /**
   * Events of an answer that is being written, up to and including the last one. Goes through `api`, so signing in,
   * the renewal of the session and error reports are the same as everywhere else.
   */
  async *streamMessage(message, signal) {
    const abort = new AbortController();
    const stop = () => abort.abort();
    signal.addEventListener("abort", stop);
    let timer = setTimeout(stop, STREAM_START_MS);
    const heard = () => {
      clearTimeout(timer);
      timer = setTimeout(stop, STREAM_SILENCE_MS);
    };
    let reader = null;
    try {
      let response;
      try {
        response = await api.post(apiPath("/luna/messages/stream"), messageBody(message), {
          adapter: "fetch",
          responseType: "stream",
          headers: { Accept: "text/event-stream" },
          timeout: 0, // would also limit the time of reading
          signal: abort.signal,
        });
      } catch (error) {
        await readErrorBody(error);
        throw abort.signal.aborted ? networkError(false) : error;
      }
      reader = response.data.getReader();
      const decoder = new TextDecoder();
      let events = [];
      const read = createSseReader((event) => events.push(event));
      for (;;) {
        heard();
        try {
          const { done, value } = await reader.read();
          if (done) throw networkError(true);
          read(decoder.decode(value, { stream: true }));
        } catch {
          throw networkError(true);
        }
        for (const event of events) {
          yield event;
          if (LAST_EVENTS.includes(event.event)) return;
        }
        events = [];
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      reader?.cancel().catch(() => {});
    }
  },

  async cancelMessage(clientNonce) {
    const { data } = await api.post(apiPath(`/luna/messages/${clientNonce}/cancel`));
    return data;
  },

  /** POST /luna/messages/:id/report: moderators get this answer only, never the rest of the conversation. */
  async reportAnswer(messageId, { reason, details }) {
    const { data } = await api.post(apiPath(`/luna/messages/${encodeURIComponent(messageId)}/report`), {
      reason,
      ...(details ? { details } : {}),
    });
    return data;
  },

  async transcribe({ audioFile, durationSeconds }) {
    const body = new FormData();
    body.append("audio", audioFile);
    if (durationSeconds) body.append("durationSeconds", String(durationSeconds));
    const { data } = await api.post(apiPath("/luna/transcribe"), body, {
      timeout: 60000,
    });
    return data;
  },
};
