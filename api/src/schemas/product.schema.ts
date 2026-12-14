import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export const PRODUCT_KINDS = ["ITEM", "SERVICE"] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
export const BOOKING_STATUSES = ["BOOKABLE", "PAUSED", "QUOTE_FIRST"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

@Schema({ timestamps: true })
export class Product extends Document {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  @Prop({ required: true, index: true })
  name: string;

  @Prop()
  description?: string;

  @Prop({ required: true })
  price: number;

  // Original price shown struck through; a discount exists only when it is
  // above `price`. Applies to the base price, never to option prices.
  @Prop({ type: Number, default: null })
  compareAtPrice?: number | null;

  @Prop()
  imageUrl?: string;

  @Prop({ type: Types.ObjectId, ref: 'ProductCategory', index: true })
  categoryId: Types.ObjectId;

  @Prop({ default: false, index: true })
  isArchived: boolean;

  /** An item is sold and delivered; a service is booked for a time. */
  @Prop({ type: String, enum: PRODUCT_KINDS, default: "ITEM", index: true })
  kind?: ProductKind;

  /** Services only: how long one booking takes. */
  @Prop({ type: Number, min: 5 })
  durationMinutes?: number;

  /** Services only: time kept free after a booking, e.g. to clean up. */
  @Prop({ type: Number, min: 0 })
  gapMinutes?: number;

  @Prop({ type: String, enum: BOOKING_STATUSES })
  bookingStatus?: BookingStatus;

  /** Services only: a fixed deposit that replaces the shop's own rule. */
  @Prop({ type: Number, min: 0, default: undefined })
  depositAmount?: number | null;

  @Prop()
  archivedAt?: Date;

  @Prop({ type: [{ id: String, name: String, values: [{ id: String, value: String }] }], default: [] })
  options?: Array<{
    id: string;
    name: string;
    values: Array<{ id: string; value: string }>;
  }>;

  @Prop({ type: [{ combinationKey: String, optionValueIds: [String], price: Number }], default: [] })
  variantPriceOverrides?: Array<{
    combinationKey: string;
    optionValueIds: string[];
    price: number;
  }>;

  /** Option combinations the merchant does not sell. */
  @Prop({ type: [String], default: [] })
  excludedVariantKeys?: string[];

  @Prop({
    type: [{
      size: String,
      color: String,
      price: Number,
    }],
    default: [],
  })
  variants?: Array<{
    size?: string;
    color?: string;
    price?: number;
  }>;

  /** Weight in kg, needed before courier delivery can be offered. */
  @Prop({ type: Number, min: 0 })
  weightKg?: number | null;

  /**
   * How many are available at each of the shop's locations (spots). A
   * location with no entry hasn't had its stock set yet.
   */
  @Prop({
    type: [
      {
        spotId: { type: Types.ObjectId, ref: "Spot", required: true },
        quantity: { type: Number, required: true, min: 0 },
        _id: false,
      },
    ],
    default: undefined,
  })
  stock?: Array<{ spotId: Types.ObjectId; quantity: number }>;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ProductSchema = SchemaFactory.createForClass(Product);
export type ProductDocument = Product & Document;

ProductSchema.index({ merchantId: 1, categoryId: 1, isArchived: 1 });
ProductSchema.index({ merchantId: 1, name: "text", description: "text" });
