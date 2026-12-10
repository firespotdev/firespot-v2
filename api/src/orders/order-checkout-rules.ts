/**
 * What a customer can order and how it can reach them. Pure: the checkout
 * service loads the records and these rules decide.
 */
import type { DeliveryArea, OrderSettings } from "./order-settings";

export class CheckoutRuleError extends Error {}

export interface CartLine {
  productId: string;
  quantity: number;
  /** The chosen option value ids, one per option, in option order. */
  valueIds: string[];
}

export interface PricingProduct {
  _id: string;
  merchantId: string;
  name: string;
  imageUrl?: string;
  price: number;
  isArchived?: boolean;
  options?: Array<{
    id: string;
    name: string;
    values: Array<{ id: string; value: string }>;
  }>;
  variantPriceOverrides?: Array<{ combinationKey: string; price: number }>;
  excludedVariantKeys?: string[];
  stock?: Array<{ spotId: string; quantity: number }>;
}

export interface PricingSpot {
  _id: string;
  name: string;
  address?: string;
  isActive: boolean;
  isPrimary: boolean;
  pickupEnabled?: boolean;
}

export interface PricedLine {
  productId: string;
  name: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  valueIds: string[];
  variantLabel?: string;
}

export const MAX_LINE_QUANTITY = 99;
export const MAX_CART_LINES = 50;

const fail = (message: string): never => {
  throw new CheckoutRuleError(message);
};

function priceLine(product: PricingProduct, line: CartLine): PricedLine {
  const options = product.options ?? [];
  const valueIds = line.valueIds;
  const chosen = options.map((option, index) =>
    option.values.find((value) => value.id === valueIds[index]),
  );
  if (valueIds.length !== options.length || chosen.some((value) => !value)) {
    fail(`Choose the options for ${product.name}`);
  }
  const key = valueIds.join("|");
  if (key && (product.excludedVariantKeys ?? []).includes(key)) {
    fail(`That ${product.name} isn't available`);
  }
  const override = (product.variantPriceOverrides ?? []).find(
    (candidate) => candidate.combinationKey === key,
  );
  const unitPrice = override?.price ?? product.price;
  const variantLabel = chosen.map((value) => value?.value).join(" / ");
  return {
    productId: product._id,
    name: product.name,
    imageUrl: product.imageUrl,
    quantity: line.quantity,
    unitPrice,
    lineTotal: Math.round(unitPrice * line.quantity * 100) / 100,
    valueIds,
    ...(variantLabel ? { variantLabel } : {}),
  };
}

/** Each cart line at today's catalogue price. Throws on anything unbuyable. */
export function priceLines(
  products: PricingProduct[],
  lines: CartLine[],
  merchantId: string,
): PricedLine[] {
  if (lines.length === 0) fail("Your order is empty");
  if (lines.length > MAX_CART_LINES) fail("Your order has too many items");
  const byId = new Map(products.map((product) => [product._id, product]));
  return lines.map((line) => {
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > MAX_LINE_QUANTITY
    ) {
      fail(`Choose between 1 and ${MAX_LINE_QUANTITY} of each item`);
    }
    const product = byId.get(line.productId);
    if (!product || product.merchantId !== merchantId || product.isArchived) {
      fail("Something in your order is no longer sold here");
    }
    return priceLine(product, line);
  });
}

/** Where the customer is shopping: the shop's primary location. */
export function shoppingSpotOf(spots: PricingSpot[]): PricingSpot | undefined {
  const active = spots.filter((spot) => spot.isActive);
  return active.find((spot) => spot.isPrimary) ?? active[0];
}

/** A shop takes orders once a customer has at least one way to get them. */
export function takesOrders(settings: OrderSettings): boolean {
  return settings.storePickup || pricedAreas(settings).length > 0;
}

function pricedAreas(settings: OrderSettings): DeliveryArea[] {
  if (!settings.selfDelivery) return [];
  return settings.deliveryAreas.filter((area) => area.fee !== null);
}

/** Names of products the location can't supply in the quantity asked. */
export function missingAt(
  products: PricingProduct[],
  lines: CartLine[],
  spotId: string,
): string[] {
  const wanted = new Map<string, number>();
  for (const line of lines) {
    wanted.set(
      line.productId,
      (wanted.get(line.productId) ?? 0) + line.quantity,
    );
  }
  return products
    .filter((product) => wanted.has(product._id))
    .filter((product) => {
      // No stock count yet means not orderable online.
      const inStock =
        product.stock?.find((entry) => entry.spotId === spotId)?.quantity ?? 0;
      return inStock < (wanted.get(product._id) ?? 0);
    })
    .map((product) => product.name);
}

export interface PickupChoice {
  spotId: string;
  name: string;
  address?: string;
  missing: string[];
}

export interface CheckoutChoices {
  shoppingSpot?: PricingSpot;
  /** Null when the shop doesn't deliver. */
  delivery: { areas: DeliveryArea[]; missing: string[] } | null;
  pickup: PickupChoice[];
}

/**
 * Delivery areas and pickup locations for this cart. Delivery ships from the
 * location the customer is shopping at, so its stock decides.
 */
export function checkoutChoices(input: {
  settings: OrderSettings;
  spots: PricingSpot[];
  products: PricingProduct[];
  lines: CartLine[];
}): CheckoutChoices {
  const { settings, spots, products, lines } = input;
  const shoppingSpot = shoppingSpotOf(spots);
  const areas = pricedAreas(settings);
  const delivery =
    areas.length > 0 && shoppingSpot
      ? { areas, missing: missingAt(products, lines, shoppingSpot._id) }
      : null;
  const pickupSpots = settings.storePickup
    ? spots.filter((spot) => spot.isActive && spot.pickupEnabled !== false)
    : [];
  const ordered = shoppingSpot
    ? [
        ...pickupSpots.filter((spot) => spot._id === shoppingSpot._id),
        ...pickupSpots.filter((spot) => spot._id !== shoppingSpot._id),
      ]
    : pickupSpots;
  return {
    shoppingSpot,
    delivery,
    pickup: ordered.map((spot) => ({
      spotId: spot._id,
      name: spot.name,
      address: spot.address,
      missing: missingAt(products, lines, spot._id),
    })),
  };
}
