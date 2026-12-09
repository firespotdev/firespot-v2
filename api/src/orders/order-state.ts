/**
 * The order lifecycle from the Orders handover (section 3). Every state change
 * goes through applyOrderEvent, which never mutates the order: it returns the
 * new status, the fields to save, one timeline entry and the side effects the
 * caller must carry out (refunds, stock, messages, the sale).
 */

export type OrderStatus =
  | "draft"
  | "new"
  | "preparing"
  | "ready"
  | "on_the_way"
  | "completed"
  | "cancelled"
  | "archived";

export type FulfilmentMode = "delivery" | "pickup";
export type DeliveredBy = "self" | "rider" | "courier";

export type OrderActor =
  | {
      kind: "seller" | "staff" | "rider" | "customer";
      id?: string;
      name?: string;
    }
  | { kind: "system" };

export type SellerCancelReason =
  | "out_of_stock"
  | "cant_fulfil_today"
  | "zone_not_covered"
  | "details_unclear"
  | "other";

export type NoPinReason =
  | "cant_show_code"
  | "someone_else_collecting"
  | "phone_off"
  | "refused"
  | "other";

export interface NoPinHandover {
  reason: NoPinReason;
  collectorName: string;
  photoUrl: string;
}

export type OrderEvent =
  | { type: "pay" }
  | { type: "archive" }
  | { type: "confirm" }
  | { type: "timeout" }
  | { type: "customer_cancel" }
  | { type: "seller_cancel"; reason: SellerCancelReason }
  | { type: "reject_change" }
  | { type: "mark_ready" }
  | { type: "send_out" }
  | {
      type: "hand_over";
      method: "qr" | "pin" | "no_pin";
      noPin?: NoPinHandover;
    }
  | { type: "auto_complete" };

export type OrderEffect =
  | "start_confirm_timer"
  | "reserve_stock"
  | "release_stock"
  | "deduct_stock"
  | "refund_full"
  | "count_against_shop"
  | "write_handover"
  | "create_sale"
  | "send_receipt"
  | "send_rider_link"
  | "notify_customer"
  | "notify_seller";

/** The parts of an order the rules look at. */
export interface OrderSnapshot {
  status: OrderStatus;
  fulfilmentMode: FulfilmentMode;
  deliveredBy: DeliveredBy | null;
  changePending: boolean;
}

export interface OrderTransition {
  status: OrderStatus;
  patch: Record<string, unknown>;
  timeline: { type: string; at: Date; actor: OrderActor; note?: string };
  effects: OrderEffect[];
}

export interface EventContext {
  at: Date;
  actor: OrderActor;
}

export class OrderTransitionError extends Error {}

type Handler = (
  order: OrderSnapshot,
  event: OrderEvent,
  ctx: EventContext,
) => OrderTransition;

const COMPLETE_EFFECTS: OrderEffect[] = [
  "deduct_stock",
  "write_handover",
  "create_sale",
  "send_receipt",
];

function ensure(condition: boolean, message: string): void {
  if (!condition) throw new OrderTransitionError(message);
}

function step(
  status: OrderStatus,
  timelineType: string,
  ctx: EventContext,
  effects: OrderEffect[],
  patch: Record<string, unknown> = {},
): OrderTransition {
  return {
    status,
    patch,
    timeline: { type: timelineType, at: ctx.at, actor: ctx.actor },
    effects,
  };
}

const sellerCancel: Handler = (order, event, ctx) => {
  ensure(
    ["new", "preparing", "ready"].includes(order.status),
    "This order can no longer be cancelled",
  );
  const { reason } = event as Extract<OrderEvent, { type: "seller_cancel" }>;
  ensure(Boolean(reason), "Choose a reason");
  const effects: OrderEffect[] = ["refund_full"];
  if (order.status !== "new") effects.push("release_stock");
  effects.push("count_against_shop", "notify_customer");
  return step("cancelled", "cancelled_by_seller", ctx, effects, {
    cancellation: { by: "seller", cause: "seller_cancel", reason, at: ctx.at },
  });
};

