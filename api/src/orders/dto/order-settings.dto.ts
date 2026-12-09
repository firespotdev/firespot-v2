import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import {
  MAX_CONFIRM_MINUTES,
  MAX_DELIVERY_AREAS,
  MAX_DELIVERY_FEE,
  MIN_CONFIRM_MINUTES,
} from "../order-settings";

export class DeliveryAreaDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  id: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name: string;

  /** Null means the shop doesn't deliver to this area. */
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_DELIVERY_FEE)
  fee: number | null;
}

export class UpdateOrderSettingsDto {
  @IsOptional()
  @IsBoolean()
  storePickup?: boolean;

  @IsOptional()
  @IsBoolean()
  selfDelivery?: boolean;

  @IsOptional()
  @IsBoolean()
  courierDelivery?: boolean;

  @IsOptional()
  @IsBoolean()
  autoAccept?: boolean;

  @IsOptional()
  @IsInt()
  @Min(MIN_CONFIRM_MINUTES)
  @Max(MAX_CONFIRM_MINUTES)
  confirmWithinMinutes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DELIVERY_AREAS)
  @ValidateNested({ each: true })
  @Type(() => DeliveryAreaDto)
  deliveryAreas?: DeliveryAreaDto[];
}
