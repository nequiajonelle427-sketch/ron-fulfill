import { readSelectedOrders } from "./parseHelpers";

const MESSAGE_COLLECT_ORDERS = "COLLECT_SELECTED_ORDERS"; // keep in sync with src/lib/messages

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === MESSAGE_COLLECT_ORDERS) {
    const payload = readSelectedOrders();
    sendResponse(payload);
    return false;
  }
  return false;
});
