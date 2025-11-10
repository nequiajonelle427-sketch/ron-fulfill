import { MESSAGE_SUBMIT_ORDERS } from "../lib/messages";
import { isValidHttpsUrl } from "../lib/validation";
import { SubmitPayload } from "../content/types";

const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 10000;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === MESSAGE_SUBMIT_ORDERS) {
    const payload = message.payload as SubmitPayload;
    submitOrders(payload)
      .then((result) => sendResponse(result))
      .catch((error: Error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  return false;
});

async function submitOrders(payload: SubmitPayload) {
  if (!isValidHttpsUrl(payload.gasUrl)) {
    throw new Error("The Google Apps Script URL must be HTTPS.");
  }
  if (!payload.orders?.length) {
    throw new Error("No orders to submit.");
  }

  let attempt = 0;
  let lastError: Error | null = null;
  while (attempt <= MAX_RETRIES) {
    try {
      const response = await postToGas(payload);
      return response;
    } catch (error) {
      lastError = error as Error;
      if (attempt === MAX_RETRIES) {
        break;
      }
      const backoff = Math.min(2000 * 2 ** attempt, 8000);
      await sleep(backoff);
      attempt += 1;
    }
  }
  throw lastError ?? new Error("Unknown submission error.");
}

async function postToGas(payload: SubmitPayload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(payload.gasUrl, {
      method: "POST",
      mode: "no-cors",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    if (response.type === "opaque") {
      return { ok: true, inserted: payload.orders.length };
    }

    const text = await response.text();
    let data: { ok?: boolean; inserted?: number; error?: string } = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        console.warn("Failed to parse GAS response", error);
      }
    }

    if (!response.ok || data.ok === false) {
      const statusMessage = data.error || `Request failed (${response.status})`;
      throw new Error(statusMessage);
    }

    return {
      ok: true,
      inserted: data.inserted ?? payload.orders.length
    };
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
