import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OrdersView } from "./OrdersView";
import { Toast, ToastType } from "./components/Toast";
import { ParsedOrder, CollectOrdersResponse, SubmitPayload } from "../content/types";
import { MESSAGE_COLLECT_ORDERS, MESSAGE_SUBMIT_ORDERS } from "../lib/messages";
import { clearUserCache, getUserInputs, saveUserInputs } from "../lib/storage";
import { isValidHttpsUrl, isValidHttpUrl } from "../lib/validation";
import { DEFAULT_GAS_URL, DEFAULT_BEARER_TOKEN } from "../config";

interface ToastState {
  type: ToastType;
  message: string;
}

export default function App() {
  const [orders, setOrders] = useState<ParsedOrder[]>([]);
  const [pageType, setPageType] = useState<CollectOrdersResponse["pageType"]>();
  const [errors, setErrors] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [discordName, setDiscordName] = useState("");
  const [referenceLink, setReferenceLink] = useState("");
  const [referenceError, setReferenceError] = useState<string | undefined>();
  const [toast, setToast] = useState<ToastState | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    (async () => {
      const savedInputs = await getUserInputs();
      if (savedInputs.discordName) {
        setDiscordName(savedInputs.discordName);
      }
      if (savedInputs.referenceLink) {
        setReferenceLink(savedInputs.referenceLink);
      }
    })().catch((error) => console.error("Failed to load extension state", error));
  }, []);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const saveInputs = useCallback(
    (nextDiscord: string, nextReference: string) => {
      saveUserInputs({ discordName: nextDiscord, referenceLink: nextReference }).catch((error) =>
        console.warn("Failed to persist inputs", error)
      );
    },
    []
  );

  const queryActiveTab = useCallback(() => {
    return new Promise<chrome.tabs.Tab[]>((resolve, reject) => {
      chrome.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) {
          reject(new Error(runtimeError.message));
          return;
        }
        resolve(tabs);
      });
    });
  }, []);

  const sendMessageToTab = useCallback(
    <T,>(tabId: number, message: { type: string }) =>
      new Promise<T>((resolve, reject) => {
        chrome.tabs.sendMessage(tabId, message, (response) => {
          const runtimeError = chrome.runtime.lastError;
          if (runtimeError) {
            reject(new Error(runtimeError.message));
            return;
          }
          resolve(response as T);
        });
      }),
    []
  );

  const sendRuntimeMessage = useCallback(
    (payload: SubmitPayload) =>
      new Promise<{ ok: boolean; inserted?: number; error?: string }>((resolve, reject) => {
        chrome.runtime.sendMessage({ type: MESSAGE_SUBMIT_ORDERS, payload }, (response) => {
          const runtimeError = chrome.runtime.lastError;
          if (runtimeError) {
            reject(new Error(runtimeError.message));
            return;
          }
          resolve(response);
        });
      }),
    []
  );

  const handleDiscordChange = useCallback(
    (value: string) => {
      setDiscordName(value);
      saveInputs(value, referenceLink);
    },
    [referenceLink, saveInputs]
  );

  const handleReferenceChange = useCallback(
    (value: string) => {
      setReferenceLink(value);
      const trimmed = value.trim();
      if (!trimmed) {
        setReferenceError(undefined);
      } else if (!isValidHttpUrl(trimmed)) {
        setReferenceError("Use a valid http(s) URL.");
      } else {
        setReferenceError(undefined);
      }
      saveInputs(discordName, value);
    },
    [discordName, saveInputs]
  );

  const performRefresh = useCallback(async () => {
    setIsLoading(true);
    setErrors([]);
    if (typeof chrome === "undefined" || !chrome.tabs) {
      setErrors(["Chrome APIs unavailable in this context."]);
      setIsLoading(false);
      return;
    }
    try {
      const [activeTabInfo] = await queryActiveTab();
      if (!activeTabInfo?.id) {
        throw new Error("No active tab detected.");
      }
      const response = await sendMessageToTab<CollectOrdersResponse>(activeTabInfo.id, {
        type: MESSAGE_COLLECT_ORDERS
      });
      setOrders(response.orders ?? []);
      setPageType(response.pageType);
      const mergedErrors = [...(response.errors ?? [])];
      if (response.message) {
        mergedErrors.push(response.message);
      }
      setErrors(mergedErrors);
      if (!response.orders?.length && !mergedErrors.length) {
        setErrors(["No selected orders were returned."]);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setOrders([]);
      setPageType("unknown");
      setErrors([message]);
    } finally {
      setIsLoading(false);
    }
  }, [queryActiveTab, sendMessageToTab]);

  const requestRefresh = useCallback(() => {
    if (refreshTimerRef.current) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      void performRefresh();
    }, 300);
  }, [performRefresh]);

  useEffect(() => {
    requestRefresh();
  }, [requestRefresh]);

  const showToast = useCallback((nextToast: ToastState) => {
    setToast(nextToast);
  }, []);

  const gasConfigured = useMemo(() => isValidHttpsUrl(DEFAULT_GAS_URL), []);
  const hasWarnings = useMemo(() => orders.some((order) => order.warnings?.length), [orders]);
  const canSubmit =
    orders.length > 0 &&
    gasConfigured &&
    Boolean(discordName.trim()) &&
    !referenceError &&
    !submitting;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    if (typeof chrome === "undefined") {
      showToast({ type: "error", message: "Chrome APIs unavailable." });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        gasUrl: DEFAULT_GAS_URL.trim(),
        bearerToken: DEFAULT_BEARER_TOKEN?.trim() || undefined,
        discordName: discordName.trim(),
        referenceLink: referenceLink.trim() || undefined,
        orders,
        source: "etsy-extension@v1" as const,
        timestamp: new Date().toISOString()
      } satisfies SubmitPayload;

      const response = await sendRuntimeMessage(payload);
      if (response?.ok) {
        showToast({ type: "success", message: `Submitted ${orders.length} order(s).` });
      } else {
        throw new Error(response?.error || "Submission failed");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showToast({ type: "error", message });
    } finally {
      setSubmitting(false);
    }
  }, [canSubmit, discordName, referenceLink, orders, showToast, sendRuntimeMessage]);

  const handleClear = useCallback(() => {
    setOrders([]);
    setErrors([]);
    setPageType(undefined);
    setDiscordName("");
    setReferenceLink("");
    setReferenceError(undefined);
    clearUserCache()
      .then(() => showToast({ type: "info", message: "Cleared cached inputs." }))
      .catch(console.warn);
  }, [showToast]);

  return (
    <div className="min-h-[600px] w-[380px] space-y-4 bg-surface-100 p-4 text-neutral-100">
      <OrdersView
        orders={orders}
        pageType={pageType}
        errors={errors}
        isLoading={isLoading}
        submitting={submitting}
        discordName={discordName}
        referenceLink={referenceLink}
        referenceError={referenceError}
        onDiscordNameChange={handleDiscordChange}
        onReferenceLinkChange={handleReferenceChange}
        onRefresh={requestRefresh}
        onSubmit={handleSubmit}
        onClear={handleClear}
        canSubmit={canSubmit}
        gasUrlConfigured={gasConfigured}
        hasWarnings={hasWarnings}
      />

      <div className="rounded-2xl border border-surface-300/60 bg-surface-200 p-4 text-xs text-neutral-400">
        <p className="font-semibold text-neutral-200">Admin configuration</p>
        <p className="mt-1">
          Edit <span className="font-semibold text-neutral-100">src/config.ts</span> with your Google Apps Script Web App
          URL and optional bearer token. Rebuild the extension after changes (<code>npm run build</code>).
        </p>
        <p className="mt-2">
          Deploy the Web App using <span className="font-semibold text-neutral-100">gas/webApp.gs</span> and replace the
          <code> SHEET_ID </code> placeholder with your sheet ID. See README for the full walkthrough.
        </p>
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-2 flex justify-center">
          <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />
        </div>
      )}
    </div>
  );
}
