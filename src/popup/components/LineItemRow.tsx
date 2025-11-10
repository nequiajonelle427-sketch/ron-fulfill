import React from "react";
import { ParsedLineItem } from "../../content/types";

interface LineItemRowProps {
  item: ParsedLineItem;
}

export function LineItemRow({ item }: LineItemRowProps) {
  return (
    <div className="flex flex-col rounded-lg bg-surface-300/40 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-neutral-100">{item.title}</span>
        <span className="text-neutral-300">×{item.quantity}</span>
      </div>
      {item.variant && (
        <div className="whitespace-pre-line text-xs text-neutral-300">{item.variant}</div>
      )}
      {item.sku && <div className="text-xs text-neutral-500">SKU: {item.sku}</div>}
    </div>
  );
}
