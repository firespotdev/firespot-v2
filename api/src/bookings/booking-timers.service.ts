import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { verifiedPayment } from "../orders/order-payment.service";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { PaystackService } from "../users/services/paystack.service";
import { BookingBalanceService } from "./booking-balance.service";
import { BookingDecisionsService } from "./booking-decisions.service";
import { BookingMoneyService } from "./booking-money.service";
import { BookingPaymentService } from "./booking-payment.service";
import { BookingRemindersService } from "./booking-reminders.service";
import { BookingRefunder } from "./booking-refunder";

const TICK_MS = 60_000;
const BATCH = 50;
/** An unpaid hold is checked with Paystack this long after it ran out. */
const LAPSE_GRACE_MS = 15 * 60_000;

/**
 * The clock behind bookings: unanswered requests and suggested times close
 * with a refund, failed refunds and missing deposit sales are tried again,
 * and an unpaid hold gives back its share of the daily limit.
 */
@Injectable()
export class BookingTimersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingTimersService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly decisions: BookingDecisionsService,
    private readonly money: BookingMoneyService,
    private readonly refunder: BookingRefunder,
    private readonly payments: BookingPaymentService,
    private readonly paystack: PaystackService,
    private readonly reminders: BookingRemindersService,
    private readonly balance: BookingBalanceService,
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
      await this.decisions.closeUnanswered(now);
      await this.money.retryMissingSales();
      await this.refunder.retryFailed();
      await this.lapseUnpaidHolds(now);
      await this.balance.retryMissingSales();
      await this.reminders.run(now);
    } catch (error) {
      this.logger.error(`Booking timers failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** A deposit paid after all still sends the booking; otherwise the hold goes. */
  async lapseUnpaidHolds(now: Date): Promise<void> {
    const lapsed = await this.bookingModel
      .find({
        status: "held",
        depositPaidAt: null,
        capReservationStatus: "active",
        holdExpiresAt: { $lte: new Date(now.getTime() - LAPSE_GRACE_MS) },
      })
      .limit(BATCH)
      .exec();
    for (const booking of lapsed) {
      const reference = booking.paystackReference;
      const verified = reference
        ? await verifiedPayment(this.paystack, reference)
        : null;
      // Paystack out of reach: ask again on the next tick.
      if (reference && !verified) continue;
      if (reference && verified?.status === "success") {
        await this.payments.confirmPayment(reference, verified);
      } else {
        await this.money.releaseHold(booking);
      }
    }
  }

  /** Paystack's word on a deposit refund. */
  handleRefundWebhook(
    event: string,
    data: { id?: number; transaction?: { reference?: string } | number },
  ): Promise<void> {
    return this.refunder.handleWebhook(event, data);
  }
}
