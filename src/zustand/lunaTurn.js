import { lunaApi } from "../services/lunaApi";

/** The server writes an answer for 30 seconds at most and forgets a crashed one after 70. */
const RECOVER_MS = 80_000;
const RECOVER_DELAYS_MS = [700, 1500, 2500, 4000];
const RECOVER_DELAY_MS = 5000;

/** Same shape as an error of the API, so that messages and "try again" work alike. */
export function lunaTurnError(code, details, extra) {
  return Object.assign(new Error(code), { response: { data: { code, details } } }, extra);
}

export function isLunaTurnStopped(error) {
  return error?.response?.data?.code === "LUNA_STOPPED";
}

/** The server was rolled back: it does not know the route any more. */
export function isUnknownRoute(error) {
  return error?.response?.status === 404 && error.response.data?.code !== "LUNA_CONVERSATION_NOT_FOUND";
}

/** Waits, but goes on at once when the network is back. */
function pause(ms, signal) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(id);
      window.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const id = setTimeout(done, ms);
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });
}

/**
 * The connection broke while the answer was being written; the server goes on and saves it. Only reads the conversation:
 * sending the message again could start a second paid answer, so that is left to the user.
 */
async function recoverTurn({ conversationId, userMessage, demo }, { signal, wasStopped }) {
  const deadline = Date.now() + RECOVER_MS;
  for (let attempt = 0; Date.now() < deadline; attempt += 1) {
    await pause(RECOVER_DELAYS_MS[attempt] ?? RECOVER_DELAY_MS, signal);
    if (signal.aborted) throw lunaTurnError("LUNA_NETWORK_ERROR");
    let messages;
    try {
      ({ messages } = await lunaApi.getConversation(conversationId));
    } catch (error) {
      const status = error?.response?.status;
      if (status && status < 500 && status !== 429) throw error;
      continue;
    }
    const at = messages.findIndex((m) => m.id === userMessage.id);
    if (at < 0) {
      // Not answered, so the server has taken the message back.
      const details = { quotaRestored: true, retryable: true };
      throw lunaTurnError(wasStopped() ? "LUNA_STOPPED" : "LUNA_AI_UNAVAILABLE", details);
    }
    const answer = messages.slice(at + 1).find((m) => m.role === "assistant");
    if (answer) {
      return { demo, conversationId, userMessage: messages[at], assistantMessage: answer, outcome: "saved" };
    }
  }
  throw lunaTurnError("LUNA_TIMEOUT", { retryable: true }, { keepText: true });
}

/**
 * Sends one message and resolves with the saved turn. Never sends it twice by itself: the only exception is a server
 * without the stream route, where nothing has started yet.
 * @param {object} request text, clientNonce, imageFile, conversationId
 * @param {{stream: boolean, signal: AbortSignal, wasStopped: () => boolean, onText: (text: string) => void,
 *   onRecover: () => void, onUnsupported: () => void}} options
 */
export async function runLunaTurn(request, options) {
  if (!options.stream) return lunaApi.sendMessage(request);
  let accepted = null;
  try {
    for await (const { event, data } of lunaApi.streamMessage(request, options.signal)) {
      if (event === "accepted") accepted = data;
      else if (event === "delta") options.onText(data.text);
      else if (event === "done") return data;
      else if (event === "cancelled") throw lunaTurnError("LUNA_STOPPED", { quotaRestored: true });
      else if (event === "withdrawn") throw lunaTurnError("LUNA_WITHDRAWN", { quotaRestored: true });
      else if (event === "error") throw Object.assign(new Error(data.code), { response: { status: data.statusCode, data } });
    }
    throw lunaTurnError("LUNA_AI_UNAVAILABLE", { retryable: true });
  } catch (error) {
    if (options.signal.aborted) throw error;
    if (isUnknownRoute(error)) {
      options.onUnsupported();
      return lunaApi.sendMessage(request);
    }
    if (!error.streamLost || !accepted) throw error;
    options.onRecover();
    return recoverTurn(accepted, options);
  }
}
