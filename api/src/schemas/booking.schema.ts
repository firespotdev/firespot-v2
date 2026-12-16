import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import type { OrderRefund } from "./order.schema";

/**
 * held: the slot is kept while the customer pays the deposit.
 * expired: the hold ran out unpaid.
 * requested: paid, waiting for the shop to answer.
 * confirmed: the shop accepted, or confirms bookings at once.
 * suggested: the shop offered another time; the customer answers.
 * declined: the shop said no, or the customer turned the new time down.
 * unanswered: the shop, or the customer for a new time, didn't answer in time.
 * in_progress: the customer checked in; the balance is still to be paid.
 * done: finished and the balance is paid.
 * no_show: the customer didn't come; the shop keeps the deposit.
 * cancelled: called off after it was confirmed, by the shop or the customer.
 * asked: the customer asked a quote-first service for a price.
 * quoted: the shop sent a price; the customer pays the deposit to book.
 */
export const BOOKING_STATES = [
  "held",
  "expired",
  "requested",
  "confirmed",
  "suggested",
  "declined",
  "unanswered",
  "in_progress",
  "done",
  "no_show",
  "cancelled",
  "asked",
  "quoted",
] as const;
export type BookingState = (typeof BOOKING_STATES)[number];

/** States that keep the time taken, besides a hold that hasn't run out. */
export const TAKEN_STATES: BookingState[] = [
  "requested",
  "confirmed",
  "suggested",
  "in_progress",
];

/** How the customer was checked in. */
export const CHECK_IN_METHODS = ["qr", "pin", "no_pin"] as const;
export type CheckInMethod = (typeof CHECK_IN_METHODS)[number];

/** One payment towards the balance, by Paystack or in cash. */
@Schema({ _id: false })
export class BalancePayment {
  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ type: String, enum: ["paystack", "cash"], required: true })
  method: "paystack" | "cash";

  /** What reaches the shop after fees; cash has none. */
  @Prop({ min: 0 })
  net?: number;

  @Prop({ type: Types.ObjectId, ref: "Sale" })
  saleId?: Types.ObjectId;

  @Prop()
  reference?: string;

  @Prop({ required: true })
  paidAt: Date;

  /** Paystack's fee in naira, for the sale's fee split. */
  @Prop()
  paystackFee?: number;

  @Prop()
  channel?: string;

  @Prop()
  paystackTransactionId?: number;
}
const BalancePaymentSchema = SchemaFactory.createForClass(BalancePayment);

/** The balance the shop asked the customer to pay through Paystack. */
@Schema({ _id: false })
export class BalanceRequest {
  @Prop({ required: true, min: 0 })
  amount: number;

  /** The checkout the customer opened for this request, if any. */
  @Prop()
  reference?: string;

  @Prop()
  authorizationUrl?: string;

  /** When the customer's page last asked Paystack about the checkout. */
  @Prop()
  checkedAt?: Date;

  @Prop({ required: true })
  requestedAt: Date;
}
const BalanceRequestSchema = SchemaFactory.createForClass(BalanceRequest);

/**
 * One Paystack checkout for the balance. Each keeps its amount and its hold
 * on the daily limit, so a late webhook for an older one is still checked
 * and released correctly.
 */
@Schema({ _id: false })
export class BalanceAttempt {
  @Prop({ required: true })
  reference: string;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop()
  capReservationDay?: string;

  /** active until the payment becomes a sale or the checkout is dropped. */
  @Prop({ type: String, enum: ["active", "released"], default: "active" })
  capStatus: "active" | "released";
}
const BalanceAttemptSchema = SchemaFactory.createForClass(BalanceAttempt);

/** Why a shop turns a request down. */
export const DECLINE_REASONS = [
  "fully_booked",
  "staff_unavailable",
  "unclear",
  "other",
] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

/** Why a shop calls off a confirmed booking. */
export const SHOP_CANCEL_REASONS = [
  "not_available",
  "fully_booked",
  "service_dropped",
  "customer_asked",
  "other",
] as const;
export type ShopCancelReason = (typeof SHOP_CANCEL_REASONS)[number];

