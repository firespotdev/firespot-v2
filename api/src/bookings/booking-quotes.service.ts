import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { CloudinaryService } from "../users/services/cloudinary.service";
import { heldBookingFields } from "./booking-draft";
import { BookingNotifier } from "./booking-notifier";
import { BookingPaymentService } from "./booking-payment.service";
import { quoteDeposit } from "./booking-rules";
import { BookingShopService } from "./booking-shop.service";
import {
  bookingWhen,
  formatBookingNumber,
  serviceSummary,
} from "./booking-view";
import type { AskQuoteDto, SendQuoteDto } from "./dto/booking-quote.dto";

/** How long the shop has to price a request, and the customer to pay it. */
export const QUOTE_WINDOW_MS = 24 * 60 * 60_000;
export const QUOTE_PHOTO_FOLDER = "flare/booking-quotes";

const ANSWERED = "This request was already answered";

const site = () =>
  (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(/\/+$/, "");

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/** The sooner of a day from now and the booking's start. */
const windowFrom = (now: Date, startsAt: Date) =>
  new Date(Math.min(now.getTime() + QUOTE_WINDOW_MS, startsAt.getTime()));

/**
 * Quote-first services: the customer asks for a price, the shop sends one,
 * and paying the deposit on it books the time.
 */
@Injectable()
export class BookingQuotesService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly shops: BookingShopService,
    private readonly payments: BookingPaymentService,
    private readonly notifier: BookingNotifier,
    private readonly cloudinary: CloudinaryService,
  ) {}

  /** A reference photo, stored before the request is sent. */
  uploadPhoto(buffer: Buffer): Promise<{ url: string }> {
    return this.cloudinary
      .uploadEvidence(buffer, QUOTE_PHOTO_FOLDER)
      .then(({ url }) => ({ url }));
  }

  async ask(customerId: string, dto: AskQuoteDto, now = new Date()) {
    if (customerId === dto.merchantId) {
      throw new ForbiddenException("You can't book your own shop");
    }
    const note = dto.note.trim();
    if (!note) throw new BadRequestException("Say what you need");
    const customer = await this.userModel
      .findById(customerId)
      .select("fullName fullPhoneNumber")
      .exec();
    if (!customer?.fullPhoneNumber) {
      throw new ForbiddenException("Add your phone number to book");
    }
    const shop = await this.shops.load(dto.merchantId);
    const services = await this.shops.pick(dto.merchantId, [dto.serviceId], {
      quote: true,
    });
    const startsAt = new Date(dto.startsAt);
    await this.shops.assertOpen(shop, services, startsAt, null);

    const sequence = await this.payments.nextSequence(shop.merchant._id);
    const booking = await this.bookingModel.create({
      ...heldBookingFields(shop, services, startsAt, null),
      customerUserId: customer._id,
      customerName: customer.fullName,
      customerPhone: customer.fullPhoneNumber,
      status: "asked",
      sequence,
      deposit: 0,
      askNote: note,
      askPhotos: dto.photos ?? [],
      requestedAt: now,
      respondBy: windowFrom(now, startsAt),
    });
    const who = customer.fullName || "A customer";
    await this.notifier.bookingChanged(booking, {
      shop: [
        "New quote request",
        `${who} wants a price for ${serviceSummary(booking.services)} on ${bookingWhen(startsAt, shop.timeZone)}.`,
      ],
    });
    return { id: String(booking._id), number: formatBookingNumber(sequence) };
  }

  async send(
    merchantId: string,
    bookingId: string,
    dto: SendQuoteDto,
    now = new Date(),
  ): Promise<BookingDocument> {
    const booking = await this.open(merchantId, bookingId);
    const total = dto.lines.reduce(
      (sum, line) => sum + line.quantity * line.price,
      0,
    );
    if (total <= 0) throw new BadRequestException("Add a price");
    const shop = await this.shops.load(merchantId);
    const deposit = quoteDeposit(total, shop.setup.deposit);
    if (deposit <= 0) {
      throw new UnprocessableEntityException(
        "Set a deposit in your booking setup to send quotes",
      );
    }
    if (!shop.canPayOnline) {
      throw new UnprocessableEntityException(
        "Set up payments to take deposits",
      );
    }
    if (booking.startsAt <= now) {
      throw new ConflictException("This booking time has already passed");
    }
    const validUntil = windowFrom(now, booking.startsAt);
    const lines = dto.lines.map(({ name, quantity, price }) => ({
      name: name.trim(),
      quantity,
      price,
    }));
    const quoted = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: "asked" },
        {
          $set: {
            status: "quoted",
            total,
            deposit,
            answerBy: validUntil,
            quote: { lines, total, sentAt: now, validUntil },
          },
          $unset: { respondBy: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!quoted) throw new ConflictException(ANSWERED);

    const from = shop.merchant.businessName?.trim() || "The shop";
    await this.notifier.remindCustomer(
      quoted,
      [
        `Quote from ${from}`,
        `${naira(total)} for ${serviceSummary(quoted.services)}. Pay the ${naira(deposit)} deposit by ${bookingWhen(validUntil, shop.timeZone)} to book it.`,
      ],
      { type: "booking.quote", link: `${site()}/book/${String(quoted._id)}` },
    );
    return quoted;
  }

  /** The shop's own request, still waiting for a price. */
  private async open(merchantId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException("Booking not found");
    }
    const booking = await this.bookingModel
      .findOne({
        _id: new Types.ObjectId(bookingId),
        merchantId: new Types.ObjectId(merchantId),
      })
      .exec();
    if (!booking) throw new NotFoundException("Booking not found");
    if (booking.status !== "asked") throw new ConflictException(ANSWERED);
    return booking;
  }
}
