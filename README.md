# Etsy Orders → Supplier Export

A Manifest V3 Chrome extension that lets Etsy sellers read the orders they manually select on Etsy pages and export those details to an admin-owned Google Sheet via a Google Apps Script (GAS) Web App.

## Highlights
- ✅ **Read-only** content script scrapes only visible, user-selected orders; it never clicks or submits on Etsy.
- ✅ Dark, business-friendly popup with streamlined orders view, validation, and non-blocking toasts.
- ✅ Background service worker batches submissions with HTTPS validation, bearer-token support, and retry logic.
- ✅ Privacy notice in-product plus a `privacy.html` page for transparency.
- ✅ Example GAS Web App + Sheet instructions included.

## Requirements & Setup

```bash
npm install
npm run dev        # serves popup for rapid UI iteration (extension context still requires Chrome)
npm run build      # builds extension assets into ./dist and copies manifest
npm run test       # vitest + jsdom unit tests for parsing helpers
npm run lint       # type-checks the project
```

### Loading the extension in Chrome
1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**
3. Choose **Load unpacked** and select the `dist` folder
4. Pin “Etsy Orders → Supplier Export” and open it on Etsy order pages

## Popup flow
1. Go to any Etsy orders list/detail page and manually check Etsy’s native order checkboxes (or open an order detail).
2. Open the extension and click **Refresh from page**. Selected orders are listed with customer, address, and line items.
3. Enter Discord name + optional reference link, then **Submit to Admin**. Success/failure toasts indicate the result.
4. Use **Clear data** anytime to wipe cached inputs (no PII is stored beyond the current session).

## Configuration
All admin-specific values are set at build time:

1. Update `src/config.ts`
   - `DEFAULT_GAS_URL`: your deployed Google Apps Script Web App URL (must be HTTPS).
   - `DEFAULT_BEARER_TOKEN`: optional shared secret if you want the Web App to require auth.
2. Update `gas/webApp.gs`
   - Replace `SHEET_ID` with the target Google Sheet ID.
   - Optionally set `BEARER_TOKEN` (must match `DEFAULT_BEARER_TOKEN` if enabled).
3. Run `npm run build` and reload the unpacked `dist/` folder in Chrome.

## Google Apps Script Web App
A reference implementation lives at `gas/webApp.gs`.

1. Create a new Google Apps Script project → paste `gas/webApp.gs`.
2. Replace the `SHEET_ID` constant with your sheet ID (found in the sheet URL between `/d/` and `/edit`).
3. Optionally set `BEARER_TOKEN` to a shared secret (leave blank to disable auth).
4. Deploy → **New deployment** → type “Web app” → `Execute as: Me`, `Who has access: Anyone`.
5. Use the resulting Web App URL in `src/config.ts`.

The script validates payloads, enforces the bearer token when configured, and appends flattened order rows in the format:
```
Timestamp | OrderID | OrderDate | BuyerName | AddressRaw | AddressCity | AddressRegion |
Postal | Country | ItemTitle | Variant | Quantity | SKU | DiscordName | ReferenceLink | Source
```
Returned response: `{ ok: true, inserted: <rowCount> }` or `{ ok: false, error: "reason" }`.

## Privacy & Compliance
- **What’s read:** Only the order cards you select on Etsy pages (order ID, customer, shipping address, line items) plus what you type into the popup (Discord name, reference link).
- **Where it goes:** Straight to the GAS endpoint URL you configure in `src/config.ts`. No third-party APIs, no Etsy API usage, no hidden network calls.
- **Storage:** Chrome storage keeps only the last-used Discord/reference inputs so you can reuse them. Use the **Clear data** button to wipe cached inputs at any time.
- **Responsibility:** Confirm that exporting customer information complies with Etsy policies and local/privacy laws for your business. If unsure, do not use the extension.

## Known limitations
- Etsy frequently changes class names and DOM structure. If fields can’t be read, the UI flags the gaps and suggests opening the order detail page.
- Only orders currently selected/on-screen can be exported—there is no background syncing or auto-selection by design.
- The extension does not deduplicate orders; submitting overlapping selections will create duplicate rows downstream.
- Network submission relies on the GAS endpoint availability; chronic failures must be resolved server-side.

## Project structure
```
public/              # icons + privacy notice
src/
  background/        # service worker
  content/           # DOM parsing + types
  popup/             # React UI components (Orders view + toasts)
  lib/               # shared helpers (storage, validation, message constants)
  styles/            # Tailwind entry
  config.ts          # admin-editable GAS constants
gas/webApp.gs        # Google Apps Script sample
manifest.json        # MV3 manifest (copied to dist on build)
README.md            # this file
```

## Testing
`npm run test` executes Vitest (jsdom) coverage for DOM parsing helpers (addresses, line items, warning states). Extend these tests as you harden the selectors for your specific Etsy layouts.

## Sample payload
The extension submits payloads shaped like:
```json
{
  "source": "etsy-extension@v1",
  "timestamp": "2025-01-01T00:00:00.000Z",
  "discordName": "Seller#1234",
  "referenceLink": "https://example.com/ref",
  "orders": [
    {
      "orderId": "1234567890",
      "orderDate": "2025-01-01",
      "buyerName": "Alex Doe",
      "address": {
        "raw": "Alex Doe\n123 Main St\nSpringfield, IL 62701\nUSA",
        "city": "Springfield",
        "region": "IL",
        "postalCode": "62701",
        "country": "USA"
      },
      "lineItems": [
        { "title": "Mug", "variant": "Blue / 12oz", "quantity": 2, "sku": "MUG-BLUE-12" },
        { "title": "Sticker", "variant": "Logo", "quantity": 1 }
      ]
    }
  ]
}
```

Keep the GAS endpoint locked down and monitor submissions for compliance.
