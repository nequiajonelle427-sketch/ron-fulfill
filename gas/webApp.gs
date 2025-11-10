/**
 * Configure these values before deploying the Web App.
 * SHEET_ID: Found in your Google Sheet URL between /d/ and /edit
 * BEARER_TOKEN: Optional shared secret; leave blank to disable auth.
 */
const SHEET_ID = "PASTE_YOUR_SHEET_ID_HERE";
const BEARER_TOKEN = ""; // e.g. "super-secret-token"

function doPost(e) {
  try {
    verifyBearerToken(e);
    const body = parseJson(e);
    validatePayload(body);
    const rows = flattenOrders(body);
    appendRows(rows);
    return buildResponse(200, { ok: true, inserted: rows.length });
  } catch (error) {
    return buildResponse(400, { ok: false, error: error.message });
  }
}

function verifyBearerToken(e) {
  const requiredToken = BEARER_TOKEN.trim();
  if (!requiredToken) {
    return;
  }
  const header = (e?.requestHeaders?.Authorization || "").trim();
  if (header !== `Bearer ${requiredToken}`) {
    throw new Error("Unauthorized");
  }
}

function parseJson(e) {
  if (!e?.postData?.contents) {
    throw new Error("Missing JSON payload");
  }
  return JSON.parse(e.postData.contents);
}

function validatePayload(payload) {
  if (!payload || !Array.isArray(payload.orders) || !payload.orders.length) {
    throw new Error("orders array required");
  }
  if (!payload.discordName) {
    throw new Error("discordName required");
  }
  if (!payload.source) {
    throw new Error("source required");
  }
}

function flattenOrders(payload) {
  const rows = [];
  const timestamp = payload.timestamp || new Date().toISOString();
  payload.orders.forEach(function (order) {
    const items = Array.isArray(order.lineItems) && order.lineItems.length ? order.lineItems : [{}];
    items.forEach(function (item) {
      rows.push([
        timestamp,
        order.orderId,
        order.orderDate || "",
        order.buyerName || "",
        (order.address && order.address.raw) || "",
        (order.address && order.address.city) || "",
        (order.address && order.address.region) || "",
        (order.address && order.address.postalCode) || "",
        (order.address && order.address.country) || "",
        item.title || "",
        item.variant || "",
        item.quantity || "",
        item.sku || "",
        payload.discordName,
        payload.referenceLink || "",
        payload.source
      ]);
    });
  });
  return rows;
}

function appendRows(rows) {
  if (!SHEET_ID) {
    throw new Error("Set SHEET_ID constant in the script");
  }
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
  const targetRange = sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length);
  targetRange.setValues(rows);
}

function buildResponse(status, body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON)
    .setResponseCode(status);
}
