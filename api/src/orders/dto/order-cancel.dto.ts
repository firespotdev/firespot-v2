import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import type { SellerCancelReason } from "../order-state";

export const SELLER_CANCEL_REASONS: SellerCancelReason[] = [
  "out_of_stock",
  "cant_fulfil_today",
  "zone_not_covered",
  "details_unclear",
  "other",
];

export class SellerCancelDto {
  @IsIn(SELLER_CANCEL_REASONS)
  reason: SellerCancelReason;
}

export class ChangeLineDto {
  @IsInt()
  @Min(0)
  @Max(199)
  index: number;

  @IsInt()
  @Min(0)
  @Max(10_000)
  quantity: number;
}

export class SendChangeDto {
  @ValidateNested({ each: true })
  @Type(() => ChangeLineDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  lines: ChangeLineDto[];

  @IsOptional()
  @IsIn(SELLER_CANCEL_REASONS)
  reason?: SellerCancelReason;
}

export class RefundOrderDto {
  @IsIn(["full", "part"])
  kind: "full" | "part";

  /** Naira, for a part refund. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  /** Sent by the app so a double tap refunds once. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  idempotencyKey: string;
}
