import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export const POST_COMMENT_MAX = 300;

/** A comment on a published post, by a customer or a shop. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class PostComment extends Document {
  @Prop({ type: Types.ObjectId, ref: "Post", required: true })
  postId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  authorId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: POST_COMMENT_MAX })
  text: string;

  createdAt?: Date;
}

export const PostCommentSchema = SchemaFactory.createForClass(PostComment);
export type PostCommentDocument = PostComment & Document;

PostCommentSchema.index({ postId: 1, createdAt: -1 });
