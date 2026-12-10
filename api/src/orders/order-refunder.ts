import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Order, OrderDocument, OrderRefund } from "../schemas/order.schema";
import { PaystackService } from "../users/services/paystack.service";
import { formatOrderNumber } from "./order-money";

const BATCH = 50;
const MAX_TRIES = 5;

/** Paystack's refund statuses that mean the money has gone back. */
const REFUND_DONE = new Set(["processed"]);
const REFUND_FAILED = new Set(["failed", "reversed"]);

/** Where the refund is kept on the order: a cancellation or a change. */
type RefundField = "refund" | "changeRefund";

interface RefundableOrder {
  _id: OrderDocument["_id"];
  sequence: number;
  status: string;
  total: number;
  paystackReference?: string;
  refund?: OrderRefund;
  changeRefund?: OrderRefund;
}

/**
 * Sends an order's money back through Paystack before the order becomes a
 * sale: the full payment when it is cancelled, the difference when a change
 * applies. Each is safe to repeat.
 */
@Injectable()
export class OrderRefunder {
  private readonly logger = new Logger(OrderRefunder.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly paystack: PaystackService,
  ) {}

  /** The whole payment, for a cancelled order. */
  full(order: RefundableOrder): Promise<void> {
    return this.run(order, "refund", order.total);
  }

  /** The difference, once a change to the order applies. */
  forChange(order: RefundableOrder, amount: number): Promise<void> {
    return this.run(order, "changeRefund", amount);
  }

  async retryFailed(): Promise<void> {
    const failed = await this.orderModel
      .find({
        $or: [
          {
            status: "cancelled",
            "refund.status": "failed",
            "refund.tries": { $lt: MAX_TRIES },
          },
          {
            "changeRefund.status": "failed",
            "changeRefund.tries": { $lt: MAX_TRIES },
          },
        ],
      })
      .limit(BATCH)
      .exec();
    for (const order of failed) {
      if (order.changeRefund?.status === "failed") {
        await this.forChange(order, order.changeRefund.amount);
      }
      if (order.status === "cancelled" && order.refund?.status === "failed") {
        await this.full(order);
      }
    }
  }

  /** Paystack's word on an order refund, from refund.* webhooks. */
  async handleWebhook(
    event: string,
    data: { id?: number; transaction?: { reference?: string } | number },
  ): Promise<void> {
    const status = event.replace("refund.", "");
    const next = REFUND_DONE.has(status)
      ? "processed"
      : REFUND_FAILED.has(status)
        ? "failed"
        : null;
    if (!next) return;
    if (data?.id) {
      for (const field of ["refund", "changeRefund"] as const) {
        await this.orderModel.updateOne(
          { [`${field}.paystackRefundId`]: data.id },
          { $set: { [`${field}.status`]: next } },
        );
      }
      return;
    }
    // Without an id, only a cancelled order's single refund can be matched.
    const reference =
      typeof data?.transaction === "object"
        ? data.transaction.reference
        : undefined;
    if (!reference) return;
    await this.orderModel.updateOne(
      {
        paystackReference: reference,
        status: "cancelled",
        refund: { $exists: true },
      },
      { $set: { "refund.status": next } },
    );
  }

  private async run(
    order: RefundableOrder,
    field: RefundField,
    amount: number,
  ): Promise<void> {
    const current = order[field];
    if (!order.paystackReference || current?.status === "processed") return;
    if (current?.status === "pending" && current.paystackRefundId) return;
    const tries = (current?.tries ?? 0) + 1;
    const number = formatOrderNumber(order.sequence);
    try {
      const refund = await this.paystack.createRefund({
        transaction: order.paystackReference,
        amount: Math.round(amount * 100),
        customerNote:
          field === "refund"
            ? `Refund for order ${number}`
            : `Refund for the change to order ${number}`,
      });
      await this.save(order, field, {
        status: REFUND_DONE.has(refund.status) ? "processed" : "pending",
        amount,
        paystackRefundId: refund.id,
        requestedAt: new Date(),
        tries,
      });
    } catch (error) {
      const message = (error as Error).message;
      this.logger.error(
        `Refund for order ${String(order._id)} failed: ${message}`,
      );
      await this.save(order, field, {
        status: "failed",
        amount,
        requestedAt: new Date(),
        error: message,
        tries,
      });
    }
  }

  private async save(
    order: RefundableOrder,
    field: RefundField,
    value: OrderRefund,
  ): Promise<void> {
    await this.orderModel.updateOne(
      { _id: order._id },
      { $set: { [field]: value } },
    );
  }
}
