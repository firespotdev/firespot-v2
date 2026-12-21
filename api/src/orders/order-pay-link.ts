import { randomBytes } from "crypto";
import type { Model, Types } from "mongoose";
import type { Order } from "../schemas/order.schema";
import type { UserDocument } from "../schemas/user.schema";
import { formatOrderNumber } from "./order-money";

/** A seller-created order's payment link works for 24 hours after sending. */
export const PAY_LINK_LIFETIME_MS = 24 * 60 * 60_000;

const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;

/** A secret for one payment link: 32 random bytes, URL-safe. */
export const newPayLinkToken = () => randomBytes(32).toString("base64url");

export const isPayLinkToken = (value: string) => TOKEN.test(value);

/** The page the customer opens to pay the order. */
export function payLinkUrl(token: string): string {
  const site = (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(
    /\/+$/,
    "",
  );
  return `${site}/order-link/${token}`;
}

/** The shop's name and time zone, for messages about its links. */
export async function linkShop(
  userModel: Model<UserDocument>,
  merchantId: Types.ObjectId | string,
) {
  const shop = await userModel
    .findById(merchantId)
    .select("businessName activeHoursSetup.openingHours.timezone")
    .lean<{
      businessName?: string;
      activeHoursSetup?: { openingHours?: { timezone?: string } };
    }>()
    .exec();
  return {
    name: shop?.businessName?.trim() || "the shop",
    timeZone: shop?.activeHoursSetup?.openingHours?.timezone || "Africa/Lagos",
  };
}

/** "Tue 22 Dec, 3:10 PM" in the shop's time zone. */
export function payBy(at: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(at)
    .replace(",", "");
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  return `${day}, ${time}`;
}

/** open: payable. expired: past 24 hours. closed: archived. paid: done. */
export type PayLinkState = "open" | "expired" | "closed" | "paid";

type LinkOrder = Pick<Order, "status" | "payLink">;

export function payLinkState(order: LinkOrder, now = new Date()): PayLinkState {
  if (order.status === "archived") return "closed";
  if (order.status !== "draft") return "paid";
  if (!order.payLink || order.payLink.expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return "open";
}

export interface LinkShop {
  id: string;
  name?: string;
  slug?: string;
  imageUrl?: string;
}

type LinkViewOrder = Pick<
  Order,
  | "sequence"
  | "status"
  | "payLink"
  | "items"
  | "fulfilment"
  | "subtotal"
  | "vatRate"
  | "vat"
  | "deliveryFee"
  | "total"
  | "spotId"
> & { _id: Types.ObjectId };

const variantOf = (item: Order["items"][number]) =>
  item.selectedVariant as { label?: string; valueIds?: string[] } | undefined;

/**
 * What the customer sees on the link. Paid or archived links show only the
 * state, so an old link doesn't keep showing the order.
 */
export function toPayLinkView(
  order: LinkViewOrder,
  shop: LinkShop,
  place: { spotName?: string },
  now = new Date(),
) {
  const state = payLinkState(order, now);
  const head = { state, number: formatOrderNumber(order.sequence), shop };
  if (state === "paid" || state === "closed") return head;
  const customerChooses = Boolean(order.payLink?.customerChooses);
  return {
    ...head,
    expiresAt: order.payLink?.expiresAt,
    items: order.items.map((item) => ({
      productId: item.productId ? String(item.productId) : undefined,
      valueIds: variantOf(item)?.valueIds ?? [],
      name: item.name,
      imageUrl: item.imageUrl,
      variantLabel: variantOf(item)?.label,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    fulfilment: customerChooses
      ? null
      : {
          mode: order.fulfilment.mode,
          areaId: order.fulfilment.areaId,
          areaName: order.fulfilment.areaName,
          address: order.fulfilment.address,
          spotId:
            order.fulfilment.mode === "pickup"
              ? String(order.spotId)
              : undefined,
          spotName: place.spotName,
        },
    subtotal: order.subtotal,
    vatRate: order.vatRate,
    vat: order.vat,
    deliveryFee: order.deliveryFee,
    total: order.total,
  };
}
