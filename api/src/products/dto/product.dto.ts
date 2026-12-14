import { plainToInstance, Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { OmitType, PartialType } from "@nestjs/swagger";
import {
  BOOKING_STATUSES,
  PRODUCT_KINDS,
  type BookingStatus,
  type ProductKind,
} from "../../schemas/product.schema";

export class OptionValueDto {
  @IsString()
  @MaxLength(80)
  id: string;

  @IsString()
  @MaxLength(80)
  value: string;
}

export class ProductOptionDto {
  @IsString()
  @MaxLength(80)
  id: string;

  @IsString()
  @MaxLength(80)
  name: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OptionValueDto)
  values: OptionValueDto[];
}

export class VariantPriceOverrideDto {
  @IsString()
  combinationKey: string;

  @IsArray()
  @IsString({ each: true })
  optionValueIds: string[];

  @IsNumber()
  @Min(0)
  price: number;
}

const parseMultipartArray = <T>(value: unknown, dto: new () => T): unknown => {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  return Array.isArray(parsed) ? plainToInstance(dto, parsed) : parsed;
};

export class ProductStockDto {
  @IsMongoId()
  spotId: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity: number;
}

export class CreateProductDto {
  @IsString()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  description?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price: number;

  // Multipart forms send "" to clear the discount; null clears it in JSON.
  @IsOptional()
  @Transform(({ value }) =>
    value === "" || value === null || value === undefined
      ? null
      : Number(value),
  )
  @IsNumber()
  @Min(0)
  compareAtPrice?: number | null;

  @IsMongoId()
  categoryId: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @Transform(({ value }) => parseMultipartArray(value, ProductOptionDto))
  @ValidateNested({ each: true })
  @Type(() => ProductOptionDto)
  options?: ProductOptionDto[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => parseMultipartArray(value, VariantPriceOverrideDto))
  @ValidateNested({ each: true })
  @Type(() => VariantPriceOverrideDto)
  variantPriceOverrides?: VariantPriceOverrideDto[];

  @IsOptional()
  @IsArray()
  @Transform(({ value }) =>
    typeof value === "string" ? JSON.parse(value) : value,
  )
  @IsString({ each: true })
  excludedVariantKeys?: string[];

  // Multipart forms send "" to clear the weight; null clears it in JSON.
  @IsOptional()
  @Transform(({ value }) =>
    value === "" || value === null || value === undefined
      ? null
      : Number(value),
  )
  @IsNumber()
  @Min(0)
  @Max(1000)
  weightKg?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Transform(({ value }) => parseMultipartArray(value, ProductStockDto))
  @ValidateNested({ each: true })
  @Type(() => ProductStockDto)
  stock?: ProductStockDto[];

  /** Set once when created; an item can't become a service later. */
  @IsOptional()
  @IsIn(PRODUCT_KINDS)
  kind?: ProductKind;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  durationMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  gapMinutes?: number;

  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  bookingStatus?: BookingStatus;

  // Multipart forms send "" to fall back to the shop's deposit rule.
  @IsOptional()
  @Transform(({ value }) =>
    value === "" || value === null || value === undefined
      ? null
      : Number(value),
  )
  @IsNumber()
  @Min(0)
  depositAmount?: number | null;
}

export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ["kind"] as const),
) {}

export class CreateCategoriesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  names: string[];

  @IsOptional()
  @IsIn(PRODUCT_KINDS)
  kind?: ProductKind;
}

export class UpdateCategoryDto {
  @IsString()
  @MaxLength(100)
  name: string;
}

export class RestoreProductDto {
  @IsMongoId()
  categoryId: string;
}
