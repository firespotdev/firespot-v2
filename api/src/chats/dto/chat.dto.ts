import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsISO8601,
  IsLatitude,
  IsLongitude,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { CHAT_MESSAGE_MAX } from "../../schemas/chat-message.schema";

export const CHAT_SIDES = ["customer", "shop"] as const;
export type ChatSide = (typeof CHAT_SIDES)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class ListChatsQueryDto {
  @IsIn(CHAT_SIDES)
  side: ChatSide;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  search?: string;
}

export class ChatMessagesQueryDto {
  @IsOptional()
  @IsISO8601()
  before?: string;
}

/** Text or a location. Photos and files go through the upload endpoint. */
export class SendChatMessageDto {
  @IsIn(["text", "location"])
  type: "text" | "location";

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CHAT_MESSAGE_MAX)
  text?: string;

  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  longitude?: number;

  /** Only when a customer messages a shop from one of its posts. */
  @IsOptional()
  @IsMongoId()
  postId?: string;

  /** Only when a customer messages a shop from one of its items. */
  @IsOptional()
  @IsMongoId()
  productId?: string;
}
