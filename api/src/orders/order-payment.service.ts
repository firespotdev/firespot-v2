import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { validatePaystackPaidValue } from "../payments/payment-validation";
import { SalesService } from "../sales/sales.service";
import {
  OrderCheckout,
  OrderCheckoutDocument,
} from "../schemas/order-checkout.schema";
import {
  OrderCounter,
  OrderCounterDocument,
} from "../schemas/order-counter.schema";
import { Order, OrderDocument } from "../schemas/order.schema";
import { Product, ProductDocument } from "../schemas/product.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { PaystackService } from "../users/services/paystack.service";
import {
  generateHandoverToken,
  generateOrderPin,
  nextOrderSequence,
} from "./order-codes";
import { formatOrderNumber } from "./order-money";
import { OrderNotifier } from "./order-notifier";
import { OrderSettingsService } from "./order-settings.service";
import {
  applyOrderEvent,
  type OrderActor,
  type OrderTransition,
} from "./order-state";
import { reserveStock } from "./order-stock";

/** What Paystack says about a payment, from the webhook or a verify call. */
export interface PaystackPaymentData {
  id?: number;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  channel?: string;
  paid_at?: string;
  /** Paystack's fee, in kobo. */
  fees?: number;
}

const MINUTE_MS = 60_000;

/** Paystack's own record of a payment, or null when it can't be reached. */
export async function verifiedPayment(
  paystack: PaystackService,
  reference: string,
): Promise<PaystackPaymentData | null> {
  try {
    const verified = await paystack.verifyTransaction(reference);
    return {
      id: verified.id,
      status: verified.status,
      reference: verified.reference,
      amount: verified.amount,
      currency: verified.currency,
      channel: verified.channel,
      paid_at: verified.paidAt,
      fees: verified.fees,
    };
  } catch {
    return null;
  }
}

