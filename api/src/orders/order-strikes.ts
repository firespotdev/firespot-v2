import { Model, Types } from "mongoose";
import { OrderDocument } from "../schemas/order.schema";

/** Missed orders and seller cancellations are counted over this window. */
export const STRIKE_WINDOW_MS = 30 * 24 * 60 * 60_000;

/** Causes that count against the shop. A customer's own choice never does. */
const STRIKE_CAUSES = ["timeout", "seller_cancel"];

interface CancelledOrder {
  _id: Types.ObjectId;
  merchantId: Types.ObjectId;
  cancellation?: Record<string, unknown>;
}

/**
 * Records whether a cancelled order counts against its shop: the first missed
 * order or seller cancellation in any 30 days is free, the rest count.
 * Returns true when it counts.
 */
export async function markStrike(
  orderModel: Model<OrderDocument>,
  order: CancelledOrder,
): Promise<boolean> {
  const cause = order.cancellation?.cause;
  if (typeof cause !== "string" || !STRIKE_CAUSES.includes(cause)) return false;
  const at = new Date(
    (order.cancellation?.at as Date | undefined) ?? Date.now(),
  );
  const earlier = await orderModel.countDocuments({
    merchantId: order.merchantId,
    status: "cancelled",
    _id: { $ne: order._id },
    "cancellation.cause": { $in: STRIKE_CAUSES },
    "cancellation.at": { $gte: new Date(at.getTime() - STRIKE_WINDOW_MS) },
  });
  const counts = earlier >= 1;
  await orderModel.updateOne(
    { _id: order._id },
    { $set: { "cancellation.countsAgainstShop": counts } },
  );
  return counts;
}
