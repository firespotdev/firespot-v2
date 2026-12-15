import {
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  Inject,
  forwardRef,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { createHash } from "crypto";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { PaystackService } from "../users/services/paystack.service";
import { QRKitsService } from "../qr-kits/qr-kits.service";
import { QROrdersService } from "../qr-orders/qr-orders.service";
import { MerchantPlansService } from "../merchant-plans/merchant-plans.service";
import { SalesService } from "../sales/sales.service";
import { PLAN_REFERENCE_PREFIX } from "../merchant-plans/constants/plans";
import {
  PaystackWebhookEvent,
  PaystackWebhookEventDocument,
} from "../schemas/paystack-webhook-event.schema";
import { RefundsService } from "../payment-cases/refunds.service";
import { OrderPaymentService } from "../orders/order-payment.service";
import {
  BOOKING_REFERENCE_PREFIX,
  BookingPaymentService,
} from "../bookings/booking-payment.service";
import { OrderTimersService } from "../orders/order-timers.service";
import { BookingTimersService } from "../bookings/booking-timers.service";
import {
  BALANCE_REFERENCE_PREFIX,
  BookingBalanceService,
} from "../bookings/booking-balance.service";
import { DisputesService } from "../payment-cases/disputes.service";

const WEBHOOK_POLL_MS = 5_000;
const WEBHOOK_LOCK_TIMEOUT_MS = 5 * 60_000;
const WEBHOOK_MAX_ATTEMPTS = 10;
const WEBHOOK_BATCH_SIZE = 20;

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private webhookTimer?: ReturnType<typeof setInterval>;
  private drainingWebhookQueue = false;

  constructor(
    private paystackService: PaystackService,
    private qrKitsService: QRKitsService,
    private ordersService: QROrdersService,
    private merchantPlansService: MerchantPlansService,
    @Inject(forwardRef(() => SalesService))
    private salesService: SalesService,
    @InjectModel(PaystackWebhookEvent.name)
    private webhookEventModel: Model<PaystackWebhookEventDocument>,
    private refundsService: RefundsService,
    private disputesService: DisputesService,
    private orderPayments: OrderPaymentService,
    private bookingPayments: BookingPaymentService,
    private orderTimers: OrderTimersService,
    private bookingTimers: BookingTimersService,
    private bookingBalance: BookingBalanceService,
  ) {}

  onModuleInit() {
    this.webhookTimer = setInterval(
      () => void this.drainWebhookQueue(),
      WEBHOOK_POLL_MS,
    );
    this.webhookTimer.unref?.();
    void this.drainWebhookQueue();
  }

  onModuleDestroy() {
    if (this.webhookTimer) clearInterval(this.webhookTimer);
  }

  async handleWebhook(payload: any, signature: string, rawBody: string) {
    // Stays synchronous: a forged request must still be rejected with 401.
    const isValid = this.paystackService.verifyWebhookSignature(
      rawBody,
      signature,
    );
    if (!isValid) {
      throw new HttpException(
        "Invalid webhook signature",
        HttpStatus.UNAUTHORIZED,
      );
    }

    const eventKey = createHash("sha256").update(rawBody).digest("hex");
    const now = new Date();

    // Return 200 only after durable storage. If MongoDB is unavailable this
    // throws, Paystack receives a non-2xx response, and its own delivery retry
    // remains our final safety net.
    try {
      await this.webhookEventModel
        .updateOne(
          { eventKey },
          {
            $setOnInsert: {
              eventKey,
              event: payload?.event || "unknown",
              data: payload?.data || {},
              status: "pending",
              attempts: 0,
              nextAttemptAt: now,
            },
          },
          { upsert: true },
        )
        .exec();
    } catch (error: any) {
      // Concurrent upserts of the same delivery can race the unique index. A
      // duplicate-key result means the event is already safely persisted.
      if (error?.code !== 11000) throw error;
    }

    // Processing is intentionally detached from the HTTP response, but is no
    // longer in-memory-only: a crash leaves a retryable database record.
    void this.drainWebhookQueue();

    return { received: true };
  }

  private eligibleWebhookFilter(now: Date): Record<string, unknown> {
    return {
      $or: [
        {
          status: { $in: ["pending", "failed"] },
          nextAttemptAt: { $lte: now },
        },
        {
          status: "processing",
          lockedAt: {
            $lte: new Date(now.getTime() - WEBHOOK_LOCK_TIMEOUT_MS),
          },
        },
      ],
    };
  }

  private async claimNextWebhook(): Promise<PaystackWebhookEventDocument | null> {
    const now = new Date();
    return this.webhookEventModel
      .findOneAndUpdate(
        this.eligibleWebhookFilter(now) as any,
        {
          $set: { status: "processing", lockedAt: now },
          $inc: { attempts: 1 },
        },
        { returnDocument: "after", sort: { createdAt: 1 } },
      )
      .exec() as unknown as Promise<PaystackWebhookEventDocument | null>;
  }

  private async drainWebhookQueue() {
    if (this.drainingWebhookQueue) return;
    this.drainingWebhookQueue = true;
    try {
      for (let i = 0; i < WEBHOOK_BATCH_SIZE; i += 1) {
        const storedEvent = await this.claimNextWebhook();
        if (!storedEvent) break;
        await this.processStoredWebhook(storedEvent);
      }
    } catch (error) {
      this.logger.error(
        `Failed to drain Paystack webhook queue: ${error}`,
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.drainingWebhookQueue = false;
    }
  }

  private async processStoredWebhook(
    storedEvent: PaystackWebhookEventDocument,
  ) {
    try {
      await this.processEvent(storedEvent.event, storedEvent.data);
      await this.webhookEventModel
        .updateOne(
          { _id: storedEvent._id, status: "processing" },
          {
            $set: { status: "processed", processedAt: new Date() },
            $unset: { lockedAt: 1, lastError: 1 },
          },
        )
        .exec();
    } catch (error) {
      const attempts = storedEvent.attempts || 1;
      const exhausted = attempts >= WEBHOOK_MAX_ATTEMPTS;
      const retryDelayMs = Math.min(60_000, 1_000 * 2 ** (attempts - 1));
      const message = error instanceof Error ? error.message : String(error);

      await this.webhookEventModel
        .updateOne(
          { _id: storedEvent._id, status: "processing" },
          {
            $set: {
              status: exhausted ? "dead_letter" : "failed",
              nextAttemptAt: new Date(Date.now() + retryDelayMs),
              lastError: message.slice(0, 2_000),
            },
            $unset: { lockedAt: 1 },
          },
        )
        .exec();

      this.logger.error(
        `Paystack webhook ${storedEvent.eventKey} failed on attempt ${attempts}: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /**
   * Routes a verified webhook event. Separated from handleWebhook so the 200
   * can be returned before this runs. Every branch must stay idempotent —
   * Paystack redelivers.
   */
  private async processEvent(event: string, data: any) {
    if (event === "charge.success") {
      const reference = data.reference;

      // NOTE: the final branch is a catch-all for QR kit activation, so any
      // new payment type MUST be matched by prefix *before* it.
      if (reference && reference.startsWith("ORD-")) {
        await this.ordersService.verifyPayment(reference);
      } else if (reference && reference.startsWith(PLAN_REFERENCE_PREFIX)) {
        // charge.success carries no subscription_code and no email_token (and
        // `plan` is {}), so the subscription cannot be recorded from here —
        // subscription.create below is what does it.
        await this.merchantPlansService.verifyPayment(reference);
      } else if (reference && reference.startsWith("COL-")) {
        await this.salesService.confirmPaystackSale(reference, data);
      } else if (reference && reference.startsWith("CHK-")) {
        await this.orderPayments.confirmPayment(reference, data);
      } else if (reference && reference.startsWith(BALANCE_REFERENCE_PREFIX)) {
        await this.bookingBalance.confirmPaystack(reference, data);
      } else if (
        reference &&
        reference.startsWith(BOOKING_REFERENCE_PREFIX)
      ) {
        await this.bookingPayments.confirmPayment(reference, data);
      } else {
        await this.qrKitsService.completeActivationByWebhook(reference, data);
      }
    }

    if (event.startsWith("refund.")) {
      await this.refundsService.handleWebhook(event, data);
      await this.orderTimers.handleRefundWebhook(event, data);
      await this.bookingTimers.handleRefundWebhook(event, data);
    }

    if (event.startsWith("charge.dispute.")) {
      await this.disputesService.handleWebhook(event, data);
    }

    // ---- Subscription lifecycle (PRO / PRO MAX) ----
    const customerCode = data?.customer?.customer_code;

    if (event === "subscription.create") {
      // NOTE: subscription.create does NOT carry email_token, despite it being
      // required to disable the subscription later. ensureEmailToken() fetches
      // it on demand; disable/not_renew are the events that do carry it.
      await this.merchantPlansService.attachSubscriptionByCustomer(
        customerCode,
        data?.subscription_code,
        data?.email_token,
        { planCode: data?.plan?.plan_code, interval: data?.plan?.interval },
      );
      // The new subscription is live, so retire any it replaces (interval
      // switch or tier upgrade) — otherwise the merchant is billed twice.
      await this.merchantPlansService.supersedePreviousSubscriptions(
        customerCode,
        data?.subscription_code,
      );
    }

    // The three subscription-ending events mean different things and must not
    // be collapsed. Only a failed charge is a lapse; the other two fire when we
    // disable a subscription ourselves (upgrade supersede, or cancellation).
    // See docs/paystack_llm.md §4.

    // A renewal charge failed. Invoice payloads NEST the subscription, unlike
    // subscription.* events which carry the code at the top level.
    if (event === "invoice.payment_failed") {
      await this.merchantPlansService.handleSubscriptionLapse(
        customerCode,
        data?.subscription?.subscription_code,
      );
    }

    // Status changed to non-renewing: won't be charged again, but the paid
    // period runs to its end. A cancellation, not a lapse.
    if (event === "subscription.not_renew") {
      await this.merchantPlansService.markSubscriptionNonRenewing(
        customerCode,
        data?.subscription_code,
        data?.email_token,
      );
    }

    // The subscription is actually over (arrives at the next payment date).
    if (event === "subscription.disable") {
      await this.merchantPlansService.markSubscriptionEnded(
        customerCode,
        data?.subscription_code,
        data?.status,
      );
    }

    // Successful renewal invoice. invoice.update is the ONLY event Paystack
    // raises for a successful renewal — there is no invoice.payment_succeeded.
    // Paystack retries undelivered webhooks for 72 hours, so the invoice code
    // is passed through to dedupe repeat deliveries.
    if (event === "invoice.update") {
      if (data?.status === "success" || data?.paid === true) {
        await this.merchantPlansService.renewPeriod(
          customerCode,
          data?.invoice_code || data?.transaction?.reference || data?.reference,
          // Paystack's own renewal date beats recomputing it locally. The
          // sibling period_start/period_end are unreliable, so they are not
          // used — see docs/paystack_llm.md §3.
          data?.subscription?.next_payment_date,
          data?.subscription?.subscription_code,
        );
      }
    }
  }
}
