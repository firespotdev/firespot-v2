/** What a customer can say went wrong with an order. */
export const ORDER_DISPUTE_CATEGORIES = {
  item_not_received: "Item not received",
  wrong_or_missing_items: "Wrong or missing items",
  damaged_or_not_as_described: "Damaged or not as described",
  charged_wrong_amount: "Charged the wrong amount",
  other: "Other",
} as const;

export type OrderDisputeCategory = keyof typeof ORDER_DISPUTE_CATEGORIES;
export const ORDER_DISPUTE_CATEGORY_KEYS = Object.keys(
  ORDER_DISPUTE_CATEGORIES,
) as OrderDisputeCategory[];

export const isOrderDisputeCategory = (
  value: string,
): value is OrderDisputeCategory => value in ORDER_DISPUTE_CATEGORIES;

const HOUR_MS = 60 * 60 * 1000;

/** A completed order can be reported for this long. */
export const DISPUTE_WINDOW_HOURS = 48;
/** The shop has this long from the report to refund or reply with proof. */
export const DISPUTE_REPLY_HOURS = 24;
export const DISPUTE_REPLY_MAX = 160;

/** When the customer can no longer report the order, or null if not completed. */
export function disputeWindowEnds(completedAt?: Date): Date | null {
  if (!completedAt) return null;
  return new Date(completedAt.getTime() + DISPUTE_WINDOW_HOURS * HOUR_MS);
}

export function isInDisputeWindow(
  order: { status: string; completedAt?: Date },
  now = new Date(),
): boolean {
  const ends = disputeWindowEnds(order.completedAt);
  return order.status === "completed" && !!ends && ends > now;
}

export function disputeReplyBy(reportedAt: Date): Date {
  return new Date(reportedAt.getTime() + DISPUTE_REPLY_HOURS * HOUR_MS);
}
