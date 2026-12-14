import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export const CHAT_MESSAGE_MAX = 2000;
export const CHAT_MESSAGE_TYPES = [
  "text",
  "image",
  "file",
  "location",
] as const;
export type ChatMessageType = (typeof CHAT_MESSAGE_TYPES)[number];

@Schema({ _id: false })
export class ChatAttachment {
  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  publicId: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  size: number;

  @Prop({ required: true })
  mimeType: string;
}

@Schema({ _id: false })
export class ChatLocation {
  @Prop({ required: true, min: -90, max: 90 })
  latitude: number;

  @Prop({ required: true, min: -180, max: 180 })
  longitude: number;
}

/** One message in a chat. An enquiry from a post is text with postId set. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class ChatMessage extends Document {
  @Prop({ type: Types.ObjectId, ref: "ChatConversation", required: true })
  conversationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  senderId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: CHAT_MESSAGE_TYPES })
  type: ChatMessageType;

  @Prop({ default: "", trim: true, maxlength: CHAT_MESSAGE_MAX })
  text: string;

  /** The post a customer asked about from its page. */
  @Prop({ type: Types.ObjectId, ref: "Post", default: null })
  postId: Types.ObjectId | null;

  /** The item a customer asked about from its page. */
  @Prop({ type: Types.ObjectId, ref: "Product", default: null })
  productId: Types.ObjectId | null;

  @Prop({ type: SchemaFactory.createForClass(ChatAttachment), default: null })
  attachment: ChatAttachment | null;

  @Prop({ type: SchemaFactory.createForClass(ChatLocation), default: null })
  location: ChatLocation | null;

  /** On a shop's reply: seconds since the customer's first unanswered message. */
  @Prop({ type: Number, default: null })
  responseSeconds: number | null;

  createdAt?: Date;
}

export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);
export type ChatMessageDocument = ChatMessage & Document;

ChatMessageSchema.index({ conversationId: 1, createdAt: -1 });
ChatMessageSchema.index(
  { senderId: 1, createdAt: -1 },
  { partialFilterExpression: { responseSeconds: { $gte: 0 } } },
);
