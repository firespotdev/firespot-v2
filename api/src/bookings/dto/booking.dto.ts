import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  IsISO8601,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsMongoId,
  IsOptional,
  Length,
  Matches,
} from "class-validator";
import {
  PAYSTACK_COLLECTION_CHANNELS,
  type PaystackCollectionChannel,
} from "../../payments/paystack-collection-channels";

/** One visit can hold a handful of services. */
export const MAX_BOOKED_SERVICES = 5;

const splitIds = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : value;

/** The services a customer has picked, as `serviceIds=a,b`. */
export class BookingServicesQuery {
  @ApiProperty({ type: String, description: "Comma-separated service ids" })
  @Transform(splitIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKED_SERVICES)
  @IsMongoId({ each: true })
  serviceIds: string[];
}

export class BookingSlotsQuery extends BookingServicesQuery {
  @ApiProperty({ example: "2026-11-19" })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "Pick a date" })
  date: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Length(12, 12)
  staff?: string;

  @ApiPropertyOptional({ description: "true for a quote-first service" })
  @IsOptional()
  @IsIn(["true", "false"])
  quote?: string;
}

export class CreateBookingDto {
  @ApiProperty()
  @IsMongoId()
  merchantId: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKED_SERVICES)
  @IsMongoId({ each: true })
  serviceIds: string[];

  @ApiProperty()
  @IsDateString()
  startsAt: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Length(12, 12)
  staff?: string;
}

export class PayBookingDto {
  @ApiPropertyOptional({ enum: PAYSTACK_COLLECTION_CHANNELS })
  @IsOptional()
  @IsIn(PAYSTACK_COLLECTION_CHANNELS)
  channel?: PaystackCollectionChannel;
}

export class ChangeBookingTimeDto {
  @ApiProperty({ description: "The new start time, ISO 8601" })
  @IsISO8601({ strict: true })
  startsAt: string;
}
