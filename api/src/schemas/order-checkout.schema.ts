import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import type { FulfilmentMode } from "../orders/order-state";

export type CheckoutStatus = "pending" | "paid" | "failed" | "expired";

@Schema({ _id: false })
export class CheckoutItem {
  @Prop({ type: Types.ObjectId, ref: "Product", required: true })
  productId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop()
  imageUrl?: string;

  @Prop({ type: [String], default: [] })
  valueIds: string[];

  @Prop()
  variantLabel?: string;

  @Prop({ required: true, min: 1 })
  quantity: number;

  @Prop({ required: true, min: 0 })
  unitPrice: number;

  @Prop({ required: true, min: 0 })
  lineTotal: number;
}
const CheckoutItemSchema = SchemaFactory.createForClass(CheckoutItem);

@Schema({ _id: false })
export class CheckoutFulfilment {
  @Prop({ type: String, enum: ["delivery", "pickup"], required: true })
  mode: FulfilmentMode;

  @Prop()
  areaId?: string;

  @Prop()
  areaName?: string;

  @Prop()
  address?: string;
}
const CheckoutFulfilmentSchema =
  SchemaFactory.createForClass(CheckoutFulfilment);

/**
 * A customer's priced cart waiting for payment. The handover creates the order
 * only once Paystack confirms the money, so this holds everything until then,
 * and unpaid ones never use up an order number.
 */
@Schema({ timestamps: true, collection: "order_checkouts" })
export class OrderCheckout {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  customerUserId: Types.ObjectId;

  @Prop()
  customerName?: string;

  @Prop({ required: true })
  customerPhone: string;

  /** The location the order will belong to and take stock from. */
  @Prop({ type: Types.ObjectId, ref: "Spot", required: true })
  spotId: Types.ObjectId;

  @Prop({ type: [CheckoutItemSchema], required: true })
  items: CheckoutItem[];

  @Prop({ type: CheckoutFulfilmentSchema, required: true })
  fulfilment: CheckoutFulfilment;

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

  @Prop({
    type: String,
    enum: ["pending", "paid", "failed", "expired"],
    default: "pending",
    index: true,
  })
  status: CheckoutStatus;

  /** The current Paystack attempt. CHK-… */
  @Prop({ index: true, unique: true, sparse: true })
  paystackReference?: string;

  /** Earlier attempts. A late payment on one of them still makes the order. */
  @Prop({ type: [String], default: [], index: true })
  previousReferences: string[];

  @Prop()
  authorizationUrl?: string;

  @Prop()
  channel?: string;

  @Prop()
  failureReason?: string;

  /** The day's collection limit held for this payment until it settles. */
  @Prop()
  capReservationDay?: string;

  @Prop()
  capReservationAmount?: number;

  @Prop({ type: String, enum: ["active", "released"] })
  capReservationStatus?: "active" | "released";

  @Prop()
  lastCheckedAt?: Date;

  @Prop()
  paidAt?: Date;

  @Prop({ type: Types.ObjectId, ref: "Order" })
  orderId?: Types.ObjectId;

  /** The seller-created order this pays, when it came from a payment link. */
  @Prop({ type: Types.ObjectId, ref: "Order", index: true })
  draftOrderId?: Types.ObjectId;

  /** Unpaid checkouts stop being payable after this. */
  @Prop({ required: true })
  expiresAt: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type OrderCheckoutDocument = OrderCheckout & Document;
export const OrderCheckoutSchema = SchemaFactory.createForClass(OrderCheckout);

OrderCheckoutSchema.index({ status: 1, expiresAt: 1 });
OrderCheckoutSchema.index({ status: 1, paidAt: 1, merchantId: 1 });
