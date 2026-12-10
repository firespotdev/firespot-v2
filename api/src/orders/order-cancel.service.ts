import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { RefundsService } from "../payment-cases/refunds.service";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { naira } from "./order-payment.service";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { OrderRefunder } from "./order-refunder";
import { SellerCancelReason } from "./order-state";
import { releaseStock } from "./order-stock";
import { markStrike } from "./order-strikes";
import { transitionOrder } from "./order-transition";
import { runTransition, sellerActor } from "./seller-orders.service";

/** How each reason reads to the customer, after "because they …". */
export const CANCEL_REASON_TEXT: Record<SellerCancelReason, string> = {
  out_of_stock: "are out of stock",
  cant_fulfil_today: "can’t fulfil today",
  zone_not_covered: "don’t deliver to your area",
  details_unclear: "found the order details unclear",
  other: "can’t fulfil it",
};

export interface CompletedRefundInput {
  kind: "full" | "part";
  /** Naira, for a part refund. */
  amount?: number;
  reason?: string;
  idempotencyKey: string;
}

/**
 * Cancelling an order before it goes out, by the shop or the customer, and
 * the shop refunding a completed order.
 */
@Injectable()
export class OrderCancelService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly refunder: OrderRefunder,
    private readonly refunds: RefundsService,
    private readonly notifier: OrderNotifier,
  ) {}

  async sellerCancel(
    merchantId: string,
    id: string,
    reason: SellerCancelReason,
  ): Promise<OrderDocument> {
    const order = await this.load(
      { merchantId: new Types.ObjectId(merchantId) },
      id,
    );
    const held = order.status !== "new";
    const { order: cancelled } = await runTransition(() =>
      transitionOrder(
        this.orderModel,
        order,
        { type: "seller_cancel", reason },
        { at: new Date(), actor: sellerActor(merchantId) },
        this.withdrawChange(order),
      ),
    );
    if (held) await this.putBack(cancelled);
    await this.refunder.full(cancelled);
    await markStrike(this.orderModel, cancelled);
    const shop = await this.shopName(cancelled.merchantId);
    await this.notifier.orderChanged(cancelled, {
      customer: [
        `Order ${formatOrderNumber(cancelled.sequence)} was cancelled`,
        `${shop} cancelled because they ${CANCEL_REASON_TEXT[reason]}. ${naira(cancelled.total)} is on its way back to you.`,
      ],
    });
    return cancelled;
  }

  async customerCancel(customerId: string, id: string): Promise<OrderDocument> {
    const order = await this.load(
      { customerUserId: new Types.ObjectId(customerId) },
      id,
    );
    const { order: cancelled } = await runTransition(() =>
      transitionOrder(
        this.orderModel,
        order,
        { type: "customer_cancel" },
        { at: new Date(), actor: { kind: "customer", id: customerId } },
        this.withdrawChange(order),
      ),
    );
    await this.refunder.full(cancelled);
    const who = cancelled.customerName || "The customer";
    await this.notifier.orderChanged(cancelled, {
      seller: [
        `Order ${formatOrderNumber(cancelled.sequence)} was cancelled`,
        `${who} cancelled before you confirmed. They’ve been refunded.`,
      ],
    });
    return cancelled;
  }

  /**
   * The shop gives money back on a completed order. It goes through the
   * sale's refund, so the same approval limit applies, and comes out of the
   * shop's next payout.
   */
  async refundCompleted(
    merchantId: string,
    id: string,
    input: CompletedRefundInput,
  ): Promise<OrderDocument> {
    const order = await this.load(
      { merchantId: new Types.ObjectId(merchantId) },
      id,
    );
    if (order.status !== "completed" || !order.saleId) {
      throw new BadRequestException("Only a completed order can be refunded");
    }
    const amount = this.refundAmount(order, input);
    const reason = input.reason?.trim() || undefined;
    const number = formatOrderNumber(order.sequence);
    await this.refunds.requestRefund(merchantId, {
      saleId: String(order.saleId),
      amountKobo: Math.round(amount * 100),
      idempotencyKey: input.idempotencyKey,
      customerNote: reason ?? `Refund for order ${number}`,
      merchantNote: reason,
    });
    const updated =
      (await this.orderModel
        .findOneAndUpdate(
          { _id: order._id },
          {
            $push: {
              timeline: {
                type: "refunded",
                at: new Date(),
                actor: sellerActor(merchantId),
                note: naira(amount),
              },
            },
          },
          { returnDocument: "after" },
        )
        .exec()) ?? order;
    const shop = await this.shopName(order.merchantId);
    await this.notifier.orderChanged(updated, {
      customer: [
        `Refund for order ${number}`,
        `${shop} is refunding ${naira(amount)} to how you paid.`,
      ],
    });
    return updated;
  }

  private refundAmount(
    order: OrderDocument,
    input: CompletedRefundInput,
  ): number {
    if (input.kind === "full") return order.total;
    if (!input.reason?.trim()) {
      throw new BadRequestException(
        "Say why you are refunding part of the order",
      );
    }
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > order.total) {
      throw new BadRequestException(
        `Enter an amount up to ${naira(order.total)}`,
      );
    }
    return Math.round(amount * 100) / 100;
  }

  /** A pending change ends with the order. */
  private withdrawChange(order: OrderDocument): Record<string, unknown> {
    return order.changePending
      ? { changePending: false, "changeRequest.status": "withdrawn" }
      : {};
  }

  private async load(
    owner: Record<string, Types.ObjectId>,
    id: string,
  ): Promise<OrderDocument> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException("Order not found");
    const order = await this.orderModel.findOne({ _id: id, ...owner }).exec();
    if (!order || order.status === "draft" || order.status === "archived") {
      throw new NotFoundException("Order not found");
    }
    return order;
  }

  private putBack(order: OrderDocument) {
    return releaseStock(
      this.productModel,
      order.spotId,
      order.items
        .filter((item) => item.productId)
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
    );
  }

  private async shopName(merchantId: Types.ObjectId): Promise<string> {
    const shop = await this.userModel
      .findById(merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    return shop?.businessName ?? "The shop";
  }
}
