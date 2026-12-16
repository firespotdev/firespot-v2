import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsIn,
  IsISO8601,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import {
  DECLINE_REASONS,
  SHOP_CANCEL_REASONS,
  type DeclineReason,
  type ShopCancelReason,
} from "../../schemas/booking.schema";
import { MAX_BOOKED_SERVICES } from "./booking.dto";

export const SHOP_BOOKING_TABS = [
  "requests",
  "upcoming",
  "completed",
  "cancelled",
] as const;
export type ShopBookingTab = (typeof SHOP_BOOKING_TABS)[number];

export class ShopBookingListQuery {
  @ApiPropertyOptional({ enum: SHOP_BOOKING_TABS, default: "requests" })
  @IsOptional()
  @IsIn(SHOP_BOOKING_TABS)
  tab?: ShopBookingTab;
}

export class DeclineBookingDto {
  @ApiProperty({ enum: DECLINE_REASONS })
  @IsIn(DECLINE_REASONS)
  reason: DeclineReason;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  note?: string;
}

export class SuggestBookingTimeDto {
  @ApiProperty({ description: "The new start time, ISO 8601" })
  @IsISO8601({ strict: true })
  startsAt: string;
}

export class ShopBookingSlotsQuery {
  @ApiProperty({ example: "2026-12-18" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;
}

export class AnswerBookingTimeDto {
  @ApiProperty({ description: "True to take the suggested time" })
  @IsBoolean()
  accept: boolean;

  @ApiPropertyOptional({
    description:
      "Another free time on the same sheet, instead of the suggested one",
  })
  @IsOptional()
  @IsISO8601()
  startsAt?: string;
}

export class CheckInBookingDto {
  @ApiPropertyOptional({
    description: "The secret from the customer's arrival QR",
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{16,100}$/)
  token?: string;

  @ApiPropertyOptional({ example: "7314" })
  @IsOptional()
  @Matches(/^\d{4}$/)
  pin?: string;

  @ApiPropertyOptional({ description: "Check in without the QR or PIN" })
  @IsOptional()
  @IsBoolean()
  withoutPin?: boolean;

  @ApiPropertyOptional({ description: "Who attends: a staff key, or me" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  attendeeKey?: string;
}

export class CollectBalanceDto {
  @ApiProperty({ description: "Naira to collect now, at most what's left" })
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amount: number;
}

export class CancelBookingDto {
  @ApiProperty({ enum: SHOP_CANCEL_REASONS })
  @IsIn(SHOP_CANCEL_REASONS)
  reason: ShopCancelReason;
}

export class RefundDepositDto {
  @ApiProperty({ description: "Naira to give back, up to the deposit" })
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amount: number;
}

export class AnswerTimeChangeDto {
  @ApiProperty({ description: "True to take the customer's new time" })
  @IsBoolean()
  accept: boolean;
}

export class ReassignBookingDto {
  @ApiProperty({ description: "A staff key, me for the owner, or anyone" })
  @IsString()
  @MaxLength(40)
  attendeeKey: string;
}

export class CalendarMonthQuery {
  @ApiProperty({ example: "2026-11" })
  @Matches(/^\d{4}-\d{2}$/)
  month: string;
}

export class BlockTimeDto {
  @ApiProperty({ example: "2026-11-20" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @ApiPropertyOptional({ example: "12:00" })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  from?: string;

  @ApiPropertyOptional({ example: "14:00" })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  to?: string;

  @ApiPropertyOptional({ description: "Block the whole day" })
  @IsOptional()
  @IsBoolean()
  wholeDay?: boolean;
}

/** A booking the shop makes for one of its saved customers. */
export class CreateShopBookingDto {
  @ApiProperty({ description: "The shop's customer record" })
  @IsMongoId()
  customerId: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKED_SERVICES)
  @IsMongoId({ each: true })
  serviceIds: string[];

  @ApiProperty({ description: "The start time, ISO 8601" })
  @IsISO8601({ strict: true })
  startsAt: string;
}
