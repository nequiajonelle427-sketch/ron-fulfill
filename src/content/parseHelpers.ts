import { CollectOrdersResponse, ParsedAddress, ParsedLineItem, ParsedOrder } from "./types";
import { detectPageType, getSelectedOrderElements } from "./etsySelectors";

const textCache = new WeakMap<Element, string>();

export function readSelectedOrders(): CollectOrdersResponse {
  const pageType = detectPageType();
  const roots = getSelectedOrderElements(pageType);
  const errors: string[] = [];
  const orders: ParsedOrder[] = [];

  for (const root of roots) {
    try {
      const parsed = parseOrder(root);
      orders.push(...splitOrderIntoLineItemCards(parsed));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to parse selected order.";
      errors.push(message);
    }
  }

  const responseMessage = !roots.length
    ? "No selected orders detected on this page."
    : undefined;

  return { orders, pageType, errors, message: responseMessage };
}

export function parseOrder(root: HTMLElement): ParsedOrder {
  const warnings: string[] = [];
  const orderId = extractOrderId(root);
  if (!orderId) {
    warnings.push("Order ID not readable");
  }

  const address = parseAddress(root);
  if (!address.raw) {
    warnings.push("Shipping address not readable");
  }

  const buyerName = extractBuyerName(root) ?? address.name ?? undefined;
  if (!buyerName) {
    warnings.push("Buyer name not readable");
  }

  const orderDate = extractOrderDate(root);
  const lineItems = parseLineItems(root);
  if (!lineItems.length) {
    warnings.push("Line items not readable");
  }

  return {
    orderId: orderId ?? `unknown-${Date.now()}`,
    buyerName,
    orderDate,
    address,
    lineItems,
    warnings: warnings.length ? warnings : undefined
  };
}

function splitOrderIntoLineItemCards(order: ParsedOrder): ParsedOrder[] {
  if (order.lineItems.length <= 1) {
    return [{ ...order, lineItemIndex: undefined, lineItemCount: undefined }];
  }

  const sanitizedWarnings = order.warnings?.filter(
    (warning) => warning.toLowerCase() !== "line items not readable"
  );

  return order.lineItems.map((item, index) => ({
    ...order,
    lineItems: [item],
    lineItemIndex: index + 1,
    lineItemCount: order.lineItems.length,
    warnings: sanitizedWarnings?.length ? sanitizedWarnings : undefined
  }));
}

