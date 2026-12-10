import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { MAX_CART_LINES } from "../order-checkout-rules";
import { CheckoutFulfilmentDto, CheckoutLineDto } from "./order-checkout.dto";

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/** A seller-created order: who it's for, the items, and optionally how. */
export class SaveDraftDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(80)
  customerName?: string;

  @ApiProperty({ example: "+2348031234567" })
  @Transform(trimmed)
  @IsString()
  @Matches(/^\+?\d{10,15}$/, { message: "Enter the customer's phone number" })
  customerPhone: string;

  @ApiProperty({ type: [CheckoutLineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: "Add at least one item" })
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineDto)
  items: CheckoutLineDto[];

  /** Leave out to let the customer choose delivery or pickup on the link. */
  @ApiPropertyOptional({ type: CheckoutFulfilmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckoutFulfilmentDto)
  fulfilment?: CheckoutFulfilmentDto;
}
