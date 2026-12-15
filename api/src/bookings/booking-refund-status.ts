import { Model } from "mongoose";
import { BookingDocument } from "../schemas/booking.schema";
import { RefundDocument } from "../schemas/refund.schema";
import type { DepositRefundStatus } from "./booking-view";

const FAILED = new Set(["failed", "rejected"]);

/** Where a deposit refund made through its sale stands, from its record. */
export async function depositRefundStatus(
  refundModel: Model<RefundDocument>,
  booking: Pick<BookingDocument, "depositRefund">,
): Promise<DepositRefundStatus> {
  const id = booking.depositRefund?.refundId;
  if (!id) return "pending";
  const refund = await refundModel
    .findById(id)
    .select("status")
    .lean<{ status: string }>()
    .exec();
  if (refund?.status === "processed") return "processed";
  return refund && FAILED.has(refund.status) ? "failed" : "pending";
}
