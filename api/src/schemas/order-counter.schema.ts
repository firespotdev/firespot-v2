import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** The last order number a shop used. */
@Schema({ collection: "order_counters" })
export class OrderCounter {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, unique: true })
  merchantId: Types.ObjectId;

  @Prop({ type: Number, default: 0 })
  seq: number;
}

export type OrderCounterDocument = OrderCounter & Document;
export const OrderCounterSchema = SchemaFactory.createForClass(OrderCounter);
