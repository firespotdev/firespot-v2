import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { SalesService } from "../sales/sales.service";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { naira } from "./order-payment.service";
import { orderPayout } from "./order-view";

/**
 * What happens once an order is handed over or auto-completes: the sale in
 * the shop's Sales (which is also the customer's receipt), then both sides
 * are told. Stock was already taken off when the shop confirmed.
 */
@Injectable()
export class OrderCompletionService {
  private readonly logger = new Logger(OrderCompletionService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly sales: SalesService,
    private readonly notifier: OrderNotifier,
  ) {}

  async finish(order: OrderDocument): Promise<void> {
    await this.writeSale(order);
    const number = formatOrderNumber(order.sequence);
    const shop = await this.userModel
      .findById(order.merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    const shopName = shop?.businessName ?? "the shop";
    const auto = order.handover?.method === "auto";
    const done = order.fulfilment.mode === "pickup" ? "collected" : "delivered";
    await this.notifier.orderChanged(order, {
      customer: [
        `Order ${number} ${done}`,
        auto
          ? `Your order from ${shopName} was marked delivered. Something wrong? You can report it within 48 hours.`
          : `Thanks for ordering from ${shopName}. Your receipt is in Activity.`,
      ],
      seller: auto
        ? [
            `Order ${number} completed`,
            `It was out for 24 hours, so it closed on its own. ${naira(orderPayout(order).net)} reaches your bank on the next working day.`,
          ]
        : undefined,
    });
  }

  /** Safe to repeat: the sale is keyed on the order. */
  private async writeSale(order: OrderDocument): Promise<void> {
    try {
      const sale = await this.sales.recordOrderSale({
        id: order._id,
        merchantId: order.merchantId,
        total: order.total,
        description: `Order ${formatOrderNumber(order.sequence)}`,
        completedAt: order.completedAt ?? new Date(),
        customerUserId: order.customerUserId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        channel: order.paymentChannel,
        paystackFee: order.paystackFee,
        paystackReference: order.paystackReference,
        paystackTransactionId: order.paystackTransactionId,
        items: order.items.map((item) => ({
          productId: item.productId ? String(item.productId) : "",
          productName: item.name,
          productImageUrl: item.imageUrl,
          price: item.unitPrice,
          quantity: item.quantity,
          selectedVariant: item.selectedVariant,
        })),
      });
      await this.orderModel.updateOne(
        { _id: order._id },
        { $set: { saleId: sale._id } },
      );
    } catch (error) {
      // The order is still complete; the timer tries the sale again.
      this.logger.error(
        `Sale for order ${String(order._id)} failed: ${(error as Error).message}`,
      );
    }
  }

  /** Completed orders whose sale didn't get written, for the timer. */
  async retryMissingSales(): Promise<void> {
    const missing = await this.orderModel
      .find({ status: "completed", saleId: { $exists: false } })
      .limit(50)
      .exec();
    for (const order of missing) await this.writeSale(order);
  }
}
