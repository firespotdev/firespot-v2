import { orderTotals } from "./order-money";
import type { SellerCancelReason } from "./order-state";

/** How long the customer has to answer a change before it applies. */
export const CHANGE_WINDOW_MS = 60 * 60_000;

export class OrderChangeError extends Error {}

export interface ChangeEdit {
  /** Position of the line on the order. */
  index: number;
  /** The new quantity; 0 removes the line. */
  quantity: number;
}

export interface ChangeLine {
  index: number;
  name: string;
  from: number;
  to: number;
}

export type ChangeStatus =
  "pending" | "accepted" | "expired" | "rejected" | "withdrawn";

export interface ChangeRequest {
  status: ChangeStatus;
  requestedAt: Date;
  deadline: Date;
  reason?: SellerCancelReason;
  lines: ChangeLine[];
  subtotal: number;
  vat: number;
  deliveryFee: number;
  total: number;
  /** Naira going back to the customer when the change applies. */
  refund: number;
}

interface ChangeableItem {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

interface ChangeableOrder {
  items: ChangeableItem[];
  vatRate: number;
  deliveryFee: number;
  total: number;
}

function ensure(condition: boolean, message: string): void {
  if (!condition) throw new OrderChangeError(message);
}

function checkEdits(items: ChangeableItem[], edits: ChangeEdit[]): void {
  ensure(edits.length > 0, "Change at least one item");
  const seen = new Set<number>();
  for (const edit of edits) {
    const item = items[edit.index];
    ensure(Boolean(item), "That item isn't on the order");
    ensure(!seen.has(edit.index), "Each item can be changed once");
    seen.add(edit.index);
    ensure(
      Number.isInteger(edit.quantity) && edit.quantity >= 0,
      "Quantities are whole numbers",
    );
    ensure(
      edit.quantity <= item.quantity,
      "You can only lower quantities or remove items",
    );
  }
}

/**
 * The seller's change to a new order: lower quantities or remove lines.
 * Works out the new total and the refund. Never changes the order itself.
 */
export function buildChange(
  order: ChangeableOrder,
  edits: ChangeEdit[],
  now: Date,
  reason?: SellerCancelReason,
): ChangeRequest {
  checkEdits(order.items, edits);
  const next = new Map(edits.map((edit) => [edit.index, edit.quantity]));
  const lines = order.items.map((item, index) => ({
    index,
    name: item.name,
    from: item.quantity,
    to: next.get(index) ?? item.quantity,
  }));
  ensure(
    lines.some((line) => line.to < line.from),
    "Lower a quantity or remove an item first",
  );
  const kept = lines.filter((line) => line.to > 0);
  ensure(kept.length > 0, "To remove everything, cancel the order instead");
  const totals = orderTotals({
    items: kept.map((line) => ({
      unitPrice: order.items[line.index].unitPrice,
      quantity: line.to,
    })),
    deliveryFee: order.deliveryFee,
    vatRate: order.vatRate,
  });
  const refund = Math.round((order.total - totals.total) * 100) / 100;
  ensure(refund > 0, "The change doesn't lower the total");
  return {
    status: "pending",
    requestedAt: now,
    deadline: new Date(now.getTime() + CHANGE_WINDOW_MS),
    ...(reason ? { reason } : {}),
    lines,
    subtotal: totals.subtotal,
    vat: totals.vat,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    refund,
  };
}

/** The order's lines once the change applies: removed lines dropped. */
export function applyChange<T extends ChangeableItem>(
  items: T[],
  change: Pick<ChangeRequest, "lines">,
): T[] {
  const to = new Map(change.lines.map((line) => [line.index, line.to]));
  return items.flatMap((item, index) => {
    const quantity = to.get(index) ?? item.quantity;
    if (quantity === 0) return [];
    if (quantity === item.quantity) return [item];
    const lineTotal = Math.round(item.unitPrice * quantity * 100) / 100;
    return [{ ...item, quantity, lineTotal }];
  });
}
