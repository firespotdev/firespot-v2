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
 */
export const BOOKING_STATES = [
  "held",
  "expired",
  "requested",
  "confirmed",
  "suggested",
  "declined",
  "unanswered",
] as const;
export type BookingState = (typeof BOOKING_STATES)[number];

/** States that keep the time taken, besides a hold that hasn't run out. */
export const TAKEN_STATES: BookingState[] = [
  "requested",
  "confirmed",
  "suggested",
];

/** Why a shop turns a request down. */
export const DECLINE_REASONS = [
  "fully_booked",
  "staff_unavailable",
  "unclear",
  "other",
] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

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

  createdAt?: Date;
  updatedAt?: Date;
}

export type BookingDocument = Booking & Document;
export const BookingSchema = SchemaFactory.createForClass(Booking);

BookingSchema.index({ merchantId: 1, startsAt: 1, status: 1 });
BookingSchema.index({ customerUserId: 1, createdAt: -1 });
BookingSchema.index({ status: 1, respondBy: 1 });
BookingSchema.index({ status: 1, answerBy: 1 });
BookingSchema.index(
  { merchantId: 1, sequence: 1 },
  { unique: true, partialFilterExpression: { sequence: { $exists: true } } },
);
