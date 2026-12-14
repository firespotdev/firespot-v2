import { BadRequestException } from "@nestjs/common";
import type { BookingStatus, ProductKind } from "../schemas/product.schema";
import type { CreateProductDto } from "./dto/product.dto";

const SERVICE_FIELDS = [
  "durationMinutes",
  "gapMinutes",
  "bookingStatus",
  "depositAmount",
] as const;

type KindFields = Partial<
  Pick<
    CreateProductDto,
    "price" | "weightKg" | "stock" | (typeof SERVICE_FIELDS)[number]
  >
>;

/** What an update is checked against: the product as it is saved. */
export interface SavedKindFields {
  kind?: ProductKind;
  price?: number;
  bookingStatus?: BookingStatus;
  depositAmount?: number | null;
}

/** Matches items, including those saved before kinds existed. */
export const NOT_A_SERVICE = { kind: { $ne: "SERVICE" } } as const;

/** The filter for products or categories of one kind. */
export const ofKind = (kind: ProductKind) =>
  kind === "SERVICE" ? ({ kind: "SERVICE" } as const) : NOT_A_SERVICE;

const hasServiceFields = (dto: KindFields) =>
  SERVICE_FIELDS.some((key) => dto[key] !== undefined);

/**
 * Checks the fields sent fit the product's kind. For an update, `saved` fills
 * in whatever the request leaves out.
 */
export function assertKindFields(
  kind: ProductKind,
  dto: KindFields,
  saved: SavedKindFields = {},
) {
  if (kind !== "SERVICE") {
    if (hasServiceFields(dto)) {
      throw new BadRequestException("Only services take bookings");
    }
    return;
  }
  const hasWeight = dto.weightKg !== undefined && dto.weightKg !== null;
  if (hasWeight || dto.stock?.length) {
    throw new BadRequestException("Services don't have stock or weight");
  }
  const price = dto.price ?? saved.price ?? 0;
  const status = dto.bookingStatus ?? saved.bookingStatus;
  const deposit =
    dto.depositAmount !== undefined ? dto.depositAmount : saved.depositAmount;
  if (status !== "QUOTE_FIRST" && deposit != null && deposit > price) {
    throw new BadRequestException("The deposit can't be more than the price");
  }
}

/** The fields a new product is saved with for its kind. */
export function newProductKindFields(dto: CreateProductDto) {
  const kind: ProductKind = dto.kind ?? "ITEM";
  assertKindFields(kind, dto);
  if (kind !== "SERVICE") return { kind };
  if (!dto.durationMinutes) {
    throw new BadRequestException("Set how long the service takes");
  }
  return {
    kind,
    gapMinutes: dto.gapMinutes ?? 0,
    bookingStatus: dto.bookingStatus ?? "BOOKABLE",
  };
}
