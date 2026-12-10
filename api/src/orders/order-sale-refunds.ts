import { Model, Types } from "mongoose";
import { RefundDocument } from "../schemas/refund.schema";

export interface SaleRefundView {
  /** Naira. */
  amount: number;
  status: string;
  reason?: string;
  at?: Date;
}

/** Refunds a shop made on a completed order, newest first. */
export async function saleRefunds(
  refundModel: Model<RefundDocument> | undefined,
  saleId: Types.ObjectId | undefined,
): Promise<SaleRefundView[]> {
  if (!refundModel || !saleId) return [];
  const rows = await refundModel
    .find({ saleId })
    .sort({ createdAt: -1 })
    .select("amountKobo status merchantNote createdAt")
    .lean<
      Array<{
        amountKobo: number;
        status: string;
        merchantNote?: string;
        createdAt?: Date;
      }>
    >()
    .exec();
  return rows.map((row) => ({
    amount: row.amountKobo / 100,
    status: row.status,
    reason: row.merchantNote,
    at: row.createdAt,
  }));
}
