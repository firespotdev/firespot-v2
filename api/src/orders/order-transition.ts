import { Model } from "mongoose";
import { OrderDocument } from "../schemas/order.schema";
import {
  applyOrderEvent,
  EventContext,
  OrderEvent,
  OrderTransition,
} from "./order-state";

export interface AppliedTransition {
  order: OrderDocument;
  step: OrderTransition;
}

/**
 * Runs one event on an order and saves it only if nobody changed the order's
 * status in the meantime. Returns null when another request got there first.
 * Throws OrderTransitionError when the event isn't allowed.
 */
export async function transitionOrder(
  orderModel: Model<OrderDocument>,
  order: OrderDocument,
  event: OrderEvent,
  ctx: EventContext,
  extraSet: Record<string, unknown> = {},
): Promise<AppliedTransition | null> {
  const step = applyOrderEvent(
    {
      status: order.status,
      fulfilmentMode: order.fulfilment.mode,
      deliveredBy: order.fulfilment.deliveredBy ?? null,
      changePending: order.changePending,
    },
    event,
    ctx,
  );
  const saved = await orderModel
    .findOneAndUpdate(
      { _id: order._id, status: order.status },
      {
        $set: { status: step.status, ...step.patch, ...extraSet },
        $push: { timeline: step.timeline },
      },
      { returnDocument: "after" },
    )
    .exec();
  return saved ? { order: saved, step } : null;
}
