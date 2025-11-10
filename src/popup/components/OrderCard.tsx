import React, { useState } from "react";
import { ParsedOrder } from "../../content/types";
import { LineItemRow } from "./LineItemRow";

interface OrderCardProps {
  order: ParsedOrder;
}

export function OrderCard({ order }: OrderCardProps) {
  const [expanded, setExpanded] = useState(true);
  const addressLines = buildAddressLines(order);
  const hasWarnings = Boolean(order.warnings?.length);

  return (
    <article className="rounded-2xl border border-surface-300 bg-surface-200 p-4 shadow-inner">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-neutral-400">Order ID</p>
          <p className="text-base font-semibold text-neutral-50">{order.orderId}</p>
          {order.orderDate && (
            <p className="text-xs text-neutral-400">{order.orderDate}</p>
          )}
          {order.lineItemCount && order.lineItemCount > 1 && order.lineItemIndex && (
            <p className="text-xs text-neutral-400">
              Item {order.lineItemIndex} of {order.lineItemCount}
            </p>
          )}
        </div>
        <button
          type="button"
          className="rounded-lg border border-surface-300 px-3 py-1 text-xs text-neutral-200 hover:border-neutral-500"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "Hide" : "Show"} items
        </button>
      </div>

      <div className="mt-4 space-y-2 text-sm text-neutral-200">
        {order.buyerName && (
          <div>
            <p className="text-xs uppercase tracking-wide text-neutral-500">Customer</p>
            <p className="font-medium text-neutral-100">{order.buyerName}</p>
          </div>
        )}
        {addressLines.length ? (
          <div>
            <p className="text-xs uppercase tracking-wide text-neutral-500">Ship to</p>
            <p className="whitespace-pre-line text-neutral-100">{addressLines.join("\n")}</p>
          </div>
        ) : (
          <p className="text-xs text-amber-400">Shipping address not readable</p>
        )}
      </div>

      {expanded && (
        <div className="mt-4 space-y-2">
          {order.lineItems.map((item, index) => (
            <LineItemRow key={`${order.orderId}-${index}`} item={item} />
          ))}
        </div>
      )}

      {hasWarnings && (
        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-400">
          {order.warnings?.map((warning, index) => (
            <li key={`${warning}-${index}`}>{warning}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

function buildAddressLines(order: ParsedOrder): string[] {
  const lines: string[] = [];
  const { address } = order;
  if (!address) return lines;
  if (address.name) lines.push(address.name);
  if (address.line1) lines.push(address.line1);
  if (address.line2) lines.push(address.line2);

  const cityParts = [address.city, address.region, address.postalCode].filter(Boolean).join(", ");
  if (cityParts) {
    const normalizedCity = cityParts.toLowerCase();
    const alreadyPresent = lines.some((line) => line.toLowerCase() === normalizedCity);
    if (!alreadyPresent) {
      lines.push(cityParts);
    }
  }
  if (address.country) {
    lines.push(address.country);
  }
  if (!lines.length && address.raw) {
    lines.push(address.raw);
  }
  return lines;
}
