import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { EventsGateway } from "../events/events/events.gateway";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";
import { customerSms, plainSms } from "../services/sms/customer-sms";
import { SmsService } from "../services/sms/sms.service";
import { OrderDocument } from "../schemas/order.schema";
import { formatOrderNumber } from "./order-money";

const userRoom = (userId: Types.ObjectId | string) => `user-${String(userId)}`;

/**
 * Tells the shop and the customer about an order: a live update for open
 * screens and a push, plus an SMS to the customer. A message that fails never
 * undoes the order change itself.
 */
@Injectable()
export class OrderNotifier {
  private readonly logger = new Logger(OrderNotifier.name);

  constructor(
    private readonly eventsGateway: EventsGateway,
    private readonly firebaseService: FirebaseService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly smsService: SmsService,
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

  /** Sends one SMS; false when it couldn't be sent. */
  async text(phone: string | undefined, message: string): Promise<boolean> {
    return (await this.send(phone, message)).sent;
  }

  /** Sends one SMS, with the provider's id to ask about its delivery. */
  async send(
    phone: string | undefined,
    message: string,
  ): Promise<{ sent: boolean; messageId?: string }> {
    if (!phone) return { sent: false };
    try {
      const result = (await this.smsService.sendSms(
        phone,
        plainSms(message),
      )) as { message_id?: string | number } | undefined;
      const id = result?.message_id;
      return { sent: true, messageId: id ? String(id) : undefined };
    } catch (error) {
      this.logger.warn(`Order SMS failed: ${(error as Error).message}`);
      return { sent: false };
    }
  }

  /** The customer's push as an SMS, or the event's own SMS wording. */
  textCustomer(
    order: Pick<OrderDocument, "customerPhone">,
    message: Message,
    sms = customerSms(message),
  ): Promise<boolean> {
    return this.text(order.customerPhone, sms);
  }

  /**
   * A live update to both sides, plus a push to whoever has a message, and an
   * SMS for the customer. The text is written per event by the caller.
   */
  async orderChanged(
    order: OrderDocument,
    messages: {
      customer?: Message;
      customerSms?: string;
      seller?: Message;
    } = {},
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
    if (!messages.customer) return;
    // Not awaited: the shop's tap shouldn't wait on the SMS provider.
    void this.textCustomer(order, messages.customer, messages.customerSms);
    if (order.customerUserId) {
      await this.push(order.customerUserId, ...messages.customer, data);
    }
  }
}

/** A push title and body. */
export type Message = [title: string, body: string];
