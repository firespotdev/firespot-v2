import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** One person reposting one published post. A repost lifts the post in Latest. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class PostRepost extends Document {
  @Prop({ type: Types.ObjectId, ref: "Post", required: true })
  postId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  createdAt?: Date;
}

export const PostRepostSchema = SchemaFactory.createForClass(PostRepost);
export type PostRepostDocument = PostRepost & Document;

// One repost per person per post; the feed reads the newest first.
PostRepostSchema.index({ postId: 1, userId: 1 }, { unique: true });
PostRepostSchema.index({ createdAt: -1 });
