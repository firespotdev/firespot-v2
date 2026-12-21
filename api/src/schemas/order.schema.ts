import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import type { ChangeRequest } from "../orders/order-change";
import type {
  DeliveredBy,
  FulfilmentMode,
  OrderStatus,
} from "../orders/order-state";

/** Money sent back through Paystack, in naira. */
export interface OrderRefund {
  status: "pending" | "processed" | "failed";
  amount: number;
  paystackRefundId?: number;
  requestedAt: Date;
  error?: string;
  tries?: number;
}

export const ORDER_STATUSES: OrderStatus[] = [
  "draft",
  "new",
  "preparing",
  "ready",
  "on_the_way",
  "completed",
  "cancelled",
  "archived",
];

/** One line on an order. productId is empty for a free-text item. */
@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: Types.ObjectId, ref: "Product" })
  productId?: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  imageUrl?: string;

  @Prop({ type: Object })
  selectedVariant?: Record<string, unknown>;

  @Prop({ required: true, min: 1 })
  quantity: number;

  /** Naira. */
  @Prop({ required: true, min: 0 })
  unitPrice: number;

  /** Naira. */
  @Prop({ required: true, min: 0 })
  lineTotal: number;
}
const OrderItemSchema = SchemaFactory.createForClass(OrderItem);

/** How the order reaches the customer. */
@Schema({ _id: false })
export class OrderFulfilment {
  /** Empty only on a draft that leaves the choice to the customer. */
  @Prop({ type: String, enum: ["delivery", "pickup"] })
  mode: FulfilmentMode;

  /** Not chosen yet until the seller picks it while preparing. */
  @Prop({ type: String, enum: ["self", "rider", "courier"], default: null })
  deliveredBy: DeliveredBy | null;

  @Prop()
  areaId?: string;

  @Prop()
  areaName?: string;

  @Prop()
  address?: string;

  @Prop({
    type: { riderId: Types.ObjectId, name: String, phone: String },
    _id: false,
  })
  rider?: { riderId?: Types.ObjectId; name: string; phone: string };

  @Prop()
  trackingNote?: string;
}
const OrderFulfilmentSchema = SchemaFactory.createForClass(OrderFulfilment);

/** An append-only event on the order. */
@Schema({ _id: false })
export class OrderTimelineEntry {
  @Prop({ required: true })
  type: string;

  @Prop({ required: true })
  at: Date;

  @Prop({ type: Object, required: true })
  actor: Record<string, unknown>;

  @Prop()
  note?: string;
}
const OrderTimelineEntrySchema =
  SchemaFactory.createForClass(OrderTimelineEntry);

/**
 * A remote order: placed by the customer at checkout, or created by the shop
 * and paid from a link, then delivered or picked up. See orders/order-state.ts.
 */
@Schema({ timestamps: true })
export class Order {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  /** Per shop, 1, 2, 3 …; shown as #001. */
  @Prop({ required: true })
  sequence: number;

  /** The location the order belongs to and reserves stock at. */
  @Prop({ type: Types.ObjectId, ref: "Spot", required: true })
  spotId: Types.ObjectId;

  @Prop({ type: String, enum: ["checkout", "seller"], required: true })
  source: "checkout" | "seller";

  @Prop({ type: Types.ObjectId, ref: "User", index: true })
  customerUserId?: Types.ObjectId;

  @Prop()
  customerName?: string;

  @Prop({ required: true })
  customerPhone: string;

  @Prop({ type: [OrderItemSchema], required: true })
  items: OrderItem[];

  @Prop({ type: OrderFulfilmentSchema, required: true })
  fulfilment: OrderFulfilment;

  @Prop({ type: String, enum: ORDER_STATUSES, required: true, index: true })
  status: OrderStatus;

  @Prop({ default: false })
  changePending: boolean;

  @Prop({ default: false })
  disputed: boolean;

  /** Naira. */
  @Prop({ required: true, min: 0 })
  subtotal: number;

  @Prop({ required: true, min: 0 })
  vatRate: number;

  @Prop({ required: true, min: 0 })
  vat: number;

  @Prop({ required: true, min: 0 })
  deliveryFee: number;

  @Prop({ required: true, min: 0 })
  total: number;

  /** The 4-digit handover code. Only the customer is shown it. */
  @Prop({ required: true, select: false })
  pin: string;