/** A deposit given back through its sale, once the deposit was a sale. */
@Schema({ _id: false })
export class DepositRefund {
  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ type: Types.ObjectId, ref: "Refund" })
  refundId?: Types.ObjectId;

  @Prop({ type: String, enum: ["shop", "policy"], required: true })
  by: "shop" | "policy";

  @Prop({ required: true })
  requestedAt: Date;
}
const DepositRefundSchema = SchemaFactory.createForClass(DepositRefund);

/** A new time the customer asked for inside the free-cancellation window. */
@Schema({ _id: false })
export class TimeChangeRequest {
  @Prop({ required: true })
  startsAt: Date;

  @Prop({ required: true })
  endsAt: Date;

  @Prop({ required: true })
  blockEndsAt: Date;

  @Prop({ required: true })
  requestedAt: Date;
}
const TimeChangeRequestSchema = SchemaFactory.createForClass(TimeChangeRequest);

/** One line of the price a shop quotes. */
@Schema({ _id: false })
export class QuoteLine {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true, min: 1 })
  quantity: number;

  /** The price of one, in naira. */
  @Prop({ required: true, min: 0 })
  price: number;
}
const QuoteLineSchema = SchemaFactory.createForClass(QuoteLine);

/** The price a shop sent for a quote-first service. */
@Schema({ _id: false })
export class BookingQuote {
  @Prop({ type: [QuoteLineSchema], required: true })
  lines: QuoteLine[];

  @Prop({ required: true, min: 0 })
  total: number;

  @Prop({ required: true })
  sentAt: Date;

  /** The customer pays the deposit by this, or the quote lapses. */
  @Prop({ required: true })
  validUntil: Date;
}
const BookingQuoteSchema = SchemaFactory.createForClass(BookingQuote);

/** Money sent back through Paystack, in naira. */
export type BookingRefund = OrderRefund;

@Schema({ _id: false })
export class BookedService {
  @Prop({ type: Types.ObjectId, ref: "Product", required: true })
  productId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  imageUrl?: string;

  @Prop({ required: true, min: 0 })
  price: number;

  @Prop({ required: true, min: 5 })
  durationMinutes: number;

  @Prop({ default: 0, min: 0 })
  gapMinutes: number;
}
const BookedServiceSchema = SchemaFactory.createForClass(BookedService);

/** A customer's appointment at a shop, from the slot hold onwards. */
@Schema({ timestamps: true, collection: "bookings" })
export class Booking {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  customerUserId: Types.ObjectId;

  @Prop()
  customerName?: string;

  @Prop({ required: true })
  customerPhone: string;

  /** The shop made it and texted the customer a deposit link. */
  @Prop()
  bookedByShop?: boolean;

  /** What the customer asked for, on a quote-first service. */
  @Prop()
  askNote?: string;

  /** Photos the customer sent with the ask. */
  @Prop({ type: [String], default: undefined })
  askPhotos?: string[];

  @Prop({ type: BookingQuoteSchema })
  quote?: BookingQuote;

  /** The shop's booking number, given once the booking is sent. */
  @Prop()
  sequence?: number;

  @Prop({ type: [BookedServiceSchema], required: true })
  services: BookedService[];

  /** The person the customer picked; none means anyone free. */
  @Prop()
  staffKey?: string;

  @Prop()
  staffName?: string;

  @Prop({ required: true, index: true })
  startsAt: Date;

  /** When the customer's visit ends. */
  @Prop({ required: true })
  endsAt: Date;

  /** When the shop is free again, after the last service's gap. */
  @Prop({ required: true, index: true })
  blockEndsAt: Date;

  @Prop({ required: true, min: 0 })
  total: number;

  @Prop({ required: true, min: 0 })
  deposit: number;

  @Prop({ type: String, enum: BOOKING_STATES, default: "held", index: true })
  status: BookingState;

  /** A held slot is given up after this unless the deposit is paid. */
  @Prop()
  holdExpiresAt?: Date;

  /** The shop answers a request by this time. */
  @Prop()
  respondBy?: Date;

  /** The current Paystack attempt. BKG-… */
  @Prop({ index: true, unique: true, sparse: true })
  paystackReference?: string;

  /** Earlier attempts. A late payment on one of them still sends the booking. */
  @Prop({ type: [String], default: [], index: true })
  previousReferences: string[];

