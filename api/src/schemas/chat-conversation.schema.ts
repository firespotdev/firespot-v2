import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  CHAT_MESSAGE_TYPES,
  type ChatMessageType,
} from "./chat-message.schema";

/** The newest message, kept on the conversation for the chat list. */
@Schema({ _id: false })
export class ChatLastMessage {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  senderId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: CHAT_MESSAGE_TYPES })
  type: ChatMessageType;

  @Prop({ default: "" })
  text: string;

  @Prop({ required: true })
  createdAt: Date;
}

const ChatLastMessageSchema = SchemaFactory.createForClass(ChatLastMessage);

/** One chat between a customer and a shop. There is one per pair. */
@Schema({ timestamps: true })
export class ChatConversation extends Document {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  merchantId: Types.ObjectId;

  @Prop({ type: ChatLastMessageSchema, default: null })
  lastMessage: ChatLastMessage | null;

  @Prop({ default: 0, min: 0 })
  customerUnread: number;

  @Prop({ default: 0, min: 0 })
  merchantUnread: number;

  /** When the customer's first unanswered message arrived; cleared on the shop's reply. */
  @Prop({ type: Date, default: null })
  awaitingReplySince: Date | null;

  /** Set when the shop archives the customer record; a new message clears it. */
  @Prop({ type: Date, default: null })
  merchantArchivedAt: Date | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ChatConversationSchema =
  SchemaFactory.createForClass(ChatConversation);
export type ChatConversationDocument = ChatConversation & Document;

ChatConversationSchema.index(
  { customerId: 1, merchantId: 1 },
  { unique: true },
);
ChatConversationSchema.index({ customerId: 1, "lastMessage.createdAt": -1 });
ChatConversationSchema.index({ merchantId: 1, "lastMessage.createdAt": -1 });
