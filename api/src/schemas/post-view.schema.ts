import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

/** One person having opened one published post. It turns off that post's ring. */
@Schema({ timestamps: { createdAt: "viewedAt", updatedAt: false } })
export class PostView extends Document {
  @Prop({ type: Types.ObjectId, ref: "Post", required: true })
  postId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  userId: Types.ObjectId;

  viewedAt?: Date;
}

export const PostViewSchema = SchemaFactory.createForClass(PostView);
export type PostViewDocument = PostView & Document;

// One view per person per post, looked up by the viewer.
PostViewSchema.index({ userId: 1, postId: 1 }, { unique: true });
