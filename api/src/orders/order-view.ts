import { riderLinkSms } from "./order-rider-link";
import type { Types } from "mongoose";
import { splitBreakdown } from "../payments/fees";
import type { Order } from "../schemas/order.schema";
import { formatOrderNumber } from "./order-money";
import type { OrderStatus } from "./order-state";

/** The seller's list tabs and the states each one shows. */
export const ORDER_TABS = {
  new: ["new"],
  ongoing: ["preparing", "ready", "on_the_way"],
  completed: ["completed"],
  drafts: ["draft"],
  cancelled: ["cancelled"],
} satisfies Record<string, OrderStatus[]>;

export type OrderTab = keyof typeof ORDER_TABS;

export const isOrderTab = (value: unknown): value is OrderTab =>
  typeof value === "string" && value in ORDER_TABS;

type OrderRow = Order & { _id: Types.ObjectId; createdAt?: Date };

export interface OrderPlace {
  spotName?: string;
  /** Street, city and state of the pickup spot, for the map link. */
  spotAddress?: string;
}

const itemCount = (order: OrderRow) =>
  order.items.reduce((sum, item) => sum + item.quantity, 0);

/** What the shop takes home from the payment, after Paystack and Firespot. */
export function orderPayout(order: Pick<Order, "total" | "paystackFee">) {
  const split = splitBreakdown(order.total, order.paystackFee);
  return {
    paystackFee: split.paystackFee,
    firespotFee: split.firespotFee,
    net: split.net,
  };
}

function fulfilmentView(order: OrderRow, place: OrderPlace) {
  const { fulfilment } = order;
  return {
    mode: fulfilment.mode,
    deliveredBy: fulfilment.deliveredBy ?? null,
    areaName: fulfilment.areaName,
    address: fulfilment.address,
    spotName: place.spotName,
    spotAddress: place.spotAddress,
    rider: fulfilment.rider
      ? { name: fulfilment.rider.name, phone: fulfilment.rider.phone }
      : undefined,
    trackingNote: fulfilment.trackingNote,
  };
}

/** One card on the seller's Orders list. */
export function toOrderListItem(order: OrderRow, place: OrderPlace) {
  return {
    id: String(order._id),
    number: formatOrderNumber(order.sequence),
    status: order.status,
    itemCount: itemCount(order),
    imageUrl: order.items.find((item) => item.imageUrl)?.imageUrl,
    total: order.total,
    placedAt: order.paidAt ?? order.createdAt,
    confirmDeadline: order.confirmDeadline,
    /** Set while the customer has a change from the shop to answer. */
    changeDeadline:
      order.changePending && order.changeRequest?.status === "pending"
        ? order.changeRequest.deadline
        : undefined,
    customerName: order.customerName,
    fulfilment: fulfilmentView(order, place),
    /** A seller-created order's payment link, while it is unpaid. */
    payLink: order.payLink,
  };
}

function sharedDetail(order: OrderRow, place: OrderPlace) {
  return {
    ...toOrderListItem(order, place),
    items: order.items.map((item) => ({
      productId: item.productId ? String(item.productId) : undefined,
      name: item.name,
      imageUrl: item.imageUrl,
      variantLabel: (item.selectedVariant as { label?: string } | undefined)
        ?.label,
      valueIds:
        (item.selectedVariant as { valueIds?: string[] } | undefined)
          ?.valueIds ?? [],
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    subtotal: order.subtotal,
    vatRate: order.vatRate,
    vat: order.vat,
    deliveryFee: order.deliveryFee,
    paymentChannel: order.paymentChannel,
    sentOutAt: order.sentOutAt,
    completedAt: order.completedAt,
    handover: order.handover,
    cancellation: order.cancellation,
    refund: order.refund
      ? { status: order.refund.status, amount: order.refund.amount }
      : undefined,
    changePending: order.changePending,
    changeRequest: order.changeRequest
      ? {
          status: order.changeRequest.status,
          deadline: order.changeRequest.deadline,
          reason: order.changeRequest.reason,
          lines: order.changeRequest.lines,
          subtotal: order.changeRequest.subtotal,
          vat: order.changeRequest.vat,
          deliveryFee: order.changeRequest.deliveryFee,
          total: order.changeRequest.total,
          refund: order.changeRequest.refund,
        }
      : undefined,
    changeRefund: order.changeRefund
      ? { status: order.changeRefund.status, amount: order.changeRefund.amount }
      : undefined,
    timeline: order.timeline.map((entry) => ({
      type: entry.type,
      at: entry.at,
      note: entry.note,
      actorKind: (entry.actor as { kind?: string }).kind,
    })),
  };
}

/** The seller's order details. Never carries the PIN or the QR secret. */
export function toSellerOrder(
  order: OrderRow,
  place: OrderPlace,
  customer: { visits: number },
) {
  return {
    ...sharedDetail(order, place),
    payout: orderPayout(order),
    customer: {
      userId: order.customerUserId ? String(order.customerUserId) : undefined,
      name: order.customerName,
      phone: order.customerPhone,
      visits: customer.visits,
    },
    pinLockedUntil:
      order.pinLockedUntil && order.pinLockedUntil > new Date()
        ? order.pinLockedUntil
        : undefined,
    saleId: order.saleId ? String(order.saleId) : undefined,
    riderLink: order.riderLink
      ? {
          phone: order.riderLink.phone,
          createdAt: order.riderLink.createdAt,
          sms: riderLinkSms(order.riderLink, new Date()),
        }
      : undefined,
  };
}

/** States in which the customer is shown the order PIN and QR. */
export function showsHandoverCode(order: Pick<Order, "status" | "fulfilment">) {
  if (order.fulfilment.deliveredBy === "courier") return false;
  return order.fulfilment.mode === "pickup"
    ? order.status === "ready"
    : order.status === "on_the_way";
}

export interface ShopSummary {
  id: string;
  name?: string;
  slug?: string;
  imageUrl?: string;
  phone?: string;
  /** The shop's plan badge, or null while its plan is not verified. */
  verificationLevel?: "PRO" | "PROMAX" | null;
}

/**
 * The link inside the customer's order QR. The shop's phone camera opens it
 * straight on the hand-over screen; the in-app scanner reads it too.
 */
export function handoverUrl(orderId: string, token: string): string {
  const site = (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(
    /\/+$/,
    "",
  );
  return `${site}/orders/${orderId}/hand-over?code=${encodeURIComponent(token)}`;
}

/** The customer's order details, with the handover code when it's due. */
export function toCustomerOrder(
  order: OrderRow & { pin?: string; handoverToken?: string },
  place: OrderPlace,
  shop: ShopSummary,
) {
  const code =
    showsHandoverCode(order) && order.handoverToken
      ? {
          pin: order.pin,
          qrUrl: handoverUrl(String(order._id), order.handoverToken),
        }
      : undefined;
  return {
    ...sharedDetail(order, place),
    shop,
    handoverCode: code,
    saleId: order.saleId ? String(order.saleId) : undefined,
  };
}
