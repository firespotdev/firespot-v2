import { randomBytes } from "crypto";
import type { Types } from "mongoose";
import type { Order } from "../schemas/order.schema";
import { formatOrderNumber } from "./order-money";

/** How long the rider's page says "Handed over" before it reads as ended. */
export const HANDED_OVER_SHOWN_MS = 30 * 60_000;

const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;

/** A secret for one order's rider link: 32 random bytes, URL-safe. */
export const newRiderLinkToken = () => randomBytes(32).toString("base64url");

export const isRiderLinkToken = (value: string) => TOKEN.test(value);

/** The page the rider opens, with no sign-in. */
export function riderLinkUrl(token: string): string {
  const site = (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(
    /\/+$/,
    "",
  );
  return `${site}/rider/${token}`;
}

/** A text with no word on its delivery after this long is unconfirmed. */
const UNCONFIRMED_AFTER_MS = 5 * 60_000;

export type RiderLinkSms = "sending" | "delivered" | "unconfirmed" | "failed";

/** What the shop is told about the rider's SMS; nothing before one is sent. */
export function riderLinkSms(
  link: { sentAt?: Date; deliveredAt?: Date; failedAt?: Date },
  now: Date,
): RiderLinkSms | undefined {
  if (link.deliveredAt) return "delivered";
  if (link.failedAt) return "failed";
  if (!link.sentAt) return undefined;
  const waited = now.getTime() - new Date(link.sentAt).getTime();
  return waited < UNCONFIRMED_AFTER_MS ? "sending" : "unconfirmed";
}

export type RiderLinkState = "delivery" | "handed_over" | "ended";

type RiderOrder = Pick<
  Order,
  | "sequence"
  | "status"
  | "customerName"
  | "customerPhone"
  | "items"
  | "fulfilment"
  | "completedAt"
  | "handover"
> & { _id: Types.ObjectId };

export interface RiderShop {
  name?: string;
  phone?: string;
  imageUrl?: string;
}

/**
 * The link works while the order is on the way. Right after the rider closes
 * it, the page confirms the handover; any other close ends the link.
 */
export function riderLinkState(order: RiderOrder, now: Date): RiderLinkState {
  if (order.status === "on_the_way") return "delivery";
  const by = (order.handover?.by as { kind?: string } | undefined)?.kind;
  const recent =
    order.completedAt &&
    now.getTime() - new Date(order.completedAt).getTime() <
      HANDED_OVER_SHOWN_MS;
  return order.status === "completed" && by === "rider" && recent
    ? "handed_over"
    : "ended";
}

/** What the rider sees: who, where and how to hand over. Never prices. */
export function toRiderView(order: RiderOrder, shop: RiderShop, now: Date) {
  const state = riderLinkState(order, now);
  const number = formatOrderNumber(order.sequence);
  if (state === "ended") return { state, number, shop };
  const handover = order.handover as
    { at: Date; method: "qr" | "pin" } | undefined;
  return {
    state,
    number,
    orderId: String(order._id),
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    imageUrl: order.items.find((item) => item.imageUrl)?.imageUrl,
    address: order.fulfilment.address ?? order.fulfilment.areaName,
    customer: { name: order.customerName, phone: order.customerPhone },
    shop,
    ...(state === "handed_over" && handover
      ? { handover: { at: handover.at, method: handover.method } }
      : {}),
  };
}
