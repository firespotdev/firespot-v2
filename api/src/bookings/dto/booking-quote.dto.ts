import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

/** Most reference photos one request can carry. */
export const MAX_QUOTE_PHOTOS = 3;
/** "What do you need?" is drawn with a 160-character count. */
export const MAX_ASK_NOTE = 160;

/** Only photos uploaded for quotes, so a request can't point anywhere else. */
const QUOTE_PHOTO_URL =
  /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:[^?#]*\/)?flare\/booking-quotes\/[^?#]+$/;

export class AskQuoteDto {
  @ApiProperty()
  @IsMongoId()
  merchantId: string;

  @ApiProperty()
  @IsMongoId()
  serviceId: string;

  @ApiProperty({ description: "When it's needed, ISO 8601" })
  @IsISO8601({ strict: true })
  startsAt: string;

  @ApiProperty({ maxLength: MAX_ASK_NOTE })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ASK_NOTE)
  note: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_QUOTE_PHOTOS)
  @Matches(QUOTE_PHOTO_URL, { each: true, message: "Upload the photo again" })
  photos?: string[];
}

export class QuoteLineDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(99)
  quantity: number;

  @ApiProperty({ description: "Naira, for one" })
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  price: number;
}

export class SendQuoteDto {
  @ApiProperty({ type: [QuoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => QuoteLineDto)
  lines: QuoteLineDto[];
}
