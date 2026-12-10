import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** A delivery rider the shop has saved, offered in Who's delivering. */
@Schema({ timestamps: true })
export class OrderRider {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  /** International format, e.g. +2348023456789. */
  @Prop({ required: true })
  phone: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export type OrderRiderDocument = OrderRider & Document;
export const OrderRiderSchema = SchemaFactory.createForClass(OrderRider);

OrderRiderSchema.index({ merchantId: 1, phone: 1 }, { unique: true });
