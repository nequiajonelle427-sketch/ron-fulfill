export const MESSAGE_COLLECT_ORDERS = "COLLECT_SELECTED_ORDERS" as const;
export const MESSAGE_SUBMIT_ORDERS = "SUBMIT_ORDERS" as const;

export interface RuntimeMessage<TType extends string = string, TPayload = unknown> {
  type: TType;
  payload?: TPayload;
}
