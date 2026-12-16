import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** Time a shop blocked off on its calendar: nobody can book it. */
@Schema({ collection: "booking_blocks", timestamps: true })
export class BookingBlock {
  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  merchantId: Types.ObjectId;

  @Prop({ required: true })
  startsAt: Date;

  @Prop({ required: true })
  endsAt: Date;

  /** Blocked with Block the whole day rather than a From and To time. */
  @Prop({ default: false })
  wholeDay: boolean;
}

export type BookingBlockDocument = BookingBlock & Document;
export const BookingBlockSchema = SchemaFactory.createForClass(BookingBlock);
BookingBlockSchema.index({ merchantId: 1, startsAt: 1, endsAt: 1 });
