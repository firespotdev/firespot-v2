import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  OrderCheckout,
  OrderCheckoutDocument,
} from "../schemas/order-checkout.schema";
import { Order, OrderDocument } from "../schemas/order.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { PaystackService } from "../users/services/paystack.service";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import {
  naira,
  OrderPaymentService,
  verifiedPayment,
} from "./order-payment.service";
import { OrderCompletionService } from "./order-completion.service";
import { applyOrderEvent } from "./order-state";
import { transitionOrder } from "./order-transition";

const TICK_MS = 60_000;
const BATCH = 50;
const MAX_REFUND_TRIES = 5;
/** An own-delivery order still out after this long completes on its own. */
export const AUTO_COMPLETE_MS = 24 * 60 * 60_000;

/** Paystack's refund statuses that mean the money has gone back. */
const REFUND_DONE = new Set(["processed"]);
const REFUND_FAILED = new Set(["failed", "reversed"]);

/**
 * The clock behind orders: a new order the shop doesn't confirm in time is
 * cancelled and refunded, an own delivery still out after 24 hours
 * completes, and an unpaid checkout lapses.
 */
@Injectable()
export class OrderTimersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderTimersService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderCheckout.name)
    private readonly checkoutModel: Model<OrderCheckoutDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly paystack: PaystackService,
    private readonly payments: OrderPaymentService,
    private readonly notifier: OrderNotifier,
    private readonly completion: OrderCompletionService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.cancelMissedOrders(now);
      await this.autoCompleteOrders(now);
      await this.completion.retryMissingSales();
      await this.retryFailedRefunds();
      await this.lapseUnpaidCheckouts(now);
    } catch (error) {
      this.logger.error(`Order timers failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** New orders past their confirm deadline: cancel, refund, tell both. */
  async cancelMissedOrders(now: Date): Promise<number> {
    const due = await this.orderModel
      .find({
        status: "new",
        changePending: false,
        confirmDeadline: { $lte: now },
      })
      .limit(BATCH)
      .exec();
    let cancelled = 0;
    for (const order of due) {
      const step = applyOrderEvent(
        {
          status: order.status,
          fulfilmentMode: order.fulfilment.mode,
          deliveredBy: order.fulfilment.deliveredBy,
          changePending: order.changePending,
        },
        { type: "timeout" },
        { at: now, actor: { kind: "system" } },
      );
      const updated = await this.orderModel
        .findOneAndUpdate(
          { _id: order._id, status: "new", changePending: false },
          {
            $set: { status: step.status, ...step.patch },
            $push: { timeline: step.timeline },
          },
          { returnDocument: "after" },
        )
        .exec();
      if (!updated) continue;
      cancelled += 1;
      await this.refund(updated);
      await this.tellMissed(updated);
    }
    return cancelled;
  }

  /** Own deliveries out for 24 hours: complete with no scan, tell both. */
  async autoCompleteOrders(now: Date): Promise<number> {
    const due = await this.orderModel
      .find({
        status: "on_the_way",
        "fulfilment.deliveredBy": { $ne: "courier" },
        sentOutAt: { $lte: new Date(now.getTime() - AUTO_COMPLETE_MS) },
      })
      .limit(BATCH)
      .exec();
    let completed = 0;
    for (const order of due) {
      const applied = await transitionOrder(
        this.orderModel,
        order,
        { type: "auto_complete" },
        { at: now, actor: { kind: "system" } },
      );
      if (!applied) continue;
      completed += 1;
      await this.completion.finish(applied.order);
    }
    return completed;
  }

  /** Refunds the whole payment. Safe to repeat: a refund already asked for is skipped. */
  async refund(order: OrderDocument): Promise<void> {
    if (!order.paystackReference || order.refund?.status === "processed")
      return;
    if (order.refund?.status === "pending" && order.refund.paystackRefundId)
      return;
    const tries =
      ((order.refund as { tries?: number } | undefined)?.tries ?? 0) + 1;
    try {
      const refund = await this.paystack.createRefund({
        transaction: order.paystackReference,
        amount: Math.round(order.total * 100),
        customerNote: `Refund for order ${formatOrderNumber(order.sequence)}`,
      });
      await this.orderModel.updateOne(
        { _id: order._id },
        {
          $set: {
            refund: {
              status: REFUND_DONE.has(refund.status) ? "processed" : "pending",
              amount: order.total,
              paystackRefundId: refund.id,
              requestedAt: new Date(),
              tries,
            },
          },
        },
      );
    } catch (error) {
      const message = (error as Error).message;
      this.logger.error(
        `Refund for order ${String(order._id)} failed: ${message}`,
      );
      await this.orderModel.updateOne(
        { _id: order._id },
        {
          $set: {
            refund: {
              status: "failed",
              amount: order.total,
              requestedAt: new Date(),
              error: message,
              tries,
            },
          },
        },
      );
    }
  }

  async retryFailedRefunds(): Promise<void> {
    const failed = await this.orderModel
      .find({
        status: "cancelled",
        "refund.status": "failed",
        "refund.tries": { $lt: MAX_REFUND_TRIES },
      })
      .limit(BATCH)
      .exec();
    for (const order of failed) await this.refund(order);
  }

  /** Paystack's word on an order refund, from refund.* webhooks. */
  async handleRefundWebhook(
    event: string,
    data: { id?: number; transaction?: { reference?: string } | number },
  ): Promise<void> {
    const status = event.replace("refund.", "");
    const reference =
      typeof data?.transaction === "object"
        ? data.transaction.reference
        : undefined;
    const match = [
      ...(data?.id ? [{ "refund.paystackRefundId": data.id }] : []),
      ...(reference ? [{ paystackReference: reference }] : []),
    ];
    if (!match.length) return;
    const next = REFUND_DONE.has(status)
      ? "processed"
      : REFUND_FAILED.has(status)
        ? "failed"
        : null;
    if (!next) return;
    await this.orderModel.updateOne(
      { $or: match, refund: { $exists: true } },
      { $set: { "refund.status": next } },
    );
  }

  /** Unpaid checkouts past their time: ask Paystack once, then let them go. */
  async lapseUnpaidCheckouts(now: Date): Promise<void> {
    const lapsed = await this.checkoutModel
      .find({ status: "pending", expiresAt: { $lte: now } })
      .limit(BATCH)
      .exec();
    for (const checkout of lapsed) {
      const reference = checkout.paystackReference;
      const verified = reference
        ? await verifiedPayment(this.paystack, reference)
        : null;
      if (reference && verified?.status === "success") {
        await this.payments.confirmPayment(reference, verified);
        continue;
      }
      const expired = await this.checkoutModel
        .findOneAndUpdate(
          { _id: checkout._id, status: "pending" },
          { $set: { status: "expired" } },
          { returnDocument: "after" },
        )
        .exec();
      if (expired) await this.payments.releaseHold(expired);
    }
  }

  private async tellMissed(order: OrderDocument): Promise<void> {
    const number = formatOrderNumber(order.sequence);
    const shop = await this.userModel
      .findById(order.merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    const summary = { id: String(order._id), number, status: order.status };
    this.notifier.emit(order.merchantId, "order.updated", summary);
    await this.notifier.push(
      order.merchantId,
      `Missed order ${number}`,
      "It wasn't confirmed in time, so the customer was refunded.",
      { type: "order.missed", orderId: String(order._id) },
    );
    if (!order.customerUserId) return;
    this.notifier.emit(order.customerUserId, "order.updated", summary);
    await this.notifier.push(
      order.customerUserId,
      `Order ${number} was cancelled`,
      `${shop?.businessName ?? "The shop"} didn't confirm it in time. Your ${naira(order.total)} refund is on its way.`,
      { type: "order.cancelled", orderId: String(order._id) },
    );
  }
}
