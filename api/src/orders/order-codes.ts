import { randomBytes, randomInt } from "crypto";
import { Model, Types } from "mongoose";
import { OrderCounterDocument } from "../schemas/order-counter.schema";

/** The 4-digit code the customer gives at handover. */
export function generateOrderPin(): string {
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

/** The secret in the customer's handover QR. */
export function generateHandoverToken(): string {
  return randomBytes(24).toString("base64url");
}

/** The shop's next order number, 1, 2, 3 … with no gaps or repeats. */
export async function nextOrderSequence(
  counterModel: Model<OrderCounterDocument>,
  merchantId: string,
): Promise<number> {
  const counter = await counterModel.findOneAndUpdate(
    { merchantId: new Types.ObjectId(merchantId) },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return counter.seq;
}