  @Prop()
  authorizationUrl?: string;

  @Prop()
  failureReason?: string;

  @Prop()
  lastCheckedAt?: Date;

  @Prop()
  depositPaidAt?: Date;

  @Prop()
  capReservationDay?: string;

  @Prop()
  capReservationAmount?: number;

  @Prop({ type: String, enum: ["active", "released"] })
  capReservationStatus?: "active" | "released";

  @Prop()
  requestedAt?: Date;

  @Prop()
  confirmedAt?: Date;

  @Prop()
  paystackFee?: number;

  @Prop()
  paystackTransactionId?: number;

  @Prop()
  paymentChannel?: string;

  /** The time the customer first asked for, once the shop suggests another. */
  @Prop()
  requestedStartsAt?: Date;

  @Prop()
  suggestedAt?: Date;

  /** The customer answers a suggested time by this. */
  @Prop()
  answerBy?: Date;

  @Prop({ type: String, enum: DECLINE_REASONS })
  declineReason?: DeclineReason;

  @Prop()
  declineNote?: string;

  @Prop({ type: String, enum: ["shop", "customer"] })
  closedBy?: "shop" | "customer";

  @Prop()
  closedAt?: Date;

  /** The deposit sent back after a decline or no answer. */
  @Prop({ type: Object })
  refund?: BookingRefund;

  /** The deposit's sale, written when the booking is confirmed. */
  @Prop({ type: Types.ObjectId, ref: "Sale" })
  saleId?: Types.ObjectId;

  /** The 4-digit check-in code. Only the customer is shown it. */
  @Prop({ select: false })
  pin?: string;

  /** The secret in the customer's arrival QR. */
  @Prop({ select: false, unique: true, sparse: true })
  checkInToken?: string;

  @Prop({ default: 0 })
  wrongPinTries: number;

  @Prop()
  pinLockedUntil?: Date;

  @Prop()
  checkedInAt?: Date;

  @Prop({ type: String, enum: CHECK_IN_METHODS })
  checkInMethod?: CheckInMethod;

  /** Minutes the shop added with +30 min while the visit ran over. */
  @Prop({ default: 0 })
  extendedMinutes: number;

  @Prop({ type: [BalancePaymentSchema], default: [] })
  balancePayments: BalancePayment[];

  @Prop({ type: BalanceRequestSchema })
  balanceRequest?: BalanceRequest;

  /** Every balance checkout, so a late webhook still finds the booking. */
  @Prop({ type: [BalanceAttemptSchema], default: [] })
  balanceAttempts: BalanceAttempt[];

  @Prop()
  doneAt?: Date;

  @Prop()
  noShowAt?: Date;

  @Prop({ type: String, enum: SHOP_CANCEL_REASONS })
  cancelReason?: ShopCancelReason;

  /** The customer cancelled too late, so the shop keeps the deposit. */
  @Prop()
  depositKept?: boolean;

  @Prop({ type: DepositRefundSchema })
  depositRefund?: DepositRefund;

  @Prop({ type: TimeChangeRequestSchema })
  timeChange?: TimeChangeRequest;

  /** Reminders sent: the day before (24 hours) and soon (2 hours). */
  @Prop()
  remindedDayAt?: Date;

  @Prop()
  remindedSoonAt?: Date;

  /** The message sent when the customer is 10 minutes late. */
  @Prop()
  lateNoticeAt?: Date;

  @Prop()
  feedbackAskedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type BookingDocument = Booking & Document;
export const BookingSchema = SchemaFactory.createForClass(Booking);

BookingSchema.index({ merchantId: 1, startsAt: 1, status: 1 });
BookingSchema.index({ customerUserId: 1, createdAt: -1 });
BookingSchema.index({ status: 1, respondBy: 1 });
BookingSchema.index({ status: 1, answerBy: 1 });
BookingSchema.index({ status: 1, startsAt: 1 });
BookingSchema.index({ status: 1, doneAt: 1 });
BookingSchema.index({ "balanceAttempts.reference": 1 }, { sparse: true });
BookingSchema.index(
  { merchantId: 1, sequence: 1 },
  { unique: true, partialFilterExpression: { sequence: { $exists: true } } },
);
