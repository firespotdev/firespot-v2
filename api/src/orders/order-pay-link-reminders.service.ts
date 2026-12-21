import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { linkShop, payLinkUrl } from "./order-pay-link";
import { naira } from "./order-payment.service";

/** How long before a payment link expires both sides are reminded. */
export const PAY_LINK_REMINDER_MS = 2 * 60 * 60_000;
const BATCH = 50;

/** Reminds the shop and the customer before an unpaid order's link expires. */
@Injectable()
export class OrderPayLinkRemindersService {
  private readonly logger = new Logger(OrderPayLinkRemindersService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly notifier: OrderNotifier,
  ) {}

  async run(now = new Date()): Promise<void> {
    const due = await this.orderModel
      .find({
        status: "draft",
        "payLink.expiresAt": {
          $gt: now,
          $lte: new Date(now.getTime() + PAY_LINK_REMINDER_MS),
        },
        "payLink.remindedAt": null,
      })
      .select("+payLinkToken")
      .limit(BATCH)
      .exec();
    for (const order of due) {
      try {
        if (await this.claim(order, now)) await this.remind(order);
      } catch (error) {
        this.logger.warn(
          `Payment link reminder for ${String(order._id)} failed: ${(error as Error).message}`,
        );
      }
    }
  }

  /** Marks the reminder as sent, unless the order was paid or sent again. */
  private claim(order: OrderDocument, now: Date) {
    return this.orderModel
      .findOneAndUpdate(
        {
          _id: order._id,
          status: "draft",
          "payLink.expiresAt": order.payLink?.expiresAt,
          "payLink.remindedAt": null,
        },
        { $set: { "payLink.remindedAt": now } },
      )
      .exec();
  }

  private async remind(order: OrderDocument): Promise<void> {
    if (!order.payLink || !order.payLinkToken) return;
    const shop = await linkShop(this.userModel, order.merchantId);
    const number = formatOrderNumber(order.sequence);
    const time = new Intl.DateTimeFormat("en-US", {
      timeZone: shop.timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(order.payLink.expiresAt);
    const whose = order.customerName
      ? `${order.customerName}'s payment link`
      : "The payment link";
    await this.notifier.push(
      order.merchantId,
      `Order ${number} isn't paid yet`,
      `${whose} expires at ${time}.`,
      { type: "order.link_expiring", orderId: String(order._id) },
    );
    await this.notifier.text(
      order.customerPhone,
      `Order ${number} from ${shop.name}: ${naira(order.total)}. Your payment link expires at ${time}. Pay here: ${payLinkUrl(order.payLinkToken)}`,
    );
  }
}
