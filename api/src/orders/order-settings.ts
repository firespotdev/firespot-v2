/** One delivery area a shop serves with its own riders, at a flat fee. */
export interface DeliveryArea {
  id: string;
  name: string;
  /** Flat fee in naira. Null means the shop doesn't deliver there. */
  fee: number | null;
}

/** How a shop takes remote orders. Stored on the shop's user record. */
export interface OrderSettings {
  /** Customers collect from a location that has pickup on. */
  storePickup: boolean;
  /** The shop delivers with its own riders, at its area fees. */
  selfDelivery: boolean;
  /** Couriers booked through Terminal Africa. */
  courierDelivery: boolean;
  /** Skip the confirm step for new orders. */
  autoAccept: boolean;
  /** How long the shop has to confirm a new order before it's cancelled. */
  confirmWithinMinutes: number;
  deliveryAreas: DeliveryArea[];
}

export const DEFAULT_CONFIRM_MINUTES = 24 * 60;
export const MIN_CONFIRM_MINUTES = 30;
export const MAX_CONFIRM_MINUTES = 7 * 24 * 60;
export const MAX_DELIVERY_AREAS = 20;
export const MAX_DELIVERY_FEE = 1_000_000;

export const DEFAULT_DELIVERY_AREAS: readonly DeliveryArea[] = Object.freeze([
  { id: "lagos-mainland", name: "Lagos Mainland", fee: null },
  { id: "lagos-island", name: "Lagos Island", fee: null },
  { id: "outside-lagos", name: "Outside Lagos", fee: null },
  { id: "outside-nigeria", name: "Outside Nigeria", fee: null },
]);

/** Fills in defaults for anything a shop hasn't set. */
export function withDefaults(
  saved: Partial<OrderSettings> | null | undefined,
): OrderSettings {
  return {
    storePickup: saved?.storePickup ?? false,
    selfDelivery: saved?.selfDelivery ?? false,
    courierDelivery: saved?.courierDelivery ?? false,
    autoAccept: saved?.autoAccept ?? false,
    confirmWithinMinutes:
      saved?.confirmWithinMinutes ?? DEFAULT_CONFIRM_MINUTES,
    deliveryAreas: saved?.deliveryAreas ?? [...DEFAULT_DELIVERY_AREAS],
  };
}