function extractOrderId(root: HTMLElement): string | null {
  const dataId =
    root.getAttribute("data-order-id") ??
    root.getAttribute("data-orderid") ??
    root.getAttribute("data-purchase-id") ??
    root.getAttribute("data-purchaseid");
  if (dataId) {
    return dataId.trim();
  }

  const detailLink =
    root.querySelector<HTMLAnchorElement>(
      "a[href*='order_id='], a[href*='/order/'], a[href*='/your/orders/'], a[href*='/receipt/']"
    ) ??
    root.closest<HTMLAnchorElement>("a[href*='order_id='], a[href*='/order/']");

  const hrefSource =
    detailLink?.getAttribute("href") ??
    detailLink?.getAttribute("data-href") ??
    root.getAttribute("data-href") ??
    root.querySelector("[data-href*='order_id']")?.getAttribute("data-href");
  if (hrefSource) {
    const parsedFromUrl = parseOrderIdFromUrl(hrefSource);
    if (parsedFromUrl) {
      return parsedFromUrl;
    }
  }

  const text = getText(root);
  const match = text.match(/Order\s+#?(\d+[\-\d]*)/i);
  if (match) {
    return match[1];
  }

  const hashMatch = text.match(/#(\d{5,})\b/);
  if (hashMatch) {
    return hashMatch[1];
  }

  return null;
}

function extractBuyerName(root: HTMLElement): string | null {
  const direct = root.querySelector<HTMLElement>(
    "[data-test-id='buyer-name'], [data-qa='buyer-name'], .buyer-name, [aria-label*='Buyer']"
  );
  if (direct) {
    return getText(direct);
  }

  return findValueByLabel(root, /(buyer|customer)/i);
}

function extractOrderDate(root: HTMLElement): string | undefined {
  const timeEl = root.querySelector<HTMLTimeElement>("time[data-test-id='order-date'], time[data-qa='order-date']");
  if (timeEl?.dateTime) {
    return timeEl.dateTime;
  }
  if (timeEl) {
    return getText(timeEl);
  }

  return findValueByLabel(root, /(order\s*date|ordered\s*on)/i) ?? undefined;
}

export function parseAddress(root: HTMLElement): ParsedAddress {
  const block = findAddressContainer(root);
  if (!block) {
    return { raw: "" };
  }

  const relevantText = extractAddressText(block);
  const normalized = normalizeLines(stripAddressNoise(relevantText));
  const lines = sanitizeAddressLines(normalized.split("\n").filter(Boolean));
  const address: ParsedAddress = { raw: lines.join("\n") };

  if (!lines.length) {
    return address;
  }

  if (lines[0]) {
    address.name = lines[0];
  }
  if (lines[1] && lines[1] !== lines[0]) {
    address.line1 = lines[1];
  }
  if (lines[2] && lines[2] !== lines[1] && !/[,:]/.test(lines[1] ?? "")) {
    address.line2 = lines[2];
  }

  const cityLine = lines.find((line) => /,/.test(line) && /\d/.test(line));
  if (cityLine) {
    const match = cityLine.match(/^(.*?),\s*([A-Za-z .]+)\s+([A-Za-z0-9\- ]+)$/);
    if (match) {
      address.city = match[1];
      address.region = match[2];
      address.postalCode = match[3];
    }
  }

  const countryCandidate = lines[lines.length - 1];
  if (countryCandidate && countryCandidate !== cityLine) {
    address.country = countryCandidate;
  }

  return address;
}

function findAddressContainer(root: HTMLElement): HTMLElement | null {
  const selectors =
    "[data-test-id='shipping-address'], [data-qa='shipping-address'], address, .shipping-address, [data-qa='ship-to']";
  const direct = root.querySelector<HTMLElement>(selectors);
  if (direct) {
    return refineAddressElement(direct);
  }

  const candidates = root.querySelectorAll<HTMLElement>("section, div, span, button, li, article");
  for (const candidate of Array.from(candidates)) {
    const text = candidate.textContent ?? "";
    if (/ship\s+to/i.test(text) || /shipping\s+address/i.test(text)) {
      return refineAddressElement(candidate);
    }
  }
  return null;
}

function refineAddressElement(element: HTMLElement): HTMLElement {
  const nested = element.querySelector<HTMLElement>(
    "address, [data-qa='ship-to'] address, [data-qa='ship-to'] span, [data-qa='shipping-address-text'], [data-qa='ship-to-recipient']"
  );
  if (nested) {
    return nested;
  }
  return element;
}

export function parseLineItems(root: HTMLElement): ParsedLineItem[] {
  const flagItems = parseFlagListingRows(root);
  if (flagItems.length) {
    return dedupeLineItems(flagItems);
  }

  const selectors = [
    "[data-test-id='line-item']",
    "[data-qa='line-item']",
    "li[data-line-item]",
    "tr[data-line-item]",
    ".order-line-item",
    ".flag.mt-xs-2"
  ];

  let nodes: Element[] = [];
  for (const selector of selectors) {
    nodes = Array.from(root.querySelectorAll(selector));
    if (nodes.length) {
      break;
    }
  }

  if (!nodes.length) {
    nodes = findFallbackLineItemNodes(root);
  }

  if (!nodes.length) {
    const panelItems = buildLineItemsFromPanelRows(root);
    if (panelItems.length) {
      return pruneCompositeItems(panelItems);
    }
  }

  if (!nodes.length) {
    const inferred = buildLineItemsFromFallback(root);
    if (inferred.length) {
      return pruneCompositeItems(inferred);
    }
    return [];
  }

  const mapped = nodes
    .map((node) => {
      const title =
        getFirstText(node, [
          "[data-test-id='item-title']",
          "[data-qa='item-title']",
          ".item-title",
          "strong",
          "h3",
          "h4",
          "a[href*='/listing/']"
        ]) ?? getListingTitle(node) ?? getText(node).split("\n")[0];

      const variant =
        getVariantText(node) ?? extractVariantFromFreeText(node.textContent ?? "");

      const qtyText =
        getFirstText(node, [
          "[data-test-id='quantity']",
          "[data-qa='quantity']",
          ".quantity",
          "span",
          ".wt-text-caption"
        ]) ?? node.textContent;
      const quantity = extractQuantityFromText(qtyText ?? "");

      const sku =
        node.getAttribute("data-sku") ??
        getFirstText(node, ["[data-test-id='sku']", "[data-qa='sku']", ".sku"]);

      return {
        title: title?.trim() || "Item",
        variant: variant?.trim() || undefined,
        quantity,
        sku: sku?.trim() || undefined
      } satisfies ParsedLineItem;
    })
    .filter(Boolean);

  return dedupeLineItems(pruneCompositeItems(mapped));
}

function parseFlagListingRows(root: HTMLElement): ParsedLineItem[] {
  const selectors = [
    ".flag.mt-xs-2",
    ".flag.flag--listing",
    ".flag.flag--transaction",
    ".flag.flag--order",
    ".flag-body .flag.mt-xs-2"
  ];
  const flags = Array.from(root.querySelectorAll<HTMLElement>(selectors.join(",")));
  if (!flags.length) {
    return [];
  }

  const items: ParsedLineItem[] = [];
  for (const flag of flags) {
    const body = flag.querySelector<HTMLElement>(".flag-body") ?? flag;
    const variantBlocks = Array.from(
      body.querySelectorAll<HTMLElement>(".listing-variant, .transaction-item, .order-item-row")
    );
    if (variantBlocks.length) {
      for (const block of variantBlocks) {
        const item = buildLineItemFromFlagBlock(block);
        if (item) {
          items.push(item);
        }
      }
      continue;
    }

    const item = buildLineItemFromFlagBlock(body);
    if (item) {
      items.push(item);
    }
  }

  return items;
}

function buildLineItemFromFlagBlock(block: HTMLElement): ParsedLineItem | null {
  const titleCandidate =
    getFirstText(block, [
        ".wt-text-title-small",
        ".wt-text-title-medium",
        ".listing-title",
        ".transaction-title",
        ".wt-text-link"
      ]) ?? getFallbackTitle(block);

  const title = titleCandidate?.trim();
  if (!title || isTitleNoise(title)) {
    return null;
  }

  const variant = buildVariantFromFlagBody(block);
  const quantity = extractQuantityFromText(block.textContent ?? "");

  return {
    title,
    variant: variant ?? undefined,
    quantity,
    sku: undefined
  };
}

function buildVariantFromFlagBody(body: HTMLElement): string | null {
  const segments = new Set<string>();
  const listItems = body.querySelectorAll<HTMLElement>(".list-unstyled li, .wt-text-caption");
  for (const entry of Array.from(listItems)) {
    addVariantSegmentsFromText(entry.textContent ?? "", segments);
  }
  if (segments.size) {
    return Array.from(segments).join(" | ");
  }
  return getVariantText(body);
}

function findFallbackLineItemNodes(root: HTMLElement): Element[] {
  const containers = new Set<Element>();
  const listingLinks = root.querySelectorAll<HTMLAnchorElement>("a[href*='/listing/']");
  for (const link of Array.from(listingLinks)) {
    const container =
      link.closest("[data-order-line-item], li, article, .wt-grid__item, .transaction-item") ??
      link.parentElement;
    if (container && container !== root && root.contains(container)) {
      containers.add(container);
    }
  }

  if (!containers.size) {
    const candidates = root.querySelectorAll<HTMLElement>("li, article, div");
    for (const candidate of Array.from(candidates)) {
      if (candidate === root) continue;
      const text = candidate.textContent ?? "";
      if (/Quantity\s*\d+/i.test(text) && /\bColor\b|\bSize\b|\bStyle\b/.test(text)) {
        containers.add(candidate);
      }
    }
  }

  return Array.from(containers);
}

const ITEM_CONTAINER_SELECTORS = [
  "[data-order-line-item]",
  "[data-qa='order-line-item']",
  "[data-test-id='line-item']",
  "[data-qa='listing-row']",
  ".listing-row",
  ".order-item",
  ".transaction-item",
  ".flag",
  ".flag.mt-xs-2",
  ".flag-body",
  ".wt-grid__item",
  ".wt-grid__item-sm-12",
  ".wt-grid__item-xs-12",
  ".wt-grid",
  ".wt-flex"
];

function buildLineItemsFromPanelRows(root: HTMLElement): ParsedLineItem[] {
  const structuredNodes = findStructuredVariantNodes(root);
  const structuredItems = structuredNodes
    .map((node) => extractLineItemFromElement(node))
    .filter((item): item is ParsedLineItem => Boolean(item));
  if (structuredItems.length) {
    return dedupeLineItems(pruneCompositeItems(structuredItems));
  }

  const quantityContainers = findQuantityContainers(root);
  const itemsFromQuantities = quantityContainers
    .map((container) => extractLineItemFromElement(container))
    .filter((item): item is ParsedLineItem => Boolean(item));
  if (itemsFromQuantities.length) {
    return dedupeLineItems(pruneCompositeItems(itemsFromQuantities));
  }

  const selectors = [
    "[data-order-line-item]",
    "[data-qa='order-line-item']",
    "[data-test-id='line-item']",
    "[data-qa='listing-row']",
    ".listing-row",
    ".order-item",
    ".flag.mt-xs-2",
    ".flag-body",
    ".wt-grid__item"
  ];

  const rows = Array.from(root.querySelectorAll<HTMLElement>(selectors.join(",")));
  let listingRows = rows.filter((row) => row !== root && isListingRow(row));

  if (!listingRows.length && isListingRow(root)) {
    listingRows.push(root);
  }

  const uniqueRows = Array.from(new Set(listingRows));
  const filteredRows = uniqueRows.filter(
    (row, _, all) => !all.some((other) => other !== row && other.contains(row))
  );

  const items: ParsedLineItem[] = [];
  const hasAtomicRow = filteredRows.some((row) => countQuantitySignals(row.textContent ?? "") <= 1);
  for (const row of filteredRows) {
    const quantityCount = countQuantitySignals(row.textContent ?? "");
    if (hasAtomicRow && quantityCount > 1) {
      continue;
    }
    items.push(...buildLineItemsFromFallback(row));
  }

  let normalizedItems = items;
  if (items.length > 1) {
    normalizedItems = items.filter((item, index, list) => {
      const titleSignalCount =
        countQuantitySignals(item.title) + countQuantitySignals(item.variant ?? "");
      if (titleSignalCount > 1) {
        return false;
      }

      const titleA = normalizeForComparison(item.title);
      const variantA = normalizeForComparison(item.variant);

      return !list.some((other, otherIndex) => {
        if (otherIndex === index) return false;
        const titleB = normalizeForComparison(other.title);
        if (!titleB) return false;
        const variantB = normalizeForComparison(other.variant);
        const containsTitle = titleA.length > titleB.length && titleA.includes(titleB);
        const containsVariant = variantB ? variantA.includes(variantB) : false;
        return containsTitle && (!variantB || containsVariant);
      });
    });
    if (!normalizedItems.length) {
      normalizedItems = items;
    }
  }

  if (!normalizedItems.length) {
    normalizedItems = buildLineItemsFromFallback(root);
  }

  return dedupeLineItems(pruneCompositeItems(normalizedItems));
}

function findStructuredVariantNodes(root: HTMLElement): HTMLElement[] {
  const selectors = [
    ".listing-variant",
    ".listing-variant-row",
    ".flag-row",
    ".flag--listing .flag-body",
    ".flag.mt-xs-2",
    ".transaction-item",
    ".order-item-row",
    ".wt-grid__item",
    ".wt-grid__item-xs-12"
  ];
  const nodes = root.querySelectorAll<HTMLElement>(selectors.join(","));
  const results: HTMLElement[] = [];
  for (const node of Array.from(nodes)) {
    if (!containsQuantitySignal(node.textContent)) {
      continue;
    }
    if (!getFallbackTitle(node)) {
      continue;
    }
    results.push(node);
  }
  return results;
}

function isListingRow(row: HTMLElement): boolean {
  const rawText = row.textContent ?? "";
  if (/select this order/i.test(rawText)) {
    return false;
  }

  if (hasOrderLevelSignals(row)) {
    return false;
  }

  if (
    row.querySelector(
      "[data-test-id='item-title'], [data-qa='item-title'], [data-qa='listing-title'], [data-test-id='listing-title'], .wt-text-title-small, .wt-text-title-medium, .wt-text-truncate--multi-line, a[href*='/listing/'], img[data-qa='listing-image'], figure img"
    )
  ) {
    return true;
  }

  const variantText = getVariantText(row);
  if (variantText) {
    return true;
  }

  if (containsQuantitySignal(rawText)) {
    return true;
  }

  const listText = row.querySelector(".list-unstyled.text-body-smaller")?.textContent ?? "";
  if (/\b(Size|Color|Colour|Style|Option|Variant)\b/i.test(listText)) {
    return true;
  }

  return false;
}

function buildLineItemsFromFallback(root: HTMLElement): ParsedLineItem[] {
  const linkItems = buildItemsFromListingLinks(root);
  if (linkItems.length) {
    return dedupeLineItems(linkItems);
  }

  const quantityContainers = findQuantityContainers(root);
  const quantityItems = quantityContainers
    .map((container) => extractLineItemFromElement(container))
    .filter((item): item is ParsedLineItem => Boolean(item));

  if (quantityItems.length) {
    return dedupeLineItems(quantityItems);
  }

  const fallbackTitle = getFallbackTitle(root);
  if (fallbackTitle) {
    return [
      {
        title: fallbackTitle,
        variant: getVariantText(root) ?? extractVariantFromFreeText(root.textContent ?? "") ?? undefined,
        quantity: extractQuantityFromText(root.textContent ?? ""),
        sku: undefined
      }
    ];
  }

  return [];
}

function buildItemsFromListingLinks(root: HTMLElement): ParsedLineItem[] {
  const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href*='/listing/']"));
  const seen = new Set<string>();
  const items: ParsedLineItem[] = [];

  for (const link of links) {
    const key = link.getAttribute("href") ?? link.textContent ?? `${items.length}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const container =
      findItemContainer(link, root) ??
      link.closest(
        "[data-order-line-item], [data-qa='order-line-item'], [data-test-id='line-item'], [data-qa='listing-row'], .flag.mt-xs-2, .wt-grid__item, .wt-grid__item-sm-12, .wt-grid__item-xs-12, li, article, .transaction-item"
      ) ??
      link.parentElement ??
      root;

    const context = container?.textContent ?? "";
    const title = sanitizeTitleCandidate(link.textContent) ?? getFallbackTitle(container ?? root) ?? "Item";

    items.push({
      title,
      variant: getVariantText(container ?? root) ?? extractVariantFromFreeText(context) ?? undefined,
      quantity: extractQuantityFromText(context),
      sku: undefined
    });
  }

  return items;
}

function findQuantityContainers(root: HTMLElement): HTMLElement[] {
  const atomic = findAtomicListingContainers(root);
  if (atomic.length) {
    return atomic;
  }

  const containers = new Set<HTMLElement>();
  const nodes = root.querySelectorAll<HTMLElement>("span, div, li, dd, p");
  for (const node of Array.from(nodes)) {
    const text = node.textContent ?? "";
    if (!containsQuantitySignal(text)) {
      continue;
    }
    const container = findItemContainer(node, root);
    if (container) {
      containers.add(container);
    }
  }
  return Array.from(containers);
}

function findAtomicListingContainers(root: HTMLElement): HTMLElement[] {
  const results = new Set<HTMLElement>();
  const nodes = root.querySelectorAll<HTMLElement>("span, div, li, dd, p");
  for (const node of Array.from(nodes)) {
    if (!containsQuantitySignal(node.textContent)) {
      continue;
    }
    const container = findNearestSingleQuantityListing(node, root);
    if (container && getFallbackTitle(container)) {
      results.add(container);
    }
  }
  return Array.from(results);
}

function findNearestSingleQuantityListing(node: Element, root: HTMLElement): HTMLElement | null {
  let current = node instanceof HTMLElement ? node : node.parentElement;
  while (current && current !== root) {
    if (isListingRow(current)) {
      const quantityCount = countQuantitySignals(current.textContent ?? "");
      if (quantityCount <= 1) {
        return current;
      }
    }
    current = current.parentElement as HTMLElement | null;
  }
  return null;
}

function findItemContainer(start: Element, root: HTMLElement): HTMLElement | null {
  for (const selector of ITEM_CONTAINER_SELECTORS) {
    const candidate = start.closest<HTMLElement>(selector);
    if (candidate && candidate !== root && isListingRow(candidate)) {
      return candidate;
    }
  }

  let current = start.parentElement as HTMLElement | null;
  while (current && current !== root) {
    if (isListingRow(current)) {
      return current;
    }
    current = current.parentElement as HTMLElement | null;
  }
  return null;
}

function extractLineItemFromElement(node: HTMLElement): ParsedLineItem | null {
  const title = getFallbackTitle(node);
  if (!title) {
    return null;
  }

  return {
    title,
    variant: getVariantText(node) ?? extractVariantFromFreeText(node.textContent ?? "") ?? undefined,
    quantity: extractQuantityFromText(node.textContent ?? ""),
    sku: node.getAttribute("data-sku") ?? undefined
  };
}

function containsQuantitySignal(value: string | null | undefined): boolean {
  if (!value) {
    return false;
  }
  return /(?:Quantity|Qty)\s*[:\-]?\s*(\d+)/i.test(value) || /×\s*(\d+)/.test(value);
}

function countQuantitySignals(value: string | null | undefined): number {
  if (!value) {
    return 0;
  }
  const quantityMatches = value.match(/(?:Quantity|Qty)\s*[:\-]?\s*(\d+)/gi) ?? [];
  const multiplyMatches = value.match(/×\s*(\d+)/g) ?? [];
  return quantityMatches.length + multiplyMatches.length;
}

const ORDER_LEVEL_SELECTORS =
  "[data-test-id='shipping-address'], [data-qa='shipping-address'], [data-qa='ship-to'], [data-test-id='buyer-name'], [data-qa='buyer-name'], [data-test-id='order-summary'], [data-qa='order-summary'], [data-test-id='order-actions'], [data-qa='order-actions']";

const ORDER_LEVEL_NOISE_PATTERNS = [
  /select this order/i,
  /ship to/i,
  /order history/i,
  /message history/i,
  /view user profile/i
];

function hasOrderLevelSignals(element: Element): boolean {
  if (
    element.matches(ORDER_LEVEL_SELECTORS) ||
    element.querySelector(ORDER_LEVEL_SELECTORS)
  ) {
    return true;
  }
  const text = element.textContent ?? "";
  return ORDER_LEVEL_NOISE_PATTERNS.some((pattern) => pattern.test(text));
}

function getFallbackTitle(root: HTMLElement): string | null {
  const selectors = [
    "[data-test-id='item-title']",
    "[data-qa='item-title']",
    "[data-qa='listing-title']",
    "[data-test-id='listing-title']",
    "[data-qa='transaction-title']",
    ".item-title",
    ".transaction-title",
    ".listing-title",
    ".wt-text-title-small",
    ".wt-text-title-medium",
    ".wt-text-truncate--multi-line",
    ".wt-text-link",
    ".wt-text-body-01",
    "h3",
    "h4",
    "strong",
    "a[href*='/listing/']"
  ];

  for (const selector of selectors) {
    const candidate = root.querySelector<HTMLElement>(selector);
    if (!candidate) continue;
    const text = sanitizeTitleCandidate(candidate.textContent);
    if (text) {
      return text;
    }
  }

  const firstLine = root
    .textContent?.split(/\n+/)
    .map((line) => sanitizeTitleCandidate(line))
    .find((line): line is string => Boolean(line));
  return firstLine ?? null;
}

function sanitizeTitleCandidate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || isTitleNoise(normalized)) {
    return null;
  }
  if (normalized.length > 180) {
    return normalized.slice(0, 180).trim();
  }
  return normalized;
}

const TITLE_IGNORE_PATTERNS = [
  /view user profile/i,
  /ship to/i,
  /copy address/i,
  /print/i,
  /add a package/i,
  /mark as a gift/i,
  /track package/i,
  /select this order/i,
  /order history/i,
  /message history/i,
  /^#\d{5,}\b/i,
  /order\s+id/i
];

function isTitleNoise(value: string): boolean {
  return TITLE_IGNORE_PATTERNS.some((pattern) => pattern.test(value));
}

function getVariantText(node: Element): string | null {
  const direct = getFirstText(node, [
    "[data-test-id='item-variation']",
    "[data-qa='item-variation']",
    ".item-variation",
    ".variation",
    "dd",
    ".wt-text-caption",
    ".text-gray"
  ]);
  if (direct) {
    return direct.trim();
  }

  const segments = new Set<string>();

  const listItems = node.querySelectorAll<HTMLElement>(".list-unstyled li, .list-unstyled.text-body-smaller li");
  for (const item of Array.from(listItems)) {
    addVariantSegmentsFromText(item.textContent ?? "", segments);
  }

  const flexRows = node.querySelectorAll<HTMLElement>(".flex.items-center.justify-between, .flex.items-center.justify-between.gap-2");
  for (const row of Array.from(flexRows)) {
    addVariantSegmentsFromText(row.textContent ?? "", segments);
  }

  if (segments.size) {
    return Array.from(segments).join(" | ");
  }
  return null;
}

function extractQuantityFromText(value: string): number {
  const match = value.match(/(?:Quantity|Qty)\s*[:\-]?\s*(\d+)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const multiplyMatch = value.match(/×\s*(\d+)/);
  if (multiplyMatch) {
    const parsed = Number(multiplyMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 1;
}

function extractVariantFromFreeText(value: string): string | undefined {
  const normalized = value.replace(/\s+/g, " ");
  const variantMatch = normalized.match(/(?:Color|Colour|Size|Style|Option|Variant)\s*[:\-]?\s*([^|]+)/i);
  if (variantMatch) {
    return variantMatch[0].trim();
  }
  return undefined;
}

function getListingTitle(node: Element): string | null {
  const anchor = node.querySelector<HTMLAnchorElement>("a[href*='/listing/']");
  if (anchor?.textContent) {
    return anchor.textContent.trim();
  }
  return null;
}

function parseOrderIdFromUrl(href: string): string | null {
  try {
    const url = new URL(href, location.origin);
    const byParam = url.searchParams.get("order_id") ?? url.searchParams.get("purchase_id");
    if (byParam) {
      return byParam;
    }
    const segments = url.pathname.split("/").filter(Boolean);
    const numeric = segments.find((segment) => /^\d{5,}$/.test(segment));
    return numeric ?? null;
  } catch {
    const match = href.match(/order[_-]?id=([0-9]+)/i);
    if (match) {
      return match[1];
    }
  }
  return null;
}

function findValueByLabel(root: HTMLElement, pattern: RegExp): string | null {
  const labelNodes = root.querySelectorAll<HTMLElement>("span, div, dt, label, th");
  for (const label of Array.from(labelNodes)) {
    const text = getText(label).toLowerCase();
    if (pattern.test(text)) {
      const value = label.nextElementSibling as HTMLElement | null;
      if (value) {
        const normalized = getText(value);
        if (normalized) {
          return normalized;
        }
      }
    }
  }

  const flags = pattern.flags.includes("i") ? pattern.flags : pattern.flags + "i";
  const inlinePattern = new RegExp(`${pattern.source}[:\s]+([^\n]+)`, flags);
  const match = getText(root).match(inlinePattern);
  return match ? match[1].trim() : null;
}

function getFirstText(root: Element, selectors: string[]): string | null {
  for (const selector of selectors) {
    const el = root.querySelector<HTMLElement>(selector);
    if (el) {
      const text = getText(el);
      if (text) {
        return text;
      }
    }
  }
  return null;
}

function getText(el: Element): string {
  if (textCache.has(el)) {
    return textCache.get(el) as string;
  }
  const text = el.textContent ? el.textContent.trim().replace(/\s+/g, " ") : "";
  textCache.set(el, text);
  return text;
}

function normalizeLines(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const ADDRESS_IGNORE_PATTERNS = [
  /view user profile/gi,
  /order history/gi,
  /message history/gi,
  /fully refunded/gi,
  /flashdeals/gi,
  /no tracking/gi,
  /ordered\s+[a-z0-9/,\s]+/gi,
  /print/gi,
  /add a package/gi,
  /mark as a gift/gi,
  /cancel order/gi,
  /item,\s*/gi,
  /qty:?/gi,
  /quantity\s+\d+/gi,
  /copy address/gi,
  /usps verified/gi
];

const ADDRESS_STOP_TOKENS = ["print", "add a package", "mark as a gift", "cancel order"];

function sanitizeAddressLines(lines: string[]): string[] {
  const cleaned = lines
    .map((line) => line.replace(/^ship to\s*/i, "").replace(/\s+/g, " ").trim())
    .filter((line) => {
      if (!line) return false;
      for (const pattern of ADDRESS_IGNORE_PATTERNS) {
        pattern.lastIndex = 0;
        if (pattern.test(line)) {
          return false;
        }
      }
      return true;
    })
    .flatMap((line) => splitCompoundLine(line));

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const line of cleaned) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(line);
    if (unique.length >= 6) {
      break;
    }
  }
  return unique;
}

function extractAddressText(element: HTMLElement): string {
  const source =
    "innerText" in element
      ? (element as HTMLElement).innerText
      : element.textContent ?? "";
  let value = source.replace(/\u00A0/g, " ").trim();
  const lower = value.toLowerCase();
  const shipIndex = lower.indexOf("ship to");
  let relevant = shipIndex >= 0 ? value.slice(shipIndex) : value;

  for (const token of ADDRESS_STOP_TOKENS) {
    const tokenIndex = relevant.toLowerCase().indexOf(token);
    if (tokenIndex >= 0) {
      relevant = relevant.slice(0, tokenIndex);
    }
  }

  relevant = relevant.replace(/\s{2,}/g, "\n");
  return relevant;
}

function stripAddressNoise(value: string): string {
  let cleaned = value;
  for (const pattern of ADDRESS_IGNORE_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }
  return cleaned;
}

function splitCompoundLine(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) {
    return [];
  }
  const digitIndex = trimmed.search(/\d/);
  if (!trimmed.includes(",") && digitIndex > 0 && digitIndex < trimmed.length - 1) {
    const before = trimmed.slice(0, digitIndex).trim();
    const after = trimmed.slice(digitIndex).trim();
    if (before && after) {
      return [before, after];
    }
  }
  const match = trimmed.match(/^(.*?)([A-Za-z .]+,\s*[A-Za-z]{2}(?:\s*\d{4,6})?(?:\s+[A-Za-z]+)?)$/);
  if (match && match[1] && match[2] && match[1].trim() !== match[2].trim()) {
    return [match[1].trim(), match[2].trim()];
  }
  return [trimmed];
}

const VARIANT_IGNORE_PATTERNS = [
  /delivered/i,
  /track package/i,
  /ship to/i,
  /view user profile/i,
  /copy address/i,
  /print/i,
  /add a package/i,
  /mark as a gift/i
];

function isVariantLine(text: string): boolean {
  if (!text) return false;
  for (const pattern of VARIANT_IGNORE_PATTERNS) {
    if (pattern.test(text)) {
      return false;
    }
  }

  if (/^×\d+/i.test(text)) {
    return false;
  }

  if (/@/.test(text)) {
    return false;
  }

  return /:/.test(text) || /\b(Size|Color|Colour|Style|Option|Variant|Quantity|Qty)\b/i.test(text);
}

function addVariantSegmentsFromText(rawText: string, segments: Set<string>) {
  if (!rawText) return;
  const normalized = rawText.replace(/\s+/g, " ").trim();
  if (!normalized) return;

  const simpleSegments = splitVariantSegments(normalized);
  for (const segment of simpleSegments) {
    if (!containsVariantKeyword(segment) && isBasicVariantSegment(segment)) {
      segments.add(segment);
    }
  }

  const regex =
    /(Size|Color|Colour|Style|Option|Variant|Material|Quantity|Qty)\s*(?:[:\-]\s*|\s+)([^|•\n\r]+?)(?=(?:\bSize\b|\bColor\b|\bColour\b|\bStyle\b|\bOption\b|\bVariant\b|\bMaterial\b|\bQuantity\b|\bQty\b|$))/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized))) {
    const label = capitalize(match[1]);
    const value = match[2].replace(/×/g, "").trim();
    if (!value || VARIANT_IGNORE_PATTERNS.some((pattern) => pattern.test(value))) {
      continue;
    }
    segments.add(`${label}: ${value}`);
  }
}

function splitVariantSegments(value: string): string[] {
  return value
    .split(/[\n•|]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function formatVariantSegment(value: string): string | null {
  if (!isVariantLine(value)) {
    return null;
  }
  let formatted = value;
  formatted = formatted.replace(/(Size|Color|Colour|Quantity|Qty)(?=[A-Z0-9])/g, "$1 ");
  formatted = formatted.replace(/×\s*(\d+)/gi, "Quantity: $1");

  if (!/:/.test(formatted)) {
    const match = formatted.match(/\b(Size|Color|Colour|Style|Option|Variant|Material|Quantity|Qty)\b/i);
    if (match) {
      const label = capitalize(match[1]);
      const remainder = formatted.slice(match.index! + match[0].length).trim();
      formatted = remainder ? `${label}: ${remainder}` : label;
    }
  }

  formatted = formatted.replace(/\s+/g, " ").trim();
  if (!formatted) {
    return null;
  }
  return formatted;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function dedupeLineItems(items: ParsedLineItem[]): ParsedLineItem[] {
  const seen = new Set<string>();
  const result: ParsedLineItem[] = [];
  for (const item of items) {
    const key = JSON.stringify([item.title, item.variant, item.quantity, item.sku]);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }
  return result;
}

function containsVariantKeyword(value: string): boolean {
  return /\b(Size|Color|Colour|Style|Option|Variant|Material|Quantity|Qty)\b/i.test(value);
}

function isBasicVariantSegment(value: string): boolean {
  if (!value) return false;
  if (VARIANT_IGNORE_PATTERNS.some((pattern) => pattern.test(value))) {
    return false;
  }
  if (/^\d+$/.test(value)) return false;
  if (/@/.test(value)) return false;
  if (value.length <= 2) return false;
  if (value.split(" ").length <= 2 && !/[\/]/.test(value) && !/\d/.test(value)) {
    return false;
  }
  return /[\/]/.test(value) || /\d/.test(value) || containsVariantKeyword(value);
}

function normalizeForComparison(value: string | null | undefined): string {
  return value ? value.replace(/\s+/g, " ").trim().toLowerCase() : "";
}

function pruneCompositeItems(items: ParsedLineItem[]): ParsedLineItem[] {
  if (items.length <= 1) {
    return items;
  }

  const filtered = items.filter((item, index, list) => {
    const titleA = normalizeForComparison(item.title);
    const variantA = normalizeForComparison(item.variant);

    return !list.some((other, otherIndex) => {
      if (otherIndex === index) return false;
      const titleB = normalizeForComparison(other.title);
      const variantB = normalizeForComparison(other.variant);

      const variantContains =
        variantA && variantB && variantA.length > variantB.length && variantA.includes(variantB);
      if (variantContains) {
        return true;
      }

      if (!variantA && titleA && titleB && titleA.length > titleB.length && titleA.includes(titleB)) {
        return true;
      }

      return false;
    });
  });

  return filtered.length ? filtered : items;
}

export const __TESTING__ = {
  splitOrderIntoLineItemCards
};
