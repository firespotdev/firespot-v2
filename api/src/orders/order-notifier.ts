import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { EventsGateway } from "../events/events/events.gateway";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";
import { OrderDocument } from "../schemas/order.schema";
import { formatOrderNumber } from "./order-money";

const userRoom = (userId: Types.ObjectId | string) => `user-${String(userId)}`;

/**
 * Tells the shop and the customer about an order: a live update for open
 * screens and a push. A failed push never undoes the order change itself.
 */
@Injectable()
export class OrderNotifier {
  private readonly logger = new Logger(OrderNotifier.name);

  constructor(
    private readonly eventsGateway: EventsGateway,
    private readonly firebaseService: FirebaseService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  emit(userId: Types.ObjectId | string, event: string, payload: unknown) {
    const server = this.eventsGateway.server;
    if (!server) return;
    // The merchant dashboard listens in the shop's own room. One call so a
    // socket in both rooms gets the event once.
    server.to([userRoom(userId), String(userId)]).emit(event, payload);
  }

  async push(
    userId: Types.ObjectId | string,
    title: string,
    body: string,
    data: Record<string, string>,
  ) {
    try {
      const user = await this.userModel
        .findById(userId)
        .select("fcmTokens")
        .lean<{ fcmTokens?: string[] }>()
        .exec();
      await this.firebaseService.sendPushNotification(
        user?.fcmTokens ?? [],
        title,
        body,
        data,
      );
    } catch (error) {
      this.logger.warn(`Order push failed: ${(error as Error).message}`);
    }
  }

  /**
   * A live update to both sides, plus a push to whoever has a message. The
   * text is written per event by the caller.
   */
  async orderChanged(
    order: OrderDocument,
    messages: { customer?: Message; seller?: Message } = {},
  ): Promise<void> {
    const summary = {
      id: String(order._id),
      number: formatOrderNumber(order.sequence),
      status: order.status,
    };
    this.emit(order.merchantId, "order.updated", summary);
    if (order.customerUserId) {
      this.emit(order.customerUserId, "order.updated", summary);
    }
    const data = { type: "order.updated", orderId: summary.id };
    if (messages.seller) {
      await this.push(order.merchantId, ...messages.seller, data);
    }
    if (messages.customer && order.customerUserId) {
      await this.push(order.customerUserId, ...messages.customer, data);
    }
  }
}

/** A push title and body. */
type Message = [title: string, body: string];
