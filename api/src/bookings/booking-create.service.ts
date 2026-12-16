import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import {
  MerchantCustomer,
  MerchantCustomerDocument,
} from "../schemas/merchant-customer.schema";
import { SmsService } from "../services/sms/sms.service";
import { heldBookingFields, keepIfFirst } from "./booking-draft";
import { BookingPaymentService } from "./booking-payment.service";
import { bookingDeposit } from "./booking-rules";
import { BookingShopService, type BookingShop } from "./booking-shop.service";
import {
  bookingState,
  bookingWhen,
  formatBookingNumber,
  LINK_HOLD_MS,
  serviceSummary,
} from "./booking-view";
import type { CreateShopBookingDto } from "./dto/shop-booking.dto";

const site = () =>
  (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(/\/+$/, "");

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

interface CustomerRecord {
  name: string;
  phoneNumber: string;
  userId?: Types.ObjectId;
}

/**
 * A booking the shop makes for one of its customers. The time is held while
 * the customer pays the deposit from a link the shop's text carries.
 */
@Injectable()
export class BookingCreateService {
  private readonly logger = new Logger(BookingCreateService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(MerchantCustomer.name)
    private readonly customerModel: Model<MerchantCustomerDocument>,
    private readonly shops: BookingShopService,
    private readonly payments: BookingPaymentService,
    private readonly sms: SmsService,
  ) {}

  async create(
    merchantId: string,
    dto: CreateShopBookingDto,
    now = new Date(),
  ) {
    const customer = await this.customer(merchantId, dto.customerId);
    const shop = await this.shops.load(merchantId);
    const services = await this.shops.pick(merchantId, dto.serviceIds);
    const startsAt = new Date(dto.startsAt);
    const deposit = bookingDeposit(services, shop.setup.deposit);
    if (deposit > 0 && !shop.canPayOnline) {
      throw new UnprocessableEntityException(
        "Set up payments to take deposits",
      );
    }
    await this.shops.assertOpen(shop, services, startsAt, null);

    const held = await this.bookingModel.create({
      ...heldBookingFields(shop, services, startsAt, null),
      customerUserId: customer.userId,
      customerName: customer.name,
      customerPhone: customer.phoneNumber,
      bookedByShop: true,
      deposit,
      holdExpiresAt: new Date(now.getTime() + LINK_HOLD_MS),
    });
    await keepIfFirst(this.shops, this.bookingModel, shop, held);

    const booking = deposit === 0 ? await this.payments.send(held, now) : held;
    const texted = await this.text(shop, booking);
    return {
      id: String(booking._id),
      number: formatBookingNumber(booking.sequence),
      status: bookingState(booking, now),
      deposit,
      holdExpiresAt: booking.holdExpiresAt,
      texted,
    };
  }

  /** One of the shop's own customers, with the account bookings belong to. */
  private async customer(
    merchantId: string,
    recordId: string,
  ): Promise<CustomerRecord & { userId: Types.ObjectId }> {
    if (!Types.ObjectId.isValid(recordId)) {
      throw new NotFoundException("Customer not found");
    }
    const record = await this.customerModel
      .findOne({
        _id: new Types.ObjectId(recordId),
        merchantId: new Types.ObjectId(merchantId),
      })
      .lean<CustomerRecord>()
      .exec();
    if (!record) throw new NotFoundException("Customer not found");
    if (!record.userId || !record.phoneNumber) {
      throw new UnprocessableEntityException(
        "Add this customer's phone number to book them in",
      );
    }
    if (String(record.userId) === merchantId) {
      throw new ForbiddenException("You can't book your own shop");
    }
    return { ...record, userId: record.userId };
  }

  /**
   * Texts the customer what was booked and, with a deposit, where to pay it.
   * A failed text never undoes the booking; the shop is told instead.
   */
  private async text(
    shop: BookingShop,
    booking: BookingDocument,
  ): Promise<boolean> {
    const from = shop.merchant.businessName?.trim() || "A shop";
    const what = serviceSummary(booking.services);
    const when = bookingWhen(booking.startsAt, shop.timeZone);
    const id = String(booking._id);
    const rest =
      booking.status === "held" && booking.holdExpiresAt
        ? `Pay the ${naira(booking.deposit)} deposit by ${bookingWhen(booking.holdExpiresAt, shop.timeZone)} to keep it: ${site()}/book/${id}`
        : `See your booking: ${site()}/activity/bookings/${id}`;
    try {
      await this.sms.sendSms(
        booking.customerPhone,
        `Firespot: ${from} booked you in for ${what} on ${when}. ${rest}`,
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `Booking link SMS failed for ${id}: ${(error as Error).message}`,
      );
      return false;
    }
  }
}
