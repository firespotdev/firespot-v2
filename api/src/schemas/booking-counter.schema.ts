import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** The last booking number a shop used. */
@Schema({ collection: "booking_counters" })
export class BookingCounter {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, unique: true })
  merchantId: Types.ObjectId;

  @Prop({ type: Number, default: 0 })
  seq: number;
}

export type BookingCounterDocument = BookingCounter & Document;
export const BookingCounterSchema =
  SchemaFactory.createForClass(BookingCounter);
