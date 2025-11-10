import React from "react";
import { ParsedOrder, PageType } from "../content/types";
import { OrderCard } from "./components/OrderCard";

interface OrdersViewProps {
  orders: ParsedOrder[];
  pageType?: PageType;
  errors: string[];
  isLoading: boolean;
  submitting: boolean;
  discordName: string;
  referenceLink: string;
  referenceError?: string;
  onDiscordNameChange: (value: string) => void;
  onReferenceLinkChange: (value: string) => void;
  onRefresh: () => void;
  onSubmit: () => void;
  onClear: () => void;
  canSubmit: boolean;
  gasUrlConfigured: boolean;
  hasWarnings: boolean;
}

export function OrdersView({
  orders,
  pageType,
  errors,
  isLoading,
  submitting,
  discordName,
  referenceLink,
  referenceError,
  onDiscordNameChange,
  onReferenceLinkChange,
  onRefresh,
  onSubmit,
  onClear,
  canSubmit,
  gasUrlConfigured,
  hasWarnings
}: OrdersViewProps) {
  return (
    <div className="space-y-4">
      <header>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-white">Etsy Orders → Supplier Export</h1>
            <p className="text-xs text-neutral-400">Only reads the orders you highlight on Etsy.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-xl bg-surface-300 px-3 py-2 text-xs font-semibold text-neutral-50 hover:bg-surface-300/70"
              disabled={isLoading}
            >
              {isLoading ? "Refreshing..." : "Refresh from page"}
            </button>
            <button
              type="button"
              onClick={onClear}
              className="rounded-xl border border-surface-300 px-3 py-2 text-xs text-neutral-300 hover:border-neutral-500"
              disabled={isLoading || submitting}
            >
              Clear data
            </button>
          </div>
        </div>
        {!gasUrlConfigured && (
          <p className="mt-2 rounded-xl border border-dashed border-amber-400 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            Update <span className="font-semibold text-neutral-100">src/config.ts</span> with your Google Apps Script URL
            before submitting.
          </p>
        )}
        {pageType === "unknown" && (
          <p className="mt-2 text-xs text-neutral-400">
            Open an Etsy orders page and select orders, then refresh.
          </p>
        )}
      </header>

      {errors.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-red-600/40 bg-red-600/10 px-3 py-2 text-xs text-red-200">
          {errors.map((error, index) => (
            <li key={`${error}-${index}`}>{error}</li>
          ))}
        </ul>
      )}

      {orders.length === 0 && !isLoading ? (
        <div className="rounded-2xl border border-dashed border-surface-300 p-6 text-center text-sm text-neutral-400">
          No selected orders detected. Check Etsy’s checkboxes and refresh.
        </div>
      ) : (
        <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
          {orders.map((order, index) => (
            <OrderCard key={`${order.orderId}-${index}`} order={order} />
          ))}
        </div>
      )}

      {hasWarnings && (
        <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Some details not readable. Please open each order detail page if you need the missing fields.
        </p>
      )}

      <div className="space-y-3">
        <label className="block text-sm text-neutral-200">
          Discord Name
          <input
            type="text"
            className="mt-1 w-full rounded-xl border border-surface-300 bg-surface-100 px-3 py-2 text-sm text-neutral-50 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
            placeholder="Seller#1234"
            value={discordName}
            onChange={(event) => onDiscordNameChange(event.target.value)}
          />
        </label>
        <label className="block text-sm text-neutral-200">
          Reference Link (optional)
          <input
            type="url"
            className="mt-1 w-full rounded-xl border border-surface-300 bg-surface-100 px-3 py-2 text-sm text-neutral-50 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
            placeholder="https://example.com/reference"
            value={referenceLink}
            onChange={(event) => onReferenceLinkChange(event.target.value)}
          />
          {referenceError && <p className="mt-1 text-xs text-red-300">{referenceError}</p>}
        </label>
      </div>

      <button
        type="button"
        className="w-full rounded-2xl bg-accent-500 px-4 py-3 text-sm font-semibold text-surface-100 disabled:cursor-not-allowed disabled:bg-neutral-600"
        disabled={!canSubmit || submitting}
        onClick={onSubmit}
      >
        {submitting ? "Submitting…" : "Submit to Admin"}
      </button>

      <p className="text-[11px] leading-relaxed text-neutral-500">
        Privacy: This extension only reads the selected orders visible on Etsy and sends them to the admin endpoint you configure. It never modifies Etsy on your behalf.
      </p>
    </div>
  );
}
