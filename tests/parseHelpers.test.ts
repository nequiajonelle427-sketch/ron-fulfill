import { describe, expect, it } from "vitest";
import { __TESTING__, parseAddress, parseLineItems, parseOrder } from "../src/content/parseHelpers";

function mount(html: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = html.trim();
  return container;
}

describe("parseAddress", () => {
  it("returns structured address components when available", () => {
    const root = mount(`
      <article>
        <div data-test-id="shipping-address">
          Alex Doe<br />
          123 Main St<br />
          Springfield, IL 62701<br />
          USA
        </div>
      </article>
    `);

    const address = parseAddress(root.querySelector("article") as HTMLElement);
    expect(address.name).toBe("Alex Doe");
    expect(address.line1).toBe("123 Main St");
    expect(address.city).toBe("Springfield");
    expect(address.region).toBe("IL");
    expect(address.postalCode).toBe("62701");
    expect(address.country).toBe("USA");
  });
});

describe("parseLineItems", () => {
  it("collects multiple line items with quantity and variants", () => {
    const root = mount(`
      <section>
        <div data-test-id="line-item">
          <span data-test-id="item-title">Custom Mug</span>
          <span data-test-id="item-variation">Blue / 12oz</span>
          <span data-test-id="quantity">Qty: 2</span>
        </div>
        <div data-test-id="line-item" data-sku="SKU-1">
          <span data-test-id="item-title">Sticker Pack</span>
          <span data-test-id="quantity">Qty: 1</span>
        </div>
      </section>
    `);

    const items = parseLineItems(root.querySelector("section") as HTMLElement);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: "Custom Mug", variant: "Blue / 12oz", quantity: 2 });
    expect(items[1]).toMatchObject({ title: "Sticker Pack", sku: "SKU-1", quantity: 1 });
  });

  it("parses listing panels without direct listing anchors", () => {
    const root = mount(`
      <article class="panel-body-row" data-order-id="3662822610">
        <div class="flag flag--listing">
          <div class="flag-body">
            <div class="listing-variant">
              <p class="wt-text-title-small">
                Loose Fit Summer Button Down Shirt - Casual Short Sleeve Blouse with Pocket - Lightweight Vacation Top for Women - Solid Color Tunic Style
              </p>
              <ul class="list-unstyled text-body-smaller">
                <li>Women's clothing size L US women's letter</li>
                <li>Color Dark Gray</li>
                <li>Quantity1</li>
              </ul>
            </div>
            <div class="listing-variant">
              <p class="wt-text-title-small">
                Loose Fit Summer Button Down Shirt - Casual Short Sleeve Blouse with Pocket - Lightweight Vacation Top for Women - Solid Color Tunic Style
              </p>
              <ul class="list-unstyled text-body-smaller">
                <li>Women's clothing size L US women's letter</li>
                <li>Color Black</li>
                <li>Quantity 1</li>
              </ul>
            </div>
          </div>
        </div>
        <div data-test-id="shipping-address">
          Ship to James Whitley<br />
          Gadsden, AL 35901
        </div>
      </article>
    `);

    const items = parseLineItems(root.querySelector("article") as HTMLElement);
    expect(items).toHaveLength(2);
    expect(items[0].title).toContain("Loose Fit Summer Button Down Shirt");
    expect(items[0].variant).toContain("Color");
    expect(items[0].quantity).toBe(1);
    expect(items[1].variant).toContain("Black");
  });

  it("handles .flag mt-xs-2 blocks as separate items", () => {
    const root = mount(`
      <section class="col-xs-12 col-md-8">
        <div class="flag mt-xs-2">
          <div class="wt-text-title-small">Loose Fit Summer Button Down Shirt</div>
          <ul class="list-unstyled text-body-smaller">
            <li>Quantity 1</li>
            <li>Color Dark Gray</li>
            <li>Size L</li>
          </ul>
        </div>
        <div class="flag mt-xs-2">
          <div class="wt-text-title-small">Minimalist Dog Fist Bump T-Shirt</div>
          <ul class="list-unstyled text-body-smaller">
            <li>Quantity 1</li>
            <li>Color Black</li>
            <li>Size L</li>
          </ul>
        </div>
      </section>
    `);

    const items = parseLineItems(root.querySelector("section") as HTMLElement);
    expect(items).toHaveLength(2);
    expect(items[0].title).toContain("Loose Fit Summer Button Down Shirt");
    expect(items[1].title).toContain("Minimalist Dog Fist Bump T-Shirt");
  });
});

describe("parseOrder", () => {
  it("adds warnings when critical fields are missing", () => {
    const root = mount(`
      <article data-order-id="123">
        <div data-test-id="line-item">
          <span data-test-id="item-title">Sample</span>
          <span data-test-id="quantity">Qty 1</span>
        </div>
      </article>
    `);

    const order = parseOrder(root.querySelector("article") as HTMLElement);
    expect(order.orderId).toBe("123");
    expect(order.warnings).toContain("Buyer name not readable");
    expect(order.warnings).toContain("Shipping address not readable");
  });

  it("splits multi-item orders into individual cards", () => {
    const root = mount(`
      <article data-order-id="ABC123">
        <div data-test-id="line-item">
          <span data-test-id="item-title">First Item</span>
          <span data-test-id="quantity">Qty 1</span>
        </div>
        <div data-test-id="line-item">
          <span data-test-id="item-title">Second Item</span>
          <span data-test-id="quantity">Qty 1</span>
        </div>
      </article>
    `);

    const order = parseOrder(root.querySelector("article") as HTMLElement);
    const split = __TESTING__.splitOrderIntoLineItemCards(order);
    expect(split).toHaveLength(2);
    expect(split[0].lineItems[0].title).toBe("First Item");
    expect(split[0].lineItemIndex).toBe(1);
    expect(split[0].lineItemCount).toBe(2);
    expect(split[1].lineItems[0].title).toBe("Second Item");
  });
});
