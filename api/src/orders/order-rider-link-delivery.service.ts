import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Order, OrderDocument } from "../schemas/order.schema";
import { SmsService } from "../services/sms/sms.service";

/** Stop asking about a text the provider hasn't settled after this long. */
const ASK_FOR_MS = 60 * 60_000;
const BATCH = 50;

/** Finds out whether each rider's handover link reached their phone. */
@Injectable()
export class OrderRiderLinkDeliveryService {
  private readonly logger = new Logger(OrderRiderLinkDeliveryService.name);

  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    private readonly sms: SmsService,
  ) {}

  async run(now = new Date()): Promise<void> {
    const waiting = await this.orderModel
      .find({
        status: "on_the_way",
        "riderLink.messageId": { $exists: true },
        "riderLink.deliveredAt": null,
        "riderLink.failedAt": null,
        "riderLink.sentAt": { $gt: new Date(now.getTime() - ASK_FOR_MS) },
      })
      .limit(BATCH)
      .exec();
    // Together, so a slow provider holds the order timers up once at most.
    await Promise.all(waiting.map((order) => this.check(order, now)));
  }

  private async check(order: OrderDocument, now: Date): Promise<void> {
    const messageId = order.riderLink?.messageId;
    if (!messageId) return;
    try {
      const status = await this.sms.deliveryStatus(messageId);
      if (status === "pending") return;
      const field = status === "delivered" ? "deliveredAt" : "failedAt";
      // Matching the message keeps an old answer off a newer resend.
      await this.orderModel
        .updateOne(
          { _id: order._id, "riderLink.messageId": messageId },
          { $set: { [`riderLink.${field}`]: now } },
        )
        .exec();
    } catch (error) {
      this.logger.warn(
        `Rider link status for ${String(order._id)} failed: ${(error as Error).message}`,
      );
    }
  }
}
