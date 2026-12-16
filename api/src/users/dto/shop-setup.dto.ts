import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Transform, Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { PLACE_TYPES } from "../constants/place-types";

/** Who looks after a booking. Picking staff needs PRO MAX. */
export const ATTENDANCE_MODES = [
  "CUSTOMER_PICKS",
  "SHOP_ASSIGNS",
  "WHOEVER_FREE",
  "UNASSIGNED",
  "JUST_ME",
] as const;
export type AttendanceMode = (typeof ATTENDANCE_MODES)[number];
export const STAFF_ATTENDANCE_MODES: readonly AttendanceMode[] = [
  "CUSTOMER_PICKS",
  "SHOP_ASSIGNS",
  "WHOEVER_FREE",
];

export class UpdateBusinessNameDto {
  @ApiProperty({ description: "Business display name", maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: "Business name is required" })
  @MaxLength(100)
  businessName: string;

  @ApiPropertyOptional({ description: "Place type", enum: PLACE_TYPES })
  @IsOptional()
  @IsIn(PLACE_TYPES, { message: "Pick a place type from the list" })
  placeType?: string;
}

/**
 * All shop-setup fields are optional and independently editable — a merchant
 * fills them in over several sessions, and the checklist counts whichever are
 * present. URLs are stored as plain strings (merchants paste handles, not
 * canonical URLs), so they are not @IsUrl-validated.
 */

class SocialLinksDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  instagram?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  facebook?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  whatsapp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tiktok?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  x?: string;
}

export class UpdateContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail({}, { message: "Enter a valid email address" })
  businessEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;

  @ApiPropertyOptional({ type: SocialLinksDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SocialLinksDto)
  socialLinks?: SocialLinksDto;
}

export class UpdateFulfillmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  walkIn?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reservations?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  homeService?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  delivery?: boolean;
}

export class UpdateLocationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  insideMarket?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  market?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  shoppingComplex?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  shopNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  landmark?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  branchCount?: number;

  @ApiPropertyOptional({ minimum: -90, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ minimum: -180, maximum: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  locationAccuracyMeters?: number;
}

class EmployeeContactDto {
  @IsString()
  @MaxLength(120)
  name: string;

  @IsString()
  @Matches(/^\+234\d{10}$/, {
    message: "Employee phone number must be a Nigerian number",
  })
  phoneNumber: string;

  @IsIn(["contacts", "manual"])
  source: "contacts" | "manual";

  /** What they do, shown to customers, e.g. Stylist or Barber. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @MaxLength(40)
  role?: string;

  @IsOptional()
  @IsBoolean()
  takesBookings?: boolean;
}

export class UpdateEmployeeSetupDto {
  @IsInt()
  @Min(1)
  @Max(100)
  employeeCount: number;

  @IsArray()
  @ArrayMaxSize(99)
  @ValidateNested({ each: true })
  @Type(() => EmployeeContactDto)
  staff: EmployeeContactDto[];
}

// Time limits are in days after purchase.
export class PolicyTimeLimitsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  returns?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  exchanges?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  cancellations?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  refunds?: number;
}

export class UpdateShopPoliciesDto {
  @IsBoolean()
  returns: boolean;

  @IsBoolean()
  exchanges: boolean;

  @IsBoolean()
  cancellations: boolean;

  @IsBoolean()
  refunds: boolean;

  @ApiPropertyOptional({ type: PolicyTimeLimitsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PolicyTimeLimitsDto)
  appliesWithinDays?: PolicyTimeLimitsDto;
}

/** A merchant-written policy shown on their Shop page. */
export class CustomShopPolicyDto {
  @ApiProperty({ maxLength: 60 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: "Give this policy a title" })
  @MaxLength(60)
  title: string;

  @ApiProperty({ maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: "Tell customers what this policy means" })
  @MaxLength(500)
  details: string;

  @ApiProperty({ minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  appliesWithinDays: number;
}

export const SHOP_DAYS = [
  "SUN",
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
] as const;

class DayScheduleDto {
  @IsIn(SHOP_DAYS)
  day: (typeof SHOP_DAYS)[number];

  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: "Opening time must use HH:mm",
  })
  opensAt?: string;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: "Closing time must use HH:mm",
  })
  closesAt?: string;

  @IsBoolean()
  closesNextDay: boolean;
}

class OpeningHoursDto {
  @IsBoolean()
  useDifferentTimes: boolean;

  @IsString()
  @MaxLength(80)
  timezone: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DayScheduleDto)
  days: DayScheduleDto[];
}

class BookableHoursDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DayScheduleDto)
  days: DayScheduleDto[];
}

class BookingCapacityDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  guestsAtOnce?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  largestGroup?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  customersAtOnce?: number;
}

class BookingDepositDto {
  @IsNumber()
  @Min(0)
  amount: number;

  @IsIn(["FIXED", "PERCENTAGE"])
  depositType: "FIXED" | "PERCENTAGE";
}

class AppointmentAndReservationDto {
  @IsIn(["SPACE", "APPOINTMENT"])
  bookingType: "SPACE" | "APPOINTMENT";

  @ValidateNested()
  @Type(() => BookableHoursDto)
  bookableHours: BookableHoursDto;

  @ValidateNested()
  @Type(() => BookingCapacityDto)
  capacity: BookingCapacityDto;

  @IsBoolean()
  instantConfirmation: boolean;

  @IsBoolean()
  freeCancellations: boolean;

  @ValidateNested()
  @Type(() => BookingDepositDto)
  deposit: BookingDepositDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  freeCancellationHours?: number;

  @IsOptional()
  @IsIn(ATTENDANCE_MODES)
  attendanceMode?: AttendanceMode;
}

export class UpdateActiveHoursSetupDto {
  @ValidateNested()
  @Type(() => OpeningHoursDto)
  openingHours: OpeningHoursDto;

  /** Left out when the shop doesn't take bookings; an earlier setup is kept. */
  @IsOptional()
  @ValidateNested()
  @Type(() => AppointmentAndReservationDto)
  appointmentAndReservation?: AppointmentAndReservationDto;
}
