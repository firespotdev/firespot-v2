import type { Model } from "mongoose";
import type { BookingDocument } from "../schemas/booking.schema";
import { generateHandoverToken, generateOrderPin } from "../orders/order-codes";
import { bookingLength } from "./booking-rules";
import type {
  BookingShop,
  BookingShopService,
  ServiceRow,
  StaffChoice,
} from "./booking-shop.service";

const MINUTE_MS = 60_000;

/** The parts of a new held booking that don't depend on who books it. */
export function heldBookingFields(
  shop: BookingShop,
  services: ServiceRow[],
  startsAt: Date,
  person: StaffChoice | null,
) {
  const { lengthMinutes, blockMinutes } = bookingLength(services);
  return {
    merchantId: shop.merchant._id,
    services: services.map((service) => ({
      productId: service._id,
      name: service.name,
      imageUrl: service.imageUrl,
      price: service.price,
      durationMinutes: service.durationMinutes,
      gapMinutes: service.gapMinutes ?? 0,
    })),
    staffKey: person?.key,
    staffName: person?.name,
    startsAt,
    endsAt: new Date(startsAt.getTime() + lengthMinutes * MINUTE_MS),
    blockEndsAt: new Date(startsAt.getTime() + blockMinutes * MINUTE_MS),
    total: services.reduce((sum, service) => sum + service.price, 0),
    status: "held" as const,
    pin: generateOrderPin(),
    checkInToken: generateHandoverToken(),
  };
}

/**
 * Two people can hold the same time at once. Only the earlier hold counts;
 * the later one is given up before anyone pays.
 */
export async function keepIfFirst(
  shops: Pick<BookingShopService, "assertOpen">,
  bookingModel: Pick<Model<BookingDocument>, "deleteOne">,
  shop: BookingShop,
  held: BookingDocument,
): Promise<void> {
  const services = held.services.map((service) => ({
    _id: service.productId,
    name: service.name,
    price: service.price,
    durationMinutes: service.durationMinutes,
    gapMinutes: service.gapMinutes,
  }));
  try {
    await shops.assertOpen(
      shop,
      services,
      held.startsAt,
      held.staffKey ? { key: held.staffKey, name: held.staffName ?? "" } : null,
      { exceptBookingId: held._id, asOf: held.createdAt },
    );
  } catch (error) {
    await bookingModel.deleteOne({ _id: held._id }).exec();
    throw error;
  }
}