export const naira = (amount: number) =>
  `NGN ${amount.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/**
 * Turns a confirmed payment into an order. The handover creates the order only
 * here, once Paystack confirms the money, and Paystack redelivers webhooks, so
 * every step is safe to run twice.
 */
@Injectable()
export class OrderPaymentService {
  private readonly logger = new Logger(OrderPaymentService.name);

  constructor(
    @InjectModel(OrderCheckout.name)
    private readonly checkoutModel: Model<OrderCheckoutDocument>,
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderCounter.name)
    private readonly counterModel: Model<OrderCounterDocument>,
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly settings: OrderSettingsService,
    private readonly sales: SalesService,
    private readonly notifier: OrderNotifier,
  ) {}

  async confirmPayment(
    reference: string,
    data: PaystackPaymentData,
  ): Promise<OrderDocument | null> {
    const checkout = await this.checkoutModel
      .findOne({
        $or: [
          { paystackReference: reference },
          { previousReferences: reference },
        ],
      })
      .exec();
    if (!checkout) {
      this.logger.error(`No order checkout for payment ${reference}`);
      return null;
    }
    if (checkout.orderId) {
      return this.orderModel.findById(checkout.orderId).exec();
    }
    const validation = validatePaystackPaidValue(data, {
      reference,
      amountKobo: Math.round(checkout.total * 100),
    });
    if (validation.valid === false) {
      this.logger.error(
        `Order payment ${reference} did not match: ${validation.reason}`,
      );
      return null;
    }

    const paidAt = this.paidAt(data);
    // Money was taken, so even a checkout that had expired or failed in the
    // meantime becomes an order.
    const claimed = await this.checkoutModel
      .findOneAndUpdate(
        { _id: checkout._id, orderId: null },
        { $set: { status: "paid", paidAt, paystackReference: reference } },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) return this.existingOrder(checkout._id);

    const order =
      (claimed.draftOrderId && (await this.payDraft(claimed, data, paidAt))) ||
      (await this.createOrder(claimed, data, paidAt));
    await this.checkoutModel.updateOne(
      { _id: claimed._id },
      { $set: { orderId: order._id }, $unset: { authorizationUrl: 1 } },
    );
    await this.releaseHold(claimed);
    void this.announce(order);
    return order;
  }

  /** A payment that Paystack says failed or was abandoned. */
  async failPayment(reference: string, reason: string): Promise<void> {
    const failed = await this.checkoutModel
      .findOneAndUpdate(
        { paystackReference: reference, status: "pending" },
        { $set: { status: "failed", failureReason: reason } },
        { returnDocument: "after" },
      )
      .exec();
    if (failed) await this.releaseHold(failed);
  }

  /** Gives back the part of the daily limit held while the payment ran. */
  async releaseHold(checkout: OrderCheckoutDocument): Promise<void> {
    const released = await this.checkoutModel
      .findOneAndUpdate(
        { _id: checkout._id, capReservationStatus: "active" },
        { $set: { capReservationStatus: "released" } },
      )
      .exec();
    if (!released) return;
    await this.sales
      .releaseOrderCollection(
        checkout.merchantId,
        checkout.capReservationDay,
        checkout.capReservationAmount,
      )
      .catch((error) =>
        this.logger.error(`Could not release order hold: ${error}`),
      );
  }

  private paidAt(data: PaystackPaymentData): Date {
    const at = data.paid_at ? new Date(data.paid_at) : new Date();
    return Number.isNaN(at.getTime()) ? new Date() : at;
  }

  private async existingOrder(checkoutId: Types.ObjectId) {
    const checkout = await this.checkoutModel.findById(checkoutId).exec();
    return checkout?.orderId
      ? this.orderModel.findById(checkout.orderId).exec()
      : null;
  }

  /**
   * What a paid checkout puts on its order: the customer, items, choice and
   * money, and the move from unpaid to New (or on to Preparing on auto-accept).
   */
  private async paidFields(
    checkout: OrderCheckoutDocument,
    data: PaystackPaymentData,
    paidAt: Date,
  ) {
    const merchantId = String(checkout.merchantId);
    const settings = await this.settings.get(merchantId);
    const actor: OrderActor = {
      kind: "customer",
      id: String(checkout.customerUserId),
      name: checkout.customerName,
    };
    const snapshot = {
      status: "draft" as const,
      fulfilmentMode: checkout.fulfilment.mode,
      deliveredBy: null,
      changePending: false,
    };
    const paid = applyOrderEvent(
      snapshot,
      { type: "pay" },
      { at: paidAt, actor },
    );
    const steps: OrderTransition[] = [paid];
    let confirmDeadline: Date | undefined = new Date(
      paidAt.getTime() + settings.confirmWithinMinutes * MINUTE_MS,
    );

    // Auto-accept confirms at once, which holds the stock. If the stock has
    // gone since checkout, the shop decides like any other new order.
    if (
      settings.autoAccept &&
      (await reserveStock(this.productModel, checkout.spotId, checkout.items))
    ) {
      steps.push(
        applyOrderEvent(
          { ...snapshot, status: paid.status },
          { type: "confirm" },
          { at: paidAt, actor: { kind: "system" } },
        ),
      );
      confirmDeadline = undefined;
    }
    const policies = await this.userModel
      .findById(merchantId)
      .select("shopPolicies")
      .lean<{ shopPolicies?: Record<string, unknown> }>()
      .exec();
    return {
      fields: {
        spotId: checkout.spotId,
        customerUserId: checkout.customerUserId,
        customerName: checkout.customerName,
        customerPhone: checkout.customerPhone,
        items: checkout.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          imageUrl: item.imageUrl,
          selectedVariant: item.variantLabel
            ? { label: item.variantLabel, valueIds: item.valueIds }
            : undefined,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        })),
        fulfilment: { ...checkout.fulfilment, deliveredBy: null },
        status: steps[steps.length - 1].status,
        subtotal: checkout.subtotal,
        vatRate: checkout.vatRate,
        vat: checkout.vat,
        deliveryFee: checkout.deliveryFee,
        total: checkout.total,
        confirmDeadline,
        policySnapshot: policies?.shopPolicies,
        checkoutId: checkout._id,
        paystackReference: checkout.paystackReference,
        paystackTransactionId:
          typeof data.id === "number" ? data.id : undefined,
        paidAt,
        paystackFee:
          typeof data.fees === "number" ? data.fees / 100 : undefined,
        paymentChannel: data.channel,
      },
      timeline: steps.map((step) => step.timeline),
    };
  }

  /**
   * A seller-created order paid from its link becomes New in place, keeping
   * its number. Money taken on a link the seller archived meanwhile still
   * makes the order. Null when another payment got there first.
   */
  private async payDraft(
    checkout: OrderCheckoutDocument,
    data: PaystackPaymentData,
    paidAt: Date,
  ): Promise<OrderDocument | null> {
    const { fields, timeline } = await this.paidFields(checkout, data, paidAt);
    return this.orderModel
      .findOneAndUpdate(
        {
          _id: checkout.draftOrderId,
          status: { $in: ["draft", "archived"] },
        },
        {
          $set: fields,
          $unset: { payLink: 1 },
          $push: { timeline: { $each: timeline } },
        },
        { returnDocument: "after" },
      )
      .exec();
  }

  private async createOrder(
    checkout: OrderCheckoutDocument,
    data: PaystackPaymentData,
    paidAt: Date,
  ): Promise<OrderDocument> {
    const merchantId = String(checkout.merchantId);
    const { fields, timeline } = await this.paidFields(checkout, data, paidAt);
    try {
      return await this.orderModel.create({
        ...fields,
        merchantId: checkout.merchantId,
        sequence: await nextOrderSequence(this.counterModel, merchantId),
        source: checkout.draftOrderId ? "seller" : "checkout",
        pin: generateOrderPin(),
        handoverToken: generateHandoverToken(),
        timeline,
      });
    } catch (error) {
      // A redelivered webhook racing this one already made the order.
      if ((error as { code?: number }).code === 11000) {
        const existing = await this.orderModel
          .findOne({ checkoutId: checkout._id })
          .exec();
        if (existing) return existing;
      }
      throw error;
    }
  }

  private async announce(order: OrderDocument): Promise<void> {
    const number = formatOrderNumber(order.sequence);
    const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const how =
      order.fulfilment.mode === "pickup"
        ? "Pickup"
        : `Delivery to ${order.fulfilment.areaName ?? "the customer"}`;
    const summary = {
      id: String(order._id),
      number,
      status: order.status,
      total: order.total,
    };
    this.notifier.emit(order.merchantId, "order.new", summary);
    if (order.customerUserId) {
      this.notifier.emit(order.customerUserId, "order.paid", summary);
    }
    await this.notifier.push(
      order.merchantId,
      `New order ${number}`,
      `${naira(order.total)} · ${count} ${count === 1 ? "item" : "items"} · ${how}`,
      { type: "order.new", orderId: String(order._id) },
    );
  }
}
