import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from "class-validator";
import type { NoPinReason } from "../order-state";

export class OrderListQueryDto {
  @ApiPropertyOptional({
    enum: ["new", "ongoing", "completed", "drafts", "cancelled"],
  })
  @IsOptional()
  @IsIn(["new", "ongoing", "completed", "drafts", "cancelled"])
  tab?: "new" | "ongoing" | "completed" | "drafts" | "cancelled";

  /** Order number or customer name. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  q?: string;
}

export class ChooseDeliveryDto {
  @IsIn(["self", "rider"])
  by: "self" | "rider";

  @IsOptional()
  @IsMongoId()
  riderId?: string;
}

export class TrackingNoteDto {
  @IsString()
  @MaxLength(160)
  note: string;
}

export class AddRiderDto {
  @IsString()
  @Length(2, 60)
  name: string;

  /** International format: +234 then the number. */
  @Matches(/^\+\d{10,15}$/, { message: "Enter a valid phone number" })
  phone: string;
}

export class HandOverDto {
  /** The secret from the customer's QR. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  token?: string;

  @IsOptional()
  @Matches(/^\d{4}$/, { message: "The PIN is 4 digits" })
  pin?: string;
}

export const NO_PIN_REASONS: NoPinReason[] = [
  "cant_show_code",
  "someone_else_collecting",
  "phone_off",
  "refused",
  "other",
];

export class HandOverWithoutPinDto {
  @IsIn(NO_PIN_REASONS)
  reason: NoPinReason;

  @IsString()
  @Length(2, 60)
  collectorName: string;
}
