export type PageType = "orders-list" | "order-detail" | "unknown";

export interface ParsedLineItem {
  title: string;
  variant?: string;
  quantity: number;
  sku?: string;
}

export interface ParsedAddress {
  raw: string;
  name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
}

export interface ParsedOrder {
  orderId: string;
  orderDate?: string;
  buyerName?: string;
  address: ParsedAddress;
  lineItems: ParsedLineItem[];
  warnings?: string[];
  lineItemIndex?: number;
  lineItemCount?: number;
}

export interface CollectOrdersResponse {
  orders: ParsedOrder[];
  pageType: PageType;
  errors: string[];
  message?: string;
}

export interface SubmitPayload {
  gasUrl: string;
  bearerToken?: string;
  discordName: string;
  referenceLink?: string;
  orders: ParsedOrder[];
  source: "etsy-extension@v1";
  timestamp: string;
}