  /** The secret in the customer's handover QR. */
  @Prop({ required: true, select: false, unique: true })
  handoverToken: string;

  @Prop({ default: 0 })
  wrongPinTries: number;

  @Prop()
  pinLockedUntil?: Date;

  /** When a new order cancels itself if the shop hasn't confirmed it. */
  @Prop()
  confirmDeadline?: Date;

  @Prop()
  sentOutAt?: Date;

  @Prop()
  completedAt?: Date;

  @Prop({ type: Object })
  cancellation?: Record<string, unknown>;

  @Prop({ type: Object })
  handover?: Record<string, unknown>;

  /** The secret in the rider's handover link. One per order sent out with a rider. */
  @Prop({ select: false, unique: true, sparse: true })
  riderLinkToken?: string;

  /**
   * Who the rider link was made for and what became of its latest SMS. The
   * rider opening the link also counts as delivered.
   */
  @Prop({
    type: {
      phone: String,
      createdAt: Date,
      sentAt: Date,
      messageId: String,
      deliveredAt: Date,
      failedAt: Date,
    },
    _id: false,
  })
  riderLink?: {
    phone: string;
    createdAt: Date;
    sentAt?: Date;
    /** The SMS provider's id, to ask whether it arrived. */
    messageId?: string;
    deliveredAt?: Date;
    failedAt?: Date;
  };

  /** The secret in a seller-created order's payment link. */
  @Prop({ select: false, unique: true, sparse: true })
  payLinkToken?: string;

  /** A seller-created order's payment link: valid 24 hours from sending. */
  @Prop({
    type: {
      sentAt: Date,
      expiresAt: Date,
      customerChooses: Boolean,
      remindedAt: Date,
    },
    _id: false,
  })
  payLink?: {
    sentAt: Date;
    expiresAt: Date;
    customerChooses: boolean;
    /** When both sides were told the link is about to expire. */
    remindedAt?: Date;
  };

  /** The shop policies in force when the customer paid. */
  @Prop({ type: Object })
  policySnapshot?: Record<string, unknown>;

  /** The checkout this order was paid from. */
  @Prop({
    type: Types.ObjectId,
    ref: "OrderCheckout",
    unique: true,
    sparse: true,
  })
  checkoutId?: Types.ObjectId;

  /** The Paystack payment for the order. */
  @Prop({ index: true, sparse: true })
  paystackReference?: string;

  @Prop()
  paystackTransactionId?: number;

  @Prop()
  paidAt?: Date;

  /** Paystack's fee on the payment, in naira, when Paystack reported it. */
  @Prop()
  paystackFee?: number;

  /** How the customer paid: card, bank_transfer, ussd … */
  @Prop()
  paymentChannel?: string;

  /** The automatic refund when the order is cancelled. */
  @Prop({ type: Object })
  refund?: OrderRefund;

  /** The seller's latest change to a new order. One open at a time. */
  @Prop({ type: Object })
  changeRequest?: ChangeRequest;

  /** The difference refunded when a change applies. */
  @Prop({ type: Object })
  changeRefund?: OrderRefund;

  /** The sale written when the order is handed over. */
  @Prop({ type: Types.ObjectId, ref: "Sale" })
  saleId?: Types.ObjectId;

  @Prop({ type: [OrderTimelineEntrySchema], default: [] })
  timeline: OrderTimelineEntry[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type OrderDocument = Order & Document;
export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ merchantId: 1, sequence: 1 }, { unique: true });
OrderSchema.index({ merchantId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ customerUserId: 1, createdAt: -1 });
OrderSchema.index(
  { status: 1, confirmDeadline: 1 },
  { partialFilterExpression: { status: "new" } },
);
OrderSchema.index(
  { status: 1, "payLink.expiresAt": 1 },
  { partialFilterExpression: { status: "draft" } },
);
OrderSchema.index(
  { status: 1, sentOutAt: 1 },
  { partialFilterExpression: { status: "on_the_way" } },
);
OrderSchema.index(
  { status: 1, "changeRequest.deadline": 1 },
  { partialFilterExpression: { changePending: true } },
);
OrderSchema.index(
  { merchantId: 1, "cancellation.cause": 1, "cancellation.at": -1 },
  { partialFilterExpression: { status: "cancelled" } },
);
