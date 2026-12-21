import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { EventsGateway } from "../events/events/events.gateway";
import { BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { FirebaseService } from "../services/firebase/firebase.service";
import { customerSms } from "../services/sms/customer-sms";
import { SmsService } from "../services/sms/sms.service";
import { bookingState, formatBookingNumber } from "./booking-view";

/** A push title and body. */
export type BookingMessage = [title: string, body: string];

const userRoom = (userId: Types.ObjectId | string) => `user-${String(userId)}`;

/**
 * Tells the shop and the customer about a booking: a live update for open
 * screens and a push, plus an SMS to the customer. A message that fails never
 * undoes the booking change itself.
 */
@Injectable()
export class BookingNotifier {
  private readonly logger = new Logger(BookingNotifier.name);

  constructor(
    private readonly eventsGateway: EventsGateway,
    private readonly firebaseService: FirebaseService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly smsService: SmsService,
  ) {}

  /**
   * A reminder to the customer by push and SMS, the same words in both. The
   * SMS carries the link, if any, since it opens outside the app.
   */
  async remindCustomer(
    booking: BookingDocument,
    message: BookingMessage,
    options: { type: string; link?: string },
  ): Promise<void> {
    await this.push(booking.customerUserId, message, {
      type: options.type,
      bookingId: String(booking._id),
    });
    await this.text(booking, message, options.link);
  }

  private async text(
    booking: BookingDocument,
    message: BookingMessage,
    link?: string,
  ): Promise<void> {
    if (!booking.customerPhone) return;
    try {
      await this.smsService.sendSms(
        booking.customerPhone,
        customerSms(message, link),
      );
    } catch (error) {
      this.logger.warn(`Booking SMS failed: ${(error as Error).message}`);
    }
  }

  async bookingChanged(
    booking: BookingDocument,
    messages: {
      customer?: BookingMessage;
      /** Opens from the SMS. */
      customerLink?: string;
      shop?: BookingMessage;
    } = {},
  ): Promise<void> {
    const summary = {
      id: String(booking._id),
      number: formatBookingNumber(booking.sequence),
      status: bookingState(booking),
    };
    this.emit(booking.merchantId, summary);
    this.emit(booking.customerUserId, summary);
    const data = { type: "booking.updated", bookingId: summary.id };
    if (messages.shop) {
      await this.push(booking.merchantId, messages.shop, data);
    }
    if (messages.customer) {
      // Not awaited: the tap behind this shouldn't wait on the SMS provider.
      void this.text(booking, messages.customer, messages.customerLink);
      await this.push(booking.customerUserId, messages.customer, data);
    }
  }

  /**
   * Bookings / New request alert: the banner a shop's open app shows when a
   * request lands. `line` is "2 services . Thu 10:00 AM".
   */
  async newRequest(booking: BookingDocument, line: string): Promise<void> {
    const server = this.eventsGateway.server;
    if (!server) return;
    const customer = await this.userModel
      .findById(booking.customerUserId)
      .select("profilePhotoUrl")
      .lean<{ profilePhotoUrl?: string }>()
      .exec()
      .catch(() => null);
    server
      .to([userRoom(booking.merchantId), String(booking.merchantId)])
      .emit("booking.requested", {
        id: String(booking._id),
        line,
        photoUrl: customer?.profilePhotoUrl,
      });
  }

  private emit(userId: Types.ObjectId, payload: unknown) {
    const server = this.eventsGateway.server;
    if (!server) return;
    // The merchant dashboard listens in the shop's own room. One call so a
    // socket in both rooms gets the event once.
    server
      .to([userRoom(userId), String(userId)])
      .emit("booking.updated", payload);
  }

  private async push(
    userId: Types.ObjectId,
    [title, body]: BookingMessage,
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
      this.logger.warn(`Booking push failed: ${(error as Error).message}`);
    }
  }
}
