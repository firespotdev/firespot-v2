import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import {
  PAYSTACK_COLLECTION_CHANNELS,
  type PaystackCollectionChannel,
} from "../../payments/paystack-collection-channels";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "../order-checkout-rules";

export class CheckoutLineDto {
  @ApiProperty()
  @IsMongoId()
  productId: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QUANTITY)
  quantity: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  valueIds?: string[];
}

export class CheckoutCartDto {
  @ApiProperty()
  @IsMongoId()
  merchantId: string;

  @ApiProperty({ type: [CheckoutLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CART_LINES)
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineDto)
  items: CheckoutLineDto[];
}

export class CheckoutFulfilmentDto {
  @ApiProperty({ enum: ["delivery", "pickup"] })
  @IsIn(["delivery", "pickup"])
  mode: "delivery" | "pickup";

  @ApiPropertyOptional()
  @ValidateIf((dto: CheckoutFulfilmentDto) => dto.mode === "delivery")
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  areaId?: string;

  @ApiPropertyOptional()
  @ValidateIf((dto: CheckoutFulfilmentDto) => dto.mode === "delivery")
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional()
  @ValidateIf((dto: CheckoutFulfilmentDto) => dto.mode === "pickup")
  @IsMongoId()
  spotId?: string;
}

export class CreateCheckoutDto extends CheckoutCartDto {
  @ApiProperty({ type: CheckoutFulfilmentDto })
  @ValidateNested()
  @Type(() => CheckoutFulfilmentDto)
  fulfilment: CheckoutFulfilmentDto;

  /** Pay a seller-created order: its items and choices win over the cart's. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{40,64}$/)
  linkToken?: string;
}

export class PayCheckoutDto {
  /** Pay with this saved card instead of Paystack checkout. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  cardId?: string;

  /** The Paystack channel picked in the app: card, bank transfer, USSD… */
  @ApiPropertyOptional({ enum: PAYSTACK_COLLECTION_CHANNELS })
  @IsOptional()
  @IsIn(PAYSTACK_COLLECTION_CHANNELS)
  channel?: PaystackCollectionChannel;
}