const handOver: Handler = (order, event, ctx) => {
  const { method, noPin } = event as Extract<OrderEvent, { type: "hand_over" }>;
  const canHandOver =
    order.fulfilmentMode === "pickup"
      ? order.status === "ready"
      : order.status === "on_the_way" && order.deliveredBy !== "courier";
  ensure(canHandOver, "This order isn't ready to hand over");
  const complete =
    method !== "no_pin" ||
    Boolean(noPin?.reason && noPin.collectorName?.trim() && noPin.photoUrl);
  ensure(complete, "A reason, the collector's name and a photo are needed");
  const handover = {
    method,
    by: ctx.actor,
    at: ctx.at,
    ...(method === "no_pin" ? { noPin } : {}),
  };
  return step("completed", "handed_over", ctx, [...COMPLETE_EFFECTS], {
    completedAt: ctx.at,
    handover,
  });
};

const HANDLERS: Record<OrderEvent["type"], Handler> = {
  pay: (order, _event, ctx) => {
    ensure(order.status === "draft", "Only an unpaid order can be paid");
    return step("new", "paid", ctx, ["start_confirm_timer", "notify_seller"]);
  },
  archive: (order, _event, ctx) => {
    ensure(order.status === "draft", "Only a draft can be archived");
    return step("archived", "archived", ctx, []);
  },
  confirm: (order, _event, ctx) => {
    ensure(order.status === "new", "Only a new order can be confirmed");
    ensure(!order.changePending, "Wait for the customer to answer the change");
    return step("preparing", "confirmed", ctx, [
      "reserve_stock",
      "notify_customer",
    ]);
  },
  timeout: (order, _event, ctx) => {
    ensure(order.status === "new", "Only a new order can time out");
    return step(
      "cancelled",
      "timed_out",
      ctx,
      ["refund_full", "count_against_shop", "notify_customer", "notify_seller"],
      { cancellation: { by: "system", cause: "timeout", at: ctx.at } },
    );
  },
  customer_cancel: (order, _event, ctx) => {
    ensure(order.status === "new", "This order can no longer be cancelled");
    return step(
      "cancelled",
      "cancelled_by_customer",
      ctx,
      ["refund_full", "notify_seller"],
      {
        cancellation: { by: "customer", cause: "customer_cancel", at: ctx.at },
      },
    );
  },
  seller_cancel: sellerCancel,
  reject_change: (order, _event, ctx) => {
    ensure(
      order.status === "new" && order.changePending,
      "There is no change to reject",
    );
    return step(
      "cancelled",
      "change_rejected",
      ctx,
      ["refund_full", "notify_seller"],
      {
        changePending: false,
        cancellation: { by: "customer", cause: "change_rejected", at: ctx.at },
      },
    );
  },
  mark_ready: (order, _event, ctx) => {
    ensure(
      order.status === "preparing",
      "Only an order being prepared can be ready",
    );
    ensure(
      order.fulfilmentMode === "pickup" || order.deliveredBy !== null,
      "Choose who is delivering first",
    );
    return step("ready", "ready", ctx, ["notify_customer"]);
  },
  send_out: (order, _event, ctx) => {
    ensure(
      order.status === "ready" && order.fulfilmentMode === "delivery",
      "Only a delivery order that is ready can go out",
    );
    const effects: OrderEffect[] = ["notify_customer"];
    if (order.deliveredBy === "rider") effects.push("send_rider_link");
    return step("on_the_way", "sent_out", ctx, effects, { sentOutAt: ctx.at });
  },
  hand_over: handOver,
  auto_complete: (order, _event, ctx) => {
    ensure(
      order.status === "on_the_way" && order.deliveredBy !== "courier",
      "Only an own delivery on the way can auto-complete",
    );
    return step(
      "completed",
      "auto_completed",
      ctx,
      [...COMPLETE_EFFECTS, "notify_seller"],
      {
        completedAt: ctx.at,
        handover: { method: "auto", by: ctx.actor, at: ctx.at },
      },
    );
  },
};

export function applyOrderEvent(
  order: OrderSnapshot,
  event: OrderEvent,
  ctx: EventContext,
): OrderTransition {
  return HANDLERS[event.type](order, event, ctx);
}
