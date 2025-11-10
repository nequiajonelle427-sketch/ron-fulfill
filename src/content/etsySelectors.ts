import { PageType } from "./types";

const ORDER_CONTAINER_SELECTORS = [
  "[data-order-id]",
  "[data-orderid]",
  "[data-purchase-id]",
  "[data-purchaseid]",
  "[data-order-card]",
  "[data-order-card-id]",
  "[data-order-card-type]",
  "li[data-order-id]",
  "article[data-order-id]",
  "section[data-order-id]"
];

const ORDER_CONTAINER_SELECTOR = ORDER_CONTAINER_SELECTORS.join(",");

export function detectPageType(): PageType {
  if (document.querySelector("[data-test-id='orders-table'], [data-qa='orders-list']")) {
    return "orders-list";
  }
  if (document.querySelector("[data-test-id='order-details'], [data-qa='order-details'], section[data-purchase-id]")) {
    return "order-detail";
  }
  return "unknown";
}

export function getSelectedOrderElements(pageType: PageType): HTMLElement[] {
  const selected = new Map<string, HTMLElement>();

  const checkboxes = Array.from(
    document.querySelectorAll<HTMLInputElement>("input[type='checkbox']")
  );

  for (const checkbox of checkboxes) {
    if (!checkbox.checked) continue;
    if (!isOrderListDescendant(checkbox)) continue;

    const orderRoot = findOrderContainer(checkbox);
    if (orderRoot) {
      if (!shouldIncludeOrder(orderRoot, pageType)) {
        continue;
      }
      const key = deriveOrderElementKey(orderRoot, checkbox.value);
      selected.set(key, orderRoot);
    }
  }

  if (selected.size === 0) {
    const flagged = document.querySelectorAll<HTMLElement>(
      "[data-selected='true'], [aria-selected='true'], .panel-body-row.is-selected"
    );
    for (const el of flagged) {
      const orderRoot = findOrderContainer(el);
      if (!orderRoot) {
        continue;
      }
      if (!shouldIncludeOrder(orderRoot, pageType)) {
        continue;
      }
      const key = deriveOrderElementKey(orderRoot);
      selected.set(key, orderRoot);
    }
  }

  if (selected.size === 0 && pageType === "order-detail") {
    const detailOrder = document.querySelector<HTMLElement>(ORDER_CONTAINER_SELECTOR);
    if (detailOrder) {
      const key = deriveOrderElementKey(detailOrder);
      selected.set(key, detailOrder);
    }
  }

  return Array.from(selected.values());
}

function deriveOrderElementKey(el: HTMLElement, fallback?: string): string {
  const candidates = [
    el.getAttribute("data-order-id"),
    el.getAttribute("data-orderid"),
    el.getAttribute("data-purchase-id"),
    el.getAttribute("data-purchaseid"),
    el.getAttribute("data-id"),
    fallback
  ];

  return candidates.find(Boolean) ?? `${ORDER_CONTAINER_SELECTOR}-${Date.now()}-${Math.random()}`;
}

function findOrderContainer(start: Element | null): HTMLElement | null {
  if (!start) return null;
  if (start instanceof HTMLElement && hasOrderSignals(start)) {
    return start;
  }
  const direct =
    start.closest<HTMLElement>(ORDER_CONTAINER_SELECTOR) ??
    start.closest<HTMLElement>("[data-order-card], [data-qa='order-card'], [role='row']") ??
    start.closest<HTMLElement>("li, article, section");

  if (direct && hasOrderSignals(direct)) {
    return direct;
  }

  let current = start.parentElement as HTMLElement | null;
  while (current && current !== document.body) {
    if (current.matches(ORDER_CONTAINER_SELECTOR) || hasOrderSignals(current)) {
      return current;
    }
    current = current.parentElement as HTMLElement | null;
  }
  return null;
}

function hasOrderSignals(el: Element): boolean {
  if (!el) return false;
  if (
    el.hasAttribute("data-order-card") ||
    el.hasAttribute("data-order-card-id") ||
    el.hasAttribute("data-order-id") ||
    el.hasAttribute("data-purchase-id") ||
    el.classList.contains("panel-body-row")
  ) {
    return true;
  }
  return Boolean(
    el.querySelector(
      "[data-test-id='line-item'], [data-qa='line-item'], [data-test-id='buyer-name'], [data-test-id='shipping-address'], [data-qa='shipping-address'], a[href*='/listing/']"
    )
  );
}

function isOrderListDescendant(node: Element): boolean {
  return Boolean(
    node.closest(
      "[data-test-id='orders-table'], [data-qa='orders-list'], .panel-body-row, [data-order-card], [data-order-id], [data-purchase-id]"
    )
  );
}

function shouldIncludeOrder(orderEl: HTMLElement, pageType: PageType): boolean {
  if (pageType === "orders-list") {
    return isOrderListDescendant(orderEl);
  }
  return true;
}
